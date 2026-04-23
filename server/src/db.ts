import { PrismaClient } from '@prisma/client';
import { env } from './config/env.js';
import { logger } from './logger.js';

declare global {
  // eslint-disable-next-line no-var
  var __prisma: PrismaClient | undefined;
}

export const prisma =
  global.__prisma ??
  new PrismaClient({
    log: ['error', 'warn'],
  });

if (!env.isProd) global.__prisma = prisma;

prisma.$on?.('error' as never, (e: unknown) => {
  logger.error({ err: e }, 'prisma error');
});
