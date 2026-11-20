# Architecture assessment: Lamna vs Infurnia vs SketchUp-class customisability

> Dated review. **Rev 12 = 2026-09-16 (C6 + P3).** Live: [`docs/CAPABILITIES.md`](../docs/CAPABILITIES.md), [`docs/BACKLOG.md`](../docs/BACKLOG.md). Canvas: `architecture-infurnia-sketchup-assessment.canvas.tsx` **rev 17**.

### Rev 12 — C6 saw preview + B15 picker, P3 nest boardId

No Infurnia `CutlistPreset` Prisma table. Plus B12 stock + B15 L12/L30/C70 already shipped. Design Outputs hub: read-only L×W grouped qty, edge band-per-edge, declared sheets, label-size picker. Engine stamps `boardId` `A1`… matching Plus persist `boardCode`. QR v1 optional `bid` additive (`v` stays 1). Nest `boards[]` untouched.

Canvas **rev 16** already logged P2 eight WO stages + C4/P5 packing (counts 69 / 21 / 2). This rev closes C6 + P3.

| Ticket | Evidence | Status |
|--------|----------|--------|
| C6 | `stationPresets.ts` + Outputs hub saw-preview / B15 picker; Plus `CUT-EASE-B12` / `B15` | **Shipped** |
| P3 | `@lamna/cutlist-engine` `nestBoardId.ts` `A1`…; QR `bid`; Plus mint / Cutting Bay / thermal / layout-run | **Shipped** |
| A4-LIVE | `e2e/mes-factory-loop.live.spec.ts` still needs Plus staging | **Open** |

**Counts:** 71 ✅ / 19 🟡 / 2 ❌ on 92 (was 69 / 21 / 2). Missing outright: billing (E14), sales Order (E15 parked).

**Rubric:** Modular **9/9/9/8** · Freeform 8/8/4/6 · Drawings 8/8/8/7 · Render 7/7/6/8 · Factory **9/9/9/8** (ops 7→8). Demo-of-beat: 1–3 qualified, 6 pass, **4 / 5 / 7 fail** (step 4 leftover = A4-LIVE staging, not missing boardId / presets).

**Next executable (Plus pair):** `BI-INF-A4-LIVE` on Plus staging. Do not one-side A5-PLUS / A5-NEST / A5-PD.

---

**Rev 11 header (H2 + P2-0) follows.**

> Dated review. **Rev 11 = 2026-09-16 (H2 + P2-0).** Live: [`docs/CAPABILITIES.md`](../docs/CAPABILITIES.md), [`docs/BACKLOG.md`](../docs/BACKLOG.md). Canvas: `architecture-infurnia-sketchup-assessment.canvas.tsx` **rev 15**.

### Rev 11 — H2 Hardware BOQ + P2-0 label.scan correlation

Design pin upserts Plus Hardware BOQ. Scan can name a Design WO. Infurnia 92-row counts **unchanged** (67 / 22 / 3) — contract close, not a new Infurnia row.

| Ticket | Evidence | Status |
|--------|----------|--------|
| H2 | Design `planHardwareBoqLines` + `POST /cutlists/design-hardware-boq`; Plus `upsertDesignHardwareBoq` match Master `(category, name)`; unmatched listed; shop-added stay | **Shipped** |
| P2-0 | Plus `buildLabelScanDesignPayload` (`scanId` / `designId` / `panelKey`); Cutting Bay `markCut` emit; Design `label-scan-resolve` + Plus-project fallback | **Shipped** |
| P2 extra | WO states still `draft|cutting|edging|assembly|shipped` | **Open** |

**Rubric:** Modular 9/9/9/7 · Freeform 8/8/4/6 · Drawings 8/8/8/7 · Render 7/7/6/8 · Factory **9/9/9/7**. Demo-of-beat: 1–3 qualified, 6 pass, **4 / 5 / 7 fail** (step 4 has holes + BOQ + scan id; still fails WO depth / presets / boardId).

**Next executable (Plus pair):** `BI-INF-P2` extra WO states, or C4 packing. A4-LIVE needs Plus staging.

---

**Rev 10 header (H1 factory pin) follows.**

> Dated review. **Rev 10 = 2026-09-15 (H1 factory pin).** Live: [`docs/CAPABILITIES.md`](../docs/CAPABILITIES.md), [`docs/BACKLOG.md`](../docs/BACKLOG.md). Canvas: `architecture-infurnia-sketchup-assessment.canvas.tsx` **rev 14**.

### Rev 10 — H1 Design pin machining + Plus override audit

Design-first factory pin. Plus may correct. Republish must not wipe Plus overrides. Infurnia 92-row counts **unchanged** (67 / 22 / 3) — this is a contract close, not a new Infurnia row.

| Ticket | Evidence | Status |
|--------|----------|--------|
| H1 | `hardwareMachining.ts` hinge cups / handle / system32 on cutlist; mapper `machining_json` + `importIntent.source=lamna-design`; `planCutlistReplace` skip `plusOverride`; Plus `CUTLIST_UPDATED` full snapshot; PGMX no fake 4-corner drills | **Shipped** |
| H2 | construction-method SKUs on `importIntent.hardware` only; no Plus Hardware BOQ POST | **Open** |
| P2-0 | Plus `label.scan` payload still cannot name a Design WO | **Open** |

**Rubric:** Modular 9/9/9/7 · Freeform 8/8/4/6 · Drawings 8/8/8/7 · Render 7/7/6/8 · Factory **9/9/9/7** (interaction 8→9). Demo-of-beat: 1–3 qualified, 6 pass, **4 / 5 / 7 fail** (step 4 now has holes on pin; still fails scan / WO depth).

**Next executable (Plus pair):** `BI-INF-H2` Hardware BOQ, or `P2-0` label.scan correlation (unlocks A4-LIVE). Wave F F0–F6 already closed.

---

