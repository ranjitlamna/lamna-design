# Tasklist — SketchUp-style Design Screen + Cabinet Vision Production Flow

> Companion to plan `sketchup_ux_+_cv_factory_flow`. Each task has explicit **pass criteria** so verification can be matched mechanically. Mark `[x]` only when ALL pass criteria for that task are met.
>
> Conventions:
> - "Design" = `lamna-design` repo. "Plus" = `lamnaplus` repo.
> - Every phase ends with: lints clean on edited files, `tsc --noEmit` clean (web and/or server as touched), targeted vitest green, `TASKS.md` + this file updated, `graphify update .` run.
> - Cross-repo contract changes (nest API, factoryJobId, scan events) must land in BOTH repos in the same phase, with `lamnaplus/docs/architecture/engine-consolidation/` docs synced.

---

## Track A — SketchUp look-and-feel (lamna-design web)

### A1. Muscle-memory layer (input parity)

**Goal:** A SketchUp user's hands work unchanged — same mouse buttons, same single-key tools — without breaking existing Lamna users.

#### A1.1 Keymap profiles
- [x] Add `keymap: 'lamna' | 'sketchup'` to `web/src/stores/workspace.store.ts` (persisted; default `'lamna'`). *(2026-06-12)*
- [x] Refactor `web/src/hooks/useKeyboardShortcuts.ts` so `SHORTCUTS` resolves per profile. SketchUp profile bindings: *(2026-06-12 — `web/src/lib/keymaps.ts`)*
  - `Space` = select, `M` = move, `Q` = rotate, `S` = scale, `P` = push/pull (massing), `L` = line (wall), `R` = rectangle, `T` = tape measure (measure tool), `B` = paint (materials apply), `Z` = zoom extents, `Shift+Z` = zoom window, `H` = pan, `O` = orbit.
  - Existing Lamna profile unchanged byte-for-byte (snapshot the current `SHORTCUTS` in a test).
- [x] `ShortcutsDialog.tsx` renders the active profile's bindings, with a profile switcher. *(2026-06-12)*
- [x] Keymap toggle exposed in TopRibbon or settings; persists across reload. *(2026-06-12 — TopRibbon select + SketchUpToolbar)*

**Pass criteria:**
1. Unit test: with `keymap='sketchup'`, dispatching `keydown M` sets active tool to `move`; `keydown Space` sets `select`; with `keymap='lamna'` the legacy map is byte-identical to pre-change snapshot.
2. Switching profile updates ShortcutsDialog contents without reload.
3. No single-key shortcut fires while focus is in an input/textarea/contenteditable (regression guard test).
4. `localStorage` round-trip: set sketchup, reload, profile still sketchup.

#### A1.2 Mouse parity
- [x] 3D (`Preview3D.tsx`): drei `OrbitControls` `mouseButtons` remapped — middle-drag = orbit, Shift+middle-drag = pan, wheel = zoom. Left button reserved for tools. Applies only when `keymap='sketchup'` (lamna profile keeps current drei defaults). *(2026-06-13 — `sketchupMouse.ts` + `MiddleOrbitNavSync`)*
- [x] 2D (`FloorPlan.tsx`): middle-mouse-drag pans the Konva stage in both profiles (non-destructive addition). *(2026-06-13 — middle pan skips tool handlers on up/down)*

**Pass criteria:**
1. With sketchup keymap, left-drag in 3D does NOT orbit (tools receive the event); middle-drag orbits; Shift+middle pans.
2. With lamna keymap, existing left-drag orbit behavior unchanged.
3. Middle-drag on plan canvas pans without changing the active tool; releasing restores tool state.
4. No `contextmenu`/auxclick default leaks (middle-click paste on Linux guarded with `preventDefault`).

#### A1.3 Zoom extents (real implementation)
- [x] Plan: bounds fit via `web/src/lib/planBounds.ts` (`boundsForRoom` + `cameraForBounds`, 10% margin) — unit tested. *(2026-06-12)*
- [x] 3D: camera fit to scene bounds preserving orbit direction (`sceneBounds3d.ts` + `applyFitPerspectiveCamera`). *(2026-06-12)*
- [x] Wire `Z` key (both profiles), ToolRail zoom button, SketchUpToolbar button. Shift+Z = zoom window box on plan. *(2026-06-12)*

