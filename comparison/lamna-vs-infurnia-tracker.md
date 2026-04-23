# Lamna ↗ Infurnia Parity Tracker

> **Purpose.** Convert the lag items in [`lamna-vs-infurnia-report.md`](./lamna-vs-infurnia-report.md) into a **multi-week, item-by-item plan**. Each row is a self-contained ticket with **acceptance criteria**, **files to touch**, **estimated days**, and a **status checkbox**.
>
> **Cadence.** 12 working weeks (≈ 1 quarter). One “week” may be a sprint or a focused day, depending on team size.
>
> **Owner.** TBD (assign per row at kickoff).
> **Created.** 2026-04-23 · **Last update.** 2026-04-24 (T-W4–T-W8 batch)
>
> **Status legend.** `[ ]` not started · `[~]` in progress · `[x]` done · `[!]` blocked.

---

## 0. How to use

1. Pick the next `[ ]` row by ID.
2. Open the “Files to touch” list — start there.
3. Hit the **Acceptance** bullets exactly. Don’t broaden scope mid-row.
4. Tick `[x]`, paste a short note (PR link, screenshot path) into **Done note**.
5. If new gaps surface, add a row at the bottom (don’t edit older rows).

Cross-link any tracker row to a roadmap entry in [`lamna-master-roadmap.md`](./lamna-master-roadmap.md) by ID where applicable (`A6.1`, `B1`, `D5`, `X4`).

---

## 1. Phased plan (12 weeks)

| Week | Theme | IDs in scope |
|------|-------|--------------|
| **W1** | Plan UX: multi-select + isolate | T-W1a, T-W1b |
| **W2** | Tracing: DWG-as-tracing + scale calibration | T-W2a, T-W2b |
| **W3** | 3D Sketch / massing depth | T-W3a, T-W3b |
| **W4** | Component Designer parity + catalog volume | T-W4a, T-W4b |
| **W5** | Wardrobe internals depth (carcass-native) | T-W5a, T-W5b, T-W5c |
| **W6** | Global K&W prefs completeness | T-W6a, T-W6b |
| **W7** | Smart placement polish | T-W7a, T-W7b |
| **W8** | Versioning UX (named versions, restore) | T-W8a, T-W8b |
| **W9** | Sheets + working drawings PDF set | T-W9a, T-W9b, T-W9c |
| **W10** | Project Hub pipeline + WIP feed | T-W10a, T-W10b |
| **W11** | Vendor store, render packaging, .skp/.blend ingest | T-W11a, T-W11b, T-W11c |
| **W12** | Notifications feed UX + (deferred) native VR review | T-W12a, T-W12b |

---

## 2. Tickets

> Each row is a complete spec. **Estimate** = engineer-days for one mid-level FE+BE eng.

### W1 · Plan UX: multi-select + isolate

| ID | T-W1a |
|---|---|
| Title | Marquee multi-select on Konva floor plan |
| Status | `[x]` |
| Estimate | 2 d |
| Owner | TBD |
| Acceptance | <ul><li>Drag-marquee with `select` tool selects all walls/modules/dimensions intersecting the rect.</li><li>Selection stored as a **set of `Selection`** entries (extend `useWorkspaceStore` to allow `selectionMulti: Selection[]`).</li><li>Shift-click adds/removes one item from the set.</li><li>Inspector shows a **multi-select stub** (count + “edit common props” later).</li><li>Delete key removes all selected items respecting per-kind removers.</li></ul> |
| Files to touch | `web/src/components/floor-plan/FloorPlan.tsx`, `web/src/stores/workspace.store.ts`, `web/src/hooks/useKeyboardShortcuts.ts`, `web/src/components/workspace/inspector/Inspector.tsx` |
| Roadmap link | M6 |
| Done note | Implemented 2026-04-23: `selectionMulti` + `toggleSelect` / `setMarqueeSelection` in `workspace.store.ts`, marquee hit-test in `web/src/lib/planMarquee.ts`, Konva overlay + shift-marquee union in `FloorPlan.tsx`, inspector stub, batch Delete in `useKeyboardShortcuts.ts`. |

