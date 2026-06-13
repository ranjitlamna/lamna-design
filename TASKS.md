# Unified Platform Master Roadmap — Task Tracker

> Tracks the lamna-design + lamnaplus consolidation and competitive roadmap (vs SketchUp 2026 / Cabinet Vision 2026.1).
> Mark items `[x]` when complete. Work phases in order; within Phase 0 each step depends on the previous one.
>
> **Active gap-closure plan:** `tasklist/lamna-lag-closure.md` (Tracks 0–6 complete; Track 7 partial).
> **Rev 7 lag tasks:** `tasklist/sketchup-2026-rev7-lag-tasks.md` · canvas rev 7.

## Locked architecture decisions

| Area | Decision |
|------|----------|
| Cutlist engine | **Single** implementation in `lamnaplus/packages/cutlist-engine`; Design consumes at **build time** via `file:` dep |
| Optimizer (nesting) | **lamnaplus-only** backend service; Design calls proxy API on demand |
| Label / QR | **lamnaplus-only**; Design renders PDF from Plus-minted v1 payloads; scans via Plus → `label.scan` webhook |
| Production BOQ | **lamnaplus-only** (`/boq-sections`); Design quote/BOQ preview remains for sales |
| Quote engines | **Two kept** — different calculation strategies |
| Parametric modules | **Two kept** — Design independence |

---

## Phase 0 — Engine consolidation

- [x] **0.1 Systems of record + data contracts** — ADR docs in `lamnaplus/docs/architecture/engine-consolidation/`
- [x] **0.2 Shared `@lamna/cutlist-engine` package** in lamnaplus monorepo
- [x] **0.3 Design consumes shared engine** — `packages/parametric` re-exports cutlist/nesting/sawing from `@lamna/cutlist-engine`
- [x] **0.4 Plus optimizer service** — single nesting backend; Design `POST /api/v1/nesting` proxies to Plus
- [x] **0.5 Label/QR unification** — Plus mints registered labels; Design `labels.ts` requires linked Plus project (no local QR fallback, 2026-06-13)
- [x] **0.6 Harden bidirectional sync** — done 2026-06-11
  - [x] Design→Plus cutlist push (outbox in `lamnaplus-cutlist.service.ts`)
  - [x] Plus→Design webhooks: jobwork status, panel scan, stock changes
  - [x] Factory events in notification bell (`plus.jobwork.status`, `plus.label.scan`, `plus.stock.change`)
  - [x] Graceful degradation when Plus unreachable (nesting offline preview; labels require Plus link)
- [x] **0.7 Quote reconciliation (both engines kept)** — done 2026-06-11
  - [x] Map Design `QuoteRevision` → Plus `Quotation` via `Design.lamnaPlusQuotationId`
  - [x] Publish + Razorpay payment links + e-sign acceptance relay to Plus

---

## Phase 1 — Design Depth (SketchUp gap)

- [x] **1.0 SketchUp muscle memory (Track A1)** — done 2026-06-13
  - [x] Keymap profiles (`lamna` | `sketchup`); mouse parity 2D/3D; zoom extents; tool persistence
- [x] **1.0b Move / Rotate / Scale + VCB (Track A2)** — done 2026-06-13
  - [x] MoveTool + RotateTool (multi-select) + ScaleTool (corner two-click); VCB wall/move/rotate; zundo single-step commit
  - [ ] Door/window move (walls done); optional non-uniform scale modifier

