import cors from 'cors';
import express from 'express';
import helmet from 'helmet';
import { documentsRouter } from './routes/documents.js';
import { chatRouter } from './routes/chat.js';
import { conversationsRouter } from './routes/conversations.js';
import { voiceRouter } from './routes/voice.js';
import { errorHandler, requestUser } from './middleware.js';

export function createApp() {
  const app = express();
  app.use(helmet());
  app.use(cors());
  app.use(express.json({ limit: '1mb' }));
  app.use(requestUser);

  app.get('/health', (_req, res) => res.json({ status: 'ok' }));
  app.use('/documents', documentsRouter);
  app.use('/chat', chatRouter);
  app.use('/conversations', conversationsRouter);
  app.use('/voice', voiceRouter);
  app.use(errorHandler);
  return app;
}
