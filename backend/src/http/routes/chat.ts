import express from 'express';
import { z } from 'zod';
import { container } from '../../container.js';
import { initSse, sendSse } from '../sse.js';

export const chatRouter = express.Router();

const chatSchema = z.object({
  conversationId: z.string().uuid().optional(),
  question: z.string().min(1).max(8000)
});

chatRouter.post('/', async (req, res, next) => {
  try {
    const body = chatSchema.parse(req.body);
    initSse(res);
    for await (const chunk of container.chatService.streamAnswer(req.userId, body.question, body.conversationId)) {
      sendSse(res, chunk.event, chunk.data);
    }
    res.end();
  } catch (error) {
    if (!res.headersSent) return next(error);
    sendSse(res, 'error', { error: error instanceof Error ? error.message : 'Chat failed' });
    res.end();
  }
});