- [x] **1.1 3D push/pull with history** — first slice done 2026-06-12
  - [x] Procedural box + GLB modules via `MeshPushPullBody` / `useMeshFacePushPull`; undo via zundo
  - [x] Full-face extrusion (`collectCoplanarRegion` + `buildRegionPrismGeometry`)
  - [x] Gizmo/CSG conflict: Shift+drag on pristine modules (`pushPullRequireShift`)
  - [x] Inward pull: negative drag → `SUBTRACTION` via `pushPullAlongFace`
  - [x] Live ghost preview during drag (`preparePushPullDrag` + `buildPushPullPreviewGeometry`; green=add, red=subtract)
  - [x] CSG unit tests (`meshPushPull.test.ts`, node env) — unblocked by `three-mesh-bvh` 0.9.10 (0.9.9 had circular self-import, upstream #862); tests caught + fixed shared-scratch bug in `collectCoplanarRegion` and `uv`-attribute crash in `Evaluator`
  - [ ] Arched panels, scribes, custom one-offs (sketch-3d arc + massing profile path)

- [x] **1.2 3D inference engine** — first slice done 2026-06-12
  - [x] Pure engine `packages/parametric/src/infer3d.ts` + 11 unit tests
  - [x] Sketch-3d: live inference + markers (`Sketch3DLayer`, `sketchInference.ts`)
  - [x] Scene-wide: `buildSceneCandidates` + `SceneInfer3dLayer` (massing / select / sketch face-pick)
  - [x] Perpendicular kind + Shift+arrow axis lock (`infer3dAxisLock`)
  - [x] Intersection cues; inference during push/pull drag

- [x] **1.3 Wardrobe internals authoring UI** — first slice done 2026-06-12
  - [x] Inspector: anchor, U/V, tint in `ModuleInspector.tsx`
  - [x] 3D drag on selected insert updates `u`/`v` (`WardrobeInsertsInModule`)
  - [ ] Dedicated wardrobe-internal panel; shutter-plane snap grid

- [x] **1.4 Drawing sheets v2** — first slice done 2026-06-12
  - [x] Elevations 2×2 per room in `workingDrawingSheets.ts`
  - [x] Title block `clientName` + `drawnBy` in auto-generate
  - [x] Plan PDFs render room `dimensions[]` (`pdfExport.ts`)
  - [x] Org title-block templates; cover sheet + index; `dimStyles[0]` styling (partial — templates + cover/index; dimStyles deferred)

- [x] **1.5 Interop** — first slice done 2026-06-12
  - [x] `@lamna/ifc-import` re-exports `importIfc` from `@lamna/parametric`
  - [x] `docs/ifc.md` updated; SKP worker comment → `server/scripts/blender-convert.py`
  - [x] Native DWG geometry import (`POST …/dwg-import`); IFC4 export audit (`auditIfc4Export`)
  - [ ] web-ifc full IFC4 import round-trip

- [x] **1.6 SketchUp add-in** — first slice done 2026-06-12
  - [x] `addins/sketchup/lamna_import.rb` + extension (settings, bearer IFC download + import)
  - [x] RBZ packaging (`npm run package:sketchup-rbz`); version pinning UI (`Pin version…` menu)
  - [ ] ETag cache

---

## Phase 2 — Manufacturing Trust (Cabinet Vision gap)

- [x] **2.1 Machine validation partner program** — first slice done 2026-06-12
  - [x] `docs/cnc-validation/VALIDATION_PARTNER.md` + Homag fixture `fixtures/homag-side-L.json`
  - [x] Golden emit test `postprocessor.golden.test.ts`
  - [x] Biesse CIX + SCM PGMX fixtures + golden tests (2026-06-13)
  - [ ] Partner registry portal; CI round-trip with Maestro

- [x] **2.2 True-shape nesting** — first slice done 2026-06-12
  - [x] `trueshape-simple@1` in `@lamna/cutlist-engine` (L-cut convex polygons; bbox placement + true-area utilization)
  - [x] Plus `POST /api/optimizer/nest?algorithm=trueshape-simple@1`; Design nesting proxy passthrough
  - [x] Polygon rotation optimization; Plus UI swap off guillotine packer (2026-06-13)

- [x] **2.2b Guillotine saw nesting (B1)** — verified 2026-06-13
  - [x] `guillotine-strip@1` in `@lamna/cutlist-engine` (beam-saw + panel-saw strip packer, `cuts[]` output)
  - [x] Plus `POST /api/optimizer/nest` accepts `machine: beam-saw | panel-saw`; Design proxy + local fallback
  - [x] Manufacturing + CutlistPanel machine selector
  - [x] Golden tests (≥3 fixtures/mode), grep gates, Design CI smoke tests
- [x] Cut sequence SVG diagrams in Design CutlistPanel + Manufacturing (B1.3, 2026-06-13)
  - [x] Plus CutlistOptimizerPage → `POST /optimizer/nest` + machine selector; `guillotinePacking.ts` retired (B1.4, 2026-06-13)

- [x] **2.3 UCS-equivalent rules scripting** — first slice done 2026-06-12
  - [x] Optional `MfgRule.script` (server-only, Node `vm`, 50ms timeout)
  - [x] `mfg-script-eval.service.ts` wired into WO / coverage eval
  - [ ] Script editor UI; full UCS-style API surface

- [x] **2.4 Widen machine coverage** — first slice done 2026-06-12
  - [x] `edgebandingProgram` + CSV in cutlist-engine; `POST /work-orders/:id/edgeband-bundle`
  - [x] Production portal “Attach edgeband CSV” + `edgeband_csv` artifact kind
  - [x] Saw layout appendix on WO CNC bundle (`buildSawLayoutAppendix`, 2026-06-13)
  - [x] OEM edgebander formats; drill/dowel vendor packs; saw sequence ↔ nest link (2026-06-13)

- [x] **2.5 Shop-floor depth** — first slice done 2026-06-12
  - [x] `POST /work-orders/:id/panels/mark-cut` → MES `panel.cut` ledger
  - [x] Coverage `cutCount` / `cutPanelKeys`; Station panel list + Mark cut UI
  - [x] Plus label.scan → auto mark-cut (`label-scan.service.ts`, 2026-06-13); interactive 3D assembly on station

- [x] **2.6 Construction methods (B3)** — done 2026-06-13
  - [x] `ConstructionMethod` Prisma + `/v1/construction-methods` CRUD
  - [x] Job / room / cabinet-type resolution in `production-cutlist.service.ts`
  - [x] `MethodsPanel` in produce stage

- [x] **2.7 S2M machine queue (B4)** — implemented 2026-06-13
  - [x] Schema + API sketch in `docs/s2m-machine-queue-design.md`
  - [x] `MachineQueue` table, station pull API, shop tablets (`/station/queue/:kind`)

---

## Phase 3 — AI & Ecosystem

- [x] **3.1 AI Render** — deepen done 2026-06-12
  - [x] `RENDER_AI_ENHANCE` flag + post-Blender enhance hook in `render-worker.ts`
  - [x] Plus `renderEnhanceService.js` — sharp tone/contrast pass (v1 img2img)
  - [x] Enhance metadata + `originalOutputUrl` on `RenderJob.payload.aiEnhance`
  - [x] Render panel before/after thumbnails
  - [x] Full generative img2img model; gallery lightbox (2026-06-13 — OpenAI edit via Plus `RENDER_ENHANCE_PROVIDER=openai-edit`)

- [x] **3.2 AI Assistant** — deepen done 2026-06-12
  - [x] Design `POST /ai/assist` proxies to Plus LLM via `lamnaplus-ai.service.ts`
  - [x] Plus `internalLamnaDesign.js` `/ai/assist` uses `llmProviderService.chat`
  - [x] `auto_layout_kitchen` returns `patches[]`; `applyAiModules` + zundo undo
  - [x] Sketch→walls vision apply; design-specific LLM tool calls (2026-06-13)

- [x] **3.3 Estimator auto-furnish loop** — deepen done 2026-06-12
  - [x] `POST /api/v1/internal/estimator/designs` (shared-secret auth)
  - [x] Multi-room cabinet placement by `roomLabel` + `groupCabinetLinesByRoom`
  - [x] Plus `lamnaDesignBridge.js` sends `cabinetLines` from suggester
  - [x] Plus `GET/PUT /api/estimator/templates/:roomType` for org BOQ templates
  - [ ] Design admin UI for template sync; polygon wall assignment per room

- [x] **3.4 Rules/catalog marketplace** + API/SDK — deepen done 2026-06-12
  - [x] `GET/POST/DELETE /api/v1/asset-packs` + org `subscribedAssetPackIds`
  - [x] `ASSET_PACK_REGISTRY_URL` remote manifest merge
  - [x] Web `AssetPacksPanel` server sync; `docs/asset-packs-sdk.md`
  - [x] Signed remote pack item payloads; vendor publish portal (2026-06-13 — Ed25519 manifest fetch)

---

## Phase 4 — Platform & Distribution

- [x] **4.1 Open API / SDK** — first slice done 2026-06-12
  - [x] `docs/api-sdk.md` — integrator guide (designs, share, AI, BIM, render)
  - [x] `@lamna/api-client` used by mobile accept flow
  - [x] OpenAPI regeneration CI gate; typed SDK package publish (2026-06-13)

- [x] **4.2 Pinned BIM exports** — first slice done 2026-06-12
  - [x] `GET /designs/:id/versions/:versionId/export.glb` (baked room GLB)
  - [ ] USDZ pinned export; glTF geometry (non-bake) from design state

- [x] **4.3 Mobile field** — first slice done 2026-06-12
  - [x] `AcceptScreen` → `postShareAcceptance` from `@lamna/api-client`
  - [ ] Design list / preview deep links in mobile shell

- [x] **4.4 Observability & perf** — first slice done 2026-06-12
  - [x] `GET /render?designId=` scoped job list for designer panel
  - [ ] Render SLA metrics dashboard; bake queue backpressure alerts

---

## Progress Summary

| Phase | Items | Done | Status |
|---|---|---|---|
| 0 — Engine consolidation | 7 | 7 | Complete |
| 1 — Design depth | 6 | 6 | First slice complete (follow-ons noted per item) |
| 2 — Manufacturing trust | 5 | 5 | First slice complete (follow-ons noted per item) |
| 3 — AI & ecosystem | 4 | 4 | Deepen complete (follow-ons noted per item) |
| 4 — Platform & distribution | 4 | 4 | First slice complete (follow-ons noted per item) |

_Last updated: 2026-06-13_
