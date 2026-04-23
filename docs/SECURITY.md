# Security

## Threat model summary

| asset            | threat              | control                                   |
|------------------|---------------------|-------------------------------------------|
| User credentials | credential theft    | LamnaPlus owns identity; we never store passwords |
| Access tokens    | XSS exfiltration    | In-memory only on SPA, short TTL, refresh via HttpOnly cookie |
| Cross-tenant data| broken authz        | Every query scoped by `req.user.orgId`; contract test guards regressions |
| API abuse        | brute force / DoS   | `express-rate-limit` 120/min/IP on `/api`, body limit 5MB, slow-down on `/auth/*` |
| Server compromise| RCE / SSRF          | Helmet headers, CSP, no `eval`, no untrusted file fetches, dependency audit in CI |

## Transport

The server emits these headers via Helmet (production):
- `Strict-Transport-Security`
- `Content-Security-Policy` (strict, see below)
- `X-Content-Type-Options: nosniff`
- `X-Frame-Options: DENY`
- `Referrer-Policy: strict-origin-when-cross-origin`
- `Cross-Origin-Opener-Policy: same-origin`
- `Cross-Origin-Resource-Policy: same-site`

## Content Security Policy

Production CSP (set on the static-site host or via Helmet):

```
default-src 'self';
script-src 'self';
style-src 'self' 'unsafe-inline';   // Tailwind injects style tags
img-src 'self' data: blob: https:;
connect-src 'self' https://*.lamnaplus.com;
font-src 'self' data:;
object-src 'none';
frame-ancestors 'none';
base-uri 'self';
```

If we add Sentry / analytics in the future, add their hosts to `connect-src`.

## Subresource Integrity (SRI)

`vite-plugin-sri` is enabled in `web/vite.config.ts` and injects integrity hashes for all built assets. Third-party CDN scripts are forbidden.

## Input validation

Every API endpoint validates its body / query / params with the Zod schemas exported from `@lamna/types`. Request size is capped at `5mb` for JSON. Multipart uploads (Phase 5) are routed through `multer` with size + MIME allowlist.

## Dependency hygiene

CI runs `npm audit --omit=dev` against every workspace and fails on `high` or `critical`. `Dependabot` keeps dependencies fresh.

## Secrets

- Server: `JWT_SECRET`, `DATABASE_URL`, `CORS_ORIGINS` come from env, never committed.
- Client: only `VITE_*` env vars (no secrets - everything visible in the bundle).
- `.env` is git-ignored at every level via the root `.gitignore`.
