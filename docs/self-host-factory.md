# Self-host factory stack (Lamna Design + LamnaPlus)

> Rev 10 P3 — factory-oriented deployment beyond generic `docs/self-host.md`.

## Topology

```
┌─────────────┐     webhook      ┌──────────────┐
│ LamnaPlus   │ ───────────────► │ lamna-design │
│ MES / nest  │  x-lamna-secret  │ server       │
└─────────────┘                  └──────┬───────┘
       │                                │
       │                                ├── postgres (designs, WOs)
       │                                ├── redis (render queue)
       └── station tablets ─────────────┘
```

Minimum factory stack:

| Service | Image / build | Purpose |
|---------|---------------|---------|
| `postgres` | `postgres:16` | Design DB + Prisma |
| `redis` | `redis:7` | Render worker queue |
| `server` | `Dockerfile.server` | API, nesting, webhooks |
| `web` | `Dockerfile.web` | Designer + station UI |
| `render-worker` | same server image | `npm run worker:render` |
| LamnaPlus | separate repo | MES, labels, live BOQ |

Use `deploy/docker-compose.self-host.yml` as base; add Plus URL + shared webhook secret.

## Required environment

### lamna-design `server/.env`

| Variable | Example | Notes |
|----------|---------|-------|
| `DATABASE_URL` | `postgresql://lamna:…@postgres:5432/lamna` | Prisma |
| `REDIS_URL` | `redis://redis:6379` | Render queue |
| `JWT_SECRET` | random 32+ chars | Auth |
| `LAMNAPLUS_API_URL` | `https://plus.example.com` | Server-side proxy |
| `LAMNAPLUS_API_KEY` | org service key | Cutlist push, labels |
| `LAMNAPLUS_WEBHOOK_SECRET` | shared with Plus | Inbound `POST /api/v1/lamnaplus/events` |
| `BLENDER_PATH` | `/usr/bin/blender` | Optional photoreal |

### LamnaPlus (paired)

| Variable | Notes |
|----------|-------|
| `DESIGN_WEBHOOK_URL` | `https://design.example.com/api/v1/lamnaplus/events` |
| `DESIGN_WEBHOOK_SECRET` | Must match `LAMNAPLUS_WEBHOOK_SECRET` |
| Events | `label.scan`, `jobwork.status`, `factory.station.blocker` |

## Quick start (compose)

```bash
cp server/.env.example server/.env
# edit DATABASE_URL, LAMNAPLUS_* , JWT_SECRET

docker compose -f deploy/docker-compose.self-host.yml up -d
docker compose -f deploy/docker-compose.self-host.yml exec server npx prisma migrate deploy
```

Smoke: `scripts/self-host-smoke.sh` against public URL.

## Factory verification checklist

1. Design → Outputs hub → production pack ZIP (part-list, MRS, nest, optional labels)
2. Publish to factory → work order in Plus
3. Station scan → `label.scan` webhook → designer notification bell
4. Station blocker → `factory.station.blocker` webhook → `factory.comment` in bell
5. Revision change → re-download pack includes `revision-diff.csv` when prior rows supplied

## Upgrade

1. Pull images / rebuild server+web
2. `prisma migrate deploy`
3. Re-run smoke + one Keya Lake kitchen pack download

See also: `docs/self-host.md`, `deploy/helm/lamna/`, `integrations/README.md`.