| ID | T-W1b |
|---|---|
| Title | Quick-hide + isolate from Konva selection |
| Status | `[x]` |
| Estimate | 1 d |
| Owner | TBD |
| Acceptance | <ul><li>`H` → hide selection (sets per-entity `hidden=true` flag in design store).</li><li>`Shift+H` → isolate selection (hide everything *not* in selection set).</li><li>`Alt+H` → unhide all.</li><li>Hidden flag persists in design state and round-trips through save/share.</li></ul> |
| Files to touch | `web/src/stores/design.store.ts`, `packages/types/src/design.ts`, `web/src/components/floor-plan/*`, `web/src/hooks/useKeyboardShortcuts.ts` |
| Roadmap link | M6 |
| Done note | Implemented 2026-04-23: optional `hidden` on plan entities in `@lamna/types`; `planEntityHide.ts` + `hidePlanSelection` / `isolatePlanSelection` / `unhideAllPlanEntities` in `design.store.ts`; Select-tool `KeyH` / `Shift+H` / `Alt+H` in `useKeyboardShortcuts.ts` (plain `h` still activates Hatch when not hiding); plan + marquee + 3D + section view respect `hidden` (FloorPlan, planMarquee, Preview3D, SectionView, DraftLayer, AutoDimensions). |

### W2 · Tracing background

| ID | T-W2a |
|---|---|
| Title | Image-as-tracing background with scale calibration |
| Status | `[x]` |
| Estimate | 2 d |
| Owner | TBD |
| Acceptance | <ul><li>Upload PNG/JPG via `TracingPanel`.</li><li>“Calibrate scale” tool: pick two points on the trace + enter real distance → derived `mmPerPx` saved to `BackgroundTrace`.</li><li>Tracing rendered under all plan layers, dim opacity slider 0–1.</li><li>Toggle visibility per-layer set.</li></ul> |
| Files to touch | `web/src/components/workspace/panels/TracingPanel.tsx`, `web/src/components/floor-plan/FloorPlan.tsx`, `packages/types/src/design.ts` (extend `BackgroundTrace`), `server/src/routes/v1/tracing.ts` |
| Roadmap link | M7 |
| Done note | Implemented 2026-04-24: `BackgroundTrace` gains optional `mmPerPx`, `sourcePixelWidth`/`sourcePixelHeight`, `layerId` (default `layer-tracing`); upload sets pixel size + mm/px; calibrate + width field keep `mmPerPx` in sync; `FloorPlan` draws trace under grid + respects active layer-set visibility; `KonvaImage` reloads when `src` changes; panel documents layer toggle, opacity 0–1, image-only upload (PDF deferred to T-W2b). |

| ID | T-W2b |
|---|---|
| Title | DWG-as-tracing import (server-side raster fallback) |
| Status | `[x]` |
| Estimate | 3 d |
| Owner | TBD |
| Acceptance | <ul><li>Upload `.dwg`. Server converts via existing DWG path (`@lamna/dwg`) to a vector layer **and** a raster preview.</li><li>If conversion fails, surface a clear error and offer DXF fallback.</li><li>Show layer list from DWG; user can toggle which layers tracing displays.</li></ul> |
| Files to touch | `server/src/routes/v1/dxf.ts`, `web/src/components/workspace/panels/TracingPanel.tsx`, `packages/dwg/*` |
| Roadmap link | M7, A1.2 |
| Done note | Implemented 2026-04-24: `POST /tracing/dwg` + `POST /tracing/dwg-render` (`tracing.ts`) backed by `dwg-tracing.service.ts` using `@node-projects/acad-ts` (DWG→ASCII DXF sidecar + SVG underlay; layer list from DXF via `@lamna/dwg` `parseDxf`); 422 with DXF/PNG guidance on read failure; `BackgroundTrace` stores `tracingAssetId`, `vectorDxfUrl`, `tracingLayers`; TracingPanel DWG import + layer toggles (debounced re-render); `packages/dwg` adds `layerNamesFromDxfText`; Vite dev proxies `/uploads` for underlay URLs. **2026-04-24 follow-up:** response includes optional `sourcePixelWidth`/`Height` from SVG `viewBox` so DWG traces seed `mmPerPx` like raster uploads; panel blurb documents SVG+DXF path and CAD fallback. |

### W3 · 3D Sketch / massing depth

