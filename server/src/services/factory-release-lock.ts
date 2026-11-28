import { PrismaClient } from '@prisma/client';
import { env } from '../config/env.js';

// Handoffs use the main Prisma pool while calling Plus. Waiting release requests
// use a separate, bounded pool so they cannot exhaust ordinary API connections.
const lockUrl = new URL(env.DATABASE_URL);
lockUrl.searchParams.set('connection_limit', '4');
const locks = new PrismaClient({ datasourceUrl: lockUrl.toString() });

export function withFactoryReleaseLock<T>(key: string, run: () => Promise<T>): Promise<T> {
  return locks.$transaction(async tx => {
    await tx.$executeRaw`SELECT pg_advisory_xact_lock(112208, hashtext(${key}))`;
    return run();
  }, { maxWait: 120_000, timeout: 900_000 });
}
