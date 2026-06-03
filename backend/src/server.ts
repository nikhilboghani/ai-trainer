import { env } from './config/env.js';
import { ensureDefaultUser } from './db/ensureDefaultUser.js';
import { prisma } from './db/prisma.js';
import { createApp } from './http/app.js';

const app = createApp();
await ensureDefaultUser();

const server = app.listen(env.PORT, () => {
  console.log(`AI Trainer API listening on http://localhost:${env.PORT}`);
});

async function shutdown(signal: string) {
  console.log(`${signal} received, shutting down`);
  server.close(async () => {
    await prisma.$disconnect();
    process.exit(0);
  });
}

process.on('SIGINT', () => void shutdown('SIGINT'));
process.on('SIGTERM', () => void shutdown('SIGTERM'));