| ID | T-W3a |
|---|---|
| Title | Push/pull on arbitrary 3D faces (not only cabinet AABB) |
| Status | `[x]` |
| Estimate | 3 d |
| Owner | TBD |
| Acceptance | <ul><li>Add a `Massing` primitive type (or extend `Module.type === 'massing'`) with editable face list.</li><li>Click a face → drag handle along its normal (snap 10 mm / 50 mm with shift).</li><li>Works on rotated and non-axis-aligned faces.</li><li>Result is exported in IFC as `IfcBuildingElementProxy` (or similar).</li></ul> |
| Files to touch | `web/src/components/preview3d/MassingGizmo.tsx`, `packages/parametric/src/ifcExport.ts`, `packages/types/src/design.ts` |
| Roadmap link | M8 |
| Done note | `Module.type === 'massing'` + pitch/roll/face keys in types; `MassingGizmo` + `ModuleMesh` 3D push/pull with snap; IFC `IfcBuildingElementProxy` via `emitMassingProxy` (axes match preview: Three→IFC world); inspector type + massing section; golden test asserts proxy + name. |

| ID | T-W3b |
|---|---|
| Title | Sketch shape makers (rect / circle / arc) on a 3D plane |
| Status | `[x]` |
| Estimate | 2 d |
| Owner | TBD |
| Acceptance | <ul><li>Sketch tool armed → click a face to lock the sketch plane.</li><li>Draw rect / circle / arc on that plane.</li><li>“Push” extrudes the closed shape into a new massing primitive.</li><li>Esc cancels with no side-effects.</li></ul> |
| Files to touch | `web/src/components/preview3d/Preview3D.tsx`, `web/src/components/preview3d/Sketch3DLayer.tsx`, `web/src/lib/sketch3dMassing.ts`, `packages/parametric/src/draftOps.ts`, `packages/parametric/src/ifcExport.ts`, `packages/types/src/design.ts` |
| Roadmap link | M8 |
| Done note | Tool `sketch-3d` (rail **E**, palette): ray-pick face → lock plane (`buildSketchPlaneBasis` + `worldToPlaneUv`); shape makers `rectProfile` / `circleProfile` (64-seg ring) / `arcSliceProfileThroughThreePoints` (centre + sampled arc); `Sketch3DLayer` previews the *real* sampled curve (not its AABB) and `Sketch3DToolbar` floats the shape switch. Extrude prompt → `buildMassingModuleFromSketchProfile` for circle/arc which stores `Module.massingProfile = { kind: 'polygon', uvPoints }` (centred to AABB); rectangle keeps the plain box module. `ModuleMesh` builds `THREE.ExtrudeGeometry` from the profile (rotateX +π/2 + half-height translate aligns extrusion with local +Y). IFC `emitMassingProxy` switches to `IfcArbitraryClosedProfileDef` over an `IfcPolyline` (closed) when `massingProfile` is present — golden test asserts cylinder massing emits `IFCARBITRARYCLOSEDPROFILEDEF` + `IFCPOLYLINE` and **not** the rectangle profile. Orbit off after first UV; `resetAllTools` / Esc clear session; beam shortcut moved to **Q**, **B** = massing. |

### W4 · Component Designer + catalog volume

