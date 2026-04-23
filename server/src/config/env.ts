import 'dotenv/config';
import { z } from 'zod';

const EnvSchema = z.object({
  NODE_ENV: z.enum(['development', 'test', 'production']).default('development'),
  PORT: z.coerce.number().int().min(1).max(65_535).default(3000),
  LOG_LEVEL: z.enum(['fatal', 'error', 'warn', 'info', 'debug', 'trace', 'silent']).default('info'),

  JWT_SECRET: z.string().min(16, 'JWT_SECRET must be at least 16 chars'),
  JWT_ALGORITHM: z.enum(['HS256', 'HS384', 'HS512']).default('HS256'),

  DATABASE_URL: z.string().min(1),

  CORS_ORIGINS: z.string().default('http://localhost:5173'),

  RATE_LIMIT_MAX: z.coerce.number().int().min(1).max(10_000).default(120),
  /** Stricter ceiling for anonymous share-token routes (`/api/v1/share/designs/*`). */
  RATE_LIMIT_SHARE_MAX: z.coerce.number().int().min(1).max(2000).default(45),
  /** When set, `GET /metrics` requires `Authorization: Bearer <token>`. */
  METRICS_TOKEN: z.string().optional().or(z.literal('')),
  BODY_LIMIT: z.string().default('5mb'),

  UPLOAD_DIR: z.string().default('./uploads'),
  MAX_UPLOAD_MB: z.coerce.number().int().min(1).max(500).default(20),

  REDIS_URL: z.string().optional().or(z.literal('')),

  // Optional: absolute path to a Blender executable. When set, the render
  // worker will spawn `blender --background --python …` to produce real
  // PNG/HDRI renders into UPLOAD_DIR. When empty we fall back to a
  // placeholder image so dev environments still work end-to-end.
  BLENDER_PATH: z.string().optional().or(z.literal('')),
  BLENDER_TIMEOUT_MS: z.coerce.number().int().min(10_000).max(1_800_000).default(300_000),
  // Optional: directory containing .hdr / .exr environment maps. The render
  // worker passes the file name through to Blender via HDRI_DIR so scenes can
  // reference them by short name (e.g. "studio_small_03_4k.exr").
  HDRI_DIR: z.string().optional().or(z.literal('')),
  // Default HDRI used when a render request doesn't specify one.
  DEFAULT_HDRI: z.string().optional().or(z.literal('')),

  // LamnaPlus is the source of truth for users, orgs, and projects. The
  // Lamna Design server makes a server-to-server call to its `/auth/profile`
  // endpoint to resolve the caller's true `organizationId`, so designs are
  // tenant-scoped to the same org as their LamnaPlus account.
  LAMNAPLUS_API_URL: z.string().url().default('http://localhost:5000/api'),
  LAMNAPLUS_PROFILE_TTL_MS: z.coerce.number().int().min(1_000).max(3_600_000).default(300_000),

  /** Design edit-lock: non-admin take-over allowed only after this many minutes of lock holder inactivity (Phase A). */
  DESIGN_LOCK_STALE_MINUTES: z.coerce.number().int().min(1).max(24 * 60).default(5),

  /**
   * Comma-separated CNC bundle formats allowed for `POST /cnc/bundle`.
   * Use `*` for all. Empty string: disabled in production; in development a
   * small default set is enabled (see `parseCncExportFormats`).
   */
  CNC_EXPORT_FORMATS: z.string().default(''),

  /** When true, `.pgmx` exports include `<Machining>` outline + corner drills. */
  LAMNA_FF_PGMX_FULL: z
    .string()
    .optional()
    .transform((v) => (v ? v === '1' || /^true$/i.test(v) || /^yes$/i.test(v) : false)),
});

const parsed = EnvSchema.safeParse(process.env);
if (!parsed.success) {
  // eslint-disable-next-line no-console
  console.error('Invalid environment configuration:\n', parsed.error.flatten().fieldErrors);
  process.exit(1);
}

const raw = parsed.data;
export const env = {
  ...raw,
  isProd: raw.NODE_ENV === 'production',
  isTest: raw.NODE_ENV === 'test',
  corsOrigins: raw.CORS_ORIGINS.split(',').map((s) => s.trim()).filter(Boolean),
};
export type AppEnv = typeof env;
