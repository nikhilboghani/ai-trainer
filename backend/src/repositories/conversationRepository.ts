import { PrismaDb } from '../db/prisma.js';
import { MessageRole, SourceCitation } from '../domain/types.js';

export class ConversationRepository {
  constructor(private readonly db: PrismaDb) {}

  async create(userId: string, title?: string) {
    return this.db.conversation.create({
      data: { userId, title: title ?? null }
    });
  }

  async get(id: string, userId: string) {
    return this.db.conversation.findFirst({
      where: { id, userId },
      include: {
        messages: { orderBy: { createdAt: 'asc' } },
        summaries: { orderBy: { createdAt: 'desc' } }
      }
    });
  }

  async addMessage(conversationId: string, role: MessageRole, content: string, sources: SourceCitation[] = []) {
    const [message] = await this.db.$transaction([
      this.db.message.create({
        data: {
          conversationId,
          role,
          content,
          sources: sources as never
        }
      }),
      this.db.conversation.update({
        where: { id: conversationId },
        data: { updatedAt: new Date() }
      })
    ]);
    return message;
  }

  async recentMessages(conversationId: string, limit: number) {
    const messages = await this.db.message.findMany({
      where: { conversationId },
      select: { role: true, content: true },
      orderBy: { createdAt: 'desc' },
      take: limit
    });
    return messages.reverse();
  }

  async latestSummary(conversationId: string) {
    return this.db.conversationSummary.findFirst({
      where: { conversationId },
      orderBy: { createdAt: 'desc' }
    });
  }

  async messageCount(conversationId: string) {
    return this.db.message.count({ where: { conversationId } });
  }

  async addSummary(conversationId: string, summary: string, coveredMessageCount: number) {
    await this.db.conversationSummary.create({
      data: { conversationId, summary, coveredMessageCount }
    });
  }

  async delete(id: string, userId: string) {
    const result = await this.db.conversation.deleteMany({ where: { id, userId } });
    return result.count > 0;
  }
}
