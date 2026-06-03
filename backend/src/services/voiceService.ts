import { toFile } from 'openai';
import { env } from '../config/env.js';
import { openai } from '../infrastructure/openaiClient.js';

export class VoiceService {
  async transcribe(file: Express.Multer.File) {
    const audioFile = await toFile(file.buffer, file.originalname || 'voice.webm', {
      type: file.mimetype || 'audio/webm'
    });

    const transcription = await openai.audio.transcriptions.create({
      file: audioFile,
      model: env.OPENAI_TRANSCRIPTION_MODEL,
      language: env.OPENAI_TRANSCRIPTION_LANGUAGE,
      prompt:
        'Transcribe only clear spoken English from the user in an AI trainer conversation. Ignore background audio, ads, music, captions, and silence. If there is no clear user speech, return an empty transcription. Keep technical terms in English.'
    });

    return transcription.text.trim();
  }

  async speech(text: string) {
    const response = await openai.audio.speech.create({
      model: env.OPENAI_TTS_MODEL,
      voice: env.OPENAI_TTS_VOICE,
      input: text,
      response_format: 'mp3'
    });

    return Buffer.from(await response.arrayBuffer());
  }
}
