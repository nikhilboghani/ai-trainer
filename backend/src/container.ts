import { prisma } from './db/prisma.js';
import { ChunkRepository } from './repositories/chunkRepository.js';
import { ConversationRepository } from './repositories/conversationRepository.js';
import { DocumentRepository } from './repositories/documentRepository.js';
import { EmbeddingRepository } from './repositories/embeddingRepository.js';
import { ChatService } from './services/chatService.js';
import { DocumentIngestionService } from './services/documentIngestionService.js';
import { DocumentTextExtractor } from './services/documentTextExtractor.js';
import { EmbeddingService } from './services/embeddingService.js';
import { MemoryService } from './services/memoryService.js';
import { VectorSearchService } from './services/vectorSearchService.js';
import { VoiceService } from './services/voiceService.js';

const documentRepository = new DocumentRepository(prisma);
const chunkRepository = new ChunkRepository(prisma);
const embeddingRepository = new EmbeddingRepository(prisma);
const conversationRepository = new ConversationRepository(prisma);
const embeddingService = new EmbeddingService();
const documentTextExtractor = new DocumentTextExtractor();
const vectorSearchService = new VectorSearchService(embeddingService, embeddingRepository);
const memoryService = new MemoryService(conversationRepository);

export const container = {
  documentRepository,
  conversationRepository,
  documentIngestionService: new DocumentIngestionService(
    documentRepository,
    chunkRepository,
    embeddingService,
    embeddingRepository,
    documentTextExtractor
  ),
  chatService: new ChatService(conversationRepository, memoryService, vectorSearchService),
  voiceService: new VoiceService()
};
