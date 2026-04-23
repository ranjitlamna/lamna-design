interface ImportMetaEnv {
  readonly VITE_AUTH_API_URL?: string;
  readonly VITE_DESIGN_API_URL?: string;
  readonly VITE_CRM_API_URL?: string;
  readonly VITE_SENTRY_DSN?: string;
  readonly MODE?: string;
}

const meta = (import.meta as unknown as { env: ImportMetaEnv }).env;
const isProd = meta.MODE === 'production';

function require(name: keyof ImportMetaEnv, devFallback?: string): string {
  const value = (meta[name] as string | undefined) ?? '';
  if (!value) {
    if (isProd) {
      throw new Error(
        `Missing required environment variable ${String(name)}. ` +
          'Production builds must define every VITE_* variable explicitly. See docs/ENV.md.'
      );
    }
    if (devFallback) return devFallback;
    throw new Error(`Missing required env ${String(name)} (no dev fallback configured).`);
  }
  return value;
}

// Default DEV fallbacks point at localhost only - never LAN IPs.
export const env = {
  authApiUrl: require('VITE_AUTH_API_URL', 'http://localhost:5000/api'),
  /** Base URL including `/api/v1` — axios paths must be relative (e.g. `/designs/…`, not `/v1/designs/…`). */
  designApiUrl: require('VITE_DESIGN_API_URL', 'http://localhost:3000/api/v1'),
  crmApiUrl: require('VITE_CRM_API_URL', 'http://localhost:5000/api'),
  sentryDsn: meta.VITE_SENTRY_DSN ?? undefined,
  isProd,
};