| ID | T-W4a |
|---|---|
| Title | Parameter editor for Component Designer (slider + named params) |
| Status | `[x]` |
| Estimate | 3 d |
| Owner | TBD |
| Acceptance | <ul><li>Add `parameters: { name, min, max, default, unit }[]` to `CustomModule`.</li><li>UI in `ComponentDesignerPanel` lets author add/remove parameters and bind them to panel dimensions via simple expressions (`width - 2*thick`).</li><li>Live preview updates as sliders move.</li><li>Publishing copies parameters into the catalog item; instances store the chosen values.</li></ul> |
| Files to touch | `web/src/components/workspace/panels/ComponentDesignerPanel.tsx`, `packages/types/src/design.ts`, `packages/parametric/src/carcass.ts`, `server/src/routes/v1/custom-modules.ts` |
| Roadmap link | C2, D5 |
| Done note | `CustomModuleParameter` + `parameters[]` on `CustomModuleSchema`; optional `widthExpr` / `lengthExpr` / `thickExpr` on `PanelDefinitionSchema`; `customModuleExpr.ts` (shunting-yard eval + `buildCarcassParamEnv` + `resolveAllPanels`). `ComponentDesignerPanel`: parameter sliders, panel expression columns, `carcassStats` driven by **resolved** panels for live m²; save sends raw panels + parameters. Prisma `CustomModule.parameters` JSON; `CreateCustomModuleRequestSchema` + service create/list. Publish (`publishToOrgCatalog`): `type: custom`, `moduleParametersJson`, `publishedCutlistJson` from `resolveAllPanels` + `panelsToCutlistRows`; `catalogRowToApi` exposes `moduleParameters` + `publishedCustomCutlist`. Placement (`rowFill`, `CatalogPanel`, `FurnishTool`, `FloorPlan`) copies cutlist onto module; `applyCatalogModuleDefaults` seeds `customParameterValues`. `ModuleInspector` SKU parameter sliders when `catalogItem.moduleParameters` exists. **T-W4c (live re-resolve):** publish also stores `publishedPanelsRawJson`; placement copies it onto `Module.customPanelsRaw`; `moduleToCutlist` for `type: custom` re-runs `resolveAllPanels` against the instance's `customParameterValues` so the BOQ updates as sliders move (falls back to baked `customPanels` when raw panels absent). |

| ID | T-W4b |
|---|---|
| Title | Default cabinet catalog volume (50 → 200 SKUs) |
| Status | `[x]` |
| Estimate | 2 d |
| Owner | TBD |
| Acceptance | <ul><li>Extend `defaultCabinetLibrary.ts` with at least **150 new SKUs** across kitchen base, wall, tall, wardrobe, vanity, TV unit, dressing.</li><li>Each entry has correct K&W category, defaults, thumbnail (placeholder OK).</li><li>`CatalogPanel` shows the new entries grouped by 3-level taxonomy.</li><li>Smoke test: click each top-level group, no console errors.</li></ul> |
| Files to touch | `packages/parametric/src/defaultCabinetLibrary.ts`, `packages/parametric/src/builtInCatalog.ts`, `web/src/components/workspace/panels/CatalogPanel.tsx` |
| Roadmap link | C1 |
| Done note | New `catalogVolumeExpansion.ts` (+~165 deterministic SKUs) merged into `defaultCabinetLibrary()` before id de-dup → **~473** built-in cabinet rows. `cabToCatalogItem` now sets `subCategory` + `catalogGroupSlug` (slugified) for 3-level taxonomy filtering in `CatalogPanel`. |

### W5 · Wardrobe internals depth

| ID | T-W5a |
|---|---|
| Title | Hanger rod + clothing zones as first-class internals |
| Status | `[x]` |
| Estimate | 1.5 d |
| Owner | TBD |
| Acceptance | <ul><li>Extend `WardrobeInternal.kind` with `'hanger-rod'` and `'clothing-rail'`.</li><li>3D renders rod across opening width at given height.</li><li>BOQ generates rod hardware row (length × diameter) tied to `quote.service`.</li><li>Inspector lets user set rod height + diameter.</li></ul> |
| Files to touch | `packages/types/src/design.ts`, `packages/parametric/src/engine.ts`, `web/src/components/preview3d/Preview3D.tsx`, `web/src/components/workspace/inspector/ModuleInspector.tsx` |
| Roadmap link | C5 |
| Done note | `WardrobeInternal.kind` adds `hanger-rod` + `clothing-rail`; optional `rodHeightFromBottomMm`, `rodDiameterMm`. `Preview3D` `WardrobeInsertsInModule` draws a `CylinderGeometry` along the shutter opening; `wardrobeInternalsToCutlist` emits rod BOQ (span × Ø). Inspector kind list + rod fields. |

| ID | T-W5b |
|---|---|
| Title | Vertical dividers + horizontal partitions inside a wardrobe carcass |
| Status | `[x]` |
| Estimate | 2 d |
| Owner | TBD |
| Acceptance | <ul><li>New internal kinds: `'vertical-divider'`, `'horizontal-partition'`.</li><li>Auto-clipped to opening (reuse `shutterOpeningBounds`).</li><li>Cutlist row generated with correct material thickness and edge bands.</li><li>Click in 3D selects the divider/partition like other inserts.</li></ul> |
| Files to touch | `packages/types/src/design.ts`, `packages/parametric/src/engine.ts`, `web/src/components/preview3d/Preview3D.tsx`, `web/src/components/workspace/inspector/ModuleInspector.tsx` |
| Roadmap link | C5 |
| Done note | New kinds `vertical-divider`, `horizontal-partition`; optional `insertMaterial`. 3D: thin `boxGeometry` clipped to `shutterOpeningBounds` in shutter anchor. Cutlist: 18 mm panel rows with `pvc-2mm` edge keywords. Click-to-select unchanged. |