**Rev 9 header (Wave E closed) follows.**

> Dated review. **Rev 9 = 2026-09-15 (Wave E closed).** Live: [`docs/CAPABILITIES.md`](../docs/CAPABILITIES.md), [`docs/BACKLOG.md`](../docs/BACKLOG.md) Wave F. Canvas: `architecture-infurnia-sketchup-assessment.canvas.tsx` **rev 12**.

### Rev 9 — Wave E Design-unblocked closed

Designer-portal tickets E0–E12 are in the tree. Plus nest contract **untouched** (`boards[]`, not `sheets[]`).

| Ticket | Evidence | Status |
|--------|----------|--------|
| E1 | `Material.boardSizes` + nest `boards[]`; `FALLBACK_BOARD_SIZE` 1220×2440 | **Shipped** |
| E6 | `resolveWorkscopeRooms` on schedules / BOQ / labels / DXF | **Shipped** |
| E7 | `unifiedBoqMaterials` + `BoqSummaryBlock` | **Shipped** |
| E5 | unissued packs auto re-sample; issued `issueId` PDFs frozen | **Shipped** |
| E4 | `RenderJob.meta.camera` + `blender-render.py` viewport pose | **Shipped** |
| E9 | `RENDER_FREE_CREDITS_PER_USER` default 200; spend keyed `createdByUserId` | **Shipped** |
| E10 | Sales funnel Estimate: run kit → `QuoteRevision` → `quote.pdf` | **Shipped** |
| E11 | floor elevation input + `baseShape`; room W×D×H + `floorFinishId` | **Shipped** |
| E12 | `rowToKdtBan` / `rowToFelderTcn` goldens | **Shipped** |

**Counts:** 67 ✅ / 22 🟡 / 3 ❌ on 92 (was 58 / 30 / 4). Missing outright: packing (P5/C4), billing (E14), sales Order (E15 parked). Board sizes no longer missing.

**Rubric:** Modular 9/9/9/7 · Freeform 8/8/4/6 · Drawings **8/8/8/7** (representation 7→8, unissued re-sample) · Render **7/7/6/8** (interaction 6→7, viewport camera; output 6 holds) · Factory 9/8/9/7. Demo-of-beat: 1–3 qualified, 6 pass, **4 / 5 / 7 fail**.

**Next executable (this repo):** `BI-INF-F0` Playwright Wave E specs, then `BI-INF-F1` floors/buildings in Y.Map. **Next for demo 4/5:** `BI-INF-P2` (Plus-blocked). Wave F does not close MES/Sales.

---

**Rev 8 header (E8 maxY) follows.**

> Dated review. **Rev 8 = 2026-09-15 (E8 maxY).** Live: [`docs/CAPABILITIES.md`](../docs/CAPABILITIES.md), [`docs/BACKLOG.md`](../docs/BACKLOG.md). Canvas: `architecture-infurnia-sketchup-assessment.canvas.tsx` **rev 11**.

### Rev 8 — E8 `MachineProfile.maxY`

`chooseCncRotation` rejects rotations where workpiece W > `maxY`. Blocker text includes `maxY`. `applyMachineKeepOutsToRows` applies maxY-only profiles. Counts **58 / 30 / 4**. Next: **E1**.

---

**Rev 7 header (E3 + E2) follows.**

> Dated review. **Rev 7 = 2026-09-15 (E3 + E2).** Live: [`docs/CAPABILITIES.md`](../docs/CAPABILITIES.md), [`docs/BACKLOG.md`](../docs/BACKLOG.md) (Wave E + 3-product “on par”). Canvas: `architecture-infurnia-sketchup-assessment.canvas.tsx` **rev 10**.

**Authoring stance.** Systems-architecture review of the shipped codebase, not a marketing scorecard.  
**Date.** 2026-09-15 · **Rev 7** (E3 catalog CSG guard + E2 shutter 3D tiling). Rev 6 re-scan kept below.  
**Question.** Can Lamna compete with Infurnia on modular production *and* with SketchUp on freeform 3D customisability, while remaining a first-class production-drawing and rendering product?

### Rev 7 — freeform vs Infurnia (not SketchUp)

Infurnia has no B-rep. Parity on this axis is: catalog push/pull stays in the manufacturing graph, and custom shutter faces tile + finish in 3D.

| Ticket | Evidence | Status |
|--------|----------|--------|
| E3 | `facePullCommitMode({ moduleType, hasImportMesh, shiftKey })` — catalog/custom always `parametric`; toast `Use Massing for freeform`; CSG if import mesh or massing+Shift | **Shipped** |
| E2 | `classifyShutterSketchUv` + `mergeShutterSplit`; inspector `finishId`; Preview3D `ShutterFaceOverlays`; `shutterFaceSubpanelRows` on cutlist | **Shipped** |
| E8 | `chooseCncRotation` never reads `profile.maxY` | Open |

**Counts:** 57 ✅ / 31 🟡 / 4 ❌ on 92 (was 55 / 33 / 4). 2D/3D design-tools block now 10 / 0 / 0.

**Rubric:** Modular 9/9/9/7 · Freeform **8/8/4/6** (interaction 7→8) · Drawings 7/8/8/7 · Render 7/6/6/8 · Factory 9/8/9/7. Output 4 stays: no half-edge sculpture, no LayOut live-link. Demo-of-beat: step 1 still qualified (massing extrude / no B-rep); **4 / 5 / 7 fail**.

**Next executable:** `BI-INF-E8` `MachineProfile.maxY`.

---

**Rev 6 header (2026-09-15 independent re-scan) follows. Scores below are not live.**

> Dated review. **Rev 6 = 2026-09-15 (independent re-scan).** Live: [`docs/CAPABILITIES.md`](../docs/CAPABILITIES.md), [`docs/BACKLOG.md`](../docs/BACKLOG.md) (Wave E + 3-product “on par”). Canvas: `architecture-infurnia-sketchup-assessment.canvas.tsx` **rev 9**.

