# Lamna Design QA architecture

Status: proposed, for review. Nothing in this document is implemented yet.

Inputs:

- [application-architecture.md](application-architecture.md)
- [feature-inventory.md](feature-inventory.md)
- [technical-risk-register.md](technical-risk-register.md)
- [existing-test-coverage.md](existing-test-coverage.md)

## Goals

- Catch the defects that matter most for an interior-design and manufacturing tool: wrong dimensions, wrong exports, lost work, and wrong money.
- Reuse the existing stack (Vitest, React Testing Library, Playwright) so there is no new runner or licence cost.
- Keep end-to-end tests honest: they drive the real UI, and internal state is only read afterwards.
- Make every layer runnable by an AI agent as well as by a developer or CI.
- Separate what is essential now from what is optional later.

## Application under test

- Web: React 19, Vite, Konva (2D plan), Three.js through React Three Fiber and Drei (3D), Zustand + Immer + zundo (design state and history), TanStack Query (server state).
- Server: Express, Prisma, PostgreSQL, WebSocket + in-memory Yjs, BullMQ + Redis + Blender for renders.
- Shared packages: `@lamna/types`, `@lamna/parametric`, `@lamna/dwg`, `@lamna/api-client`.

Key fact for testing: one compiler, `panelsOf()`, feeds 3D, cutlist, elevation and Blender boxes. Parity tests can therefore compare outputs from a single source of truth.

## Layer overview

```mermaid
flowchart TB
  subgraph essential [Essential]
    unitL["Unit: Vitest"]
    compL["Component: Vitest + RTL"]
    integL["Integration: Vitest + Supertest + Postgres"]
    faultL["Server fault-injection harness"]
    e2eL["E2E: Playwright real UI"]
    inspL["Read-only scene and plan inspector"]
    monL["Console, network and pageerror monitor"]
    saveL["Save and load round trip"]
    visL["Visual regression: Playwright screenshots"]
  end
  subgraph advanced [Optional advanced]
    perfL["Performance and stress"]
    exportL["Export oracles: GLB, IFC, DXF"]
    xbL["Firefox and WebKit"]
    a11yL["Accessibility scan"]
    aiL["AI exploratory agent"]
  end
  e2eL --> inspL
  e2eL --> monL
  e2eL --> visL
  saveL --> inspL
  perfL --> inspL
  exportL --> inspL
  aiL --> inspL
  aiL --> monL
```

## Core rule: real UI first, inspection second

1. End-to-end tests change the application only through real user input: Playwright `click`, `fill`, `press`, `mouse`, drag-and-drop and file chooser.
2. After the interaction, tests may read internal state through the inspector to assert what the UI cannot show precisely (for example, exact world-space bounds in millimetres).
3. The inspector cannot change state. It has no setters, no store access that writes, and returns only plain JSON copies.
4. Direct store seeding is allowed only in component and unit tests, never in E2E specs. Server-side API seeding through mocked or live routes is allowed for preconditions (for example, loading a fixture design), because it mirrors what the server would return.

## Layer details

### Unit tests (essential)

- Tool: Vitest.
- Scope: `packages/parametric`, `packages/dwg`, `packages/types` helpers, `server/src/**` services and libraries, `web/src/lib`, `web/src/stores`, tool helpers under `web/src/components/floor-plan/tools`.
- Style: pure functions, golden files for CNC and drawing output, table-driven cases for geometry.
- Coverage: `@vitest/coverage-v8`, per-package thresholds that start at the measured baseline and ratchet upward.
- Required fix: run `server/vitest.unit.config.ts` (`src/**/*.test.ts`) in CI. Today it is excluded.

### React component tests (essential)

- Tools: Vitest, React Testing Library, `@testing-library/user-event`, jsdom (already configured in `web/vite.config.ts`).
- Scope: inspectors, panels, toolbars, dialogs, catalog cards, command palette, shortcut dialog.
- Rules: query by role and label; use `user-event`; no snapshot tests of large DOM trees.
- R3F components: use `@react-three/test-renderer` to assert scene-graph shape (object count, `userData`, transforms) without pixels. jsdom has no WebGL, so pixel output belongs to the visual layer.

### Integration tests (essential)

- Tools: Vitest, Supertest, PostgreSQL from `docker-compose.test.yml`, existing `server/test/global-setup.ts`.
- Scope: every route family with tenant, auth and role matrices; design versioning, ETag and 412 conflicts; render job lifecycle; factory release; outbox.
- Client contract: generated `packages/api-client` types are already checked for drift in CI; integration tests assert response shapes against the same OpenAPI schema.

### Server fault-injection harness (essential)

Targets risks R-01, R-02, R-11, R-13 and R-14.