| ID | T-W5c |
|---|---|
| Title | Internal LED lighting strips (cosmetic + photometric stub) |
| Status | `[x]` |
| Estimate | 1.5 d |
| Owner | TBD |
| Acceptance | <ul><li>New internal kind `'led-strip'` with length + colour temperature + lumens/m.</li><li>3D renders an emissive strip; counts toward `photometric.ts` lux grid when wardrobe doors are open (stretch).</li><li>BOQ row: linear metres of strip + driver SKU.</li></ul> |
| Files to touch | `packages/types/src/design.ts`, `packages/parametric/src/photometric.ts`, `packages/parametric/src/engine.ts`, `web/src/components/preview3d/Preview3D.tsx` |
| Roadmap link | C5 |
| Done note | Kind `led-strip` + `ledKelvin`, `ledLumensPerM`, `ledDriverSku`, `insertMaterial`. 3D emissive strip mesh; `wardrobeLedStripsAsLightFixtures()` in `photometric.ts` maps strips to synthetic `LightFixture` rows merged into `computeLuxGrid` in `Preview3D` `LuxHeatmap` and `PhotometricReportPanel` (doors-open stub). BOQ: strip row + optional driver SKU row. |

### W6 · Global K&W prefs completeness

| ID | T-W6a |
|---|---|
| Title | Add countertop + skirting fields to `KitchenWardrobePrefs` |
| Status | `[x]` |
| Estimate | 1 d |
| Owner | TBD |
| Acceptance | <ul><li>`KitchenWardrobePrefs` schema gains `countertop` + `skirting` blocks (material, thickness, edge profile).</li><li>`applyKwPrefs` writes them onto every newly placed module + worktop.</li><li>Inspector shows current value and allows per-module override.</li></ul> |
| Files to touch | `packages/types/src/design.ts`, `packages/parametric/src/kwPrefs.ts`, `web/src/components/workspace/panels/KitchenWardrobePrefsPanel.tsx`, `web/src/components/workspace/inspector/ModuleInspector.tsx` |
| Roadmap link | C3 |
| Done note | `KwCountertopPrefsSchema` / `KwSkirtingPrefsSchema` on prefs + optional `countertopSpec` / `skirtingSpec`; legacy `countertop` + `skirtingMaterial` still merge. `applyKwPrefs` seeds `Module.countertopSpec` / `skirtingSpec` (kitchen CT only); toe-kick finish uses `skirtingSpec.material` when set. `KitchenWardrobePrefsPanel`: CT thick/edge, skirt thick/edge; `WorktopTool` reads kitchen prefs for worktop build. `ModuleInspector`: per-instance countertop + skirting overrides. |

| ID | T-W6b |
|---|---|
| Title | Defaults wizard on first design open |
| Status | `[x]` |
| Estimate | 1 d |
| Owner | TBD |
| Acceptance | <ul><li>If `state.kwPrefs` is empty, show a one-screen wizard prompting carcass / back / finish / edge / shutter / handle / countertop / skirting.</li><li>“Skip” saves a sane default; “Save & continue” persists choices and closes.</li><li>Wizard reachable later from `KitchenWardrobePrefsPanel`.</li></ul> |
| Files to touch | `web/src/components/workspace/panels/KitchenWardrobePrefsPanel.tsx`, `web/src/routes/design.tsx` |
| Roadmap link | C3 |
| Done note | `KwDefaultsWizard` + `SANE_KW_PREFS_DEFAULTS` in `kwPrefs.ts`; design route opens wizard when `kwPrefs` empty until Skip/Save (sessionStorage `lamna-kw-wizard-dismissed-{designId}`). K&W prefs panel “Setup wizard…” clears flag and dispatches `lamna-open-kw-wizard`. |

### W7 · Smart placement polish

