import type { ConnectionOptions } from 'bullmq';
import { Redis, type RedisOptions } from 'ioredis';

/** ioredis is a runtime dependency. Optional settings use the two-argument constructor. */
export function openRedis(url: string, options?: RedisOptions): Redis {
  return options ? new Redis(url, options) : new Redis(url);
}

/**
 * BullMQ ships its own ioredis. Pass parsed options so Queue/Worker construct
 * that copy. A client from the app's ioredis is a different class and fails tsc.
 */
export function bullMqConnection(url: string): ConnectionOptions {
  const parsed = new URL(url);
  const dbRaw = parsed.pathname.replace(/^\//, '');
  const db = dbRaw === '' ? undefined : Number(dbRaw);
  return {
    host: parsed.hostname,
    port: parsed.port ? Number(parsed.port) : 6379,
    username: parsed.username ? decodeURIComponent(parsed.username) : undefined,
    password: parsed.password ? decodeURIComponent(parsed.password) : undefined,
    db: db !== undefined && Number.isFinite(db) ? db : undefined,
    maxRetriesPerRequest: null,
    ...(parsed.protocol === 'rediss:' ? { tls: {} } : {}),
  };
}
