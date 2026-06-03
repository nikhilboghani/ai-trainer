import 'dotenv/config';
import { z } from 'zod';

const envSchema = z.object({
  NODE_ENV: z.enum(['development', 'test', 'production']).default('development'),
  PORT: z.coerce.number().int().positive().default(3000),
  DATABASE_URL: z.string().url(),
  OPENAI_API_KEY: z.string().min(1),
  OPENAI_RESPONSE_MODEL: z.string().default('gpt-4.1-mini'),
  OPENAI_EMBEDDING_MODEL: z.string().default('text-embedding-3-small'),
  OPENAI_TRANSCRIPTION_MODEL: z.string().default('whisper-1'),
  OPENAI_TRANSCRIPTION_LANGUAGE: z.string().default('en'),
  OPENAI_TTS_MODEL: z.string().default('gpt-4o-mini-tts'),
  OPENAI_TTS_VOICE: z.string().default('alloy'),
  EMBEDDING_DIMENSIONS: z.coerce.number().int().positive().default(1536),
  DEFAULT_USER_ID: z.string().uuid().default('00000000-0000-0000-0000-000000000001'),
  UPLOAD_DIR: z.string().default('uploads'),
  MAX_UPLOAD_MB: z.coerce.number().positive().default(25),
  MAX_AUDIO_MB: z.coerce.number().positive().default(20),
  CHUNK_SIZE: z.coerce.number().int().positive().default(1200),
  CHUNK_OVERLAP: z.coerce.number().int().nonnegative().default(200),
  TOP_K: z.coerce.number().int().positive().default(6),
  MIN_SIMILARITY: z.coerce.number().min(0).max(1).default(0.25),
  SUMMARY_AFTER_MESSAGES: z.coerce.number().int().positive().default(12)
});

export const env = envSchema.parse(process.env);
