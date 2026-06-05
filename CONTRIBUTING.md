# Contributing

## Before you open a PR

1. **Typecheck** — `npm run typecheck` must pass (web + server + packages).
2. **Tests** — `npm test` at the repo root, or workspace-scoped runs:
   - `npm -w @lamna/parametric test`
   - `npm -w web test`
   - `TEST_DATABASE_URL=postgresql://lamna:lamna@localhost:5432/lamna_test?schema=public npm -w server test`
3. **Build** — `npm run build:web` and `npm run build:server` when you touch UI or API routes.
4. **Lint** — `npm run lint` for web changes (`eslint src --max-warnings 0`; TypeScript + React Hooks + React Refresh).

Start Postgres for server tests:

```bash
docker compose -f docker-compose.test.yml up -d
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
