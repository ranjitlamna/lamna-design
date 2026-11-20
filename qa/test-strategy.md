# Lamna Design test strategy

Status: proposed, for review.

Companion documents: [qa-architecture.md](qa-architecture.md), [testing-roadmap.md](testing-roadmap.md), [bug-severity-guidelines.md](bug-severity-guidelines.md).

## Principles

1. Test where the defect would first be visible and cheapest to detect. Geometry rules belong in unit tests; user workflows belong in E2E.
2. Risk drives effort. Critical risks from [technical-risk-register.md](technical-risk-register.md) get tests before new features get polish tests.
3. Real UI for E2E. Internal state is read after interaction, never written.
4. Deterministic by default. No fixed sleeps, seeded fixtures, fixed cameras, pinned browser image for visuals.
5. Every confirmed bug gets a regression test at the lowest layer that can reproduce it.
6. A failing test is either fixed, or quarantined with an owner and a BACKLOG entry within 48 hours.

## Layer ownership

- Unit (Vitest): geometry, parametric construction, cutlist, CNC, DXF and IFC emitters, store reducers, tool helpers, server services and libraries.
- Component (Vitest + RTL): rendering and interaction of individual React components; R3F scene-graph shape through `@react-three/test-renderer`.
- Integration (Vitest + Supertest + Postgres): HTTP routes, tenancy, auth, versioning, render jobs, factory release, outbox.
- Fault injection (server harness): failure, crash, race and timeout paths.
- E2E (Playwright): user workflows across plan, 3D, panels, save and export.
- Persistence (Playwright): save, load, conflict, restore, collaboration.
- Visual (Playwright screenshots): layout and rendering appearance.
- Performance (Playwright + CDP + inspector): frame time, memory, leaks.
- Export oracles (Node parsers): exported file correctness.
- AI exploratory: discovery of unknown defects; outputs feed deterministic specs.

## Risk-to-layer map

Each risk has a primary layer and an owning folder. Paths are target locations. Most do not exist yet; `packages/parametric/src/ifcExport.test.ts`, `packages/parametric/src/boundSweep.test.ts` and the `packages/dwg` tests already exist and should be extended.

- R-01 render-credit refund mismatch: integration + fault injection. `server/test/fault/render-credits.test.ts`.
- R-02 queued render not frozen to revision: fault injection. `server/test/fault/render-revision.test.ts`.
- R-03 Yjs state lost on restart: persistence `@live`. `e2e/specs/persistence/collab-restart.live.spec.ts`.
- R-04 GLB transforms, floors and materials: unit + export oracle. `web/src/lib/designStateGlb.test.ts`, `e2e/specs/exports/glb.spec.ts`.
- R-05 arc walls as chords: unit + export oracle. `packages/dwg`, `packages/parametric` tests, `e2e/specs/exports/arc-walls.spec.ts`.
- R-06 shared material selection leak: E2E with inspector. `e2e/specs/regression/selection-highlight.spec.ts`.
- R-07 unbounded material and texture caches: perf. `e2e/specs/perf/material-cache.spec.ts`.
- R-08 geometry disposal: perf. `e2e/specs/perf/geometry-leak.spec.ts`.
- R-09 constraint engines: E2E + unit. `e2e/specs/regression/constraints.spec.ts`.
- R-10 dual room representations: twin fixtures across unit, E2E and exports. `e2e/fixtures/twins/`.
- R-11 factory release atomicity: fault injection. `server/test/fault/factory-release.test.ts`.
- R-12 plaintext outbox tokens: integration. `server/test/outbox-token.test.ts`.
- R-13 outbox multi-instance race: fault injection. `server/test/fault/outbox-race.test.ts`.
- R-14 stuck render jobs: fault injection with fake timers. `server/test/fault/render-watchdog.test.ts`.
- R-15 server unit tests outside CI: CI configuration. `.github/workflows/ci.yml`.
- R-16 curved CSG openings: E2E with inspector + visual. `e2e/specs/regression/curved-openings.spec.ts`.
- R-17 IFC first-room slab: unit + export oracle. `packages/parametric/src/ifcExport.test.ts`.
- R-18 imported and massing bounding boxes: export oracle. `e2e/specs/exports/imported-mesh.spec.ts`.
- R-19 swept profile length basis: unit. `packages/parametric/src/boundSweep.test.ts`.
- R-20 compound undo atomicity: E2E. `e2e/specs/regression/undo-atomicity.spec.ts`.
- R-21 large components and rerenders: perf (React Profiler trend). `e2e/specs/perf/rerender.spec.ts`.
- R-22 Prisma type escapes: typecheck + integration contract tests.
- R-23 silent degradation: fault injection + monitor fixture.
- R-24 documentation drift: release checklist.

## Top-20 test areas mapping

From [existing-test-coverage.md](existing-test-coverage.md).

1. Render-credit accounting: fault injection.
2. Render snapshot fidelity: fault injection.
3. Arc-wall DXF/IFC and openings: unit + export oracle.
4. Yjs restart: persistence `@live`.
5. GLB fidelity: unit + export oracle.
6. Shared material highlight: E2E + inspector.
7. Cabinet 3D/cutlist/elevation/CNC parity: unit (`panelsOf` parity) + E2E inspector bounds.
8. Factory-release partial failure: fault injection.
9. Outbox concurrency and token protection: fault injection + integration.
10. Autosave conflicts and restore: persistence.
11. Constraints: E2E + unit.
12. Dual room-representation parity: twin fixtures across layers.
13. Arc sections and auto-dimensions: unit.
14. Render worker crash and watchdog: fault injection.
15. 2D/3D selection, snapping and manipulation parity: E2E with scene and plan inspector.
16. Undo boundaries: E2E.
17. GPU lifecycle: perf.
18. Two-user WebSocket collaboration: persistence `@live`.
19. Tenant, auth and role coverage: integration.
20. Multi-browser and runtime performance: optional cross-browser and perf layers.