**Pass criteria:**
1. Unit test: `zoomToFit` over a known wall set returns scale/offset that contains all points with margin (assert numerically).
2. Pressing `Z` (sketchup profile) or clicking the rail zoom button visibly reframes both plan and 3D; works with empty room (no-op, no crash).
3. No remaining `TODO`/stub references for the zoom tool (`grep zoom` in `tools/`).

#### A1.4 Tool persistence
- [x] Stage changes (`setActiveStage`) and view-mode changes no longer reset active tool to `select`, except when the tool is unavailable in the new context (then fall back to `select`). *(2026-06-12 — `sanitizeToolForView` in `toolContext.ts`, tested)*

**Pass criteria:**
1. Test: activate `wall` tool, switch stage design→customize→design, tool is still `wall`.
2. Activating a 3D-only tool then switching to plan view falls back to `select` (no dead tool state).

---

### A2. Move / Rotate / Scale tools + VCB measurement input

**Goal:** SketchUp's core manipulation triad with inference snapping and typed exact values.

#### A2.1 MoveTool
- [x] `MoveTool.tsx`: click-pick + ghost preview + inference snap; arrow axis lock; Esc cancel via `resetMoveTool`. *(2026-06-13)*
- [x] Module/column/wall moves via `placeModule` / rigid wall translate; multi-select rigid translate. *(2026-06-13)*
- [x] Doors/windows slide along host wall with position clamping (same constraints as DoorTool/WindowTool). *(2026-06-13)*

**Pass criteria:**
1. [x] Test: move commits one undo step; Ctrl+Z restores prior x/y. *(2026-06-13)*
2. [x] Inference: endpoint snap via parametric engine during move (`MoveTool.test.ts`). *(2026-06-13)*
3. [x] Axis lock: right-arrow lock moves only on X. *(2026-06-13)*
4. [x] Multi-select keeps relative offsets. *(2026-06-13)*

#### A2.2 RotateTool
- [x] `RotateTool.tsx`: center → ref → sweep; 15°/45°/90° snap; zundo atomic group commit. *(2026-06-13)*
- [x] Multi-select group rotation around common center (rigid-body). *(2026-06-13)*

**Pass criteria:**
1. [x] Test: typed 45° + undo restores orientation. *(2026-06-13)*
2. [x] Live angle in HUD during sweep. *(2026-06-13)*
3. [x] Multi-select rigid-body rotation assert. *(2026-06-13)*

#### A2.3 ScaleTool
- [x] `ScaleTool.tsx`: two-click corner uniform scale (opposite corner fixed); catalog module toast exclusion. *(2026-06-13)*

**Pass criteria:**
1. [x] Decor corner scale changes scale proportionally, one undo step. *(2026-06-13)*
2. [x] Catalog module scale shows toast, no state change. *(2026-06-13)*

#### A2.4 VCB (measurements box)
- [x] `MeasurementHUD` + `applyVcbEnter`: wall length, move mm, rotate degrees; Esc clears draft. *(2026-06-13)*

**Pass criteria:**
1. [x] Wall `3000` Enter → 3000 mm. *(2026-06-13 — `applyVcbEnter.test.ts`)*
2. [x] Move `250` Enter → 250 mm displacement. *(2026-06-13)*
3. [x] Rotate `45` commits 45°. *(2026-06-13)*
4. [x] No in-flight action → safe no-op. *(2026-06-13)*

#### A2.5 3D rotate gizmo
- [x] drei `TransformControls` (rotate mode, Y-axis constrained) attaches to selected module in `Preview3D`; drag updates `module.orientation` live and commits one undo step on release (temporal pause/resume). Move tool also gets an XZ translate gizmo routed through `placeModule`. *(2026-06-12 — `ModuleTransformGizmo`)*

**Pass criteria:**
1. Gizmo appears only when a module is selected and tool is `rotate` (or selection in sketchup profile with `Q`).
2. Orientation in plan view matches 3D gizmo result after commit (both read same store value).
3. OrbitControls disabled during gizmo drag (no camera fight).

---

### A3. Single-viewport "SketchUp" layout + Scenes + Trays

**Goal:** Optional layout preset that looks and flows like SketchUp: one big viewport, toolbar, scene tabs, right tray.

#### A3.1 Layout mode
- [x] `layout: 'staged' | 'sketchup'` in workspace store (persisted); toggle in TopRibbon Edit menu. *(2026-06-13 — `design.tsx` switches `StagedLayout` / `SketchUpLayout`)*
- [x] SketchUp mode: full-bleed CenterStage, toolbar, scene tabs, right tray; staged restores `DockManager` + `StageBar`. *(2026-06-13 — `StagedLayout.tsx`)*
- [x] Staged mode untouched — layout choice persisted in workspace store v18.

