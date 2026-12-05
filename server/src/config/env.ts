import 'dotenv/config';
import { z } from 'zod';
import { detectBlenderPath } from '../lib/blender-path.js';

const EnvSchema = z.object({
  NODE_ENV: z.enum(['development', 'test', 'production']).default('development'),
  PORT: z.coerce.number().int().min(1).max(65_535).default(3000),
  LOG_LEVEL: z.enum(['fatal', 'error', 'warn', 'info', 'debug', 'trace', 'silent']).default('info'),

  JWT_SECRET: z.string().min(16, 'JWT_SECRET must be at least 16 chars'),
  JWT_ALGORITHM: z.enum(['HS256', 'HS384', 'HS512']).default('HS256'),

  DATABASE_URL: z.string().min(1),
  HARDWARE_CATALOG_PUBLISHER_IDS: z.string().default(''),

  CORS_ORIGINS: z.string().default('http://localhost:5173'),

  RATE_LIMIT_MAX: z.coerce.number().int().min(1).max(10_000).default(300),
  RATE_LIMIT_WRITE_MAX: z.coerce.number().int().min(1).max(10_000).default(120),
  /** Stricter ceiling for anonymous share-token routes (`/api/v1/share/designs/*`). */
  RATE_LIMIT_SHARE_MAX: z.coerce.number().int().min(1).max(2000).default(45),
  /** Per-minute ceiling for `Bearer lmk_…` integrator keys (X1). */
  RATE_LIMIT_API_KEY_MAX: z.coerce.number().int().min(1).max(10_000).default(60),
  /** When set, `GET /metrics` requires `Authorization: Bearer <token>`. */
  METRICS_TOKEN: z.string().optional().or(z.literal('')),
  BODY_LIMIT: z.string().default('5mb'),

  UPLOAD_DIR: z.string().default('./uploads'),
  MAX_UPLOAD_MB: z.coerce.number().int().min(1).max(500).default(20),

  REDIS_URL: z.string().optional().or(z.literal('')),

  /** BullMQ render worker parallelism (C2). */
  RENDER_WORKER_CONCURRENCY: z.coerce.number().int().min(1).max(16).default(2),
  /** TASK-RENDER-SLA — max queued+running jobs per org. 0 = unlimited. */
  RENDER_MAX_INFLIGHT: z.coerce.number().int().min(0).max(10_000).default(24),

  // Optional: absolute path to a Blender executable. When set, the render
  // worker will spawn `blender --background --python …` to produce real
  // PNG/HDRI renders into UPLOAD_DIR. When empty we fall back to a
  // placeholder image so dev environments still work end-to-end.
  BLENDER_PATH: z.string().optional().or(z.literal('')),
  BLENDER_TIMEOUT_MS: z.coerce.number().int().min(10_000).max(1_800_000).default(300_000),
  BLENDER_HQ_TIMEOUT_MS: z.coerce.number().int().min(10_000).max(1_800_000).optional(),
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
  /**
   * Phase 0.6 — shared secret for the Plus→Design webhook channel
   * (`POST /v1/integrations/lamnaplus/events`). When empty the endpoint is
   * disabled. Must match LAMNADESIGN_WEBHOOK_SECRET in the lamnaplus backend.
   */
  LAMNAPLUS_WEBHOOK_SECRET: z.string().optional().or(z.literal('')),

  /**
   * Optional command for native DWG export (T-W9b). Placeholders `{inDxf}` and `{outDwg}`.
   * See `docs/dwg.md`. When empty, `GET /designs/:id/dwg` returns 503 JSON with DXF fallback hint.
   */
  DWG_EXPORT_ODA_CMD: z.string().optional().or(z.literal('')),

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

  /** T-W11c — render credit debits (HD / EEVEE still is free by default). */
  RENDER_CREDIT_HD: z.coerce.number().int().min(0).max(10_000).default(0),
  /** FHD still. Default 1. 4K uses RENDER_CREDIT_4K on every engine, including EEVEE. */
  RENDER_CREDIT_FHD: z.coerce.number().int().min(0).max(10_000).default(1),
  RENDER_CREDIT_4K: z.coerce.number().int().min(0).max(10_000).default(5),
  RENDER_CREDIT_PANO_4K: z.coerce.number().int().min(0).max(10_000).default(10),
  RENDER_CREDIT_PANO_6K: z.coerce.number().int().min(0).max(10_000).default(12),
  RENDER_CREDIT_PANO_8K: z.coerce.number().int().min(0).max(10_000).default(20),
  /** Viewport capture + AI enhance — no Blender (rev 17). */
  RENDER_CREDIT_AI_VIEWPORT: z.coerce.number().int().min(0).max(10_000).default(2),
  /** Product banner: "100 free / month" for `GET /render/credits` (org-level, marketing). */
  RENDER_FREE_CREDITS_PER_MONTH: z.coerce.number().int().min(0).max(10_000).default(100),
  /** BI-INF-E9 — monthly free grant per user (defaults to 200; Infurnia 2026-09). */
  RENDER_FREE_CREDITS_PER_USER: z.coerce.number().int().min(0).max(10_000).default(200),

  /**
   * BI-X3 — AI assist (`POST /ai/*`). `none` = adapters return 503; otherwise used as provider key.
   */
  AI_PROVIDER: z.enum(['none', 'openai', 'anthropic', 'ollama']).default('none'),

  /**
   * Phase 3.1 — when true, render worker calls Plus internal img2img enhance stub
   * after Blender completes (falls back to raw PNG on failure).
   */
  RENDER_AI_ENHANCE: z
    .string()
    .optional()
    .transform((v) => !!(v && (v === '1' || /^true$/i.test(v.trim()) || /^yes$/i.test(v.trim())))),

  /** Optional img2img / in-paint provider key forwarded to LamnaPlus (default: plus-stub). */
  RENDER_ENHANCE_PROVIDER: z.string().optional().or(z.literal('')).default(''),

  /** Phase 3.4 — optional JSON manifest URL listing remote marketplace packs. */
  ASSET_PACK_REGISTRY_URL: z.string().optional().or(z.literal('')),
  /** Ed25519 public key (base64/hex) for signed remote asset-pack manifests. */
  ASSET_PACK_REGISTRY_ED25519_PUBLIC_KEY: z.string().optional().or(z.literal('')),

  /**
   * BI-P2 — when true, `POST /work-orders` must include a valid pending
   * ProductionDesign id so every WO is tied to a verified pinned snapshot.
   */
  REQUIRE_PRODUCTION_DESIGN_FOR_WO: z
    .string()
    .optional()
    .transform((v) => !!(v && (v === '1' || /^true$/i.test(v.trim()) || /^yes$/i.test(v.trim())))),

  /** BI-C2 — signed remote vendor pack registry (optional). */
  VENDOR_REGISTRY_URL: z.string().optional().or(z.literal('')),
  /** JSON object: pack filename → absolute manifest URL. */
  VENDOR_REGISTRY_PACK_URLS: z.string().optional().or(z.literal('')),
  /** Default Ed25519 public key (32-byte base64 or 64-char hex). */
  VENDOR_REGISTRY_ED25519_PUBLIC_KEY: z.string().optional().or(z.literal('')),
  /** JSON object: pack filename → public key (overrides default). */
  VENDOR_REGISTRY_PUBLIC_KEYS: z.string().optional().or(z.literal('')),
  /** Background sync interval (ms) when registry URLs exist; default 6h. */
  VENDOR_REGISTRY_SYNC_INTERVAL_MS: z
    .string()
    .optional()
    .transform((s) => {
      if (!s?.trim()) return 21_600_000;
      const n = Number(s);
      if (!Number.isFinite(n)) return 21_600_000;
      return Math.min(86_400_000, Math.max(120_000, Math.floor(n)));
    }),
});

