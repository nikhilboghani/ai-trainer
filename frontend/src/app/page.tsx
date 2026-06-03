'use client';

import {
  FileText,
  GraduationCap,
  Link2,
  Loader2,
  MessageSquare,
  Mic,
  RefreshCw,
  Send,
  Square,
  Trash2,
  Upload,
  Volume2,
  VolumeX,
  X
} from 'lucide-react';
import { FormEvent, useEffect, useMemo, useRef, useState } from 'react';
import {
  checkBackendHealth,
  deleteConversation,
  deleteDocument,
  DocumentItem,
  getConversation,
  listDocuments,
  SourceCitation,
  streamChat,
  synthesizeSpeech,
  transcribeAudio,
  uploadDocument
} from '@/lib/api';

interface UiMessage {
  id: string;
  role: 'user' | 'assistant';
  content: string;
  sources: SourceCitation[];
  pending?: boolean;
}

type BackendStatus = 'checking' | 'online' | 'offline';

const conversationStorageKey = 'ai-trainer-conversation-id';
const minimumVoiceRecordingMs = 900;
const minimumVoiceQuestionChars = 8;
const speechAbortReason = 'speech-stopped';
const ignoredVoiceTranscripts = new Set([
  'thanks for watching',
  'thanks for watching!',
  'thank you for watching',
  'thank you for watching!',
  'learn english for free www.engvid.com',
  'learn english for free',
  'you'
]);

