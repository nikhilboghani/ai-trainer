import express from 'express';
import multer from 'multer';
import { z } from 'zod';
import { env } from '../../config/env.js';
import { container } from '../../container.js';

const upload = multer({
  storage: multer.memoryStorage(),
  limits: { fileSize: env.MAX_UPLOAD_MB * 1024 * 1024 }
});

export const documentsRouter = express.Router();

documentsRouter.post('/upload', upload.single('file'), async (req, res, next) => {
  try {
    if (!req.file) throw new Error('Missing file field');
    const result = await container.documentIngestionService.ingest(req.userId, req.file);
    res.status(result.duplicate ? 200 : 201).json(result);
  } catch (error) {
    next(error);
  }
});

documentsRouter.get('/', async (req, res, next) => {
  try {
    res.json({ documents: await container.documentRepository.list(req.userId) });
  } catch (error) {
    next(error);
  }
});

documentsRouter.delete('/:id', async (req, res, next) => {
  try {
    const id = z.string().uuid().parse(req.params.id);
    const deleted = await container.documentRepository.delete(id, req.userId);
    res.status(deleted ? 204 : 404).send(deleted ? undefined : { error: 'Document not found' });
  } catch (error) {
    next(error);
  }
});

documentsRouter.post('/reindex', upload.single('file'), async (req, res, next) => {
  try {
    if (!req.file) throw new Error('Missing file field');
    const result = await container.documentIngestionService.reindex(req.userId, req.file);
    res.json(result);
  } catch (error) {
    next(error);
  }
});
