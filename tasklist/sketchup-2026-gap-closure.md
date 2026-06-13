# Tasklist — SketchUp 2026 Gap Closure (Modular + Freeform Furniture)

> Derived from the Lamna Design vs SketchUp 2026 comparison (canvas `sketchup-2026-comparison`, 2026-06-12).
> Goal: keep the modular design-to-factory moat AND close the freeform modeling gaps that block
> turned legs, mouldings, curved fronts, and sculpted furniture.
>
> Conventions (same as `sketchup-ux-cv-factory-flow.md`):
> - Mark `[x]` only when ALL pass criteria for that task are met.
> - Every phase ends with: lints clean on edited files, `tsc -p tsconfig.app.json --noEmit` clean,
>   targeted vitest green, this file + `TASKS.md` updated, `graphify update .` run.
> - Geometry math lives in `packages/parametric` (unit-testable, no React); scene wiring in
>   `web/src/components/preview3d`; plan tools in `web/src/components/floor-plan/tools`.
> - New persisted state in design schema → extend Zod in `packages/types/src/design.ts` with
>   backward-compatible optionals + migration note.

---

## Track F — Freeform modeling core (critical gaps)

### F1. Profile sweep along path ("Follow Me" equivalent)

**Goal:** Sweep a 2D profile along a 3D/plan path → solid mesh. Unlocks mouldings, skirting,
edge profiles, cornices, laminated bends; closed circular path = lathe (turned legs).

- [x] F1.1 `packages/parametric/src/sweep.ts`: `sweepProfile(profile: Vec2[], path: Vec3[], opts)` →
  indexed BufferGeometry-ready arrays (positions/normals/uvs/indices). Support open + closed paths,
  miter joints, segment count for curved paths.
- [x] F1.2 Profile library: `packages/types` `SweepProfile` schema (named built-ins: quarter-round,
  ogee, chamfer, bullnose, rectangle; plus custom point list).
- [x] F1.3 Design schema: `SweepSolid` entity (`profileId|points`, `path`, `materialId`, layer) in
  `packages/types/src/design.ts` + store CRUD in `design.store.ts` (undoable via zundo).
- [x] F1.4 Tool: `sweep` tool id + plan path + 3D edge pick (`Sweep3DLayer` + infer3d).
- [x] F1.5 Render `SweepSolidMesh`, selectable, move/rotate gizmo.
- [x] F1.6 Lathe mode: circular path generator (center + radius + segments) exposed as "Turn" option.

**Pass criteria:**
1. Unit tests: sweep of square profile along L-path → exact vertex count, watertight (each edge shared
   by 2 triangles); lathe of rectangle profile → cylinder-like solid within tolerance.
2. In-app: draw skirting along 3 walls in <5 clicks; turned leg via lathe preset renders and survives
   save → reload (schema round-trip test).
3. Undo collapses one sweep creation to one step.

### F2. Solid booleans (union / subtract / intersect)

**Goal:** Joinery cutouts, hardware pockets, combining shells — on massings, sweep solids, imported meshes.

> Foundation exists: push/pull already runs CSG `SUBTRACTION` via Evaluator in `meshPushPull.ts`
> (TASKS.md 1.1, three-mesh-bvh 0.9.10). This track generalizes it to entity-level boolean ops.

- [x] F2.1 Extract a general wrapper `web/src/lib/csg.ts` (`booleanOp(a, b, op)`) from the existing
  push/pull Evaluator usage, returning merged geometry + material groups; cover UNION + INTERSECT.
- [x] F2.2 Design schema: boolean ops stored non-destructively (`csgOps: [{op, toolEntityRef}]` on the
  target entity) so parametric edits re-evaluate; bake-on-export.
- [x] F2.3 UI: with two solids selected → context action "Subtract / Union / Intersect" (Edit menu +
  right-click in 3D); Esc cancels.
- [x] F2.4 Re-evaluation: editing a parametric target (e.g. cabinet width) replays its csgOps; failures
  toast and skip rather than corrupt.

**Pass criteria:**
1. Unit test: box minus cylinder → genus-1 solid, volume within 1% of analytic value.
2. Subtract a hinge-cup cylinder from a door panel; resize the door; pocket persists at anchored offset.
3. Save/reload round-trips csgOps; export (GLTF) bakes geometry.

