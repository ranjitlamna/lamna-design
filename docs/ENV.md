# Environment Variables

Each workspace has its own `.env.example` checked in. Copy to `.env` locally; never commit `.env`.

## `web/` (Vite SPA)

| name                    | required | example                          | notes                                  |
|-------------------------|----------|----------------------------------|----------------------------------------|
| `VITE_AUTH_API_URL`     | yes      | `https://auth.lamnaplus.com/api` | LamnaPlus auth base URL                |
| `VITE_DESIGN_API_URL`   | yes      | `http://localhost:3000/api/v1`   | Lamna Design API base; client paths are **relative** to this (no extra `/api/v1` or `/v1`). With Vite proxy, use `http://<host>:5173/api/v1`. |
| `VITE_CRM_API_URL`      | yes      | `https://crm.lamnaplus.com/api`  | LamnaPlus CRM (catalog, materials)     |
| `VITE_SENTRY_DSN`       | no       | `https://...@sentry.io/...`      | Optional error tracking                |

In production builds (`MODE === 'production'`) any missing required `VITE_*` var causes the SPA to fail fast with a banner instead of using a fallback URL.

## `server/` (Express API)

| name                    | required | example                                   | notes                                  |
|-------------------------|----------|-------------------------------------------|----------------------------------------|
| `PORT`                  | no       | `3000`                                    | Default 3000                           |
| `NODE_ENV`              | yes      | `production`                              | `development` / `test` / `production`  |
| `JWT_SECRET`            | yes      | (32+ random bytes)                        | Must match LamnaPlus signing key       |
| `JWT_ALGORITHM`         | no       | `HS256`                                   | Default `HS256`                        |
| `DATABASE_URL`          | yes      | `file:./dev.db` or `postgres://...`       | Prisma connection string               |
| `CORS_ORIGINS`          | yes      | `https://design.lamna.com,http://localhost:5173` | Comma-separated allowlist        |
| `RATE_LIMIT_MAX`        | no       | `120`                                     | Requests per IP per minute             |
| `BODY_LIMIT`            | no       | `5mb`                                     | Max JSON body size                     |
| `LOG_LEVEL`             | no       | `info`                                    | pino level                             |
| `UPLOAD_DIR`            | no       | `./uploads`                               | Phase 5 catalog uploads                |
| `REDIS_URL`             | no       | `redis://localhost:6379`                  | Phase 7 render queue                   |

## CI

| name                    | required | notes                                   |
|-------------------------|----------|-----------------------------------------|
| `DATABASE_URL`          | yes      | Set to `file:./test.db` for CI          |
| `JWT_SECRET`            | yes      | Random 32 bytes per run                 |
