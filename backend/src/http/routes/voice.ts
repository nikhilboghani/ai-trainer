import express from 'express';
import multer from 'multer';
import { z } from 'zod';
import { env } from '../../config/env.js';
import { container } from '../../container.js';

const upload = multer({
  storage: multer.memoryStorage(),
  limits: { fileSize: env.MAX_AUDIO_MB * 1024 * 1024 }
});

const speechSchema = z.object({
  text: z.string().min(1).max(8000)
});

export const voiceRouter = express.Router();

voiceRouter.post('/transcribe', upload.single('audio'), async (req, res, next) => {
  try {
    if (!req.file) throw new Error('Missing audio field');
    const text = await container.voiceService.transcribe(req.file);
    res.json({ text });
  } catch (error) {
    next(error);
  }
});

voiceRouter.post('/speech', async (req, res, next) => {
  try {
    const { text } = speechSchema.parse(req.body);
    const audio = await container.voiceService.speech(text);
    res.setHeader('Content-Type', 'audio/mpeg');
    res.setHeader('Content-Length', audio.byteLength);
    res.send(audio);
  } catch (error) {
    next(error);
  }
});