function parseJsonStringRecord(raw: string | undefined): Record<string, string> {
  if (!raw?.trim()) return {};
  try {
    const v = JSON.parse(raw) as unknown;
    if (!v || typeof v !== 'object' || Array.isArray(v)) return {};
    const out: Record<string, string> = {};
    for (const [k, val] of Object.entries(v as Record<string, unknown>)) {
      if (typeof k === 'string' && k && typeof val === 'string' && val.trim()) out[k] = val.trim();
    }
    return out;
  } catch {
    return {};
  }
}
const parsed = EnvSchema.safeParse(process.env);
if (!parsed.success) {
  // eslint-disable-next-line no-console
  console.error('Invalid environment configuration:\n', parsed.error.flatten().fieldErrors);
  process.exit(1);
}

const raw = parsed.data;

/** Auto-detect Blender when BLENDER_PATH unset (rev 12 P0 photoreal out-of-box). */
const resolvedBlenderPath =
  raw.BLENDER_PATH?.trim() || detectBlenderPath() || '';

export const env = {
  ...raw,
  BLENDER_PATH: resolvedBlenderPath,
  isProd: raw.NODE_ENV === 'production',
  isTest: raw.NODE_ENV === 'test',
  corsOrigins: raw.CORS_ORIGINS.split(',').map((s) => s.trim()).filter(Boolean),
  DWG_EXPORT_ODA_CMD: raw.DWG_EXPORT_ODA_CMD?.trim() || undefined,
  VENDOR_REGISTRY_URL: raw.VENDOR_REGISTRY_URL?.trim() || undefined,
  VENDOR_REGISTRY_ED25519_PUBLIC_KEY: raw.VENDOR_REGISTRY_ED25519_PUBLIC_KEY?.trim() || undefined,
  ASSET_PACK_REGISTRY_URL: raw.ASSET_PACK_REGISTRY_URL?.trim() || undefined,
  ASSET_PACK_REGISTRY_ED25519_PUBLIC_KEY: raw.ASSET_PACK_REGISTRY_ED25519_PUBLIC_KEY?.trim() || undefined,
  vendorRegistryPackUrls: parseJsonStringRecord(raw.VENDOR_REGISTRY_PACK_URLS),
  vendorRegistryPublicKeys: parseJsonStringRecord(raw.VENDOR_REGISTRY_PUBLIC_KEYS),
};
export type AppEnv = typeof env;
