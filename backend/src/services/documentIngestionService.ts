import { env } from '../config/env.js';
import { chunkText, estimateTokens } from '../utils/chunker.js';
import { sha256 } from '../utils/hash.js';
import { ChunkRepository } from '../repositories/chunkRepository.js';
import { DocumentRepository } from '../repositories/documentRepository.js';
import { EmbeddingRepository } from '../repositories/embeddingRepository.js';
import { DocumentTextExtractor } from './documentTextExtractor.js';
import { EmbeddingService } from './embeddingService.js';

export class DocumentIngestionService {
  constructor(
    private readonly documents: DocumentRepository,
    private readonly chunks: ChunkRepository,
    private readonly embeddings: EmbeddingService,
    private readonly embeddingRepository: EmbeddingRepository,
    private readonly extractor: DocumentTextExtractor
  ) {}

  async ingest(userId: string, file: Express.Multer.File) {
    const contentHash = sha256(file.buffer);
    const existing = await this.documents.findByHash(userId, contentHash);
    if (existing) {
      return { document: existing, duplicate: true };
    }

    const document = await this.documents.create({
      userId,
      filename: file.originalname,
      originalName: file.originalname,
      mimeType: file.mimetype,
      sizeBytes: file.size,
      contentHash
    });

    const chunkCount = await this.indexDocument(document.id, file);
    return { document: { ...document, status: 'ready', chunk_count: chunkCount }, duplicate: false };
  }

  async reindex(userId: string, file: Express.Multer.File) {
    const contentHash = sha256(file.buffer);
    const existing = await this.documents.findByHash(userId, contentHash);
    if (!existing) return this.ingest(userId, file);

    await this.documents.updateStatus(existing.id, 'processing');
    const chunkCount = await this.indexDocument(existing.id, file);
    return { document: { ...existing, status: 'ready', chunk_count: chunkCount }, duplicate: false, reindexed: true };
  }

  private async indexDocument(documentId: string, file: Express.Multer.File) {
    try {
      const text = await this.extractor.extract(file);
      const textChunks = chunkText(text, { chunkSize: env.CHUNK_SIZE, overlap: env.CHUNK_OVERLAP });
      const chunkRows = await this.chunks.replaceChunks(
        documentId,
        textChunks.map((content) => ({ content, tokenEstimate: estimateTokens(content) }))
      );

      for (const chunk of chunkRows) {
        const embedding = await this.embeddings.embed(chunk.content);
        await this.embeddingRepository.create(chunk.id, env.OPENAI_EMBEDDING_MODEL, embedding);
      }

      await this.documents.updateStatus(documentId, 'ready');
      return chunkRows.length;
    } catch (error) {
      await this.documents.updateStatus(documentId, 'failed', error instanceof Error ? error.message : 'Unknown ingestion error');
      throw error;
    }
  }
}
