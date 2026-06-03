import { DocumentChunk } from '@prisma/client';
import { PrismaDb } from '../db/prisma.js';

export class ChunkRepository {
  constructor(private readonly db: PrismaDb) {}

  async replaceChunks(documentId: string, chunks: Array<{ content: string; tokenEstimate: number; metadata?: Record<string, unknown> }>) {
    const operations = [
      this.db.documentChunk.deleteMany({ where: { documentId } }),
      ...chunks.map((chunk, i) =>
        this.db.documentChunk.create({
          data: {
            documentId,
            chunkIndex: i,
            content: chunk.content,
            tokenEstimate: chunk.tokenEstimate,
            metadata: (chunk.metadata ?? {}) as never
          }
        })
      )
    ];
    const [, ...rows] = await this.db.$transaction(operations);
    return rows as DocumentChunk[];
  }
}