| ID | T-W7a |
|---|---|
| Title | Corner-aware adjacency (no zero-clearance hinge collisions) |
| Status | `[x]` |
| Estimate | 1.5 d |
| Owner | TBD |
| Acceptance | <ul><li>Placement engine penalises positions where a swing door would collide with the adjacent cabinet swing.</li><li>Inspector flags conflicts with a yellow chip; `MfgRulesPanel` adds a warning rule preset.</li></ul> |
| Files to touch | `packages/parametric/src/smartPlacement.ts`, `packages/parametric/src/mfgRules.ts`, `web/src/components/workspace/inspector/ModuleInspector.tsx` |
| Roadmap link | C4 |
| Done note | `placementWarnings.ts` + `computeAdjacentSwingDoorWarnings`; `modulePlacement` merges warnings + passes `candidateDoorStyle` / `buildDoorStyleMap` from FloorPlan, Furnish, Catalog. `smartPlace` scores free slots by min side clearance (prefers larger neighbour gap). `Module.placementWarnings`; inspector amber chip. MfgRules: new predicate field `placementWarnings` + “+ Swing clearance” preset in `MfgRulesPanel`. |

| ID | T-W7b |
|---|---|
| Title | “Snap to wall corner” when within X mm |
| Status | `[x]` |
| Estimate | 1 d |
| Owner | TBD |
| Acceptance | <ul><li>When dropping a module within 100 mm of a wall corner, snap to the corner intersection of the two walls instead of just one.</li><li>Hold `Alt` to suppress.</li></ul> |
| Files to touch | `packages/parametric/src/smartPlacement.ts`, `web/src/lib/modulePlacement.ts` |
| Roadmap link | C4 |
| Done note | `modulePlacement.ts`: `snapRectCornerToInteriorCorner`, `cornerSnapThresholdMm` (default 100), `suppressCornerSnap` + `PlacementResult.cornerSnapped`; FloorPlan HTML5 drop passes `e.altKey`. |

### W8 · Versioning UX

| ID | T-W8a |
|---|---|
| Title | Named version saves with browser |
| Status | `[x]` |
| Estimate | 2 d |
| Owner | TBD |
| Acceptance | <ul><li>“Save version…” menu in `TopRibbon` opens a name + note dialog.</li><li>Server stores a `DesignVersion` snapshot keyed by name.</li><li>`HistoryPanel` lists all named + auto versions; clicking previews and offers “Restore”.</li><li>Restore creates a new version (no destructive overwrite).</li></ul> |
| Files to touch | `web/src/components/workspace/TopRibbon.tsx`, `web/src/components/workspace/panels/HistoryPanel.tsx`, `server/src/routes/v1/designs.ts`, `server/prisma/schema.prisma` (if needed), `packages/types/src/design.ts` |
| Roadmap link | (new) D-V1 |
| Done note | Prisma `DesignVersion.versionLabel`; `UpdateDesignRequestSchema` + `PUT /designs/:id` accept `versionLabel` + `message`; `listVersions` returns label. `TopRibbon` “Save version…” modal. `HistoryPanel` shows label vs auto; restore unchanged (still new revision). |

| ID | T-W8b |
|---|---|
| Title | Diff between two versions (cutlist + module count + quote) |
| Status | `[x]` |
| Estimate | 2 d |
| Owner | TBD |
| Acceptance | <ul><li>“Compare to…” button in `HistoryPanel` opens a side-by-side diff.</li><li>Server endpoint `GET /designs/:id/versions/:a/diff/:b` returns added/removed/changed modules + cutlist row delta + quote total delta.</li><li>UI renders summary + drilldown to changed module ids.</li></ul> |
| Files to touch | `server/src/routes/v1/designs.ts`, `web/src/components/workspace/panels/HistoryPanel.tsx`, `packages/parametric/src/cutlist.ts` |
| Roadmap link | (new) D-V2 |
| Done note | `GET /designs/:id/versions/:va/diff/:vb` + `design.service.diffVersions` → `compareDesignStates` in `designVersionDiff.ts` (module add/remove/change, cutlist row ± counts, `priceCutlist` total delta + summary). `useDesignVersionDiff`; History “Compare to…” vs latest. |

### W9 · Sheets + working drawings

