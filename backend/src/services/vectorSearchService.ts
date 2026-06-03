import { env } from '../config/env.js';
import { EmbeddingRepository } from '../repositories/embeddingRepository.js';
import { EmbeddingService } from './embeddingService.js';

export class VectorSearchService {
  constructor(
    private readonly embeddings: EmbeddingService,
    private readonly embeddingRepository: EmbeddingRepository
  ) {}

  async search(userId: string, query: string) {
    const queryEmbedding = await this.embeddings.embed(query);
    return this.embeddingRepository.search(userId, queryEmbedding, env.TOP_K, env.MIN_SIMILARITY);
  }
}
