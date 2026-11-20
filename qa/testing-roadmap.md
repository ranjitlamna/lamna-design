# Lamna Design testing roadmap

Status: proposed, for review.

Effort estimates assume one engineer focused on QA infrastructure with normal feature-team support. They are rough sizes, not commitments.

## Phase overview

```mermaid
flowchart LR
  p0["Phase 0: CI truth"] --> p1["Phase 1: Inspector and harness"]
  p1 --> p2["Phase 2: Critical risks and visuals"]
  p2 --> p3["Phase 3: Advanced coverage"]
  p3 --> p4["Phase 4: AI exploratory loop"]
```

Phases 0 to 2 are essential. Phases 3 and 4 are optional advanced capabilities.

## Phase 0: make CI tell the truth

Effort: about 3 to 5 days.

Deliverables:

- Run `server/src/**/*.test.ts` (`npm -w server run test:unit`) in the blocking CI job.
- Fix or quarantine any server unit tests that fail once enabled.
- Add `@vitest/coverage-v8` to web, server and packages; record baseline; enforce "no drop" threshold.
- Make `walkthrough-retest.spec.ts` plus a small set of stable existing specs the blocking smoke set.
- Remove fixed `waitForTimeout` calls from the specs moved into the smoke set.
- Stop E2E use of `__lamnaDevOrbitSample` so FPS cannot be synthesised.

Exit criteria:

- A deliberately failing server unit test fails CI.
- Coverage numbers appear in CI artifacts.
- Smoke set is blocking and green for five consecutive runs.

## Phase 1: inspector, monitor and harness

Effort: about 2 to 3 weeks.

Deliverables:

- `web/src/qa/sceneInspector.ts`, `planInspector.ts`, `QaSceneProbe.tsx` behind `VITE_QA_INSPECTOR=1`, registered on `main`, `elevation` and `section` canvases.
- Production-bundle check that `__lamnaQA` is absent.
- `e2e/support/inspector.ts`, `monitor.ts`, `stable-wait.ts`, allowlists.
- Monitor fixture applied to every E2E spec.
- `e2e/specs/persistence/`: round trip, 412 conflict, version restore.
- Twin fixtures for the main geometry fixtures.
- `server/test/fault/`: fake render worker, stub LamnaPlus server, outbox race helper, fake-timer utilities.
- Component-test helpers for R3F with `@react-three/test-renderer`.

Exit criteria:

- Inspector unit tests pass; inspector absent from production build.
- Persistence suite blocking on pull requests.
- At least one fault-injection test per harness component.
- Monitor fixture catches a seeded `console.error` in a self-test.

## Phase 2: critical risks and visual baseline

Effort: about 3 to 4 weeks.

Deliverables, each starting as a failing test where the defect is real:

- R-01 render-credit split, refund and retry matrix.
- R-02 render frozen to enqueued revision.
- R-03 collaboration restart, nightly `@live`.
- R-04 GLB world transforms, rotation, floors and materials.
- R-05 arc-wall DXF, IFC, sections, auto-dimensions and openings.
- R-06 selection highlight isolation through inspector.
- R-09 constraints through UI.
- R-10 twin-fixture parity across 3D, GLB, cutlist, sections and IFC.
- R-11, R-13, R-14 factory release, outbox race and render watchdog.
- R-20 one gesture equals one undo.
- 2D and 3D selection, snapping and manipulation parity.
- Visual baselines in the Linux container: plan, 3D and front elevation for three fixtures.
- Integration tests for quote, catalog, material, custom-module and admin routes with tenant and role matrices.
- Full regression E2E made blocking on main.

Exit criteria:

- Every Critical risk has an automated test, passing or tracked as a known failing bug.
- Visual core set blocking on pull requests with fewer than 1 percent false failures over two weeks.
- Top-20 areas 1 to 16 and 19 covered.

## Phase 3: advanced coverage (optional)

Effort: about 3 to 4 weeks.

Deliverables:

- Perf and stress specs: 50, 200 and 500 modules; create and delete leak cycles; material cache growth (R-07, R-08).
- Perf trend in `run-summary.json` and alerting on regression.
- Export oracles: GLB with `GLTFLoader`, IFC with `web-ifc`, DXF with `dxf-parser`.
- Firefox and WebKit nightly projects.
- `@axe-core/playwright` report on shell and dialogs.
- React Profiler rerender trend for large components (R-21).
- Blocking high-severity security audit once baseline is clean.

Exit criteria:

- Nightly workflow green or triaged for ten consecutive nights.
- Leak tests show geometry and texture counts return near baseline.
- Export oracles cover R-04, R-05, R-17 and R-18.

## Phase 4: AI exploratory loop (optional)

Effort: about 1 to 2 weeks to set up, then ongoing.

Deliverables:

- Charter template and first charters in `qa/charters/`:
  - Curved walls with doors and windows, then export.
  - Kitchen L-layout with corners, then cutlist and CNC.
  - Two-user editing with reloads.
  - Material-heavy room with long session.
  - Undo and redo stress across tools.
- Agent runner instructions for Playwright MCP or Cursor browser tool, with inspector and monitor access.
- Report template in `qa/reports/exploratory/`.
- Triage workflow: confirmed finding becomes a deterministic spec before fixing.

Exit criteria:

- Five charters run at least once.
- At least one confirmed finding converted into a regression spec.
- Token and time budget recorded per run.

## Later extensions

- Mobile application tests (`apps/mobile`).
- SketchUp add-in import tests (`addins/sketchup`).
- Server load testing with k6 or Artillery.
- Hosted visual review service if baseline review becomes a bottleneck.
- Storybook component catalogue with visual tests.

## Dependencies and risks for the roadmap

- Visual determinism depends on SwiftShader and the pinned container; GPU differences outside it will cause noise.
- Collaboration restart tests need a controllable server process in CI.
- Some Phase 2 tests will fail because the defects are real. Those failures should be tracked as bugs, not deleted or weakened.
- Inspector must stay out of production bundles; the bundle check is mandatory before Phase 1 ships.
