import express from 'express';
import { z } from 'zod';
import { container } from '../../container.js';

export const conversationsRouter = express.Router();

conversationsRouter.get('/:id', async (req, res, next) => {
  try {
    const id = z.string().uuid().parse(req.params.id);
    const conversation = await container.conversationRepository.get(id, req.userId);
    if (!conversation) return res.status(404).json({ error: 'Conversation not found' });
    res.json({ conversation });
  } catch (error) {
    next(error);
  }
});

conversationsRouter.delete('/:id', async (req, res, next) => {
  try {
    const id = z.string().uuid().parse(req.params.id);
    const deleted = await container.conversationRepository.delete(id, req.userId);
    res.status(deleted ? 204 : 404).send(deleted ? undefined : { error: 'Conversation not found' });
  } catch (error) {
    next(error);
  }
});