**Authoring stance.** Systems-architecture review of the shipped codebase, not a marketing scorecard.  
**Date.** 2026-09-15 · **Rev 6** (same 92 rows re-opened). Rev 5 kept below.  
**Question.** Can Lamna compete with Infurnia on modular production *and* with SketchUp on freeform 3D customisability, while remaining a first-class production-drawing and rendering product?

### Rev 6 — re-scan, not new features

Opened the same files as rev 5. **55 / 33 / 4 held. Rubric unchanged** (Modular 9/9/9/7 · Freeform 8/7/4/6 · Drawings 7/8/8/7 · Render 7/6/6/8 · Factory 9/8/9/7). Demo-of-beat unchanged: 1–3 qualified, 6 pass, **4 / 5 / 7 fail**.

| Claim re-opened | Evidence | Status |
|-----------------|----------|--------|
| Shift+CSG on catalog | `facePullCommitMode` → `csg` if `shiftKey` or `hasImportMesh` | E3 open |
| `maxY` unused | `chooseCncRotation` never reads `profile.maxY` | E8 open |
| Board size | `DEFAULT_BOARD_SIZE = 1220×2440` in `productionPack.ts` | E1 open |
| No Infurnia `CutlistPreset` table | Plus B15 + Design saw preview | C6 closed without Prisma SKU table |
| Nest `boardId` | engine `A1`… + QR `bid` | P3 closed; persist `boardCode` same dialect |
| Five WO states | `draft…shipped` in `useWorkOrders.ts` | P2 open |
| Yjs persist no-op | `persistYjsSnapshot` empty body | D8 leftover |
| Workscope vs schedules | `engine.ts` filters rooms; `schedules.ts` has no workscope import | E6 open |
| Unified BOQ materials | `unifiedBoqSchedule` = Panel + Hardware + Appliance | E7 open |
| Blender camera | `add_camera` from room bbox, not viewport pose | E4 open |
| Credits per org | `renderCredits` unique `orgId` | E9 open |
| Floor elevation | shown as `+N mm`, not an `<input>`; height/slab editable | E11 open (narrower) |
| Station packing | `packagingMetrics` helper only; `station.tsx` has no packing/exploded | P5 / C4 missing |
| OpenAPI | `openapi.generated.json` **192** paths | — |

**On par is three products.** Designer portal = Wave E E3–E12 in this repo. Factory/MES = Plus pair (P2, C4+P5, C6, P3, A4-LIVE, A5-*). Sales = mode (E10); Order entity parked (E15). Do not claim “no Infurnia row a designer would notice” after E1–E12 — D8, K4 MTL, massing extrude, IFC regex, and no B-rep remain visible.

**Next executable:** `BI-INF-E3` catalog CSG guard.

---

**Rev 5 header (2026-09-15 Wave E recount) follows. Scores below are the same as live unless noted.**

> Dated review. **Rev 5 = 2026-09-15 (code recount).** Live capabilities / backlog: [`docs/CAPABILITIES.md`](../docs/CAPABILITIES.md), [`docs/BACKLOG.md`](../docs/BACKLOG.md) (Wave E). Canvas: `architecture-infurnia-sketchup-assessment.canvas.tsx` rev 8.

**Authoring stance.** Systems-architecture review of the shipped codebase (lamna-design + LamnaPlus cutlist contract), not a marketing scorecard.  
**Date.** 2026-09-15 · **Rev 5** (92-row Infurnia recount by five parallel code audits). Rev 4 / Rev 3 kept below as evidence.  
**Question.** Can Lamna compete with Infurnia on modular production *and* with SketchUp on freeform 3D customisability, while remaining a first-class production-drawing and rendering product?

### Rev 5 — recount, not new features

Every `infurnia-capabilities-reference.md` §2–§9 row was opened in `web/`, `server/`, `packages/`, `lamnaplus` and scored by file:line. Ticked tickets with a named leftover count **partial**.

| Area | Rows | ✅ | 🟡 | ❌ |
|------|------|----|----|----|
| Hierarchy / views / versions / collab | 13 | 10 | 3 | 0 |
| 2D / 3D design tools | 10 | 8 | 2 | 0 |
| Modular / catalog | 12 | 11 | 1 | 0 |
| Render / share / drawings | 20 | 12 | 8 | 0 |
| Production / MES | 15 | 4 | 10 | 1 |
| Admin / API / sales / mobile / deploy | 22 | 10 | 9 | 3 |
| **Total** | **92** | **55** | **33** | **4** |

Rev 4 said 60 / 11 / 2 on 73 rows; BACKLOG said 63 / 8 / 2. The gap is partials hidden behind `[x]`: WO states stop at `shipped`; no boardId on labels; no `CutlistPreset` anywhere; `MachineProfile.maxY` schema-only; Blender camera auto-frames; free render credits are per-org; sign-off sheets snapshot; workscopes skip schedules / BOQ / labels; admin users page read-only; BU is a filter. **Missing outright:** packing list + missing-panel gate, billing & subscription (`AdminComingSoon`), core-material board sizes admin (`DEFAULT_BOARD_SIZE` hard-coded), sales `Order` entity.

**Bug found + fixed during audit.** SketchUp toolbar **Dimension** (`'dimension'`, hint “D dim”) had no `TOOL_HANDLERS` entry → dead on plan. Mapped to the existing two-click `measureTool`; test guards every toolbar draft tool.

**Rubric (rev 5 vs rev 4).** Modular 9/9/9/7. Freeform 8/7/4/6. Drawings 7/8/8/7. Render 7/6/**6**/8 — output 7→6 because the default “AI Render” CTA without `LAMNAPLUS_WEBHOOK_SECRET` + `RENDER_AI_ENHANCE` is a viewport capture plus `sharp` tone, not an AI enhance. Factory 9/8/9/7. Demo-of-beat unchanged: 1–3 qualified, 6 pass, **4 / 5 / 7 fail**.