- Fake render worker: can block, fail, crash, or produce no artifact at a chosen step.
- Stub LamnaPlus server: a local HTTP server that fails at call N, times out, or returns duplicate ids.
- Clock control: Vitest fake timers for outbox back-off and stuck-job timeouts.
- Two-worker race: two outbox workers started against one database row to detect duplicate external calls.

### Browser end-to-end tests (essential)

- Tool: Playwright, existing `playwright.config.ts`, existing helpers in `e2e/helpers/`.
- Modes:
  - Mocked API (default for pull requests): uses `mock-api.ts` and `presence-ws-mock.ts`.
  - Live API (`@live` tag, nightly): uses `live-api.ts` against real server and database.
- Waiting: no fixed `waitForTimeout`. Use web-first assertions and `waitForSceneStable()` from the inspector helper.
- Selectors: `getByRole`, `getByLabel`, `getByTestId`. Canvas interactions use coordinates derived from inspector screen projections, not hard-coded pixels.

### Read-only scene and plan inspector (essential)

See the dedicated section below.

### Console, network and page-error monitor (essential)

A Playwright fixture attached to every E2E test:

- Fails the test on any `pageerror`.
- Fails on `console.error` unless the message matches `e2e/support/allowlists/console.json`.
- Fails on HTTP 4xx or 5xx unless listed in `e2e/support/allowlists/network.json`.
- Records WebGL context-lost events.
- Attaches the collected log to the Playwright report on failure.

### Save and load validation (essential)

- Round trip: real UI edit, then autosave or Save, then page reload, then compare `designSummary()` hash and inspector snapshot before and after.
- Conflict: two browser contexts on one design; second save must surface the 412 conflict UI and must not overwrite.
- Restore: restore a prior version through the UI; assert the hash equals the stored version.
- Twin fixtures (R-10): every geometry fixture exists as top-level `rooms` and as `floors[].rooms`. Both must produce identical inspector and output results.
- Collaboration restart (R-03, nightly `@live`): two contexts, edit, block REST autosave via route interception, restart server, reconnect, compare both clients.

### Visual regression (essential, small core set)

- Tool: Playwright `toHaveScreenshot`.
- Baselines: generated only inside the pinned `mcr.microsoft.com/playwright` Linux image, stored in `e2e/specs/visual/__screenshots__/linux/`. Windows and macOS developers run visual specs through the same container.
- Determinism:
  - Fixed viewport and `deviceScaleFactor: 1`.
  - WebGL through SwiftShader (`--use-angle=swiftshader`).
  - Animations disabled, caret hidden.
  - Fixed camera presets loaded through the UI view switcher (Top, Front, Isometric).
  - HUD, clock, presence avatars and FPS badges masked.
  - Per-view `maxDiffPixelRatio` (plan 0.001, 3D 0.01).
- Core set on pull requests: plan, 3D and front elevation for two or three fixtures. Full set on merge to main.

### Performance and stress (optional advanced)

- Fixtures: generated designs with 50, 200 and 500 modules, plus a texture-heavy material set.
- Measurements: inspector `perf()` and `renderer()`, Chrome DevTools Protocol `Performance.getMetrics`, `HeapProfiler` heap size.
- Leak checks (R-07, R-08): create then delete objects N times through the UI; geometry, texture and heap counts must return near baseline.
- Policy: run nightly, trend in reports, alert on regression. Promote to a gate once stable.
- Removes the synthetic `__lamnaDevOrbitSample` path from E2E use so FPS cannot be faked.

### Export oracles (optional advanced)

- GLB: parse with Three.js `GLTFLoader` in Node; compare node count, world bounds, rotation and material names with the inspector snapshot (R-04).
- IFC: parse with `web-ifc`; check walls, openings, slabs and storeys (R-05, R-17).
- DXF: parse with `dxf-parser`; check arc entities, opening positions and layer names (R-05).
- Cutlist and CNC: existing golden tests remain the oracle.

### Cross-browser (optional advanced)

- Add Playwright `firefox` and `webkit` projects, nightly only.
- Visual baselines remain Chromium-only to avoid triple maintenance.

### Accessibility (optional advanced)

- `@axe-core/playwright` scan of the shell, main panels and dialogs.
- Report only at first; gate on new serious violations later.

### AI-driven exploratory testing (optional advanced)

- Agent: an LLM agent driving Playwright through the Playwright MCP server or the Cursor browser tool.
- Input: a charter file in `qa/charters/`, for example "curved walls with doors and windows, then export DXF".
- Allowed actions: real UI only. The agent may read `window.__lamnaQA` and the monitor log as oracles.
- Output: `qa/reports/exploratory/<date>-<charter>.md` with steps, observations, inspector snapshots, screenshots, console excerpts and a suspected severity.
- Loop: human triage, then each confirmed bug becomes a deterministic Playwright spec before it is fixed.
- Budget: weekly or on demand, capped run time and token budget, never blocks a pull request.

