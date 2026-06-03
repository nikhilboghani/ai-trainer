import { env } from '../config/env.js';
import { RetrievedChunk, SourceCitation } from '../domain/types.js';
import { openai } from '../infrastructure/openaiClient.js';
import { ConversationRepository } from '../repositories/conversationRepository.js';
import { MemoryService } from './memoryService.js';
import { VectorSearchService } from './vectorSearchService.js';

const trainerPrompt = `You are a professional AI trainer for a private knowledge base.
Teach clearly with practical, step-by-step explanations and useful examples.
Answer only from the retrieved knowledge base context and conversation memory.
Do not invent facts. If the retrieved context does not contain the answer, say that the knowledge base does not include that information.
Cite document sources when available using [source: document name]. Keep answers concise but complete.`;

export class ChatService {
  constructor(
    private readonly conversations: ConversationRepository,
    private readonly memory: MemoryService,
    private readonly search: VectorSearchService
  ) {}

  async *streamAnswer(userId: string, question: string, conversationId?: string): AsyncGenerator<{ event: string; data: unknown }> {
    const conversation = conversationId
      ? await this.conversations.get(conversationId, userId)
      : await this.conversations.create(userId, question.slice(0, 80));
    if (!conversation) throw new Error('Conversation not found');

    const activeConversationId = conversation.id as string;
    await this.conversations.addMessage(activeConversationId, 'user', question);
    yield { event: 'conversation', data: { conversationId: activeConversationId } };

    const [memoryContext, chunks] = await Promise.all([
      this.memory.getContext(activeConversationId),
      this.search.search(userId, question)
    ]);

    const sources = this.toSources(chunks);
    yield { event: 'sources', data: sources };

    const input = this.buildInput(question, memoryContext, chunks);
    const stream = await openai.responses.create({
      model: env.OPENAI_RESPONSE_MODEL,
      instructions: trainerPrompt,
      input,
      stream: true
    });
    let answer = '';

    for await (const event of stream) {
      if (event.type === 'response.output_text.delta') {
        answer += event.delta;
        yield { event: 'delta', data: event.delta };
      }
    }

    await this.conversations.addMessage(activeConversationId, 'assistant', answer, sources);
    await this.memory.maybeSummarize(activeConversationId);
    yield { event: 'done', data: { conversationId: activeConversationId } };
  }

  private buildInput(
    question: string,
    memoryContext: { summary?: string; recentMessages: Array<{ role: string; content: string }> },
    chunks: RetrievedChunk[]
  ) {
    const context = chunks.length
      ? chunks.map((chunk, index) => `Context ${index + 1} [source: ${chunk.documentName}, chunk ${chunk.chunkIndex}]\n${chunk.content}`).join('\n\n')
      : 'No relevant knowledge base context was retrieved.';

    const history = memoryContext.recentMessages
      .map((message) => `${message.role}: ${message.content}`)
      .join('\n');

    return `Conversation summary:
${memoryContext.summary ?? 'None'}

Recent conversation:
${history || 'None'}

Retrieved knowledge base context:
${context}

User question:
${question}`;
  }

  private toSources(chunks: RetrievedChunk[]): SourceCitation[] {
    return chunks.map(({ documentId, documentName, chunkId, chunkIndex, similarity }) => ({
      documentId,
      documentName,
      chunkId,
      chunkIndex,
      similarity
    }));
  }
}