## Feature coverage targets

Status labels come from [feature-inventory.md](feature-inventory.md).

- Potentially defective features: a failing test that reproduces the defect is written first, then the fix makes it pass.
- Appears implemented but unverified: at least one E2E or integration test proving the main path.
- Partially implemented: tests for the supported subset plus an explicit test documenting the unsupported boundary.
- Missing: no tests until implemented; tracked in BACKLOG.
- Verified implemented: keep existing tests; add regression tests only when bugs are found.

## Environments

- Local developer: Windows or macOS; unit, component, integration (Docker Postgres) and mocked E2E. Visual specs run through the Linux Playwright container.
- CI pull request: Ubuntu, Node 22, Postgres service, Chromium.
- CI nightly: adds Redis, live server, Firefox and WebKit, perf runner, export oracles.
- Optional render runner: machine with Blender for golden renders.

## Test data

- Fixtures in TypeScript under `e2e/fixtures/`, type-checked against `@lamna/types`.
- Twin fixtures for both room shapes.
- Seeded generators for stress (`modules=50|200|500`, `seed=<n>`).
- No production data. No real customer designs without explicit anonymisation.
- Integration tests reset the database per file through existing `global-setup.ts`.

## Entry and exit criteria

Pull request merge:

- Typecheck, lint and build pass.
- All unit, component and integration tests pass, including `server/src` unit tests.
- Coverage does not drop below the ratcheted threshold.
- Smoke E2E, persistence core and visual core pass.
- No new console errors or unexpected network failures in E2E.
- No S1 or S2 bug open against the changed area.

Release:

- Full regression E2E and full visual set pass on main.
- Nightly `@live`, export oracle and perf runs green for the last three nights, or deviations triaged.
- No open S1. S2 only with documented workaround and product sign-off.
- Exploratory charter for changed areas run and triaged.

## Execution strategy

- Pull request (blocking, target under 15 minutes):
  - Typecheck, lint, builds.
  - Vitest for all workspaces including `server test:unit`, with coverage.
  - Production bundle check that `__lamnaQA` is absent.
  - Playwright `specs/smoke`, `specs/persistence` core, `specs/visual` core.
- Merge to main (blocking):
  - Full `specs/regression` and full `specs/visual`.
- Nightly (non-blocking, alerting):
  - `@live` specs, collaboration restart, Firefox and WebKit, perf and stress, export oracles, Blender golden render where available.
- Weekly or on demand:
  - AI exploratory charters.
- Sharding: Playwright `--shard` across 2 to 4 runners once regression exceeds 15 minutes.

## Flake policy

- CI retries: 2.
- A test passing only on retry is reported as flaky in the run summary.
- Flaky tests are fixed or tagged `@quarantine` within 48 hours, with an owner and a BACKLOG entry.
- Quarantined tests run nightly but do not block.
- More than five quarantined tests blocks new feature work in that area until reduced.

## Reporting format

- Playwright: HTML report and JUnit XML. Trace, video and screenshot diff on failure only.
- Vitest: JUnit XML, lcov and text-summary coverage.
- Monitor fixture: console and network log attached to failing tests.
- Run summary: `qa/reports/run-summary.json`.

```json
{
  "suite": "pr-smoke",
  "commit": "abc1234",
  "startedAt": "2026-11-10T08:30:00Z",
  "durationMs": 612000,
  "passed": 184,
  "failed": 0,
  "flaky": 1,
  "quarantined": 2,
  "coverage": { "lines": 71.2, "branches": 58.4 },
  "perf": { "frameMsP95": 21.4, "heapMb": 312, "geometries": 840, "textures": 56 },
  "visualDiffs": [],
  "consoleErrors": 0,
  "networkFailures": 0
}
```

- Exploratory reports: `qa/reports/exploratory/<date>-<charter>.md`.
- Bug reports: template in [bug-severity-guidelines.md](bug-severity-guidelines.md).

## CI integration approach

Changes to `.github/workflows/ci.yml`, staged by roadmap phase:

1. Add `npm -w server run test:unit` to the build-and-test job.
2. Add coverage reporting and threshold checks to Vitest runs.
3. Add a production-bundle check for `__lamnaQA`.
4. Replace the non-blocking full E2E step with blocking `specs/smoke` and `specs/persistence` on pull requests, and blocking `specs/regression` on main.
5. Add a visual job that runs inside the pinned Playwright Docker image.
6. Add a scheduled nightly workflow for `@live`, cross-browser, perf and export oracles.
7. Upload all reports as artifacts; publish JUnit results as check annotations.
8. Make the security audit blocking for high-severity production dependencies once the current baseline is clean.

## Roles

- Feature developer: writes unit, component and integration tests with the change; adds E2E for new user workflows.
- QA owner: maintains inspector, fixtures, visual baselines, flake triage and exploratory charters.
- Reviewer: rejects changes to geometry, exports, persistence or billing without tests at the correct layer.
- AI agent: runs charters, drafts specs from confirmed findings, never edits baselines or quarantines tests without human approval.
