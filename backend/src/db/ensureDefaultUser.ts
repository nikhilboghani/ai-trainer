import { env } from '../config/env.js';
import { prisma } from './prisma.js';

export async function ensureDefaultUser() {
  await prisma.user.upsert({
    where: { id: env.DEFAULT_USER_ID },
    update: {},
    create: {
      id: env.DEFAULT_USER_ID,
      email: 'default@local',
      name: 'Default User'
    }
  });
}
