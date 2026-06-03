import { env } from '../config/env.js';
import { openai } from '../infrastructure/openaiClient.js';

export class EmbeddingService {
  async embed(text: string): Promise<number[]> {
    const result = await openai.embeddings.create({
      model: env.OPENAI_EMBEDDING_MODEL,
      input: text,
      dimensions: env.EMBEDDING_DIMENSIONS
    });
    return result.data[0]?.embedding ?? [];
  }
}
