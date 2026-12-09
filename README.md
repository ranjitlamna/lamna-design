# Lamna Design

Open, modular interior-design + manufacturing canvas, paired with **LamnaPlus** as the system of record for projects, modules, materials, hardware, cutlists, and stock libraries.

This monorepo contains:

| Package | Purpose |
|---|---|
| `web/`                  | React + Vite + R3F + Konva canvas. The actual designer UI. |
| `server/`               | Express + Prisma API. WebSockets, render queue, LP outbox. |
| `packages/types/`       | Shared Zod schemas + TypeScript types. |
| `packages/parametric/`  | Cabinet engine, cutlist solver, nesting (MAXRECTS-BSSF), CNC postprocessors. |
| `e2e/`                  | Playwright specs for the canvas, station UI, admin, etc. |
| `comparison/`           | Dated capability audits vs. competitors (evidence, not the backlog). |

### Product docs (source of truth)

Same trio as LamnaPlus. **Do not add a fourth tracker.**

| File | Purpose |
|------|---------|
| [`docs/CAPABILITIES.md`](docs/CAPABILITIES.md) | What the product does today |
| [`docs/BACKLOG.md`](docs/BACKLOG.md) | Open work |
| [`docs/TRACKER.md`](docs/TRACKER.md) | Milestones + session log |

### Product portals (web)

Lamna Design is organized as four portals—**Designer**, **Production**, **MES (Station)**, and **Admin**—each with its own route prefix and top-bar identity. Use the in-app **portal switcher** to move between them. Role requirements and API ownership are summarized in [`docs/portals.md`](docs/portals.md).

---

## Quick start (development)

```bash
# 1. Install everything
npm install

# 2. Provision local PostgreSQL and apply checked-in migrations
cp server/.env.example server/.env
cp web/.env.example   web/.env
npm --workspace server run prisma:deploy
npm --workspace server run prisma:generate

# 3. Start the API and the web app in two shells
npm --workspace server run dev
npm --workspace web run dev
```

The web app talks to the design-server on `http://localhost:3000/api/v1` and uses LamnaPlus (separate service) for auth + business data.

For a local LamnaPlus API on port 5000, set `VITE_AUTH_API_URL=/lamna-auth/api`, `VITE_CRM_API_URL=/lamna-auth/api`, and `VITE_DESIGN_API_URL=/api/v1` in the web environment. Set `LAMNAPLUS_API_URL=http://localhost:5000/api` in the Design server environment. Use the same development JWT signing secret on both servers.

The default catalogue ships with the checkout. Modules, hardware, finishes, components, appliances and props load through the catalogue after sign-in. The optional starter seed below adds 109 global module entries. The bundled furniture meshes and procedural models work without importing an organization catalogue.

### Verification (local)

```bash
# Typecheck + lint + unit tests (parametric, dwg, web; server needs Postgres below)
npm run typecheck
npm run lint
npm -w @lamna/parametric test
npm -w web test

# Server integration tests (disposable Postgres; URL must contain "test")
docker compose -f docker-compose.test.yml up -d
# Test Postgres listens on **5433** locally (avoids conflict with native Postgres on 5432).
# CI still uses 5432 via GitHub Actions service + TEST_DATABASE_URL.
npm test --workspace server
docker compose -f docker-compose.test.yml down

# Production bundles
npm run build:web
npm run build:server
```

CI runs the same gates on every push/PR (Postgres service + typecheck + tests + build).

### Local photoreal renders (Track 4)

```bash
# 1. Install Blender 3.6+ — https://www.blender.org/download/
# 2. Redis for queued jobs (optional but recommended)
docker run -d --name lamna-redis -p 6379:6379 redis:7-alpine

# 3. server/.env — REDIS_URL=redis://127.0.0.1:6379  (BLENDER_PATH auto-detected)

# Terminal A
npm run dev

# Terminal B
npm run render:worker
```

Full guide: [docs/render-worker.md](docs/render-worker.md). Render panel shows a banner when only CPU preview mode is active.

---

## Production deployment

### Required services

1. **Lamna Design API** (`server/`) — long-running Node process, plus its WebSocket port for presence + Yjs collab.
2. **Web bundle** (`web/dist/`) — static, served by any CDN or behind nginx.
3. **LamnaPlus** — external, the system of record. Configure via `LAMNAPLUS_API_URL`.

### Optional but strongly recommended

