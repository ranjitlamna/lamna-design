// Set required env vars before any module imports config/env.
process.env.NODE_ENV = 'test';
process.env.DATABASE_URL = process.env.DATABASE_URL ?? 'file:./test.db';
process.env.JWT_SECRET = process.env.JWT_SECRET ?? 'test-secret-please-change-test-only-32b';
process.env.CORS_ORIGINS = process.env.CORS_ORIGINS ?? 'http://localhost:5173';
process.env.LOG_LEVEL = 'silent';
process.env.LAMNAPLUS_WEBHOOK_SECRET =
  process.env.LAMNAPLUS_WEBHOOK_SECRET ?? 'test-webhook-secret-factory';