## Read-only Three.js inspector

### Purpose

Give tests and agents a precise, read-only view of the rendered scene after a real UI interaction. It answers questions such as "is the cabinet really 600 mm wide in world space", "did only one cabinet highlight", and "did GPU memory return to baseline".

### Placement

- `web/src/qa/sceneInspector.ts`: pure snapshot functions that take a `THREE.Scene`, a `WebGLRenderer` and store getters.
- `web/src/qa/QaSceneProbe.tsx`: a component mounted inside each R3F `<Canvas>` that registers the scene and renderer by canvas id.
- `web/src/qa/planInspector.ts`: read-only snapshots of the Konva stage for the 2D plan.
- Canvas ids: `main` (`Preview3D`), `elevation` (`ElevationView`), `section` (`SectionView`).

### Build gate

- Active only when `VITE_QA_INSPECTOR=1`.
- Loaded through a dynamic import inside `if (import.meta.env.VITE_QA_INSPECTOR === '1')`, so production bundles do not contain it.
- CI check: build production, then fail if the string `__lamnaQA` appears in `web/dist`.

### Exposure

- `window.__lamnaQA` is created with `Object.freeze`.
- Every method returns a fresh `structuredClone`-safe JSON object. No live `THREE` objects, no functions, no store references.
- Units: millimetres for positions and sizes (converted from Three.js metres), degrees for rotations.

### API

```ts
interface LamnaQA {
  version: 1;
  canvases(): string[];
  scene: {
    objects(canvasId: string, filter?: { type?: string; moduleId?: string; roomId?: string; visibleOnly?: boolean }): QaObject[];
    counts(canvasId: string): QaCounts;
    screenPoint(canvasId: string, moduleId: string): { x: number; y: number } | null;
  };
  plan(): QaPlanNode[];
  selection(): { designStoreIds: string[]; workspaceSelection: unknown; consistent: boolean };
  renderer(canvasId: string): QaRendererStats;
  perf(): QaPerf;
  store: { designSummary(): QaDesignSummary };
}

interface QaObject {
  uuid: string;
  name: string;
  type: string;
  lamnaModuleId?: string;
  lamnaRoomId?: string;
  visible: boolean;
  positionMm: [number, number, number];
  rotationDeg: [number, number, number];
  scale: [number, number, number];
  worldBoxMm: { min: [number, number, number]; max: [number, number, number] };
  geometry: { type: string; vertexCount: number; sizeMm: [number, number, number] };
  material: { uuid: string; name: string; color: string; mapUrl?: string; emissive: string; emissiveIntensity: number }[];
}

interface QaCounts {
  byType: Record<string, number>;
  byModuleId: Record<string, number>;
  uniqueMaterials: number;
  uniqueTextures: number;
  uniqueGeometries: number;
}

interface QaRendererStats {
  geometries: number;
  textures: number;
  calls: number;
  triangles: number;
  programs: number;
  pixelRatio: number;
  contextLost: boolean;
}

interface QaPerf {
  frameMsP50: number;
  frameMsP95: number;
  longTasks: number;
  jsHeapUsedMb?: number;
}

interface QaDesignSummary {
  revision: number;
  floors: number;
  rooms: number;
  modules: number;
  walls: number;
  openings: number;
  stateHash: string;
}

interface QaPlanNode {
  id: string;
  kind: 'module' | 'wall' | 'door' | 'window' | 'dimension';
  stageIndex: number;
  visible: boolean;
  boundsMm: { x: number; y: number; width: number; height: number };
  selected: boolean;
}
```

`plan()` reads `Konva.stages` and returns nodes whose Konva `name` carries a `qa:<kind>:<id>` token (`web/src/qa/planNodeName.ts`). The root node of each plan shape (`WallShape`, `ArcWallShape`, `DoorShape`, `WindowShape`, `DimensionShape`, `ModuleShape`) sets that name. App code never reads Konva names, so the tag is inert. Bounds are the Konva client rect in stage-local world mm, without stroke, so wall bounds are the centreline.

`stateHash` is a stable hash of a normalized `DesignState` (sorted keys, volatile fields such as timestamps removed). It lets save/load tests prove a perfect round trip.

### Test helper

`e2e/support/inspector.ts` wraps the API with typed functions. Each one calls the API inside `page.evaluate`; Playwright serializes return values, so returning `window.__lamnaQA` itself to the test would drop its methods.

Implemented today:

- `waitForQaInspector(page)`
- `qaDesignSummary(page)`
- `qaSelection(page)`
- `qaPlan(page)`
- `qaRenderer(page, canvasId)`
- `waitForSceneStable(page, canvasId)`: polls until mesh count, revision and state hash stop changing.

Planned (Phase 1):