#### A3.2 Scenes (camera bookmarks → full scenes)
- [x] Extended bookmark schema (`layerVisibility`, `editorViewMode`, `sectionPlaneId?`) with Zod backward-compat tests. *(2026-06-12)*
- [x] Scene tab strip + tray `ScenesPanel` mirror bookmarks. *(2026-06-13)*
- [x] "Add scene" captures current view via `saveSceneOrToast`.

#### A3.3 Right tray
- [x] Tray hosts Entity Info, Materials, Tags, Scenes, Outliner, Components via panel registry. *(2026-06-13 — `SketchUpTray` + `OutlinerPanel`)*
- [x] Tray sections individually collapsible; open sections + width/collapse persisted (`trayOpenSections`, v17+).

---

## Track B — Cabinet Vision-inspired production flow

### B1. Beam saw + panel saw cutting layouts (USER PRIORITY — first B phase)

**Goal:** Best-in-class guillotine optimization for both saw types alongside existing CNC nesting, with ordered cut sequences and printable diagrams.

#### B1.1 Guillotine optimizer in shared engine
- [x] New `guillotineNesting.ts` in `lamnaplus/packages/cutlist-engine/`: algorithm id `guillotine-strip@1`. *(2026-06-13)*
  - Strip generation: group parts by shared dimension; rip-level placement then crosscut placement.
  - Inputs: parts (w/h/qty/grain/canRotate), sheet size, kerf mm, trim margins, machine mode.
  - `machine: 'beam-saw'` → strict 2-stage (full-length rips, then crosscuts only). `machine: 'panel-saw'` → 3-stage allowed (head cuts permitted).
  - Objective: minimize waste %, tie-break on fewer total cuts. Grain-locked parts never rotated.
  - Output shape matches existing nesting result contract (boards, placements, waste) + `cuts[]` (ordered: stage, axis, position, length).
- [x] Deterministic: same input → same output (no `Math.random` without seeded fallback). *(2026-06-13)*

**Pass criteria:** *(B1.1 — met 2026-06-13; through-cut validator extended 2026-06-13)*
1. Golden tests (≥3 fixtures per machine mode) with asserted max waste % — kitchen + compact fixtures + grain locks in `guillotineNesting.test.ts`.
2. Beam-saw output verified guillotine-valid programmatically via `validateGuillotineLayout`.
3. Grain-locked part never appears rotated (assert).
4. Kerf honored per strip (validator).
5. Determinism test: two runs deep-equal.

#### B1.2 Machine mode through the nest API (cross-repo contract)
- [x] Plus `optimizerController.js`: accept `machine` param; route `beam-saw`/`panel-saw` to `guillotine-strip@1`, default (`cnc-router`/absent) keeps `maxrects-bssf@1`/`trueshape-simple@1`. Backward compatible — old clients unaffected. *(2026-06-13)*
- [x] Design proxy `server/src/routes/v1/nesting.ts`: pass `machine` through; zod-validate enum. *(2026-06-13)*
- [x] `web/src/hooks/useNesting.ts`: machine selector plumbed; local fallback also supports guillotine via the shared engine import. *(2026-06-13 — CutlistPanel + Manufacturing UI)*
- [x] Update `lamnaplus/docs/architecture/engine-consolidation/` (cutlist/nesting contract doc) with the new param and algorithm id. *(2026-06-13)*
- [x] OpenAPI regenerated (`npm run openapi:generate` + `openapi:check` parity stays green). *(2026-06-13)*

**Pass criteria:**
1. [x] Plus API test: `POST /optimizer/nest` with `machine: 'beam-saw'` returns `algorithm: 'guillotine-strip@1'` and a `cuts[]` array; without `machine` returns the legacy algorithm (regression). *(2026-06-13)*
2. [x] Design route test: invalid `machine` value → 400; valid value proxied verbatim. *(2026-06-13 — `nesting.test.ts`)*
3. [x] Local fallback path (Plus unreachable) produces a guillotine layout for saw modes (web test with mocked network failure). *(2026-06-13 — `useNesting.test.ts`)*
4. [x] `openapi:check` parity count unchanged-or-higher, exit 0. *(2026-06-13)*
5. [x] Both repos + contract doc updated in the same phase (grep `guillotine-strip@1` hits in design server, plus backend, engine, and docs). *(2026-06-13)*

