export type DocumentStatus = 'processing' | 'ready' | 'failed';
export type MessageRole = 'user' | 'assistant' | 'system';

export interface SourceCitation {
  documentId: string;
  documentName: string;
  chunkId: string;
  chunkIndex: number;
  similarity: number;
}

export interface RetrievedChunk extends SourceCitation {
  content: string;
}

export interface ChatRequest {
  conversationId?: string;
  question: string;
}
