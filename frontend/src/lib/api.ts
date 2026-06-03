const API_BASE_URL = (process.env.NEXT_PUBLIC_API_BASE_URL ?? 'http://localhost:3000').replace(/\/$/, '');

export interface BackendHealth {
  status: 'ok';
}

export interface DocumentItem {
  id: string;
  originalName: string;
  mimeType: string;
  sizeBytes: number;
  status: 'processing' | 'ready' | 'failed';
  error?: string | null;
  chunk_count: number;
  createdAt: string;
}

export interface SourceCitation {
  documentId: string;
  documentName: string;
  chunkId: string;
  chunkIndex: number;
  similarity: number;
}

export interface ConversationMessage {
  id: string;
  role: 'user' | 'assistant' | 'system';
  content: string;
  sources: SourceCitation[];
  createdAt: string;
}

type RequestOptions = Omit<RequestInit, 'body'> & {
  body?: BodyInit | Record<string, unknown>;
};

async function apiFetch(path: string, options: RequestOptions = {}) {
  const headers = new Headers(options.headers);
  let body = options.body;

  if (body && !(body instanceof FormData) && !(body instanceof Blob) && typeof body !== 'string') {
    headers.set('Content-Type', 'application/json');
    body = JSON.stringify(body);
  }

  const response = await fetch(`${API_BASE_URL}${path}`, {
    ...options,
    headers,
    body: body as BodyInit | undefined
  }).catch((error: unknown) => {
    if (options.signal?.aborted) {
      throw new DOMException('Request aborted', 'AbortError');
    }
    throw error;
  });

  if (!response.ok) {
    const data = (await response.json().catch(() => null)) as { error?: string } | null;
    throw new Error(data?.error ?? `Request failed: ${response.status}`);
  }

  return response;
}

async function apiJson<T>(path: string, options?: RequestOptions): Promise<T> {
  const response = await apiFetch(path, options);
  return response.json() as Promise<T>;
}

export async function checkBackendHealth(): Promise<BackendHealth> {
  return apiJson<BackendHealth>('/health');
}

export async function listDocuments(): Promise<DocumentItem[]> {
  const data = await apiJson<{ documents: DocumentItem[] }>('/documents');
  return data.documents;
}

export async function uploadDocument(file: File, mode: 'upload' | 'reindex'): Promise<void> {
  const formData = new FormData();
  formData.append('file', file);
  await apiFetch(mode === 'reindex' ? '/documents/reindex' : '/documents/upload', {
    method: 'POST',
    body: formData
  });
}

export async function deleteDocument(id: string): Promise<void> {
  await apiFetch(`/documents/${id}`, { method: 'DELETE' });
}

export async function getConversation(id: string): Promise<ConversationMessage[]> {
  const data = await apiJson<{ conversation: { messages: ConversationMessage[] } }>(`/conversations/${id}`);
  return data.conversation.messages;
}

export async function deleteConversation(id: string): Promise<void> {
  await apiFetch(`/conversations/${id}`, { method: 'DELETE' });
}

export async function transcribeAudio(audio: Blob): Promise<string> {
  const extension = audio.type.includes('mp4') ? 'mp4' : 'webm';
  const formData = new FormData();
  formData.append('audio', audio, `voice.${extension}`);
  const data = await apiJson<{ text: string }>('/voice/transcribe', {
    method: 'POST',
    body: formData
  });
  return data.text;
}

export async function synthesizeSpeech(text: string, signal?: AbortSignal): Promise<Blob> {
  const response = await apiFetch('/voice/speech', {
    method: 'POST',
    body: { text },
    signal
  });
  return response.blob();
}

export async function streamChat(
  payload: { question: string; conversationId?: string },
  handlers: {
    onConversation: (conversationId: string) => void;
    onSources: (sources: SourceCitation[]) => void;
    onDelta: (delta: string) => void;
    onDone: () => void;
    onError: (message: string) => void;
  },
  signal?: AbortSignal
): Promise<void> {
  const response = await apiFetch('/chat', {
    method: 'POST',
    body: payload,
    signal
  });

  if (!response.body) {
    handlers.onError('Chat stream is not available');
    return;
  }

  const reader = response.body.getReader();
  const decoder = new TextDecoder();
  let buffer = '';

  while (true) {
    const { done, value } = await reader.read();
    if (done) break;

    buffer += decoder.decode(value, { stream: true });
    const events = buffer.split('\n\n');
    buffer = events.pop() ?? '';

    for (const rawEvent of events) {
      const event = parseSseEvent(rawEvent);
      if (!event) continue;

      if (event.name === 'conversation') handlers.onConversation((event.data as { conversationId: string }).conversationId);
      if (event.name === 'sources') handlers.onSources(event.data as SourceCitation[]);
      if (event.name === 'delta') handlers.onDelta(event.data as string);
      if (event.name === 'done') handlers.onDone();
      if (event.name === 'error') handlers.onError((event.data as { error?: string }).error ?? 'Chat failed');
    }
  }
}

function parseSseEvent(rawEvent: string): { name: string; data: unknown } | null {
  const lines = rawEvent.split('\n');
  const name = lines.find((line) => line.startsWith('event: '))?.slice(7);
  const dataLine = lines.find((line) => line.startsWith('data: '))?.slice(6);
  if (!name || !dataLine) return null;
  return { name, data: JSON.parse(dataLine) as unknown };
}
