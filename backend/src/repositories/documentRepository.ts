import { PrismaDb } from '../db/prisma.js';
import { DocumentStatus } from '../domain/types.js';

type PrismaDocument = Awaited<ReturnType<PrismaDb['document']['create']>>;

function serializeDocument(document: PrismaDocument) {
  return {
    ...document,
    sizeBytes: Number(document.sizeBytes)
  };
}

export class DocumentRepository {
  constructor(private readonly db: PrismaDb) {}

  async create(input: {
    userId: string;
    filename: string;
    originalName: string;
    mimeType: string;
    sizeBytes: number;
    contentHash: string;
    metadata?: Record<string, unknown>;
  }) {
    const document = await this.db.document.create({
      data: {
        userId: input.userId,
        filename: input.filename,
        originalName: input.originalName,
        mimeType: input.mimeType,
        sizeBytes: BigInt(input.sizeBytes),
        contentHash: input.contentHash,
        status: 'processing',
        metadata: (input.metadata ?? {}) as never
      }
    });
    return serializeDocument(document);
  }

  async findByHash(userId: string, contentHash: string) {
    const document = await this.db.document.findUnique({
      where: { userId_contentHash: { userId, contentHash } }
    });
    return document ? serializeDocument(document) : null;
  }

  async list(userId: string) {
    const documents = await this.db.document.findMany({
      where: { userId },
      include: { _count: { select: { chunks: true } } },
      orderBy: { createdAt: 'desc' }
    });
    return documents.map((document) => {
      const { _count, ...rest } = document;
      return {
        ...rest,
        sizeBytes: Number(rest.sizeBytes),
        chunk_count: _count.chunks
      };
    });
  }

  async get(id: string) {
    const document = await this.db.document.findUnique({ where: { id } });
    return document ? serializeDocument(document) : null;
  }

  async updateStatus(id: string, status: DocumentStatus, error?: string) {
    await this.db.document.update({
      where: { id },
      data: { status, error: error ?? null }
    });
  }

  async delete(id: string, userId: string) {
    const result = await this.db.document.deleteMany({ where: { id, userId } });
    return result.count > 0;
  }
}