export default function Home() {
  const [documents, setDocuments] = useState<DocumentItem[]>([]);
  const [messages, setMessages] = useState<UiMessage[]>([]);
  const [question, setQuestion] = useState('');
  const [conversationId, setConversationId] = useState<string>();
  const [backendStatus, setBackendStatus] = useState<BackendStatus>('checking');
  const [isUploading, setIsUploading] = useState(false);
  const [isStreaming, setIsStreaming] = useState(false);
  const [isRecording, setIsRecording] = useState(false);
  const [isSpeaking, setIsSpeaking] = useState(false);
  const [autoSpeak, setAutoSpeak] = useState(true);
  const [error, setError] = useState<string>();
  const [nextFileMode, setNextFileMode] = useState<'upload' | 'reindex'>('upload');
  const fileInputRef = useRef<HTMLInputElement>(null);
  const scrollRef = useRef<HTMLDivElement>(null);
  const streamAbortRef = useRef<AbortController | null>(null);
  const mediaRecorderRef = useRef<MediaRecorder | null>(null);
  const mediaStreamRef = useRef<MediaStream | null>(null);
  const transcriptionQueueRef = useRef(Promise.resolve());
  const voiceAutoSendTimerRef = useRef<number | null>(null);
  const audioChunksRef = useRef<Blob[]>([]);
  const audioContextRef = useRef<AudioContext | null>(null);
  const silenceFrameRef = useRef<number | null>(null);
  const bargeInStreamRef = useRef<MediaStream | null>(null);
  const bargeInAudioContextRef = useRef<AudioContext | null>(null);
  const bargeInFrameRef = useRef<number | null>(null);
  const bargeInSpeechStartedAtRef = useRef<number | null>(null);
  const heardSpeechRef = useRef(false);
  const silenceStartedAtRef = useRef<number | null>(null);
  const recordingStartedAtRef = useRef(0);
  const shouldSubmitStoppedRecordingRef = useRef(false);
  const questionRef = useRef(question);
  const conversationIdRef = useRef(conversationId);
  const isStreamingRef = useRef(isStreaming);
  const isRecordingRef = useRef(isRecording);
  const isSpeakingRef = useRef(isSpeaking);
  const voiceConversationRef = useRef(false);
  const audioRef = useRef<HTMLAudioElement | null>(null);
  const audioUrlRef = useRef<string | null>(null);
  const speechAbortRef = useRef<AbortController | null>(null);
  const speechQueueRef = useRef<string[]>([]);
  const speechQueueRunningRef = useRef(false);
  const speechBufferRef = useRef('');
  const autoSpeakRef = useRef(autoSpeak);

  const readyDocuments = useMemo(() => documents.filter((document) => document.status === 'ready').length, [documents]);

  async function refreshDocuments() {
    setDocuments(await listDocuments());
  }

  useEffect(() => {
    async function bootstrap() {
      try {
        await checkBackendHealth();
        setBackendStatus('online');
        await refreshDocuments();

        const savedConversationId = window.localStorage.getItem(conversationStorageKey);
        if (savedConversationId) {
          setConversationId(savedConversationId);
          const loaded = await getConversation(savedConversationId);
          setMessages(mapConversationMessages(loaded));
        }
      } catch (err) {
        setBackendStatus('offline');
        setError(err instanceof Error ? err.message : 'Backend is not reachable');
      }
    }

    void bootstrap();
  }, []);

  useEffect(() => {
    if (conversationId) window.localStorage.setItem(conversationStorageKey, conversationId);
    else window.localStorage.removeItem(conversationStorageKey);
    conversationIdRef.current = conversationId;
  }, [conversationId]);

  useEffect(() => {
    questionRef.current = question;
  }, [question]);

  useEffect(() => {
    isStreamingRef.current = isStreaming;
  }, [isStreaming]);

  useEffect(() => {
    isRecordingRef.current = isRecording;
  }, [isRecording]);

  useEffect(() => {
    isSpeakingRef.current = isSpeaking;
  }, [isSpeaking]);

  useEffect(() => {
    autoSpeakRef.current = autoSpeak;
    if (!autoSpeak) stopSpeaking();
  }, [autoSpeak]);

  useEffect(() => {
    return () => {
      streamAbortRef.current?.abort();
      mediaRecorderRef.current?.stop();
      mediaStreamRef.current?.getTracks().forEach((track) => track.stop());
      clearVoiceAutoSendTimer();
      stopSilenceMonitor();
      stopBargeInMonitor();
      stopSpeaking();
    };
  }, []);

  useEffect(() => {
    scrollRef.current?.scrollTo({ top: scrollRef.current.scrollHeight, behavior: 'smooth' });
  }, [messages]);

  async function handleFile(file: File, mode: 'upload' | 'reindex') {
    setIsUploading(true);
    setError(undefined);
    try {
      await uploadDocument(file, mode);
      await refreshDocuments();
      setBackendStatus('online');
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Document processing failed');
      setBackendStatus('offline');
    } finally {
      setIsUploading(false);
      if (fileInputRef.current) fileInputRef.current.value = '';
    }
  }

  async function handleDeleteDocument(id: string) {
    try {
      setError(undefined);
      await deleteDocument(id);
      await refreshDocuments();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to delete document');
    }
  }

  async function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    await sendQuestion(question);
  }

  async function sendQuestion(rawQuestion: string) {
    const trimmed = rawQuestion.trim();
    if (!trimmed || isStreamingRef.current) return;
    pauseListeningForAssistant();

    const userMessage: UiMessage = {
      id: crypto.randomUUID(),
      role: 'user',
      content: trimmed,
      sources: []
    };
    const assistantId = crypto.randomUUID();
    setMessages((current) => [
      ...current,
      userMessage,
      { id: assistantId, role: 'assistant', content: '', sources: [], pending: true }
    ]);
    setQuestion('');
    questionRef.current = '';
    setIsStreaming(true);
    setError(undefined);
    streamAbortRef.current?.abort();
    stopSpeaking();
    const abortController = new AbortController();
    streamAbortRef.current = abortController;

    try {
      await streamChat(
        { question: trimmed, conversationId: conversationIdRef.current },
        {
          onConversation: (id) => {
            setConversationId(id);
            setBackendStatus('online');
          },
          onSources: (sources) => {
            setMessages((current) =>
              current.map((message) => (message.id === assistantId ? { ...message, sources } : message))
            );
          },
          onDelta: (delta) => {
            if (autoSpeakRef.current) enqueueAutoSpeech(delta);
            setMessages((current) =>
              current.map((message) =>
                message.id === assistantId
                  ? { ...message, content: message.content + delta, pending: false }
                  : message
              )
            );
          },
          onDone: () => {
            setIsStreaming(false);
            if (autoSpeakRef.current) flushAutoSpeech();
            else maybeResumeListening();
          },
          onError: (message) => {
            setError(message);
            setIsStreaming(false);
            if (!abortController.signal.aborted) setBackendStatus('offline');
          }
        },
        abortController.signal
      );
    } catch (err) {
      if (!abortController.signal.aborted) {
        setError(err instanceof Error ? err.message : 'Chat stream failed');
        setBackendStatus('offline');
      }
      setIsStreaming(false);
      maybeResumeListening();
    }
  }

  async function reloadConversation() {
    if (!conversationId) return;
    try {
      const loaded = await getConversation(conversationId);
      setMessages(mapConversationMessages(loaded));
      setBackendStatus('online');
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to reload conversation');
    }
  }

  async function clearConversation() {
    streamAbortRef.current?.abort();
    if (conversationId) {
      try {
        await deleteConversation(conversationId);
      } catch (err) {
        setError(err instanceof Error ? err.message : 'Unable to delete conversation');
      }
    }
    setConversationId(undefined);
    setMessages([]);
    setIsStreaming(false);
    questionRef.current = '';
  }

  function stopStreaming() {
    streamAbortRef.current?.abort();
    streamAbortRef.current = null;
    setIsStreaming(false);
  }

  async function startRecording() {
    if (!navigator.mediaDevices?.getUserMedia) {
      setError('Microphone recording is not available in this browser');
      return;
    }

    try {
      stopBargeInMonitor();
      const stream = await navigator.mediaDevices.getUserMedia({ audio: true });
      const mimeType = getSupportedAudioMimeType();
      const recorder = new MediaRecorder(stream, mimeType ? { mimeType } : undefined);
      mediaStreamRef.current = stream;
      mediaRecorderRef.current = recorder;
      audioChunksRef.current = [];
      transcriptionQueueRef.current = Promise.resolve();
      voiceConversationRef.current = true;
      shouldSubmitStoppedRecordingRef.current = true;
      heardSpeechRef.current = false;
      silenceStartedAtRef.current = null;
      recordingStartedAtRef.current = Date.now();

      recorder.ondataavailable = (event) => {
        if (event.data.size) audioChunksRef.current.push(event.data);
      };

      recorder.onstop = () => {
        stopSilenceMonitor();
        stream.getTracks().forEach((track) => track.stop());
        setIsRecording(false);
        isRecordingRef.current = false;
        const shouldSubmit = shouldSubmitStoppedRecordingRef.current;
        shouldSubmitStoppedRecordingRef.current = false;
        const recordingDurationMs = Date.now() - recordingStartedAtRef.current;
        if (!shouldSubmit || !heardSpeechRef.current || recordingDurationMs < minimumVoiceRecordingMs || !audioChunksRef.current.length) {
          audioChunksRef.current = [];
          if (voiceConversationRef.current && !isStreamingRef.current) maybeResumeListening();
          return;
        }

        const audio = new Blob(audioChunksRef.current, { type: recorder.mimeType || 'audio/webm' });
        audioChunksRef.current = [];
        transcriptionQueueRef.current = transcriptionQueueRef.current
          .then(async () => {
            if (!voiceConversationRef.current || isStreamingRef.current || isSpeakingRef.current) return;
            const text = await transcribeAudio(audio);
            if (!text) {
              maybeResumeListening();
              return;
            }
            if (!isUsableVoiceTranscript(text)) {
              maybeResumeListening();
              return;
            }
            appendVoiceTranscript(text);
            await sendQuestion(text);
          })
          .catch((err: unknown) => {
            setError(err instanceof Error ? err.message : 'Voice transcription failed');
            maybeResumeListening();
          });
      };

      recorder.start();
      startSilenceMonitor(stream, recorder);
      setError(undefined);
      setIsRecording(true);
      isRecordingRef.current = true;
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to start microphone');
    }
  }

  function stopRecording() {
    voiceConversationRef.current = false;
    clearVoiceAutoSendTimer();
    shouldSubmitStoppedRecordingRef.current = false;
    stopSilenceMonitor();
    const recorder = mediaRecorderRef.current;
    if (recorder && recorder.state !== 'inactive') recorder.stop();
    mediaRecorderRef.current = null;
    isRecordingRef.current = false;
  }

  function pauseListeningForAssistant() {
    clearVoiceAutoSendTimer();
    shouldSubmitStoppedRecordingRef.current = false;
    stopSilenceMonitor();
    const recorder = mediaRecorderRef.current;
    if (recorder && recorder.state !== 'inactive') recorder.stop();
    mediaRecorderRef.current = null;
    isRecordingRef.current = false;
  }

  function appendVoiceTranscript(text: string) {
    setQuestion((current) => {
      const next = `${current}${current.trim() ? ' ' : ''}${text}`.trimStart();
      questionRef.current = next;
      return next;
    });
  }

  function scheduleVoiceAutoSend() {
    clearVoiceAutoSendTimer();
    voiceAutoSendTimerRef.current = window.setTimeout(() => {
      void transcriptionQueueRef.current.then(() => {
        const text = questionRef.current.trim();
        if (voiceConversationRef.current && text && !isStreamingRef.current) void sendQuestion(text);
      });
    }, 700);
  }

  function clearVoiceAutoSendTimer() {
    if (!voiceAutoSendTimerRef.current) return;
    window.clearTimeout(voiceAutoSendTimerRef.current);
    voiceAutoSendTimerRef.current = null;
  }

  function startSilenceMonitor(stream: MediaStream, recorder: MediaRecorder) {
    stopSilenceMonitor();
    const AudioContextCtor =
      window.AudioContext ||
      (window as Window & { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
    if (!AudioContextCtor) {
      setError('Audio analysis is not available in this browser');
      return;
    }
    const audioContext = new AudioContextCtor();
    const source = audioContext.createMediaStreamSource(stream);
    const analyser = audioContext.createAnalyser();
    analyser.fftSize = 1024;
    source.connect(analyser);
    audioContextRef.current = audioContext;

    const samples = new Uint8Array(analyser.fftSize);
    const silenceThreshold = 12;
    const requiredSilenceMs = 850;
    const minimumSpeechMs = 700;
    const maxRecordingMs = 15000;

    const tick = () => {
      analyser.getByteTimeDomainData(samples);
      let total = 0;
      for (const sample of samples) total += Math.abs(sample - 128);
      const volume = total / samples.length;
      const now = Date.now();

      if (volume > silenceThreshold) {
        heardSpeechRef.current = true;
        silenceStartedAtRef.current = null;
      } else if (heardSpeechRef.current) {
        silenceStartedAtRef.current ??= now;
      }

      const spokeLongEnough = now - recordingStartedAtRef.current > minimumSpeechMs;
      const silentLongEnough = silenceStartedAtRef.current && now - silenceStartedAtRef.current > requiredSilenceMs;
      const tooLong = now - recordingStartedAtRef.current > maxRecordingMs;

      if (recorder.state !== 'inactive' && ((heardSpeechRef.current && spokeLongEnough && silentLongEnough) || tooLong)) {
        shouldSubmitStoppedRecordingRef.current = true;
        recorder.stop();
        return;
      }

      silenceFrameRef.current = window.requestAnimationFrame(tick);
    };

    silenceFrameRef.current = window.requestAnimationFrame(tick);
  }

  function stopSilenceMonitor() {
    if (silenceFrameRef.current) {
      window.cancelAnimationFrame(silenceFrameRef.current);
      silenceFrameRef.current = null;
    }
    void audioContextRef.current?.close();
    audioContextRef.current = null;
  }

  async function startBargeInMonitor() {
    if (!voiceConversationRef.current || bargeInFrameRef.current || !navigator.mediaDevices?.getUserMedia) return;

    try {
      const stream = await navigator.mediaDevices.getUserMedia({
        audio: {
          echoCancellation: true,
          noiseSuppression: true,
          autoGainControl: true
        }
      });
      const AudioContextCtor =
        window.AudioContext ||
        (window as Window & { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
      if (!AudioContextCtor) {
        stream.getTracks().forEach((track) => track.stop());
        return;
      }

      const audioContext = new AudioContextCtor();
      const source = audioContext.createMediaStreamSource(stream);
      const analyser = audioContext.createAnalyser();
      analyser.fftSize = 1024;
      source.connect(analyser);
      bargeInStreamRef.current = stream;
      bargeInAudioContextRef.current = audioContext;

      const samples = new Uint8Array(analyser.fftSize);
      const minimumThreshold = 4;
      const requiredSpeechMs = 180;
      const calibrationMs = 450;
      const startedAt = Date.now();
      let baseline = 0;
      let baselineSamples = 0;

      const tick = () => {
        if (!voiceConversationRef.current || !isSpeakingRef.current) {
          stopBargeInMonitor();
          return;
        }

        analyser.getByteTimeDomainData(samples);
        let total = 0;
        for (const sample of samples) total += Math.abs(sample - 128);
        const volume = total / samples.length;
        const now = Date.now();
        const isCalibrating = now - startedAt < calibrationMs;

        if (isCalibrating) {
          baseline = (baseline * baselineSamples + volume) / (baselineSamples + 1);
          baselineSamples += 1;
          bargeInFrameRef.current = window.requestAnimationFrame(tick);
          return;
        }

        const threshold = Math.max(minimumThreshold, baseline * 1.7);

        if (volume > threshold) {
          bargeInSpeechStartedAtRef.current ??= now;
        } else {
          bargeInSpeechStartedAtRef.current = null;
        }

        if (bargeInSpeechStartedAtRef.current && now - bargeInSpeechStartedAtRef.current > requiredSpeechMs) {
          handleBargeIn();
          return;
        }

        bargeInFrameRef.current = window.requestAnimationFrame(tick);
      };

      bargeInFrameRef.current = window.requestAnimationFrame(tick);
    } catch {
      stopBargeInMonitor();
    }
  }

  function stopBargeInMonitor() {
    if (bargeInFrameRef.current) {
      window.cancelAnimationFrame(bargeInFrameRef.current);
      bargeInFrameRef.current = null;
    }
    bargeInSpeechStartedAtRef.current = null;
    void bargeInAudioContextRef.current?.close();
    bargeInAudioContextRef.current = null;
    bargeInStreamRef.current?.getTracks().forEach((track) => track.stop());
    bargeInStreamRef.current = null;
  }

  function handleBargeIn() {
    audioRef.current?.pause();
    streamAbortRef.current?.abort();
    streamAbortRef.current = null;
    setIsStreaming(false);
    isStreamingRef.current = false;
    stopSpeaking(false);
    if (voiceConversationRef.current && !isRecordingRef.current) {
      void startRecording();
    }
  }

  function handleVoiceButtonClick() {
    if (isSpeakingRef.current || isStreamingRef.current) {
      voiceConversationRef.current = true;
      handleBargeIn();
      return;
    }

    if (isRecordingRef.current) {
      stopRecording();
      return;
    }

    void startRecording();
  }

  function maybeResumeListening() {
    if (!voiceConversationRef.current || isRecordingRef.current || isStreamingRef.current) return;
    window.setTimeout(() => {
      if (voiceConversationRef.current && !isRecordingRef.current && !isStreamingRef.current && !isSpeakingRef.current) {
        void startRecording();
      }
    }, 450);
  }

  function enqueueAutoSpeech(delta: string) {
    speechBufferRef.current += delta;
    const parts = speechBufferRef.current.split(/(?<=[.!?,;:])\s+/);
    if (parts.length < 2) return;

    const complete = parts.slice(0, -1).join(' ').trim();
    speechBufferRef.current = parts.at(-1) ?? '';
    if (complete.length >= 8) enqueueSpeech(complete);
  }

  function flushAutoSpeech() {
    const remaining = speechBufferRef.current.trim();
    speechBufferRef.current = '';
    if (remaining) enqueueSpeech(remaining);
  }

  function enqueueSpeech(text: string) {
    const trimmed = text.trim();
    if (!trimmed || !autoSpeakRef.current) return;
    speechQueueRef.current.push(trimmed);
    void playSpeechQueue();
  }

  async function playSpeechQueue() {
    if (speechQueueRunningRef.current) return;
    speechQueueRunningRef.current = true;
    setIsSpeaking(true);
    isSpeakingRef.current = true;
    startBargeInMonitor();
    abortSpeechRequest();
    const controller = new AbortController();
    speechAbortRef.current = controller;

    try {
      let nextText = speechQueueRef.current.shift();
      let nextAudio = nextText ? synthesizeSpeechSafely(nextText, controller.signal) : null;

      while (nextAudio && autoSpeakRef.current && !controller.signal.aborted) {
        const audio = await nextAudio;
        if (!audio) break;
        nextText = speechQueueRef.current.shift();
        nextAudio = nextText ? synthesizeSpeechSafely(nextText, controller.signal) : null;
        await playAudioBlob(audio, controller.signal);
      }
    } catch (err) {
      if (!isAbortError(err)) {
        setError(err instanceof Error ? err.message : 'Unable to play voice response');
      }
    } finally {
      speechQueueRunningRef.current = false;
      if (speechQueueRef.current.length && autoSpeakRef.current && !controller.signal.aborted) {
        void playSpeechQueue();
      } else {
        setIsSpeaking(false);
        isSpeakingRef.current = false;
        stopBargeInMonitor();
        maybeResumeListening();
      }
    }
  }

  async function speakText(text: string) {
    const trimmed = text.trim();
    if (!trimmed) return;
    stopSpeaking();
    setIsSpeaking(true);
    isSpeakingRef.current = true;
    startBargeInMonitor();
    try {
      abortSpeechRequest();
      const controller = new AbortController();
      speechAbortRef.current = controller;
      const audio = await synthesizeSpeechSafely(trimmed.slice(0, 8000), controller.signal);
      if (!audio) return;
      await playAudioBlob(audio, controller.signal);
    } catch (err) {
      if (!isAbortError(err)) {
        setError(err instanceof Error ? err.message : 'Unable to play voice response');
      }
    } finally {
      setIsSpeaking(false);
      isSpeakingRef.current = false;
      stopBargeInMonitor();
      maybeResumeListening();
    }
  }

  async function playAudioBlob(audio: Blob, signal: AbortSignal) {
    if (signal.aborted) return;
    const url = URL.createObjectURL(audio);
    audioUrlRef.current = url;
    const player = new Audio(url);
    audioRef.current = player;

    await new Promise<void>((resolve, reject) => {
      const onAbort = () => {
        player.pause();
        resolve();
      };
      signal.addEventListener('abort', onAbort, { once: true });
      player.onended = () => {
        signal.removeEventListener('abort', onAbort);
        resolve();
      };
      player.onerror = () => {
        signal.removeEventListener('abort', onAbort);
        reject(new Error('Audio playback failed'));
      };
      void player.play().catch(reject);
    });

    if (audioUrlRef.current === url) audioUrlRef.current = null;
    URL.revokeObjectURL(url);
  }

  async function synthesizeSpeechSafely(text: string, signal: AbortSignal) {
    try {
      return await synthesizeSpeech(text, signal);
    } catch (err) {
      if (isAbortError(err) || signal.aborted) return null;
      throw err;
    }
  }

  function stopSpeaking(resumeAfterStop = true) {
    stopBargeInMonitor();
    abortSpeechRequest();
    speechAbortRef.current = null;
    speechQueueRef.current = [];
    speechBufferRef.current = '';
    speechQueueRunningRef.current = false;
    audioRef.current?.pause();
    audioRef.current = null;
    if (audioUrlRef.current) {
      URL.revokeObjectURL(audioUrlRef.current);
      audioUrlRef.current = null;
    }
    setIsSpeaking(false);
    isSpeakingRef.current = false;
    if (resumeAfterStop) maybeResumeListening();
  }

  function abortSpeechRequest() {
    const controller = speechAbortRef.current;
    if (!controller || controller.signal.aborted) return;
    controller.abort(speechAbortReason);
  }

  return (
    <main className="shell">
      <aside className="sidebar">
        <div className="brand">
          <div className="brandMark">
            <GraduationCap size={24} />
          </div>
          <div>
            <h1>AI Trainer</h1>
            <p>{readyDocuments} ready documents</p>
          </div>
        </div>

        <div className={`connection ${backendStatus}`}>
          <Link2 size={15} />
          <span>{backendStatus === 'checking' ? 'Checking backend' : backendStatus === 'online' ? 'Backend connected' : 'Backend offline'}</span>
        </div>

        <div className="uploadPanel">
          <input
            ref={fileInputRef}
            className="fileInput"
            type="file"
            accept=".pdf,.docx,.txt,application/pdf,application/vnd.openxmlformats-officedocument.wordprocessingml.document,text/plain"
            onChange={(event) => {
              const file = event.target.files?.[0];
              if (file) void handleFile(file, nextFileMode);
            }}
          />
          <button
            className="primaryButton"
            onClick={() => {
              setNextFileMode('upload');
              fileInputRef.current?.click();
            }}
            disabled={isUploading}
          >
            {isUploading ? <Loader2 className="spin" size={18} /> : <Upload size={18} />}
            Add document
          </button>
          <button
            className="secondaryButton"
            onClick={() => {
              setNextFileMode('reindex');
              fileInputRef.current?.click();
            }}
            disabled={isUploading}
          >
            <RefreshCw size={17} />
            Re-index
          </button>
        </div>

        <section className="documentList" aria-label="Documents">
          {documents.map((document) => (
            <article className="documentRow" key={document.id}>
              <FileText size={18} />
              <div className="documentMeta">
                <strong title={document.originalName}>{document.originalName}</strong>
                <span>
                  {document.status} / {document.chunk_count} chunks
                </span>
              </div>
              <button className="iconButton" title="Delete document" onClick={() => void handleDeleteDocument(document.id)}>
                <Trash2 size={16} />
              </button>
            </article>
          ))}
        </section>
      </aside>

      <section className="trainer">
        <header className="trainerHeader">
          <div>
            <h2>Knowledge Session</h2>
            <p>{conversationId ? `Session ${conversationId.slice(0, 8)}` : 'New session'}</p>
          </div>
          <div className="headerActions">
            <button className="iconTextButton" onClick={() => void reloadConversation()} disabled={!conversationId}>
              <RefreshCw size={16} />
              Reload
            </button>
            <button className="iconTextButton" onClick={() => void clearConversation()} disabled={!conversationId && !messages.length}>
              <X size={16} />
              Clear
            </button>
            <button className="iconTextButton" onClick={stopStreaming} disabled={!isStreaming}>
              <X size={16} />
              Stop
            </button>
            <button
              className="iconTextButton"
              onClick={() => setAutoSpeak((enabled) => !enabled)}
            >
              {autoSpeak ? <Volume2 size={16} /> : <VolumeX size={16} />}
              {autoSpeak ? 'Voice on' : 'Voice off'}
            </button>
          </div>
        </header>

        {error ? <div className="errorBanner">{error}</div> : null}

        <div className="messages" ref={scrollRef}>
          {messages.length === 0 ? (
            <div className="emptyState">
              <MessageSquare size={32} />
              <h3>Ask from your knowledge base</h3>
            </div>
          ) : (
            messages.map((message) => (
              <article className={`message ${message.role}`} key={message.id}>
                <div className="bubble">
                  {message.pending ? <Loader2 className="spin" size={18} /> : null}
                  <p>{message.content || 'Thinking...'}</p>
                </div>
                {message.sources.length ? (
                  <div className="sources">
                    {message.sources.map((source) => (
                      <span key={source.chunkId}>{source.documentName}</span>
                    ))}
                  </div>
                ) : null}
                {message.role === 'assistant' && message.content ? (
                  <button className="speakButton" onClick={() => void speakText(message.content)}>
                    <Volume2 size={15} />
                    Play
                  </button>
                ) : null}
              </article>
            ))
          )}
        </div>

        <form className="composer" onSubmit={(event) => void handleSubmit(event)}>
          <div className="voiceControls">
            <button
              type="button"
              className={`voiceButton ${isRecording ? 'recording' : ''}`}
              onClick={handleVoiceButtonClick}
            >
              {isRecording ? <Square size={17} /> : <Mic size={17} />}
              {isSpeaking || isStreaming ? 'Interrupt' : isRecording ? 'End voice chat' : 'Start voice chat'}
            </button>
            <span className="voiceHint">{isRecording ? 'Listening for your pause' : 'Auto sends after you pause'}</span>
          </div>
          <textarea
            value={question}
            onChange={(event) => setQuestion(event.target.value)}
            placeholder="Ask a question..."
            rows={2}
          />
          <button className="sendButton" disabled={isStreaming || !question.trim()} title="Send">
            {isStreaming ? <Loader2 className="spin" size={19} /> : <Send size={19} />}
          </button>
        </form>
      </section>
    </main>
  );
}

function getSupportedAudioMimeType() {
  const types = ['audio/webm;codecs=opus', 'audio/webm', 'audio/mp4'];
  return types.find((type) => MediaRecorder.isTypeSupported(type));
}

function isUsableVoiceTranscript(text: string) {
  const normalized = text.trim().toLowerCase().replace(/\s+/g, ' ');
  const withoutPunctuation = normalized.replace(/[.!?,;:"'()]/g, '');
  if (/[\u0900-\u097F]/.test(text)) return false;
  if (/https?:\/\/|www\.|\.com|\.net|\.org/i.test(text)) return false;
  const latinChars = text.match(/[a-z]/gi)?.length ?? 0;
  const letterChars = text.match(/\p{L}/gu)?.length ?? 0;
  if (letterChars > 0 && latinChars / letterChars < 0.7) return false;
  if (withoutPunctuation.length < minimumVoiceQuestionChars) return false;
  if (ignoredVoiceTranscripts.has(normalized) || ignoredVoiceTranscripts.has(withoutPunctuation)) return false;
  if (/^(thanks|thank you)( for watching)?!?$/.test(normalized)) return false;
  if (/\b(learn english|subscribe|watching|engvid|free english)\b/.test(normalized)) return false;
  if (!looksLikeUserUtterance(normalized)) return false;
  return true;
}

function looksLikeUserUtterance(text: string) {
  if (/[?]/.test(text)) return true;
  return /\b(what|why|how|when|where|who|which|can|could|should|would|is|are|do|does|did|explain|tell|show|teach|give|help|continue|stop|repeat|summarize|clarify)\b/.test(
    text
  );
}

function isAbortError(error: unknown) {
  return (
    error === speechAbortReason ||
    (error instanceof DOMException && error.name === 'AbortError') ||
    (error instanceof Error && error.name === 'AbortError')
  );
}

function mapConversationMessages(messages: Awaited<ReturnType<typeof getConversation>>): UiMessage[] {
  return messages
    .filter((message) => message.role !== 'system')
    .map((message) => ({
      id: message.id,
      role: message.role as 'user' | 'assistant',
      content: message.content,
      sources: message.sources ?? []
    }));
}

