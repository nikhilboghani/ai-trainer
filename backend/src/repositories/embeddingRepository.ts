import { PrismaDb } from '../db/prisma.js';
import { RetrievedChunk } from '../domain/types.js';

function toVectorSql(values: number[]): string {
  return `[${values.join(',')}]`;
}

export class EmbeddingRepository {
  constructor(private readonly db: PrismaDb) {}

  async create(chunkId: string, model: string, embedding: number[]) {
    const vector = toVectorSql(embedding);
    await this.db.$executeRaw`
      INSERT INTO embeddings (chunk_id, model, embedding)
      VALUES (${chunkId}::uuid, ${model}, ${vector}::vector)
      ON CONFLICT (chunk_id)
      DO UPDATE SET model = EXCLUDED.model, embedding = EXCLUDED.embedding
    `;
  }

  async search(userId: string, embedding: number[], topK: number, minSimilarity: number): Promise<RetrievedChunk[]> {
    const vector = toVectorSql(embedding);
    const rows: Array<RetrievedChunk & { similarity: string | number }> = await this.db.$queryRaw`
      SELECT
        c.id AS "chunkId",
        c.chunk_index AS "chunkIndex",
        c.content,
        d.id AS "documentId",
        d.original_name AS "documentName",
        1 - (e.embedding <=> ${vector}::vector) AS similarity
      FROM embeddings e
      JOIN document_chunks c ON c.id = e.chunk_id
      JOIN documents d ON d.id = c.document_id
      WHERE d.user_id = ${userId}::uuid
        AND d.status = 'ready'
        AND 1 - (e.embedding <=> ${vector}::vector) >= ${minSimilarity}
      ORDER BY e.embedding <=> ${vector}::vector
      LIMIT ${topK}
    `;
    return rows.map((row: RetrievedChunk & { similarity: string | number }) => ({
      ...row,
      similarity: Number(row.similarity)
    }));
  }
}