**Next steps.** Design-unblocked Wave E (E1–E12) closed 2026-09-15. Plus pair next: E13 users invite / roles · E14 billing · P2 · C4 + P5 · C6 · P3 · A4-LIVE · A5-*. Parked: E15 sales Order. Designer-portal Infurnia rows a designer would notice are closed; leftover is MES depth and the Sales clock.

---

**Rev 4 header (2026-09-15 evening) follows. Do not treat scores below as live.**

### Rev 4 — what changed in code (not in the thesis)

Thesis in §1 is unchanged: semantic SoR, not a B-rep. **B1 closed the catalog dual-graph for plain pull.** Shift+CSG still bakes `importMeshGeometry` on purpose.

| Wave / ticket | Status | Evidence |
|---------------|--------|----------|
| B1 / D9 leftover | **Shipped (parametric default)** | `commitParametricFacePull` updates W/H/D or custom `thick`. Never writes `importMeshGeometry` unless Shift or existing import mesh. |
| D1 leftover | **Shipped (groove from 3D)** | `sketch-3d` on shutter/door front → `appendShutterGroove`. Leftover: 3D tiling → sub-panel regions. |
| C2 leftover | **Shipped (AI default)** | `runClientRenderFlow` → `ai_viewport`. EEVEE secondary. `moduleToBlenderBoxes` / `projectStateToScene` emit `panelsOf` boxes. `RENDER_WORKER_CONCURRENCY` default 2. Enhance still Plus. |
| P2 / C4 / C6 / A4-LIVE / A5-* | **Open** | Plus-blocked. Do not one-side. |

**Rubric (rev 4 vs rev 3).** Modular 9/9/9/7. Freeform **8 / 7 / 4 / 6** (representation 3→8 because catalog pull stays on `DesignState` / `panelsOf`; interaction 6→7 from 3D grooves). Drawings 7/8/8/7. Render **7 / 6 / 7 / 8** (ops 6→8: AI default + panelsOf scene + concurrency 2). Factory 9/8/9/7. Demo-of-beat: steps 1–3 qualified, 6 pass; **4 / 5 / 7 fail**.

8/10 freeform representation is **not** a B-rep. It is “plain face pull does not leave the manufacturing graph.” SketchUp-class sculpture stays out of scope.

---

**Rev 3 header (2026-09-15 morning) follows. Do not treat scores below as live.**

> Dated review. **Rev 3 = 2026-09-15.** Live capabilities / backlog: [`docs/CAPABILITIES.md`](../docs/CAPABILITIES.md), [`docs/BACKLOG.md`](../docs/BACKLOG.md). Canvas: `architecture-infurnia-sketchup-assessment.canvas.tsx`.

**Authoring stance.** Systems-architecture review of the shipped codebase (lamna-design + LamnaPlus cutlist contract), not a marketing scorecard.  
**Date.** 2026-09-15 · **Rev 3** (post Design P2 leftovers + P3 D9/K4/K7/X3/TASK-*). Rev 2 (2026-09-13, Wave A) kept below as evidence.  
**Question.** Can Lamna compete with Infurnia on modular production *and* with SketchUp on freeform 3D customisability, while remaining a first-class production-drawing and rendering product?

### Rev 3 — what changed in code (not in the thesis)

Thesis in §1 is unchanged: semantic SoR, not a B-rep. **M6 closed the catalog GLB lie** (viewport `panelsOf` unless `displayOnlyModel`). **D9 did not close dual-graph risk** (CSG still writes `importMeshGeometry`).

| Wave / ticket | Status | Evidence |
|---------------|--------|----------|
| M6 catalog `panelsOf` | **Shipped** | Viewport uses `panelsOf` even with `modelUrl`. Pretty GLB only if `displayOnlyModel && exploded===0`. Flag never set by API. Massing stays extrude. |
| C1 leftover | **Shipped (identity)** | Shared `issueId` + `linkedModelRevision` + org template swap. Sheets still snapshots. |
| C5 leftover | **Shipped (strip)** | Funnel: PDF → 3 AI looks → issue + e-sign. Not a 30-min SLA. 3 looks ≠ 3 priced SKUs. |
| D9 pencil + catalog CSG | **Shipped (overlay)** | `sketch-3d` polyline; massing tool merges `panelsOf` boxes. Leftover: CSG → `importMeshGeometry`. |
| K4 / K7 / X1 / X2 / X3 | **Shipped (hygiene)** | OBJ/FBX via Blender; `ownerUserId` filter; `lmk_` keys; generated client; additive `BusinessUnit`. Leftovers named in CAPABILITIES. |
| P2 / C4 / C6 / A4-LIVE / A5-* | **Open** | Plus-blocked. Do not one-side. |

