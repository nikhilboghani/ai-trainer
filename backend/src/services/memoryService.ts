import { env } from '../config/env.js';
import { openai } from '../infrastructure/openaiClient.js';
import { ConversationRepository } from '../repositories/conversationRepository.js';

export class MemoryService {
  constructor(private readonly conversations: ConversationRepository) {}

  async getContext(conversationId: string) {
    const [summary, recentMessages] = await Promise.all([
      this.conversations.latestSummary(conversationId),
      this.conversations.recentMessages(conversationId, 10)
    ]);
    return { summary: summary?.summary as string | undefined, recentMessages };
  }

  async maybeSummarize(conversationId: string) {
    const count = await this.conversations.messageCount(conversationId);
    if (count < env.SUMMARY_AFTER_MESSAGES || count % env.SUMMARY_AFTER_MESSAGES !== 0) return;
    const messages = await this.conversations.recentMessages(conversationId, env.SUMMARY_AFTER_MESSAGES);
    const transcript = messages.map((message: { role: string; content: string }) => `${message.role}: ${message.content}`).join('\n');
    const response = await openai.responses.create({
      model: env.OPENAI_RESPONSE_MODEL,
      instructions:
        'Summarize this training conversation for future context. Preserve user goals, constraints, terms already explained, and unresolved questions. Be concise.',
      input: transcript
    });
    await this.conversations.addSummary(conversationId, response.output_text, count);
  }
}