- `qa.objects(page, canvasId, filter)`, `qa.counts(page, canvasId)`
- `qa.clickModule(page, moduleId)`: projects the module centre to screen coordinates, then performs a real `page.mouse.click` there. Needs `scene.screenPoint`, which returns `null` today.

### Example

```ts
test('selecting one cabinet highlights only that cabinet', async ({ page }) => {
  await openFixture(page, 'kitchen-same-finish');
  await qa.clickModule(page, 'base-1');
  await qa.waitForSceneStable(page, 'main');

  const objects = await qa.objects(page, 'main', { visibleOnly: true });
  const lit = objects.filter((o) => o.material.some((m) => m.emissiveIntensity > 0));
  expect(new Set(lit.map((o) => o.lamnaModuleId))).toEqual(new Set(['base-1']));
});
```

## Tool evaluation

- Vitest: kept. Already used in every workspace; fast; native Vite and TypeScript support.
- React Testing Library: kept. Already installed in `web`; encourages user-facing queries.
- `@react-three/test-renderer`: added. Scene-graph assertions for R3F without WebGL.
- Playwright: kept as the single browser runner. Supports traces, network interception, multiple contexts, CDP and screenshot comparison.
- Cypress: rejected. Duplicates Playwright, weaker multi-context and WebGL support.
- Playwright `toHaveScreenshot`: chosen for visual regression. Free, local baselines, works with the existing runner.
- Percy, Chromatic, Applitools: rejected for now because of recurring cost; possible later upgrade if review workflow becomes a bottleneck.
- Storybook: optional. Useful for isolated component visuals, but not needed for first phases.
- Custom inspector: chosen. Spector.js and Three.js devtools are good for manual debugging but are not assertion-friendly.
- Spector.js: optional manual debugging aid only.
- headless-gl in jsdom: rejected. Unreliable on Windows and CI; pixel tests belong in a real browser.
- `@vitest/coverage-v8`: chosen for coverage.
- `web-ifc`, `dxf-parser`, `GLTFLoader`: chosen as export oracles.
- `@axe-core/playwright`: optional accessibility scanner.
- k6 or Artillery: optional later for server load testing; not in first phases.

## Recommended directory structure

```text
qa/
  application-architecture.md
  feature-inventory.md
  technical-risk-register.md
  existing-test-coverage.md
  qa-architecture.md
  test-strategy.md
  testing-roadmap.md
  bug-severity-guidelines.md
  charters/                    AI exploratory charters
  reports/                     generated summaries (gitignored except README and index)
e2e/
  fixtures/                    design fixtures, twin fixtures, stress generators
  support/
    inspector.ts               typed wrappers over window.__lamnaQA
    monitor.ts                 console, network, pageerror fixture
    stable-wait.ts             waitForSceneStable and friends (currently inside inspector.ts)
    visual.ts                  screenshot defaults and masks
    allowlists/                console.json, network.json
  helpers/                     existing mock-api, live-api, presence-ws-mock
  specs/
    smoke/                     blocking pull-request gate
    regression/                full functional suite
    persistence/               save, load, conflict, restore, collaboration
    visual/                    screenshot specs and __screenshots__/linux
    perf/                      stress and leak (nightly)
    exports/                   GLB, IFC, DXF oracles (nightly)
    live/                      @live real-backend specs
web/src/qa/
  sceneInspector.ts
  planInspector.ts
  QaSceneProbe.tsx
web/src/test/                  RTL setup, R3F test-renderer helpers
server/test/                   integration tests (existing)
server/test/fault/             fake worker, stub LamnaPlus, race helpers
server/src/**/*.test.ts        unit tests (existing, must join CI)
packages/*/src/**/*.test.ts    unit and golden tests (existing)
```

Existing specs in `e2e/` move into `e2e/specs/*` gradually as they are touched. No bulk move.

## Fixture strategy

- Small, named, hand-written fixtures for behaviour (`kitchen-l-shape`, `arc-wall-openings`, `same-finish-kitchen`, `two-floor-house`).
- Every geometry fixture has a twin in the alternate room shape (R-10).
- Generated fixtures for stress, seeded for reproducibility.
- Fixtures live in TypeScript so they are type-checked against `@lamna/types`.

## Essential versus optional summary

Essential:

- Server unit tests in CI and coverage thresholds.
- Unit, component and integration layers.
- Server fault-injection harness.
- Playwright E2E with monitor fixture.
- Read-only scene and plan inspector.
- Save and load round trip, conflict and restore.
- Small visual-regression core set.

Optional advanced:

- Performance and stress trends.
- Export oracles.
- Firefox and WebKit.
- Accessibility scanning.
- AI exploratory agent.
- Hosted visual review service.
- Server load testing.

## Out of scope

- Mobile application (`apps/mobile`).
- SketchUp Ruby add-in (`addins/sketchup`).

Both are listed as later extensions in [testing-roadmap.md](testing-roadmap.md).
