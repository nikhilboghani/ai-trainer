import { NextFunction, Request, Response } from 'express';
import { env } from '../config/env.js';

export function requestUser(req: Request, _res: Response, next: NextFunction) {
  req.userId = (req.header('x-user-id') || env.DEFAULT_USER_ID) as string;
  next();
}

export function errorHandler(error: unknown, _req: Request, res: Response, _next: NextFunction) {
  const message = error instanceof Error ? error.message : 'Internal server error';
  res.status(message.includes('not found') ? 404 : 500).json({ error: message });
}