4. **Redis** — turns the render queue from in-memory to a real BullMQ pipeline. Set `REDIS_URL=redis://...`.
5. **Blender (3.6+ or 4.x)** — enables the headless render worker. Set `BLENDER_PATH=/usr/bin/blender` (or wherever your distro installs it).
6. **HDRI pack** — a directory of `.hdr` / `.exr` files for image-based lighting in renders. Pull from [Poly Haven](https://polyhaven.com/hdris) (CC0). Set `HDRI_DIR=/srv/lamna/hdri` and (optionally) `DEFAULT_HDRI=studio_small_03_4k.exr`.

### Render worker

Run a **separate process** that consumes the BullMQ queue:

```bash
# Same env as the API + BLENDER_PATH + (optional) HDRI_DIR
npm --workspace server run render:worker
```

This keeps long-running Blender invocations off the API event loop. Scale horizontally by spawning more workers — each takes one job at a time (`concurrency: 1`).

If `REDIS_URL` is unset, the API falls back to **inline Blender** rendering (synchronous, blocks one request). If `BLENDER_PATH` is also unset, it falls back to the **in-memory placeholder** that returns a fake URL after ~1.5s — useful for dev and CI.

### Recommended reverse proxy (nginx)

```nginx
upstream lamna_api    { server 127.0.0.1:3000; }
upstream lamna_ws     { server 127.0.0.1:3000; }

server {
  listen 443 ssl http2;
  server_name design.example.com;

  # SPA bundle
  root /var/www/lamna/web;
  try_files $uri /index.html;

  # API
  location /api/ {
    proxy_pass http://lamna_api;
    proxy_set_header Host $host;
    proxy_set_header X-Forwarded-For $proxy_add_x_forwarded_for;
    proxy_set_header X-Forwarded-Proto $scheme;
  }

  # WebSocket (presence + Yjs)
  location /ws {
    proxy_pass http://lamna_ws;
    proxy_http_version 1.1;
    proxy_set_header Upgrade $http_upgrade;
    proxy_set_header Connection "Upgrade";
    proxy_read_timeout 3600s;
  }

  # Render PNGs and uploaded GLBs (Express serves /uploads)
  location /uploads/ {
    proxy_pass http://lamna_api;
    proxy_cache_valid 200 365d;
    expires 365d;
  }
}
```

---

## Environment cheat sheet

### `server/.env`

| Variable | Purpose |
|---|---|
| `DATABASE_URL` | Prisma connection string |
| `JWT_SECRET` / `JWT_ALGORITHM` | Must match LamnaPlus signing key |
| `LAMNAPLUS_API_URL` | LamnaPlus REST base URL |
| `CORS_ORIGINS` | Comma-separated allowlist |
| `UPLOAD_DIR` | Filesystem path for GLBs, render PNGs, label PDFs |
| `REDIS_URL` | Enables BullMQ render queue |
| `BLENDER_PATH` | Absolute path to a Blender executable |
| `BLENDER_TIMEOUT_MS` | Time limit for HD and Full HD renders and Blender conversions. Defaults to 5 minutes. |
| `BLENDER_HQ_TIMEOUT_MS` | Time limit for 4K stills and panoramas. Defaults to four times the standard limit, capped at 30 minutes. The worker and queue watchdog use the same limit. |
| `HDRI_DIR` | Directory of `.hdr` / `.exr` env maps |
| `DEFAULT_HDRI` | Fallback HDRI filename when render request omits one |

### `web/.env`

| Variable | Purpose |
|---|---|
| `VITE_API_URL` | Lamna Design API base, typically `https://design.example.com/api/v1` |
| `VITE_LAMNAPLUS_API_URL` | LamnaPlus base for client-side proxies |
| `VITE_LAMNAPLUS_WEB_URL` | LamnaPlus web origin for opening a published factory run |

---

## Operations runbook

### One-shot data ops

```bash
# Add the optional global starter catalog to the configured database.
npm --workspace server run data:seed-catalog

# Mirror legacy Project / Material rows into LamnaPlus and link Designs.
npm --workspace server run data:backfill-lp                    # dry-run
LAMNAPLUS_API_URL=… LAMNAPLUS_TOKEN=… \
  npm --workspace server run data:backfill-lp -- --apply       # for real

# After backfill is verified, drop the deprecated tables.
npm --workspace server run data:drop-legacy                    # dry-run
npm --workspace server run data:drop-legacy -- --apply         # for real
# Then edit prisma/schema.prisma to remove Project / Material /
# LamnaPlusMaterialMap models, and run `prisma migrate dev --name drop_legacy`.
```

### Soak-testing the render worker

1. Spin up a Linux box with a discrete GPU (NVIDIA T4 / RTX 3060 or better).
2. Install Blender from a trusted source (`apt-get install blender` on Debian 12+, or download from [blender.org/download](https://www.blender.org/download/)).
3. Set `BLENDER_PATH=/usr/bin/blender` and `HDRI_DIR=/srv/lamna/hdri`.
4. Smoke test:
   ```bash
   blender --background --python server/scripts/blender-render.py -- \
     --scene  /tmp/scene.json \
     --output /tmp/out.png \
     --kind   still_4k
   ```
   (use `server/scripts/blender-render.py` directly with a hand-written scene JSON to verify Blender + HDRI loading independent of the queue).
5. Set `BLENDER_HQ_TIMEOUT_MS` on the server and worker if large Cycles stills or panoramas need a different time budget.
6. Tail the worker logs: `npm --workspace server run render:worker`.

### Realtime collaboration

Yjs documents are persisted to `DesignVersion.state` whenever a room becomes empty (and on a debounced timer). The presence layer also gracefully handles legacy `op` rebroadcast — old clients don't need to be upgraded in lockstep.

### LamnaPlus sync inspector

`/admin → LamnaPlus sync inspector` shows per-kind outbox health and a one-click "Retry failed" button. The same data is exposed at `GET /api/v1/admin/lamnaplus-sync` if you'd rather wire it into a Grafana panel.

---

## See also

- [`docs/CAPABILITIES.md`](docs/CAPABILITIES.md) — feature reference. [`docs/BACKLOG.md`](docs/BACKLOG.md) — planned work.
- [`comparison/`](./comparison/) — dated audits vs. Infurnia and other competitors (evidence only).
- [`integrations/`](./integrations/) — N8N + Zapier recipes for the public REST API.
