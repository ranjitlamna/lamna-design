# Contributing

## Planning (same as LamnaPlus)

| File | Role |
|------|------|
| [`docs/CAPABILITIES.md`](docs/CAPABILITIES.md) | What ships today |
| [`docs/BACKLOG.md`](docs/BACKLOG.md) | Open tickets only |
| [`docs/TRACKER.md`](docs/TRACKER.md) | Done + session log |

Do not add a new `tasklist/` or `comparison/*-tracker.md`. Tick BACKLOG and log TRACKER when a ticket closes.

## Before you open a PR

1. **Typecheck** — `npm run typecheck` must pass (web + server + packages).
2. **Tests** — `npm test` at the repo root, or workspace-scoped runs:
   - `npm -w @lamna/parametric test`
   - `npm -w web test`
   - `npm run test:db:up` then `npm -w server test` (Postgres on localhost:**5433** via `docker-compose.test.yml`)
3. **Build** — `npm run build:web` and `npm run build:server` when you touch UI or API routes.
4. **Lint** — `npm run lint` for web changes (`eslint src --max-warnings 0`; TypeScript + React Hooks + React Refresh).

Start Postgres for server tests:

```bash
docker compose -f docker-compose.test.yml up -d
# Maps container 5432 → host 5433 (native Windows Postgres often owns 5432).
```

## Commit hygiene

- Prefer **small, logical commits** (fix, feature, test, docs) over one squashed dump.
- Do not commit secrets (`.env`, keys, credentials).
- Do not commit generated `packages/*/dist/` unless your change explicitly requires it — prefer building in CI.

## Stub / preview features

Some surfaces are intentionally stubbed until external services are wired:

| Feature | Env / signal | UI behavior |
|---|---|---|
| AI assist | `AI_PROVIDER=none` (default) | Panel shows preview banner; buttons disabled |
| Payments | `provider: mock` on session | Quote panel labels demo checkout |
| Blender renders | `BLENDER_PATH` unset | Placeholder image URL after ~1.5s |
| IFC import | `packages/ifc-import` stub | Use server IFC export; import is experimental |
| Vendor registry sync | `VENDOR_REGISTRY_URL` unset | Admin shows fetch/pull; no remote updates |

When adding a stub, label it in UI and docs — do not present it as production-ready.

## Zustand (web)

See `web/AGENTS.md` — selectors must return stable primitives, not new objects/arrays per call.