#### B1.3 Cut sequence + printable diagrams
- [x] Link `sawingOrder.ts` to guillotine layouts: numbered cut list per sheet (cut #, stage, axis, offset mm, parts released). *(2026-06-13 — `guillotineCutList*` + `validateGuillotineCutCoverage`)*
- [x] Cutting diagram render (SVG) per sheet: parts labeled with part id + dims, cut lines numbered, kerf shown; print stylesheet. Surfaced in Design `CutlistPanel` nesting tab AND Plus optimizer page. *(2026-06-13)*

**Pass criteria:**
1. [x] Every placement in a layout is released by exactly one cut in the sequence (validator test). *(2026-06-13)*
2. [x] SVG snapshot test for one fixture (stable, deterministic ids). *(2026-06-13)*
3. [x] Print: diagram + cut list fit A4 portrait per sheet (manual check once, then CSS locked). *(2026-06-13 — `GUILLOTINE_DIAGRAM_PRINT_CSS`)*

#### B1.4 Retire legacy guillotine UI
- [x] `CutlistOptimizerPage.tsx` (Plus) calls `POST /optimizer/nest` with machine selector (cnc-router / beam-saw / panel-saw); persists results to `CutlistLayoutRun`/`Board`/`Placement` with the `algorithm` field. *(2026-06-13)*
- [x] Remove `guillotinePacking.ts` imports; delete the file once zero references (grep gate). *(2026-06-13 — ~1700 lines removed; types split to `optimizerTypes.ts`, nest via `optimizerNestApi.ts`)*

**Pass criteria:**
1. [x] `grep guillotinePacking` in lamnaplus → zero code matches (docs only). *(2026-06-13)*
2. [x] Optimizer page run for each machine mode persists a `CutlistLayoutRun` with correct `algorithm` (API/integration test or manual checklist with screenshot). *(2026-06-13 — controller tests beam-saw + panel-saw)*
3. [x] Existing saved layout runs still load (read path backward compatible). *(2026-06-13)*

---

### B2. Unified Job flow (CV Job > Room > Cabinet > Parts)

#### B2.1 Job tree panel
- [x] `JobTreePanel` (produce stage): tree design → rooms → modules → parts; status chips from WO + cut coverage. *(2026-06-13)*
- [x] Module node click selects + frames; parts listed from `generateCutlist()`.

#### B2.2 One-click "Release to factory"
- [x] `release-to-factory.service.ts`: WO + `pushFullJobTreeCutlist` + label batch to linked **LamnaPlus project**; shared `factoryJobId` for scan routing (not Plus Jobwork). *(2026-06-13)*
- [x] Route `POST /designs/:id/release-to-factory` + confirmation UI in `JobTreePanel`.
- [x] Idempotent on designId + pinned revision.

#### B2.3 Scan loop closure (TASKS.md 2.5)
- [x] `label-scan.service.ts` + `lamnaplus-events.ts`: `label.scan` → `markPanelCut` → WO `edging` when all panels cut. *(2026-06-13)*
- [x] Dedup by `scanId` via `mes-usage` `label.scan` ledger row.

#### B2.4 Design ↔ Plus production sync (no manual cutlist for Design modules)
- [x] Canonical production rows: `production-cutlist.service.ts` (`generateCutlist` + `applyMfgRules` + scripts). *(2026-06-13)*
- [x] Unified LP panel mapper with edge banding: `lp-panel-mapper.service.ts`. *(2026-06-13)*
- [x] Auto-ensure materials/laminates in Plus catalog: `lp-material-sync.service.ts` + `POST /lamnaplus/materials/ensure`. *(2026-06-13)*
- [x] Live sync: mfg rules + edge banding + auto-create missing materials before cutlist replace. *(2026-06-13)*
- [x] Push/release: name-based material resolve + auto-create (retire `LamnaPlusMaterialMap` path). *(2026-06-13)*
- [x] Fix Plus `POST /materials` from Design create form (wood_type + laminate_name composite). *(2026-06-13)*
- [x] `module.displayName` → Plus `SpaceItem.name` (shop-readable module names). *(2026-06-13)*
- [x] Plus orchestration after push: optimize + labels + layout-runs (single handoff button). *(2026-06-13)*
- [x] Plus catalog webhooks → invalidate Design material queries (rename sync). *(2026-06-13)*
- [x] Manual cutlist in Plus UI unchanged — additive rows on same project/spaces. *(2026-06-13 — replace deletes tracked Design row ids only)*
- [x] Plus-only labels: Design `labels.ts` requires Plus mint; no local `rowsToLabels` fallback; station resolves v1 QR via `/lamnaplus/labels/resolve-station`. *(2026-06-13)*
- [x] Plus-only scans: `label.scan` webhook → `label-scan.service.ts` (unchanged); station docs + v1 resolver. *(2026-06-13)*
- [x] Plus-only production BOQ: proxy `GET /lamnaplus/projects/:id/boq-sections`; manufacturing route uses Plus when linked. *(2026-06-13)*

---

### B3. Construction methods (CV method library)

- [x] `ConstructionMethod` Prisma model (Design server, org-scoped): name, carcassMaterial, backMaterial, edgebandSpec (per edge role), hardware list (SKU + qty per part type), machining defaults. CRUD route `/v1/construction-methods` (designer role). *(2026-06-13)*
- [x] Assignment: per cabinet type (default map), overridable per room and per job. Resolution order: job > room > cabinet-type > org default. *(2026-06-13)*
- [x] `generateCutlist()` (via `mfgRules.ts` extension) resolves the method → row materials, edgeband fields, hardware explosion into a pick list section of the cutlist/BOM. *(2026-06-13 — `production-cutlist.service.ts` + `constructionMethods.ts`)*
- [x] Methods panel UI (produce stage): list + detail editor. Seeded defaults reproduce current behavior exactly (no silent output change for existing designs). *(2026-06-13 — `MethodsPanel.tsx`)*

**Pass criteria:**
1. [x] Cutlist golden test: design with NO methods configured produces byte-identical cutlist rows to pre-B3 output (seed = current defaults). *(2026-06-13 — `production-cutlist.service.test.ts`)*
2. [x] Assigning a method with PU-painted carcass changes only the targeted rows' material (diff-scoped test). *(2026-06-13 — `constructionMethods.test.ts`)*
3. [x] Hardware explosion: fixture cabinet with method yields expected pick list (SKUs × qty asserted). *(2026-06-13)*
4. [x] Resolution order test: job-level override beats room-level beats type default. *(2026-06-13)*
5. [x] CRUD route: non-designer role → 403; org isolation (org A cannot read org B methods). *(2026-06-13 — route middleware + service org scope)*

---

### B4. Machine output hardening

- [x] Saw cut sequences + diagrams (B1.3) attached as WO artifacts via `cnc-bundle.service.ts` flow. *(2026-06-13 — `buildSawLayoutAppendix` appended on WO CNC bundle)*
- [x] CNC validation fixtures for Biesse CIX and SCM alongside Homag in `docs/cnc-validation/fixtures/`; `postprocessor.golden.test.ts` extended. *(2026-06-13)*
- [x] S2M groundwork (design only this phase): `MachineQueue` table sketch + station job-pull API design documented in `docs/` — NO implementation yet. *(2026-06-13 — `docs/s2m-machine-queue-design.md`)*

**Pass criteria:**
1. [x] WO detail shows saw artifacts for a released job with saw-mode layouts (integration test or manual checklist). *(2026-06-13 — `cnc-bundle.service.test.ts` + WO route append)*
2. [x] Golden tests pass for Homag + Biesse + SCM fixtures (≥1 fixture each, byte-stable output). *(2026-06-13)*
3. [x] S2M design doc exists with schema + API sketch + open questions; explicitly marked not-implemented in TASKS.md. *(2026-06-13)*

---

## Phase exit checklist (every phase)

- [ ] `ReadLints` clean on all edited files.
- [ ] Design: `npx tsc --noEmit` (web + server as touched) exit 0.
- [ ] Design: `npm run test:unit` (server) and `npx vitest run` (web) green.
- [ ] Plus (if touched): `node --check` on edited JS, relevant backend tests green.
- [ ] Engine (if touched): cutlist-engine test suite green including new golden fixtures.
- [ ] OpenAPI parity (`openapi:generate` + `openapi:check`) exit 0 when Design routes changed.
- [ ] `TASKS.md` and this file updated with `[x]` + date.
- [ ] `graphify update .` run.
- [ ] Cross-repo doc sync done when contracts changed.

## Suggested order

1. **B1** (user priority: saw optimization) → 2. **A1** → 3. **A2** → 4. **B2** → 5. **A3** → 6. **B3** → 7. **B4**

Tracks A and B are independent; interleave as above so saw layouts land first while UX work proceeds.