| ID | T-W9a |
|---|---|
| Title | Title-block + multi-page PDF sheet set |
| Status | `[ ]` |
| Estimate | 3 d |
| Owner | TBD |
| Acceptance | <ul><li>`SheetsPanel` adds a “Generate sheet set” action.</li><li>Output is a single PDF: floor plans (per floor) → elevations (per facing wall) → sections (per `SectionPlane`) → schedules.</li><li>Each page has org logo + project + revision + sheet number title block.</li><li>Page size + scale configurable.</li></ul> |
| Files to touch | `web/src/components/workspace/panels/SheetsPanel.tsx`, `server/src/services/render-queue.service.ts` (or a new `sheets.service.ts`), `packages/parametric/src/schedules.ts` |
| Roadmap link | D1, D2 |
| Done note | _TBD_ |

| ID | T-W9b |
|---|---|
| Title | Native DWG export of plan (not DXF only) |
| Status | `[ ]` |
| Estimate | 2 d |
| Owner | TBD |
| Acceptance | <ul><li>`server/src/routes/v1/dxf.ts` gains a `/dwg` companion (or new `dwg.ts`).</li><li>Uses Teigha-equivalent OSS lib or pre-licensed binary in self-host docs.</li><li>If unavailable, gracefully degrade to “DXF only” with a banner.</li></ul> |
| Files to touch | `server/src/routes/v1/dxf.ts`, `packages/dwg/*`, `docs/dwg.md` |
| Roadmap link | D5 |
| Done note | _TBD_ |

| ID | T-W9c |
|---|---|
| Title | Multi-floor sheet set (loop all floors / buildings) |
| Status | `[ ]` |
| Estimate | 1 d |
| Owner | TBD |
| Acceptance | <ul><li>“Generate sheet set” iterates each floor of each building.</li><li>Sheet numbering reflects building/floor (e.g. `B1-F2-A01`).</li><li>Single combined PDF + per-floor zips.</li></ul> |
| Files to touch | `web/src/components/workspace/panels/SheetsPanel.tsx`, `server/src/services/sheets.service.ts` (new) |
| Roadmap link | D1 |
| Done note | _TBD_ |

### W10 · Project Hub

| ID | T-W10a |
|---|---|
| Title | Pipeline stages on every design (Concept → Design → Review → Production → Completed) |
| Status | `[ ]` |
| Estimate | 1.5 d |
| Owner | TBD |
| Acceptance | <ul><li>Add `pipelineStage` to `Design` (Prisma + types).</li><li>`ProjectHubPanel` shows a kanban grouped by stage.</li><li>Drag-drop card to change stage; emits `design.stage.changed` notification + webhook.</li></ul> |
| Files to touch | `server/prisma/schema.prisma`, `server/src/routes/v1/designs.ts`, `web/src/components/workspace/panels/ProjectHubPanel.tsx`, `server/src/services/notifications.service.ts` |
| Roadmap link | A4 |
| Done note | _TBD_ |

| ID | T-W10b |
|---|---|
| Title | WIP timeline per designer |
| Status | `[ ]` |
| Estimate | 1.5 d |
| Owner | TBD |
| Acceptance | <ul><li>“My WIP” tab inside `ProjectHubPanel` lists designs touched in the last 14 days with a heatmap of edit activity (from `logOpsEvent`).</li><li>Click a row → opens that design.</li></ul> |
| Files to touch | `web/src/components/workspace/panels/ProjectHubPanel.tsx`, `server/src/routes/v1/admin.ts` (audit query), `server/src/services/observability.service.ts` |
| Roadmap link | A4 |
| Done note | _TBD_ |

### W11 · Vendor store, render packaging, ingest

| ID | T-W11a |
|---|---|
| Title | Vendor hardware in-app store “browse + subscribe” UX |
| Status | `[ ]` |
| Estimate | 2 d |
| Owner | TBD |
| Acceptance | <ul><li>`VendorStorePanel` lists vendor packs (Hettich/Blum/Häfele) with logos + counts.</li><li>“Subscribe” adds the pack to the org-visible hardware catalog.</li><li>“Unsubscribe” hides it (per-org flag, not destructive).</li><li>`useCatalog({ domain: 'hardware' })` reflects subscribed packs.</li></ul> |
| Files to touch | `web/src/components/workspace/panels/VendorStorePanel.tsx`, `server/src/routes/v1/vendor-hardware.ts`, `web/src/hooks/useCatalog.ts` |
| Roadmap link | A1 |
| Done note | _TBD_ |

