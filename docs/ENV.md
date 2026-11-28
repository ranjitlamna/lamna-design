# Environment Variables

Each workspace has its own `.env.example` checked in. Copy to `.env` locally; never commit `.env`.

## `web/` (Vite SPA)

| name                    | required | example                          | notes                                  |
|-------------------------|----------|----------------------------------|----------------------------------------|
| `VITE_AUTH_API_URL`     | yes      | `https://auth.lamnaplus.com/api` | LamnaPlus auth base URL                |
| `VITE_DESIGN_API_URL`   | yes      | `http://localhost:3000/api/v1`   | Lamna Design API base; client paths are **relative** to this (no extra `/api/v1` or `/v1`). With Vite proxy, use `http://<host>:5173/api/v1`. |
| `VITE_CRM_API_URL`      | yes      | `https://crm.lamnaplus.com/api`  | LamnaPlus CRM (catalog, materials)     |
| `VITE_SENTRY_DSN`       | no       | `https://...@sentry.io/...`      | Optional error tracking                |
| `VITE_SALES_MODE`       | no       | `1`                              | Force sales mode (C5)                  |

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
| `RATE_LIMIT_MAX`        | no       | `300`                                     | General requests per IP per minute |
| `RATE_LIMIT_WRITE_MAX` | no | `120` | Additional limit on general API writes per IP per minute |
| `RATE_LIMIT_API_KEY_MAX`| no       | `60`                                      | Per `lmk_` API key per minute (X1)     |
| `BODY_LIMIT`            | no       | `5mb`                                     | Max JSON body size                     |
| `LOG_LEVEL`             | no       | `info`                                    | pino level                             |
| `UPLOAD_DIR`            | no       | `./uploads`                               | Phase 5 catalog uploads                |
| `REDIS_URL`             | no       | `redis://localhost:6379`                  | Phase 7 render queue                   |
| `RENDER_CREDIT_HD`      | no       | `0`                                       | C2 HD still credits (default free)     |
| `RENDER_WORKER_CONCURRENCY` | no   | `2`                                       | BullMQ render worker parallelism       |
| `RENDER_MAX_INFLIGHT`       | no   | `24`                                      | Org inflight render/bake cap; `0` = unlimited |
| `RENDER_FREE_CREDITS_PER_USER` | no | `200`                                     | Monthly free still/pano/AI grant per user (E9); purchased wallet stays org-shared |

## Live MES e2e (`E2E_LIVE=1`)

`e2e/mes-factory-loop.live.spec.ts` needs Design API + Vite + Plus on this machine. Plus must set `LAMNADESIGN_API_URL` (e.g. `http://localhost:3000/api/v1`) and `LAMNADESIGN_WEBHOOK_SECRET` matching Design `LAMNAPLUS_WEBHOOK_SECRET`. Optional: `E2E_DESIGN_ID`, `E2E_PLUS_PROJECT_ID`, `E2E_LOGIN_ID`, `E2E_LOGIN_PASSWORD`. If the QA user has no Plus project, the helper POSTs `/projects` `{ name: "E2E Live Factory" }` (needs `projects.create`).

## CI

| name                    | required | notes                                   |
|-------------------------|----------|-----------------------------------------|
| `DATABASE_URL`          | yes      | Set to `file:./test.db` for CI          |
| `JWT_SECRET`            | yes      | Random 32 bytes per run                 |

### Organization billing and designer invitations

The organization administrator uses the existing Plus Designer role and account email to invite designers. Configure the existing Plus SMTP transport and FRONTEND_BASE_URL for the password setup link. The API reports delivery failures and the same email and phone can be retried before enrollment.

The optional Stripe billing adapter runs in the Plus backend. Set DESIGN_BILLING_STRIPE_KEY to a platform billing key permitted to read subscriptions and invoices and to create customer portal sessions. Set DESIGN_BILLING_CUSTOMERS to a server-owned JSON object mapping each Plus organization ID to its Stripe customer ID. Each customer must have a unique organization. DESIGN_BILLING_RETURN_URL can specify the absolute Design billing page. Configure the customer portal in Stripe and verify it in test mode before connecting live customers.

The seat count and cap come from Plus. Changing the billed quantity through the provider currently requires the platform operator to reconcile the Plus seat cap. With no provider configured, the billing page shows the existing seat count and an explicit connection status.