### F3. Spline/bezier curves + curved extrusion

**Goal:** Curved fronts, waterfall edges, serpentine worktops.

- [x] F3.1 Plan tool `draft-spline` (Catmull-Rom or cubic bezier, VCB-aware point entry) alongside
  existing draft-line/polyline in `DraftTools.tsx`; snapping integrated with `planSnaps.ts`.
- [x] F3.2 `packages/parametric`: curve sampling utilities (`sampleSpline(points, resolution)`)
  shared by plan render (Konva) and 3D extrude.
- [x] F3.3 "Extrude curve" action: spline + height → curved panel solid (ruled surface, capped);
  feeds F1 sweep as path input too.
- [x] F3.4 Curved wall support audit: ensure arc-wall code paths (`isArcWall`, `arcGeometry`) accept
  spline-approximated walls or document explicitly out of scope. _Out of scope — use sweep/extrude for curved panels; arc walls unchanged._

**Pass criteria:**
1. Unit test: spline through 4 points sampled at resolution n returns n points on-curve (distance < ε).
2. Draw S-curve front, extrude 720 mm, place against cabinet run; renders in plan + 3D; selectable.
3. VCB: typing exact coordinates during spline entry places the point precisely (test via applyVcbEnter).

### F4. 3D inference & snapping upgrade