| ID | T-W11b |
|---|---|
| Title | Custom org catalog: `.skp` and `.blend` ingest |
| Status | `[ ]` |
| Estimate | 2 d |
| Owner | TBD |
| Acceptance | <ul><li>Server accepts `.skp` and `.blend` uploads; converts to `.glb` on the fly (Blender headless for `.blend`; `OpenSketchUp/SDK` or `assimp` for `.skp`).</li><li>Failure cases give a clean error and keep the original file for manual conversion.</li><li>`CatalogModelUploadRow` UI shows the new accepted formats.</li></ul> |
| Files to touch | `server/src/routes/v1/catalog.ts`, `server/src/services/asset-convert.service.ts` (new), `web/src/components/workspace/panels/CatalogModelUploadRow.tsx` |
| Roadmap link | A2 |
| Done note | _TBD_ |

| ID | T-W11c |
|---|---|
| Title | Render credit packaging (free HD + paid 4K + pano tiers) |
| Status | `[ ]` |
| Estimate | 2 d |
| Owner | TBD |
| Acceptance | <ul><li>Pricing config in `server/.env`: `RENDER_CREDIT_FHD`, `RENDER_CREDIT_4K`, `RENDER_CREDIT_PANO_4K/6K/8K`.</li><li>HD render is always free; others debit credits.</li><li>`RenderPanel` shows current balance + cost preview before queueing.</li><li>Failed render auto-refunds.</li></ul> |
| Files to touch | `server/src/routes/v1/render.ts`, `server/src/services/render-queue.service.ts`, `web/src/components/workspace/panels/RenderPanel.tsx`, `server/.env.example` |
| Roadmap link | V4 |
| Done note | _TBD_ |

### W12 · Notifications + (deferred) native VR

| ID | T-W12a |
|---|---|
| Title | In-app notification feed UX (bell + dropdown + read/unread) |
| Status | `[ ]` |
| Estimate | 1.5 d |
| Owner | TBD |
| Acceptance | <ul><li>`NotificationBell` opens a dropdown listing unread notifications grouped by kind.</li><li>“Mark all read”, per-row mark read, and click → deeplink (e.g. lock requests open the design).</li><li>Push toasts already work via `NotificationToastBridge`; the dropdown reuses the same hook.</li></ul> |
| Files to touch | `web/src/components/workspace/NotificationBell.tsx`, `web/src/hooks/useNotifications.ts`, `server/src/routes/v1/notifications.ts` |
| Roadmap link | A6 |
| Done note | _TBD_ |

| ID | T-W12b |
|---|---|
| Title | Native VR (Quest) build review |
| Status | `[ ]` (review-only this quarter) |
| Estimate | 0.5 d (decision spike) |
| Owner | TBD |
| Acceptance | <ul><li>Document a 1-pager: revenue threshold + spec to start the native Quest app vs continuing WebXR.</li><li>Decision recorded in `comparison/lamna-master-roadmap.md` C6.</li></ul> |
| Files to touch | `comparison/lamna-master-roadmap.md` |
| Roadmap link | V6, C6 |
| Done note | _TBD_ |

---

## 3. Backlog (post-W12)

| ID | Title | Why later |
|---|---|---|
| T-B1 | True parametric stairs UI (form-runner) | M11; not on demo critical path |
| T-B2 | Wall partial-height inspector polish | M9; data exists, UI rough |
| T-B3 | Decor autoplace v2 (rule-based) | V9; needs research |
| T-B4 | Plan view “quick measure” HUD | M2; nice-to-have |
| T-B5 | Audit log viewer (admin UI) | A8; use `logOpsEvent` |
| T-B6 | Mobile native designer slice (3D viewer + module add) | P4; large effort |

---

## 4. Done note template

```
[x] T-W3a · Push/pull on arbitrary 3D faces
PR: https://github.com/<org>/lamna-design/pull/123
Demo: comparison/screenshots/T-W3a.gif
Notes: Sketch plane locked via raycast; Esc cancels. IFC export covered by golden test `goldenManufacturing.test.ts`.
```

— end —
