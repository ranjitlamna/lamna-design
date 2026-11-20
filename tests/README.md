# Lamna Design — testing

See also [qa/qa-architecture.md](../qa/qa-architecture.md), [qa/test-strategy.md](../qa/test-strategy.md), and [qa/testing-roadmap.md](../qa/testing-roadmap.md).

## Install

```bash
npm ci
npm run playwright:install
```

For server integration tests:

```bash
npm run test:db:up
```

## Run

| Command | What |
|---------|------|
| `npm test` | Root QA unit tests + all workspace Vitest suites (includes `server` `src` unit tests) |
| `npm run test:unit:root` | `tests/unit` and `tests/3d-engine` only |
| `npm run test:integration` | Server DB integration (`server/test`) |
| `npm run test:server:unit` | Server colocated unit tests only |
| `npm run test:e2e` | Full Playwright suite (QA inspector enabled via `QA_E2E=1`) |
| `npm run test:e2e:smoke` | Blocking smoke + QA infra + persistence |
| `npm run test:e2e:persistence` | Save/load, 412 conflict, version list |
| `npm run test:e2e:regression` | Full suite minus walkthrough (excludes `@live` / `@nightly`) |
| `npm run test:visual` | Visual core (plan oracle + Linux screenshot) |
| `npm run test:nightly` | `@nightly` + `@live` tags, Firefox/WebKit |
| `npm run test:live` | Live API specs (`E2E_LIVE=1`) |
| `npm run test:coverage` | Root Vitest with coverage artifact |
| `npm run test:qa:inspector-check` | Vite production bundle must not contain `__lamnaQA` |
| `npm run test:all` | Unit + smoke E2E + visual oracle |

## Layout

```text
fixtures/              Typed DesignState scenarios (empty room, kitchens, apartments, …)
tests/unit/            Cross-cutting unit tests (fixtures, hashes)
tests/3d-engine/       Scene inspector helpers (no WebGL required)
tests/integration/     Pointer to server/test; future cross-workspace tests
tests/e2e/             QA infra, persistence, a11y (@nightly)
tests/e2e/persistence/ Round trip, 412, versions
tests/visual/          Screenshot regression (baselines on Linux CI)
tests/perf/            Stress specs (@nightly)
tests/integration/     Cross-workspace harness pointers
e2e/support/           Monitor, inspector, stable-wait, visual, persistence mocks
server/test/fault/     Render-worker gate, stub Plus HTTP server, outbox replica race
server/test/risks/     Risk-register tests R-01/02/11/12/13/14 (known bugs = it.fails)
qa/charters/           AI exploratory charters (Phase 4)
web/src/qa/            Test-only read-only `window.__lamnaQA` (VITE_QA_INSPECTOR=1)
```

## QA inspector

Enabled only when the Vite dev server starts with `VITE_QA_INSPECTOR=1` (Playwright sets this via `QA_E2E=1`). E2E tests call `window.__lamnaQA` **after** real UI actions to assert scene objects, renderer stats, and design summary hashes.

Production builds must not ship the inspector:

```bash
npm run test:qa:inspector-check
```

## Reports

- Playwright HTML: `qa/reports/playwright/`
- Playwright JUnit (CI): `qa/reports/junit-e2e.xml`
- Vitest coverage: `qa/reports/coverage/`
- Vitest JUnit (CI): `qa/reports/junit-vitest-root.xml`
- Run summary JSON: `qa/reports/run-summary.json` via `node scripts/qa-run-summary.mjs`
- Monitor logs: attached to failed Playwright tests as `browser-monitor`

## Fixtures

Import from [`fixtures/index.ts`](../fixtures/index.ts):

- `empty-room`
- `apartment-1bhk`
- `apartment-2bhk`
- `modular-kitchen`
- `wardrobe`
- `living-room-complex`

Use `asFloorsLayout(state)` for the twin `floors[].rooms` shape (R-10).