**Goal:** Precision modeling directly in 3D (SketchUp's core strength).

> Foundation exists: `packages/parametric/src/infer3d.ts` engine + `SceneInfer3dLayer` markers and
> Shift+arrow axis lock (TASKS.md 1.2). This track extends coverage to gizmos and new tools.

- [x] F4.1 Wire infer3d snapping into the move gizmo (`ModuleTransformGizmo`) and into F1 sweep /
  F3 spline point entry (currently only sketch-3d / massing / face-pick use it).
- [x] F4.2 Intersection inference cues (the open item from TASKS.md 1.2) + inference during
  push/pull drag.
- [x] F4.3 Arrow-key axis lock during gizmo drag (extend existing `infer3dAxisLock`).

**Pass criteria:**
1. Moving a module near another module's corner snaps within threshold and shows the cue.
2. Axis lock: press →, drag is constrained to red axis regardless of pointer (test on gizmo handler unit).
3. No regression in existing 2D snapping tests.

### F5. Mesh editing for imported geometry

**Goal:** Imported GLTF/SketchUp meshes can be cleaned and reshaped, not just pushed/pulled.

- [x] F5.1 Mesh edit ops in `web/src/lib/meshEdit.ts` (face delete, weld/merge, flip normals) + tests.
- [x] F5.2 Soften/auto-smooth: `importMeshSmoothAngleDeg` on module + render-time smoothing wired; Entity Info slider in ModuleInspector.
- [x] F5.3 `scaleModuleImportMesh` store API wired; scale-to-dimensions UI in ModuleInspector.

**Pass criteria:**
1. Unit tests on meshPushPull ops (existing `meshPushPull.test.ts` extended).
2. Import a faceted chair GLTF → smoothing slider visibly changes shading without geometry change.
3. Scale-to-dimensions sets bounding box to typed values exactly.

---

## Track M — Modular parity polish

### M1. Per-face material painting
- [x] M1.1 Paint tool applies material to a picked cabinet face (`CabinetFaceKey` already exists) —
  store per-face material overrides on the module (`faceFinish` on `ModuleSchema`).
- [x] M1.2 Cutlist/BOQ awareness: per-face override changes panel material in `moduleToCutlist`
  outputs (front vs carcass material divergence).
- [x] M1.3 Edge banding visualization color follows face material (`EdgeBandStrips` in Preview3D).

**Pass criteria:**
1. Paint door front ≠ carcass; 3D shows both; cutlist row for that panel reports override material.
2. Schema round-trip + golden manufacturing test updated intentionally (no silent diffs).

### M2. Direct-manipulation parametrics (Live Components parity)
- [x] M2.1 Drag grips on parametric cabinets: width/height/depth handles in 3D that snap to KW
  increments and write through `updateModule` (one undo step per drag — reuse temporal pause pattern).
- [x] M2.2 Constraint hints: min/max from module definition shown during drag (HUD).

### M3. Content breadth
- [x] M3.1 Bulk GLTF import hardening (`CatalogBulkImport.tsx`): zip ingest, auto-thumbnail, dedupe.
- [x] M3.2 Decor pack expansion pipeline documented (`docs/asset-packs-sdk.md` updated) so org admins
  can load third-party packs without engineering.

---

## Track P — Production chain for shaped parts

- [x] P1 Cutlist engine: `PanelShape` extension — rectangular (default) | contoured (closed 2D outline
  in panel-local mm, spline-sampled). Golden tests for area/edge-length of contoured panels.
- [x] P2 True-shape nesting v2: extend `trueshape-simple@1` beyond convex L-cuts to sampled concave
  contours + rotation optimization (open item in TASKS.md 2.2); rectangular fast-path unchanged.
- [x] P3 CNC export: contour toolpath emission for shaped panels in CNC validation format; new Homag
  fixture under `docs/cnc-validation/fixtures/` + partner validation rerun.
- [x] P4 Costing: shaped-part machining time/cost model in quotes (per-meter contour rate).

**Pass criteria:**
1. Curved door from F3 flows: design → cutlist (contoured panel) → nest (no overlap, within sheet) →
   CNC file passes fixture validation → quote includes contour machining line.
2. All-rectangular designs produce byte-identical outputs to pre-change golden files.

---

## Track I — Interop

- [x] I1 DWG/DXF import (plan underlay): accept DWG/DXF, render as tracing underlay in plan
  (`POST /tracing/dxf`, `convertDxfUpload`, TracingPanel DXF picker; DWG path unchanged).
- [x] I2 IFC export: `docs/ifc.md` contract + download in Outputs hub (`OutputsHubPanel`).
- [x] I3 SketchUp bridge hardening: content-type check, version dialog, README walkthrough + limits.

**Pass criteria:**
1. DXF site plan displays as locked underlay with scale calibration (two-point measure).
2. Exported IFC opens in BIM viewer (e.g. IfcOpenShell test) with correct entity classes + dimensions.
3. SketchUp → Lamna import of a freeform chair preserves scale and materials; documented walkthrough.

---

## Track AI — Visualization & generation parity

- [x] AI1 Render enhance: generative img2img via LamnaPlus behind `RENDER_AI_ENHANCE`; when Plus is
  unavailable a deterministic local tone/contrast pass (`lib/localImageOps.ts`, pngjs) still produces a
  real enhanced output. `render-enhance.service.test.ts` (7 tests); `RENDER_ENHANCE_PROVIDER` in `.env.example`.
- [x] AI2 AI prop generation: `POST /ai/generate-prop` → LamnaPlus 3D-gen when configured, else local
  parametric generator (`lib/glb.ts` lathe/box meshes → valid GLB + software-rendered PNG thumbnail in
  `lib/propThumbnail.ts`); lands as draft catalog row (`ai-generated-draft`, `__draft__` channel). UI in
  `AiAssistPanel`. Tests: `glb.test.ts` (GLB container spec, watertight box, lathe).
- [x] AI3 In-render region refinement: `POST /render/:id/refine` + accept/reject; overlay-canvas mask UI
  in `RenderPanel`; Plus in-paint when configured, else local masked feathered enhance (always functional).

**Pass criteria:**
1. Enhance on: render job returns enhanced image; off: byte-identical passthrough (existing tests keep
   passing); failure modes degrade to original image with note (already structured in service).
2. Generated prop appears in catalog as draft with thumbnail; place/scale works like any GLTF asset.

---

## Suggested sequencing

| Phase | Contents | Rationale |
|---|---|---|
| 1 | F1 (sweep/lathe) + M1 (per-face paint) | Highest design-visible wins; independent of each other |
| 2 | F2 (booleans) + F3 (splines) | Complete the freeform modeling triad |
| 3 | F4 (inference) + M2 (drag grips) | Direct-manipulation precision layer over new geometry |
| 4 | P1–P4 (shaped-part production) | Extend factory moat to freeform output |
| 5 | I1–I3 (interop) + F5 (mesh editing) | Architect handoff + imported-content quality |
| 6 | AI1–AI3 | Visualization parity; depends on LamnaPlus credit plumbing |