**Rubric (rev 3 vs rev 2).** Modular 9/9/9/7 (M6 made the 9 honest). Freeform **3 / 6 / 4 / 6** (interaction 5→6; representation stays 3). Drawings 7/8/8/7. Render 5/6/6/**6** (inflight cap). Factory 9/8/9/7. Demo-of-beat: steps 1–3 qualified, 6 pass; **4 / 5 / 7 fail**.

---

**Rev 2 header (2026-09-13) follows. Do not treat scores below as live.**

**Date.** 2026-09-13 · **Rev 2** (same day, post Wave A implementation). Rev 1 was the morning thesis; this pass re-scores against the compiler that actually landed.

### Rev 2 — what changed in code (not in the thesis)

Thesis in §1 is unchanged: semantic SoR, not a B-rep. The **invariant in §5 is no longer aspirational for the custom-module path**.

| Wave / ticket | Status | Evidence |
|---------------|--------|----------|
| A1 `panelsOf` | **Shipped** | `packages/parametric/src/panelsOf.ts` → `PanelSolid[]` (Y-up, bbox-centre). `moduleToCutlist` maps solids except baked `customPanels` (grain/shape kept for Plus). |
| A2 CD 3D | **Shipped** | `ComponentDesignerPreview3D` + `draftToCustomModule` stamps `customPanelsRaw`. Click solid → width expr. Place without GLB. |
| A3 elevation + auto-dim | **Shipped** | `projectElevationScene` projects solids + openings + jaali; `autoDimensionElevation` chains widths / heights / shelf pitches / heads-sills. PDF + sheet thumb consume it. Hardware *centres* still absent. |
| PhD A4 explode | **Partial** | Custom `ModuleMesh` uses `explodePanelSolid`. Catalog GLB path still a box/GLB. `explodedView.ts` (cutlist-row explode) is leftover, unused by the viewport. |
| BI-INF-A4 factory status | **Shipped (Design side)** | One Outputs-hub chip; pin + `sha256` cutlist hash + nest util % in WO `artifacts` (`factory_handoff`). `label.scan` → mark-cut → `cutting→edging` is implemented; live staging e2e written, not green-checked here. No Prisma column. No Plus contract change (`clientRevision` already on labels). |

Still **not** on the compiler (Rev 2): catalog GLB (`modelUrl`), Blender scene export, section viewports, live-linked sheets. **Rev 3:** catalog carcass now on `panelsOf` (M6); GLB only if `displayOnlyModel`. Blender / sections / live sheets unchanged.

---

## 1. Thesis

Lamna is a **semantic interior manufacturing system** with SketchUp-inspired *overlays*. It is not a geometry-first modeller.

That distinction is the root of almost every gap the product team currently labels “UX”:

| Representation | What is true | What the user experiences |
|----------------|--------------|---------------------------|
| **DesignState records** (mm, Zod) | Source of truth for walls, modules, cutlist, sheets, factory | Custom cabinets now look like their panels; catalog SKUs can still feel like boxes |
| **Three.js renderers** | `panelsOf` boxes on custom; GLB/AABB on catalog; CSG triangle soup on imports | Looks 3D; is not a B-rep |
| **@lamna/parametric + cutlist-engine** | Manufacturing truth (panels, nest, CNC) | Custom path: viewport / elevation / cutlist agree. Catalog GLB can still lie. |

Infurnia competes in the **same semantic class** (plan BIM → catalog → production design → MES). SketchUp competes in a **different class** (half-edge / face-edge-vertex graph → everything else is derived).

A product that tries to “be SketchUp” by adding toolbar tools on top of `Module.width/height/depth` will keep shipping **capability theatre**: buttons exist; the hour-one modelling culture does not.

**Strategic recommendation.** Wave A landed: win Infurnia on *manufacturing-aware customisability* is now a compiler, not a speech. Next spend is Wave B (pull a panel in the room) and Wave C (live sheets, default AI render, Blender on the same solids). Borrow SketchUp *interaction grammar* (infer, push/pull, scenes) without cloning Trimble’s representation. Do not start a B-rep kernel unless you are prepared to re-derive cutlist from solids — that is a multi-year platform, not a quarter.

---

## 2. Current architecture (as implemented)

```
Designer (web)
  DesignState
       │
       └── panelsOf(module) → PanelSolid[]     ← one compile (custom + standard carcass)
              ├── ModuleMesh (custom) + explodePanelSolid
              ├── ComponentDesignerPreview3D
              ├── elevationProjection / pdfExport / ElevationThumb
              └── moduleToCutlist → Plus push / hashCutlistRows

       Also (not yet on panelsOf):
              Preview3D catalog GLB / AABB box
              Section viewports (schematic)
              Blender scene export
              Sheets issue stamp (still static snapshot)

       └── Release-to-factory → WO pin + cutlist hash + Plus labels + station
              Outputs hub: one status chip + pin/hash/nest-% line

Portals: Designer · Production · MES Station · Admin
SoR split: Design owns parametric modules + quotes; Plus owns nest/labels/BOQ/MES
```

### 2.1 Coordinate and persistence contract

- All linear units are millimetres (`docs/COORDINATES.md`). World axes match Three.js (`+z` up). Floor plan is Konva with `+y` flipped.
- Persistence is typed records in `packages/types/src/design.ts`: `Space` → walls, modules, sweeps, drafts, sheets, camera bookmarks.
- Undo is Zustand temporal on the design store. IDs must be UUIDs (collision risk on `Date.now()` is documented and forbidden).

### 2.2 Geometry stack (honest)

| Primitive | Storage | 3D appearance | Cutlist |
|-----------|---------|---------------|---------|
| `base/wall/corner` module | AABB + KW params | Box + door overlays, or catalog GLB — **not** `panelsOf` in the viewport | `panelsOf` → rows |
| `custom` + `customPanelsRaw` | Panel graph + exprs | **Live `PanelSolid` boxes** (same list as cutlist); explode along thickness | `panelsOf` → rows |
| `custom` + baked `customPanels` only | Snapshot rows | Posed from names via `panelsOf` | Rows copied as-is (grain/shape/info for Plus) |
| `massing` | AABB or polygon profile | Extrude | None |
| `importMeshGeometry` | Triangle soup ≤200k | CSG push/pull | None (holes may project) |
| `SweepSolid` | Profile × path / lathe | Swept mesh | Optional row |
| Wall / worktop | 2D segment / polygon | Vertical extrude | Architectural / worktop |

`Preview3D.tsx` is still a **scene compiler**, not a modeller. Custom cabinets are no longer a box that lies about the shop. Catalog SKUs with `modelUrl` still are (M6). That is an appropriate architecture for factory software. It is still a poor architecture for “design any form like SketchUp.”

### 2.3 Factory coupling (design constraint, not a bug)

Work-order states `draft → cutting → edging → assembly → shipped`, Production Design pin, label scan advancing WO, and station queues (`beam-saw | panel-saw | cnc | edgeband`) are a **second product** living in the same repo.

Rev 2: the designer-facing factory surface is **one status machine** (`unlinked | plus_down | blocker | pending_verify | released | idle`) plus a pin line (`Pinned rN · sha256:… · nest N%`). Hash is `canonicalizeCutlistRows` → Node `sha256` stored on WO `artifacts` (`kind: factory_handoff`). Nest % is Plus optimizer `efficiencyPercentage` when a layout run succeeds — Design does not nest. `PUT /work-orders/:id/artifacts` keeps that meta row.

This is Lamna’s moat versus SketchUp. It is also a **cognitive load** versus Infurnia Design (which hides manufacturing from the designer portal). If the sales story is “designer freedom,” factory gates must stay behind Production — not in the 3D viewport. The status chip is the right compression: shop reality in one place, not four toasts.

---

## 3. Competitive frame (two opponents, two games)

### 3.1 Infurnia — same game, different packaging

Infurnia’s reference surface (`comparison/infurnia-capabilities-reference.md`, re-scraped 2026-09-13 — delta in `comparison/infurnia-2026-09-13.md`): five marketed portals (Sales added 2026-04), catalog volume, vendor hardware stores, credit-metered cloud render + AI enhance, auto working drawings now packaged as live-linked **Auto Presentation**, Production Design gate + Workscopes, MES downloads with station-specific cutlists, multi-board/offcut layout and clamping-aware rotation. Representation-wise nothing changed: Component Designer core is the same; the only geometry addition is a parametric Sweep bound to shutter panels and walls. The assessment's representation argument (§2, §4) is unaffected; the commercial argument sharpens (₹2/panel fee, AI/API/templates Enterprise-gated).

Lamna has **closed most of that checklist at the feature-flag / ticket level** (BI-P1/P2, catalog ≥500 SKUs, vendor registry, schedules, portals). After Rev 2, items 2–3 are **partially closed on the custom-module path**. Remaining Infurnia leads are still **outcome quality**, not missing buttons:

1. **Managed photoreal** — Infurnia never asks the designer to install Blender + Redis. Unchanged.
2. **Auto drawings that look like working drawings** — issued elevation now projects shelves / back / jaali **with dimension chains** (`validate:elevation-parity` asserts internals + dim count). Still schematic: sections, hardware centres, perspective viewports, live-linked sheets (Infurnia Auto Presentation). Plan auto-dim already existed.
3. **Component Designer as 3D authoring** — live solids + click-to-edit expr + place/publish without GLB. Infurnia still leads on **in-room** sketch + push/pull on any face. Ours is a pane, not a modeller.
4. **Catalog as marketplace** — live vendor 3D + regional pricing that *feels* stocked, not generated. Unchanged. Catalog GLB still hides `panelsOf` (M6).

Infurnia is weaker where Lamna should stay loud: Indian OEM CAM (PGMX/MPR/CIX), mfg-rule gates, factory→designer blockers, self-host kernel, Plus MES loop.

### 3.2 SketchUp — different game

SketchUp’s hour-one contract: every surface is a face; every face can be pushed; inference is the UI; components nest; LayOut viewports live-link.

Lamna’s hour-one contract: draw walls on plan; drop a catalog module; resize W/H/D; publish cutlist.

Existing internal scorecards that give Lamna **9.0 modelling UX vs SketchUp** (`comparison/sketchup-2026-vs-lamna-core-design.md`) measure **toolbar presence**, not **representation power**. That is an evaluation error. A professor’s correction:

> Parity of *affordance* ≠ parity of *model theory*.

Shipped SketchUp-like fragments (real, useful, incomplete):

- Orbit keymap, walkthrough, zoom window, scene bookmarks
- Parametric AABB push/pull (`MassingGizmo`)
- CSG face push/pull on imported meshes (`meshPushPull.ts`, Shift+drag, 200k cap)
- Face sketch → massing (`Sketch3DLayer`)
- Sweep / Follow-Me class (`SweepSolid`)
- 3D inference (`infer3d.ts`)
- Split / triple viewport (plan + 3D + elevation)

Still missing as a *system*:

- Face–edge–vertex graph
- Vertex move, soften/smooth, intersect/split/weld
- Nested dynamic components with 3D in-place edit
- Pencil / freehand 3D
- Live-linked sheet viewports
- Per-panel 3D that equals the cutlist **on catalog GLB SKUs** (custom path now does)

---

## 4. Shortcomings by subsystem

Severity: **S0** blocks the stated product thesis · **S1** loses bake-offs · **S2** polish / ops.

### 4.1 3D modelling and customisability — S0

| ID | Status | Shortcoming | Why it matters | Evidence |
|----|--------|-------------|----------------|----------|
| M1 | **Closed (custom path)** | Was: custom 3D ≠ cutlist | Bake-off wardrobe is now visible | `ModuleMesh` + CD pane call `panelsOf`. Open: catalog `type !== 'custom'` still box/GLB. |
| M2 | Open | **No B-rep / no edge edit** | “Like SketchUp” is structurally false | Geometry is records + triangle soup |
| M3 | Open | **Push/pull is three incompatible maths** | Users learn three tools that do not compose | AABB gizmo vs CSG mesh vs dim gizmo; CD click edits expr, not a unified face pull |
| M4 | Open | **Plan/3D split brain** | Most authoring is still 2D extrusion | `toolContext.ts` gates massing/sketch-3d to 3D; sweep/spline to plan |
| M5 | Open | **CSG is destructive and capped** | Large imports become dead decoration | 200k tri cap; no topology after boolean |
| M6 | Open (now the M1 leftover) | **Catalog GLB hides parametric truth** | Pretty SKU, dead resize, or dual sources of truth | `modelUrl` path skips `panelsOf`; highest remaining 3D lie |

**Improvement (research programme, not a ticket dump).**

1. ~~Live panel synthesis~~ **Done for custom.** Next: feed `panelsOf` into catalog SKUs that have no GLB, and optionally as a ghost under GLB (explode / shop view).
2. ~~Component Designer 3D viewport~~ **Done as a pane.** Next is B1: pull a panel face in the *room* and write the expression — Infurnia’s remaining CD lead.
3. **Unify push/pull (P1).** One interaction: if entity is parametric AABB → mutate params; if entity is panel solid → mutate that panel’s L/W and re-solve graph; if entity is imported mesh → CSG with explicit “leave parametric” warning. Kill Shift+drag as the only discoverability path.
4. **Do not start a half-edge kernel (defer).** Cost is a new SoR, new undo, new IFC, new cutlist inverse problem. Only justify if the ICP is architectural massing firms, not modular factories.

### 4.2 Production drawings — S1 (S0 for “working drawing” claims)

| ID | Status | Shortcoming | Why it matters |
|----|--------|-------------|----------------|
| D1 | Open | Sheets are **static snapshots**; regenerate is not live-link | Factory-correct, client-wrong after last edit |
| D2 | **Partial** | Elevations now project **panel solids + jaali + openings**; sections still schematic boxes | Hardware centres still vanish; Infurnia Auto Presentation still looks more “issued” |
| D3 | Open | Perspective viewports are placeholders | Presentation sets look unfinished |
| D4 | Open | DXF is plan/pack geometry, not paginated sheets | AutoCAD users do not get “the drawing set” |
| D5 | **Partial** | Plan auto-dim existed; **elevation chains shipped** (module W/H, shelf pitch, opening head/sill) | 1-click *plan* walls+openings still the Infurnia Doc polish gap; elevation no longer “no dims” |

Documented honestly in `docs/drawings-export.md`. Keep **revision pinning** (audit virtue). Add a **preview-live / issue-pinned** dual mode:

- *Working view* always samples current `DesignState` (LayOut-like preview).
- *Issued PDF* stamps `linkedModelRevision` (today’s contract).

**Elevation compiler (P0).** **Done** over `panelsOf` + openings + jaali (`projectElevationScene`). Next drawing leverage is **sections on the same solids**, hardware centres, and C1 live preview / pinned issue. Fillet/chamfer on dim leaders is still the wrong next spend.

### 4.3 Rendering — S1

| ID | Shortcoming | Why it matters |
|----|-------------|----------------|
| R1 | Photoreal is an **ops product** (Blender + Redis + worker) | Infurnia/SketchUp bake-offs die on a laptop without that stack |
| R2 | AI viewport is img2img / tone, not a lighting solver | Fast WhatsApp path; not a substitute for materials |
| R3 | Worker concurrency = 1 | No “render while you design” farm |
| R4 | Blender scene is a **simplified export** of modules | GLB/materials/IES quality is uneven |
| R5 | No mobile / credit-pack product loop | SketchUp 2026.1 still owns the consumer loop |

**Improvement.** Split the product:

- **Always-on path:** GPU viewport + one-click AI enhance (already exists). Make it the default “Render” button. Never fail closed on missing Blender.
- **Photoreal path:** Managed worker (hosted) *or* opt-in local Blender. Ship a “Render ready” org health check, not a banner after enqueue.
- **Scene fidelity (P1):** Feed the same live panel meshes + material slugs into `blender-renderer` that the viewport uses. Dual scene graphs are why renders look like a different building.

### 4.4 Platform / dual-repo — S1

| ID | Shortcoming | Why it matters |
|----|-------------|----------------|
| P1 | `@lamna/cutlist-engine` lives in `lamnaplus/backend/cutlist-engine`; Design override historically pointed at a non-existent `packages/` path | `npm run dev` dies (render worker imports parametric → missing package) |
| P2 | Engine consolidation is a **file: link**, not a published contract | OEM SDK story is blocked; lockfile fragility |
| P3 | Quote SoR in Design vs BOQ SoR in Plus | Price drift between sales PDF and factory BOQ |
| P4 | Feature surface is enormous (portals, MES, handbook, IFC, DWG, XR) | Modelling kernel under-invested relative to checklist width |

This is a **classic platform-over-kernel** failure mode. Infurnia can look “behind” on CAM and still win a designer bake-off because their kernel *looks* customisable.

---

## 5. Target architecture (if the thesis is Infurnia + SketchUp grammar)

```
                    ┌─ PanelSolidCompiler ──► Viewport (Three.js)
DesignState ────────┤
 (semantic SoR)     ├─ PanelSolidCompiler ──► Elevation / Section projector ──► Sheets (live preview)
                    ├─ generateCutlist     ──► Nest / CNC / labels
                    └─ SceneExport         ──► Blender / AI capture
```

**Invariant.** One compile function: `panelsOf(module) → PanelSolid[]`.

**Consumers today:** `moduleToCutlist`, custom `ModuleMesh` (+ `explodePanelSolid`), Component Designer preview, elevation projector / PDF / sheet thumb, factory `hashCutlistRows` (via production rows).

**Not yet:** catalog GLB / standard AABB mesh, section viewports, Blender export, leftover `explodedView.ts`. Those are the dual-graph risk. Do not invent a second panel list to “fix” them.

**Non-goals (24 months).** 3D Warehouse clone; Ruby API; Trimble Connect; full LayOut CAD; point-cloud as-built; Quest-native app.

---

## 6. Research-grade improvement programme

Ordered by *information gain per engineering month* against the stated goal.

### Wave A — make custom design true (closes Infurnia Component Designer)

| # | Work | Success metric | Rev 2 |
|---|------|----------------|-------|
| A1 | Panel-solid compiler from `PanelDefinition` / carcass | Custom wardrobe internals visible in 3D without GLB | **Shipped** |
| A2 | Component Designer 3D pane using A1 | Author a partition, see it, publish SKU, place it — same solids | **Shipped** (pane, not in-room pull) |
| A3 | Elevation projector over A1 solids | Issued elevation shows shelves / jaali / hardware centres | **Shipped** shelves / back / jaali + dims. Hardware centres **open**. |
| A4 | Exploded = same solids, offset along normals | Shop view stops being a 5-box cartoon | **Partial** — custom path only |

Plan-ticket **BI-INF-A4** (factory status / pin / hash / `label.scan`) is a different A4. Design side shipped; see §2.3. Do not add a second pin scheme when A5 workscopes land — extend this pin.

### Wave B — SketchUp *grammar* on semantic solids

| # | Work | Success metric |
|---|------|----------------|
| B1 | Unified push/pull on panel faces → param / expression update | Resize a shelf in 3D; cutlist updates |
| B2 | Infer HUD in 3D equivalent to plan snap chips | Midpoint / axis lock visible while dragging |
| B3 | Multi-viewport selection identity (already started) | Click panel in elevation selects module+panel id |
| B4 | Optional CSG as *feature ops* on a panel (groove, jaali) not whole-module mesh | Manufacturing still has a panel id |

### Wave C — drawings and render as products

| # | Work | Success metric |
|---|------|----------------|
| C1 | Live preview / pinned issue dual mode for sheets | Designer never plots a stale elevation by accident |
| C2 | 1-click wall + opening dimensions on plan | Infurnia Doc parity |
| C3 | Default render = AI viewport; photoreal is an org capability | Zero-config demo on a sales laptop |
| C4 | Single scene graph into Blender | Photoreal matches viewport materials |

### Wave D — platform hygiene

| # | Work | Success metric |
|---|------|----------------|
| D1 | Pin cutlist-engine path + CI check that the file: target exists | `npm run dev` cannot ship a dangling junction |
| D2 | Publish or vendor `@lamna/cutlist-engine` | Parametric SDK story |
| D3 | Quote ↔ Plus BOQ reconciliation report | One number for sales and factory |

---

## 7. What not to do

1. **Do not** add more toolbar tools that mutate AABB while advertising “SketchUp modelling.”
2. **Do not** treat 36/36 kitchen-audit PASS as modelling parity. That audit measures factory loop completeness.
3. **Do not** clone LayOut fillet/chamfer before **sections** show the same internals elevations now do.
4. **Do not** require Blender for the primary render CTA.
5. **Do not** split Design vs Plus further without a published cutlist contract.
6. **Do not** invent a second panel list for catalog / Blender / sections. Extend `panelsOf`.
7. **Do not** add a second factory pin scheme when A5 workscopes ship — extend `factory_handoff` on the WO.

---

## 8. Evaluation rubric (replace the 0–10 marketing card)

Score each category as **representation**, **interaction**, **output**, **ops**. A 9 in interaction with a 3 in representation is a 3.

| Category | Representation (Rev 1 → Rev 2) | Interaction | Output | Ops | 18-month target if Waves B–C land |
|----------|-------------------------------|-------------|--------|-----|-----------------------------------|
| Modular kitchen / wardrobe | 8 → **9** | 7 → **8** | 9 (cutlist/CAM) | 7 | 9 / 8 / 9 / 8 — *representation target met on custom path* |
| Freeform 3D customisability | 3 | 5 | 2 | 6 | 6 / 7 / 6 / 7 — *not* SketchUp 9 |
| Production drawings | 5 → **7** | 6 → **7** | 6 → **7** | 7 | 8 / 7 / 8 / 8 — remaining: live sheets, sections, hardware |
| Rendering | 5 | 6 | 5 | 4 | 7 / 7 / 7 / 8 |
| Design→factory | 9 | 7 → **8** | 9 | 7 | Hold lead — one status + pin/hash; Plus still SoR for nest/labels |

Scoring rule unchanged: a 9 in interaction with a 3 in representation is a 3. Custom wardrobe now scores on representation because 3D, elevation, and cutlist share `panelsOf`. Catalog GLB is still a 3 pretending to be a 9 — do not average that away in a sales deck.

The honest 18-month end-state: **Infurnia-beating modular + drawings + factory**, with **SketchUp-like editing of manufacturing solids**. Not a SketchUp replacement for architecture firms.

---

## 9. Sources in-repo

- Schema: `packages/types/src/design.ts`
- Panel compiler: `packages/parametric/src/panelsOf.ts` (`PanelSolid`, `explodePanelSolid`, `panelSolidToCutlistRow`)
- Viewport compiler: `web/src/components/preview3d/Preview3D.tsx` (`ModuleMesh` custom path)
- Cutlist: `packages/parametric/src/engine.ts` (`moduleToCutlist` ← `panelsOf`)
- Component Designer: `web/src/components/workspace/panels/ComponentDesignerPanel.tsx`, `ComponentDesignerPreview3D.tsx`, `web/src/lib/componentDesignerDraft.ts`
- Elevation: `web/src/lib/elevationProjection.ts`, `packages/parametric/src/autoDim.ts` (`autoDimensionElevation`)
- Factory handoff: `web/src/lib/factoryHandoffStatus.ts`, `packages/parametric/src/factoryHandoffMeta.ts` / `cutlistHash.ts`, `server/src/services/cutlist-hash.ts`, `server/src/services/label-scan.service.ts`
- Sheets: `packages/parametric/src/workingDrawingSheets.ts`, `docs/drawings-export.md` (still static issue)
- Render: `docs/render-worker.md`, `server/src/services/render-queue.service.ts`
- Competitors: `comparison/infurnia-capabilities-reference.md`, `comparison/sketchup-2026-vs-lamna-core-design.md`
- Execution plan: [`docs/BACKLOG.md`](../docs/BACKLOG.md) (`BI-INF-A*` / `C*`)
- Portals / factory: `docs/portals.md`, `docs/s2m-machine-queue-design.md`, `docs/engine-consolidation.md`
