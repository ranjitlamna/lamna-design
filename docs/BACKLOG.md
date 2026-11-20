# Lamna Design — backlog

> **Open work only.** Do not duplicate planning in other markdown files.  
> **Capabilities:** [`CAPABILITIES.md`](CAPABILITIES.md) · **Done / history:** [`TRACKER.md`](TRACKER.md)

**Severity:** P0 broken outcome or demo-of-beat · P1 workflow / contract leak · P2 quality/UX · P3 differentiator

**Status:** `[ ]` todo · `[~]` in progress · `[x]` done (move summary to TRACKER)

**Owner column:** Design = this repo · Plus = `lamnaplus` · Both = coordinated PR pair. Report before touching Plus schema or `cutlist-data-contract.md`.

This file is the live ticket list. Dated Infurnia scrape: [`comparison/infurnia-2026-09-13.md`](../comparison/infurnia-2026-09-13.md). Capability reference: [`comparison/infurnia-capabilities-reference.md`](../comparison/infurnia-capabilities-reference.md).

---

## How to use

1. Start of session: follow **Run order** below — top unchecked row.
2. During work: `[ ]` → `[~]`; note owner in TRACKER session log.
3. Done: `[x]`, one-line TRACKER revision, update CAPABILITIES if the surface changed.
4. New gap: add a row here. Do **not** recreate `TASKS.md`, `tasklist/`, or `comparison/*-tracker.md`.
5. Dated audits in `comparison/` stay as evidence snapshots.

---

## Do not violate

- Rebuild nest / labels / shop-floor MES inside Design.
- Add a fifth Sales or Warehouse shell. Sales = Designer mode. Warehouse = Admin catalogue.
- Second pin scheme next to `factory_handoff`.
- One-sided Plus cutlist contract change.
- Per-panel MES **pricing** (`panel.cut` is telemetry only).
- SketchUp B-rep kernel, 3D Warehouse, Ruby API, Quest-native VR this horizon.

---

## Infurnia gap audit — 2026-09-15 recount (code-verified, 92 rows)

Five parallel audits opened every row of `infurnia-capabilities-reference.md` §2–§9 in `web/`, `server/`, `packages/` and `lamnaplus`. **Rule: a ticked ticket with a named leftover counts 🟡, not ✅.** Previous table (2026-09-14, 73 rows) said 63 / 8 / 2 — it hid partials behind `[x]`. ✅ items are listed in CAPABILITIES so they are not re-opened.

| Area | Rows | ✅ | 🟡 | ❌ | Lagging on |
|------|------|----|----|----|------------|
| Hierarchy / views / versions / collab | 13 | 12 | 1 | 0 | Yjs floors/buildings + rooms in Y.Map (F1). JSON `DesignVersion` on a 250ms debounce and last-peer leave. `yjs:` bytes not written. Hard kill inside that window while a peer is connected can drop that edit |
| 2D / 3D design tools | 10 | 10 | 0 | 0 | — |
| Modular / catalog | 12 | 11 | 1 | 0 | `.skp/.blend/.fbx` need server Blender; browser `.obj` + `.mtl` shipped (F2) |
| Render / share / drawings | 20 | 17 | 3 | 0 | Preview is not AI. Enhance only with a real provider. Blender ready → HD/FHD/4K ladder. No live/progressive render; native Quest deferred |
| Production / MES | 15 | 13 | 2 | 0 | Plus `qty`/`scope` contract file (A5-PLUS); MES billing meta hard-coded `per_wo` |
| Admin / API / sales / mobile / deploy | 22 | 11 | 9 | 2 | **Billing & subscription ComingSoon** (E14); **no sales `Order` entity** (E15 parked); users page read-only (E13); BU is filter not RBAC (X3); SDK thin `request()` (X2); Helm skeleton; `AI_PROVIDER` none → 503; mobile measure stub |
| **Total** | **92** | **74** | **16** | **2** | |

**2026-10-26 public recount** ([`comparison/infurnia-2026-10-26.md`](../comparison/infurnia-2026-10-26.md)): help center unchanged since Sweep (2 Apr 2026). India price cards unchanged and internally contradictory. New outside this 92: **Belmetio** managed-manufacturing pilot (Bengaluru, first job 19 days, 7-day target). Lamna has no equivalent. Not a Design ticket. That pass scores §4–§7 rows **22 ✅ / 24 🟡 / 7 ❌**, plus 12 Lamna leads. The seven misses: AI design-option generator (also undocumented on their side), MES phone, phone measure, user invite, billing, sales Order, Belmetio. Do not quote 74 / 16 / 2 as a fresh 92-file audit.

Where Lamna already leads (keep widening, do not spend here): snaps + constraint solver, stairs kinds, layer sets, section planes, unit switching, `.blend`/IFC/DXF/DWG export, design tours, WebXR + USDZ AR, branded share + e-sign, quote DSL + revisions + diff + FX, photometric report, webhooks + web push, self-host, flat MES pricing.

---

## On par with Infurnia (three products)

Do not treat “on par” as one checkbox. Infurnia ships **Design + Production + MES + Sales + Admin**. Lamna path:

| Product | How Lamna matches | Tickets | Honest leftover after those tickets |
|---------|-------------------|---------|-------------------------------------|
| **Designer portal** | This repo. Wave E + Wave F closed. | — | Massing extrude; IFC regex; no B-rep; issued sheets frozen |
| **Factory / MES** | Plus pair. Do not one-side `label.scan`, nest payload, WO states. | A5-PLUS · E13 · E14 | Live scan walk proven on local Plus (A4-LIVE). A5-NEST + A5-PD closed 2026-09-22. A5-PLUS contract file still Plus |
| **Sales** | Designer **mode**, not a fifth portal. | E10 (auto first-estimate). **E15 Order parked** | Timed 30-min SLA and Order entity stay out unless a dealer deal asks |

P8 review/print lock closed 2026-10-26. Next Plus-pair: **A5-PLUS** (contract file only — do not invent it). E13/E14 stay report-first. C6 + P3 + A4-LIVE + A5-NEST + A5-PD closed 2026-09-22.

---

## Run order (step by step)

Work top to bottom. Each step is one PR-sized ticket with its own exit gate. Do not start a lower step while a higher P0/P1 is `[ ]` unless blocked on Plus.

| Step | Ticket | Status | Why now |
|------|--------|--------|---------|
| 1 | **BI-INF-D1** custom shutter face design | [x] | Inspector shaker / H-V + grooves; 3D sketch-on-shutter. E2 closed 3D tiling leftover |
| 2 | **BI-INF-D4** elevation one-click auto-dim + A3-HW hardware centres | [x] | ElevationView Auto-dim persists `Wall.elevationDimensions` |
| 3 | **BI-INF-C1** live-linked sign-off pack | [x] | Planner + org template swap (no re-geom) + shared `issueId` |
| 4 | **BI-INF-C2** default render = AI viewport | [x] | Default CTA = `ai_viewport`; EEVEE secondary; `panelsOf` Blender boxes; concurrency default 2 |
| 5 | **BI-INF-P1** Production portal: nest + connector preview, republish to existing WO | [x] | Republish + nest % + Finish; nest tab = CutlistPanel (F5) |
| 6 | **BI-INF-P2** WO stages drilling / QC / dispatch + station timeline | [x] | Closed 2026-09-16. Live scan walk closed A4-LIVE 2026-09-22 |
| 7 | **BI-INF-K1** save placed module → org SKU | [x] | Inspector Save as SKU → existing custom-module publish |
| 8 | **BI-INF-D2** AI plan import: doors + windows + PDF | [x] | Openings patches + PDF first-page raster; vision goldens still Plus |
| 9 | **BI-INF-C5** sales mode | [x] | Stage-bar funnel: PDF → first estimate → 3 AI looks → issue + e-sign share |
| 10 | **BI-INF-C3** quote ↔ Plus BOQ report | [x] | Outputs hub reconcile (±2 % / 0.02 m²); extras listed not compared |
| 11 | **BI-INF-C4** + **BI-INF-P5** station exploded view + packing list | [x] | Closed 2026-09-16. Live scan walk A4-LIVE 2026-09-22 |
| 12 | **BI-INF-C6** Plus station presets + board inventory | [x] | Closed 2026-09-16. Plus B12/B15 + Design saw preview. No CutlistPreset table |
| 13 | Q1 carry-over Plus items (A5-PLUS, A5-NEST, A5-PD) | [~] | A5-NEST + A5-PD closed 2026-09-22. A5-PLUS Plus contract file still open |
| 14 | Wave D/K/P/X P2 rows in ID order | [x] | Design D7/D8/K2/K3/K5/P6/X1/X2/M6/C1/C5 done. Plus-blocked remain |
| 15 | P3 rows | [~] | Design D9/K4/K7/X3 + TASK-* (except IFC-RT, EST-TEMPLATES) closed. B1/C2 leftovers closed 2026-09-15. P2 Plus-blocked still open |
| 16 | **Wave E** Design-unblocked: E3 → E8 → E1 → E2 → E6 → E7 → E5 → E4 → E9 → E10 → E11 → E12 | [x] | Designer-portal parity. Does **not** close MES/Sales. Closed 2026-09-15 |
| 17 | **Wave F** Design leftovers: F0 → F1 → F3 → F2 → F4 → F5 → F6 | [x] | Closed 2026-09-15. Does **not** close MES/Sales |
| 18 | Wave E Plus-pair rows: E13 → E14 (+ A5-*) | [ ] | Report-first. Do not one-side |
| 19 | **BI-INF-H1** Design→Plus machining + Plus override preserve | [x] | Closed 2026-09-15 |
| 20 | **BI-INF-H2** + **P2-0** Hardware BOQ + `label.scan` correlation | [x] | Closed 2026-09-16. Full P2 extra WO states still open |

---

## Q1 carry-over

| Status | ID | Task | Owner | Notes |
|--------|----|------|-------|-------|
| [x] | BI-INF-A3-HW | Elevation **hardware centres** (hinge / handle / system32) on issued sheets | Design | Closed with D4 (`kind:'hardware'` dims) |
| [x] | BI-INF-A4-LIVE | `e2e/mes-factory-loop.live.spec.ts` green on **Plus staging** | Both | Local Plus = staging. Plus `label.scan` walk cutting→dispatch 2026-09-22. Blocker UI still skips without production-rank |
| [ ] | BI-INF-A5-PLUS | Plus contract: honour `CutlistRow.qty` + WO `scope` in `cutlist-data-contract.md` | Plus | Design nest/labels/mapper expand `copies`. Do not invent the Plus markdown |
| [x] | BI-INF-A5-NEST | Plus nest **share offcuts across WOs** of one Production Design | Both | Design GET `/cutlists/offcuts/nest` + `offcutBoards` + register remnants. Plus library stays org-scoped. `boards[]` persist untouched |
| [x] | BI-INF-A5-PD | N scoped WOs on one `ProductionDesign` | Both | Keep unique `PD.workOrderId` as primary. Extra WOs use `WorkOrder.productionDesignId` N:1. List returns `workOrders[]` |
| [x] | BI-INF-H1 | Factory pin sends machining + hardware intent; Plus edits tracked; republish keeps overrides | Both | Mapper `machining_json`; `planCutlistReplace`; Plus audit snapshots |
| [x] | BI-INF-H2 | Push construction-method pick list into Plus Hardware BOQ (not only `importIntent.hardware`) | Both | Hardware section upsert; match Master `(category, name)`; unmatched SKUs still listed |
| [x] | BI-INF-P2-0 | Plus `label.scan` payload + Cutting Bay emit so Design can resolve a WO | Both | `scanId` + `designId`/`panelKey`; Design fallback by Plus project id. Unlocks A4-LIVE correlation |
| [x] | BI-INF-M6 | Catalog GLB / massing run through `panelsOf` (or explicit display-only flag) | Design | Viewport uses `panelsOf` unless `displayOnlyModel`. Massing stays extrude. |
| [x] | BI-QA-WALK | Designer+Plus browser blockers from 2026-09-22 walk | Design | Factory chip vs live blocks; Plus bind from `?lp=`; create writes `lamnaPlusProjectId`; shop-width 500→1220; BOQ preview when Plus ₹0; hide e2e/smoke jobs |

---

## Wave D — Designer outcome gaps (Infurnia §3)

### P1

#### BI-INF-D1 · Custom shutter face design (Design) · [x] 2026-09-14

Inspector: classical shaker + H/V splits → `ShutterFaceDesign` on shutter/facia; `resolveShutterFace` feeds cutlist routes + elevation grooves. 3D `sketch-3d` on a shutter/door front appends a groove region. Leftover: 3D tiling into sub-panel regions + per-region finish picker.

Infurnia (2024-11): sketch tiling/cutting lines on a shutter face → sub-panels, grooves, inlays; per-region finish (`material=self` / `finish=none`). Lamna has `DoorStyleSchema` + `ModuleFinishSchema` only.

Steps:
1. `packages/types/src/design.ts` — add `ShutterFaceDesign { regions: { id, poly: Point2D[] (0–1 UV), finishId?, depthMm?, kind: 'panel'|'groove'|'inlay' }[], grooveWidthMm? }` on `Leaf` / shutter panel. Additive optional.
2. `packages/parametric/src/shutterFace.ts` — `resolveShutterFace(leaf, w, h)` → panel solids + groove routes. Feed `panelsOf` so cutlist rows carry machining (`shape.holesMm`/contour or route op) and elevation shows lines.
3. Web tool: reuse `sketch-3d` face pick on a shutter face → tiling lines (H/V split, offset, diagonal) → regions. Inspector: region finish picker.
4. Golden: 4-region shaker split + one groove; cutlist row count and route lengths stable across shutter width change.

Exit gate: classical 4-panel shutter with 2 grooves survives width change; elevation + cutlist + PGMX all show grooves; A7 moulding still binds on top.

#### BI-INF-D4 · Elevation one-click auto-dimension + hardware centres (Design) · [x] 2026-09-14

ElevationView **Auto-dim** writes `Wall.elevationDimensions` (undoable), including hinge/handle/system32 centres. Closes **A3-HW**.

Engine exists: `autoDimensionElevation` in `packages/parametric/src/autoDim.ts`; used only in export. Infurnia Auto Presentation lacks this (public complaint 2026-08).

Steps:
1. `ElevationView` toolbar button **Auto-dimension** → writes dims to the elevation’s `dimensions[]` (undoable).
2. Add hardware centres (hinge cup, handle bore, system32 rows) from `panelsOf` machining into the elevation dim chain (**closes A3-HW**).
3. `validate:elevation-parity` asserts dim count + centre count.

Exit gate: one click on any wall elevation → widths, carcass heights, shelf pitches, opening heads/sills, hinge/handle centres, no manual dims.

#### BI-INF-D2 · AI floor-plan import: doors + windows + PDF (Design) · [x] 2026-09-14

`addDoor` / `addWindow` patches; TracingPanel PDF first page via `pdfjs-dist`; `applyAiOpenings` one undo. Leftover: 3-image goldens + Plus vision accuracy.

Today `sketch-vision.service.ts` returns wall patches only; no PDF. Infurnia ships doors/windows/slabs on Business tier.

Steps:
1. `sketch-vision.service.ts` — extend prompt/schema to return `openings[]` (door/window with wall ref, offset, width, sill) + `slabs[]`; map to `DoorSchema` / `WindowOpeningSchema` patches.
2. PDF input: server rasterises first page (`pdfjs` or Blender-free path) → same vision call. `TracingPanel` accepts PDF (today toast-only).
3. Golden: 3 plan images → wall count ± 1, door/window count exact, scale within 2 %.

Exit gate: builder PDF → walls + doors + windows in one click; user confirms scale; undo removes all.

### P2

| Status | ID | Task | Owner | Steps / exit gate |
|--------|----|------|-------|-------------------|
| [x] | BI-INF-D3 | Finish 2D draft set: **extend** tool (wire `extendSegment` from `draftOps.ts`), **draft-arc** tool (`DraftArcSchema` exists), **leader note** + **area tag** placement tools (schemas + render exist, no tool) | Design | Tools + LAMNA keymap `a` → draft-arc; store tests green |
| [x] | BI-INF-D5 | **Arc-wall authoring UI** — `WallSchema.shape:'arc'` renders but no tool draws it | Design | 3-point `arc-wall` tool + VCB radius; openings snap along arc; elevation `wallLen` unrolls |
| [x] | BI-INF-D6 | **False-ceiling polygon + cove-light inspector**; wall treatment custom shapes | Design | `RoomInspector` polygon editor + cove strip toggle (emits `LightFixture` strip); `WallTreatment` shape mask |
| [x] | BI-INF-D7 | Hierarchy polish: **Floor settings panel** (slab thickness/material via `setFloorSlab`), **building clone/move** (`origin`/`rotationDeg`), one **Room settings** sheet (name, category, ceiling, finishes) | Design | Window → Floors / Buildings; room category + wall paint. Leftover: Yjs floors/buildings map |
| [x] | BI-INF-D8 | **Realtime co-edit** — wire `useYjsCollab` into the design route (server Y.Doc already exists); presence + edit-lock only today | Design | Two browsers rename different rooms; lock advisory; Y.Doc RAM-only (not in `DesignVersion.state`) |

### P3

| Status | ID | Task | Owner |
|--------|----|------|-------|
| [x] | BI-INF-D9 | 3D sketch pencil (freehand) + push/pull on any catalog face (today massing/import only) | Design | Pencil + merged `panelsOf`. Plain drag = parametric W/H/D or `thick` (B1). Leftover: Shift+CSG still writes `importMeshGeometry` |

---

## Wave K — Catalog / modular parity (Infurnia §3–§4)

### P1

#### BI-INF-K1 · Save placed module as org SKU (Design) · [x] 2026-09-14

Inspector **Save as SKU** (`save-as-sku`) snapshots the placed module then `useCreateCustomModule` + `usePublishCustomModuleToCatalog`. No new route.

Publish exists only from Component Designer (`POST /custom-modules/publish-to-org-catalog`). Infurnia: customise placed cabinet → save to personal catalog.

Steps:
1. Module inspector action **Save as SKU** → snapshot `Module` (dims, panels, finishes, internals, style) → `CatalogItem` with `scope: personal` (reuse `deriveCatalogScope`), thumbnail from `Preview3D` offscreen.
2. **Promote to org** = existing `promotedToOrgCatalog`.
3. Placing the SKU re-applies `kwPrefs` only where the SKU says “inherit”.

Exit gate: customise base unit → Save as SKU → appears in Catalog panel under Personal → place → identical cutlist rows.

### P2

| Status | ID | Task | Owner | Steps / exit gate |
|--------|----|------|-------|-------------------|
| [x] | BI-INF-K2 | **Shutter system SKU** per partition (hinged vs sliding system from catalogue) — today only `wardrobe-hinged` / `wardrobe-sliding` categories + `DoorStyle` | Design | `Leaf.shutterSystemSku` → hardware schedule + cutlist track/profile rows |
| [x] | BI-INF-K3 | Wardrobe internals: add `shelf`, `drawer`, `divisional-shutter` as `WardrobeInternal` kinds (today drawers/shelves live on `Module`) | Design | Inspector kinds + cutlist rows. Dedicated panel leftover: TASK-WARDROBE-UI |
| [x] | BI-INF-K5 | **Material texture upload** (jpg/png seamless) on org `Material` → `PbrMapsSchema.albedo`; used by 3D + render | Design | `POST /materials/:id/albedo` filesystem; MaterialsPanel picker; Blender `albedo` path |
| [x] | BI-INF-K6 | **One BOQ document**: panels + hardware + materials + appliances in a single one-click sheet (today `boq` schedule = panels; appliances separate) | Design | `unified-boq` PDF + shop package + sheets CSV; Zod `scheduleKind` on viewports not extended |

### P3

| Status | ID | Task | Owner |
|--------|----|------|-------|
| [x] | BI-INF-K4 | Accept `.obj` (+`.mtl`) and `.fbx` uploads via `blender-convert.py` | Design | Needs `BLENDER_PATH`. Browser OBJ still ignores MTL |
| [x] | BI-INF-K7 | `CatalogItem.ownerUserId` for true per-user scope (today derived from unpromoted custom module) | Design | Hide others’ unpromoted SKUs. Platform `orgId` null stays visible |

---

## Q2 — Drawings, render, money, MES feel

### P0

| Status | ID | Task | Owner | Exit gate |
|--------|----|------|-------|-----------|
| [x] | BI-INF-C1 | **Live-linked sign-off pack** — one action: cover, plans, elevations, dims, schedules, quote, renders. Working views sample current `DesignState`. Stale badge + regenerate + `linkedModelRevision` on Issue. Org template (cover/footer/order/brand) on **base tier**. | Design | Planner + `issueId` on every page + Apply org template (branding, no viewport rebuild). Sheets still snapshots. |
| [x] | BI-INF-C2 | **Default Render = AI viewport.** Photoreal Blender = org capability. Enhance stays Plus `renderEnhanceService`. **No resolution cap** on AI path. Add discrete `still_hd` (free) / `still_fhd` kinds; worker `concurrency` from env. | Design + Plus enhance | Default CTA `ai_viewport` (`runClientRenderFlow`). EEVEE still secondary. `projectStateToScene` emits `panelsOf` boxes. `RENDER_WORKER_CONCURRENCY` default 2. Enhance still Plus. |

### P1

| Status | ID | Task | Owner | Exit gate |
|--------|----|------|-------|-----------|
| [x] | BI-INF-C3 | Quote ↔ Plus BOQ **reconciliation report** after release | Design | Outputs hub `quote-boq-reconcile` (±2 % / 0.02 m²); extras listed not compared to Plus after-release |
| [x] | BI-INF-C4 | Plus MES UX: station claim/complete/scan; factory blocker → designer bell (live); **exploded assembly on station** from `explodedView.ts` / `assemblyPdf.ts`; per-panel `panel.cut` ledger (telemetry) | Both | Station exploded 2D + packing queues. Scan walk live. Blocker button needs production-rank. No email-PDF station path |
| [x] | BI-INF-C5 | **Sales mode** (`SALES_MODE`): D2 import → 2–3 priced rendered options → C1 proposal template + branded share + e-sign. No new portal. | Design | Stage-bar toggle + 30-min strip (PDF / 3 AI looks / issue+e-sign). Not a timed SLA clock. |
| [x] | BI-INF-C6 | Plus: `CutlistPreset` per station + per-WO board inventory / offcuts. Design Outputs hub **read-only** preview of “what the saw will get” + Plus **label preset** picker (Plus `CUT-EASE-B15` shipped) | Plus + Design proxy | Closed 2026-09-16. No Prisma `CutlistPreset`. Design hub = saw L×W grouped qty + edge band-per-edge + declared sheets + L12/L30/C70 picker (Plus B15). Plus B12 stock scope already shipped |

---

## Wave P — Production / MES feel, Design side (Infurnia §7)

### P1

#### BI-INF-P1 · Production portal: nest + connector preview, republish to existing WO (Design) · [x] 2026-09-14

`verify-publish` `{ workOrderId? }` republishes same WO; Production **Republish to this WO**; nest utilisation % from PD; Finish column on coverage. Leftover: nest tab as full `CutlistPanel` (production has no design store).

Today `/production` verifies rules then creates a **new** WO only; nest and connectors are previewed in the designer, not by Production.

Steps:
1. `production.tsx` PD detail: tabs **Cutlist** (reuse `CutlistPanel` read-only) · **Nest** (Plus proxy `POST /api/v1/nesting`, utilisation %) · **Connectors** (`connectorSku` per row) · **Rules** (`applyMfgRules` result).
2. `verify-publish` accepts `{ workOrderId? }` → when set, **republish** = `resync` existing WO with new pinned revision instead of rejecting.
3. Coverage diff shown before confirm.

Exit gate: change one cabinet after release → Production sees diff → republish → same WO id, new revision, Plus WO artifacts updated.

#### BI-INF-P2 · WO stages: drilling / QC / dispatch + station timeline (Both) · [x] 2026-09-16

Today `WORK_ORDER_STATES = draft|cutting|edging|assembly|shipped` (`server/src/routes/v1/work-orders.ts`, mirrored in `comments.ts`, `station.tsx`, Plus `label.scan → cutting→edging`).

Steps:
1. **Report** blast radius: routes, `comments.ts`, station UI, `label-scan.service.ts`, e2e, Plus webhook mapping, OpenAPI.
2. Add `drilling`, `qc`, `dispatch` (keep `shipped` terminal); per-transition timestamp rows (`WorkOrderEvent`) for a station timeline.
3. Station queue kinds gain `drilling` / `qc`; Plus scan mapping updated in the same PR pair.

Exit gate: WO detail shows timeline with operator + timestamp per stage; old WOs migrate; live spec (A4-LIVE) covers new stages — closed 2026-09-22.

### P2

| Status | ID | Task | Owner | Steps / exit gate |
|--------|----|------|-------|-------------------|
| [x] | BI-INF-P3 | **Board ID ↔ label link**: show Plus nest `sheetId`/`boardId` on labels and in Design nest view (today `Board ${i+1}`) | Both | Closed 2026-09-16. Engine stamps `A1`… (Plus persist `boardCode`). QR v1 optional `bid` additive (v stays 1). Nest `boards[]` untouched |
| [x] | BI-INF-P4 | Cutlist preview **Finish** column (material name + face finish) next to Edges | Design | `cutlistFinishLabel`; CSV unchanged |
| [x] | BI-INF-P5 | **Packing list + missing-panel check** per WO: cartons from `packagingMetrics`, scan-to-pack at dispatch station, blocker when a panel never scanned | Both | Design station packing + `MISSING_PANELS` on ship. Plus `scanType=packing` accepted |
| [x] | BI-INF-P6 | Admin **Project Hub live WIP** — surface designer `ProjectHubPanel` pipeline (`useDesignWipTimeline`, `pipelineStage`) in `/admin/project-hub` (today counts only) | Design | `GET /admin/project-hub/wip` org-wide; admin table + actor |

### P3

| Status | ID | Task | Owner |
|--------|----|------|-------|
| [ ] | BI-INF-P7 | Design CNC bundle parity with Plus OEM lanes (KDT `.ban`, Felder `.tcn`, SCM `.xxl`) — Plus already emits these; Design proxies or leaves to Plus | Plus |
| [x] | BI-INF-P8 | Review/print **workflow lock** separate from concurrent edit lock. Closed 2026-10-26: `workflowLock` `review` \| `print` blocks PUT state, world patch, version restore, and collab snapshots. Advisory `lockedByUserId` unchanged | Design |

---

## Wave X — Platform (Infurnia §8–§9)

### P2

| Status | ID | Task | Owner | Steps / exit gate |
|--------|----|------|-------|-------------------|
| [x] | BI-INF-X1 | **API keys** (`ApiKey` model, scoped, revocable) for integrators — today JWT only; Lamna claims API on every tier | Design | Admin → API keys; `Authorization: Bearer lmk_…`; OpenAPI `apiKeyAuth`; per-key rate-limit. Scopes `*` / read / write only. |
| [x] | BI-INF-X2 | Typed SDK from OpenAPI (`packages/api-client` is hand-written fetch helpers) | Design | `createGeneratedClient` + CI drift on `generated.ts`. Thin `request()`, not per-op methods. |

### P3

| Status | ID | Task | Owner |
|--------|----|------|-------|
| [x] | BI-INF-X3 | Business-unit / branch segregation of projects, teams, catalogue under one `Org` — only when an enterprise deal asks | Design | Additive `BusinessUnit`. Empty query = org-wide. Not team RBAC |

---

## Wave E — Parity closers from the 2026-09-15 code recount

Source: five parallel code audits, **re-opened 2026-09-15 (rev 9)** — counts held. Each row is one Infurnia line a designer or factory would notice. Design-unblocked rows first; Plus-pair rows are report-first. Matching Infurnia **Design** ≠ matching Infurnia **MES**.

### P0 (fixed during audit)

| Status | ID | Task | Owner | Steps / exit gate |
|--------|----|------|-------|-------------------|
| [x] | BI-INF-E0 | SketchUp toolbar **Dimension** tool (`'dimension'`, hint “D dim”) had no entry in `TOOL_HANDLERS` → dead button on plan | Design | Mapped `dimension: measureTool` in `web/src/components/floor-plan/tools/index.ts`. Test `tools/toolHandlers.test.ts` asserts every toolbar draft tool has a handler |

### P1 — Design, unblocked (run in this order)

| Status | ID | Task | Owner | Infurnia row | Steps / exit gate |
|--------|----|------|-------|--------------|-------------------|
| [x] | BI-INF-E3 | **Catalog CSG guard** — Shift+drag CSG only on `massing` / existing import-mesh modules; catalog + custom modules always take `commitParametricFacePull` | Design | Push/pull on any face stays in the model | `facePullCommitMode` returns `parametric` for catalog/custom regardless of Shift; toast “Use Massing for freeform”; Shift on massing / import mesh keeps CSG. Unit + `e2e/b1-c2-parametric-render.spec.ts` case |
| [x] | BI-INF-E8 | `MachineProfile.maxY` **read** in `chooseCncRotation` (schema-only today) | Design | Clamping restrictions + max-Y rule (2026-02) | Reject rotations where post-rotation workpiece W > `maxY`; blocker message names `maxY`; unit test in `machineKeepOut.test.ts` |
| [x] | BI-INF-E1 | **Core-material board sizes + per-WO sheet qty** — `DEFAULT_BOARD_SIZE` hard-coded in `web/src/services/productionPack.ts` | Design (Plus `/optimizer/nest` takes `boards[]`, not `sheets[]`) | Multiple board sizes per core material + offcut declare (2025-09) | Additive `Material.boardSizes` JSON (L×W×qty[]); admin editor on `/admin/catalog`; nest + `CutlistPanel` send `boards[]` (largest first; qty = inventory hint); `FALLBACK_BOARD_SIZE` 1220×2440 |
| [x] | BI-INF-E2 | **Shutter 3D tiling** → sub-panel `regions[kind:'panel']` with `finishId`; viewport draws tiled sub-panels with region material; one cutlist row per sub-panel | Design | Custom shutter design — tiling + per-region finish (2024-11) | `sketch-3d` H/V split lines on shutter face → regions; `ModuleInspector` per-region finish picker; `shutterFace.ts` resolves rows; `Preview3D` tiled materials; golden in `shutterFace.test.ts` |
| [x] | BI-INF-E6 | **Workscope everywhere** — schedules / unified BOQ / labels / DXF honour `activeWorkscopeId` | Design | Workscopes on every output (2025-12) | Single `resolveWorkscopeRooms(state, workscopeId)` in `packages/parametric/src/workscope.ts`; `SheetsPanel` schedules, `BoqSummaryBlock`, `labels.ts`, `dxf.ts` route consume it; Kitchen scope hides bedroom door schedule (unit) |
| [x] | BI-INF-E7 | **Materials block** in unified BOQ — m² + sheet count per material | Design | BOQ includes panels + hardware + materials + appliances | `schedules.ts` `unifiedBoq` gains `materials[]` (area from cutlist rows, sheets from nest or board size); `BoqSummaryBlock` renders; totals match `CutlistPanel` area |
| [x] | BI-INF-E5 | **Sign-off pack auto re-sample** when `linkedModelRevision` ≠ current; issued PDFs stay frozen | Design | Auto Presentation live-linked (2026-03) | `publishSignOffPack` split: `planSignOffPack` (pure) re-run on open when stale; `SheetsPanel` shows “updated from model” not “stale”; issued `issueId` PDFs immutable; e2e move cabinet → open pack → dims changed |
| [x] | BI-INF-E4 | **Blender camera = viewport pose** — render job carries `camera {pos,target,fovDeg}`; `blender-render.py` uses it instead of auto room-frame | Design | Render what you see | `RenderJob.meta.camera` from `Preview3D` camera on enqueue (EEVEE + CPU preview); `projectStateToScene` passes through; still matches viewport framing in `blender-scene` unit |
| [x] | BI-INF-E9 | **Per-user monthly free render credits** (today free pool + balance are per-org/month) | Design | 200 free credits / user / month (2026-09) | `render-pricing.service` free grant keyed `(orgId,userId,month)`; env `RENDER_FREE_CREDITS_PER_USER`; org `RENDER_MAX_INFLIGHT` unchanged; two users see separate balances (unit) |
| [x] | BI-INF-E10 | **Sales auto first-estimate** — PDF import (D2) → place kitchen/wardrobe run kit → `QuoteRevision` → proposal PDF in ≤ 3 clicks | Design | Infurnia Sales: auto first estimate + proposal | `SalesFunnelStrip` step “Estimate”: `placeKitchenRunInRoom` on imported room → `quote.service` revision → `quote.pdf`; strip shows ₹ total; e2e on walkthrough fixture |
| [x] | BI-INF-E11 | **Floor elevation editor + base shape**; **room sheet** W×D×H + floor finish in `RoomInspector` | Design | Floor level: base shape / elevation; Room settings | `FloorsPanel` already shows `+{elevation}mm` and edits height/slab — add elevation **input** + optional `Floor.baseShape` polygon; `RoomInspector` derived dims + `floorFinishId`; unit on `design.store` |
| [x] | BI-INF-E12 | **Design lanes for Plus CNC formats** — `.ban` (KDT / Nanxing) + `.tcn` (Felder / TPA) postprocessors | Design | CNC 1-click download incl. KDT `.NC` | `postprocessor.ts` `rowToKdtBan` / `rowToFelderTcn` with goldens; Interop lists next to `.mpr` / `.cix` / `.pgmx`; P7 stays for Plus-side parity |

### P2 — Plus pair (report before touching Plus)

| Status | ID | Task | Owner | Steps / exit gate |
|--------|----|------|-------|-------------------|
| [ ] | BI-INF-E13 | **Admin users invite + role edit** — `/admin/users` is list-only; roles come from Plus JWT | Both | Plus user-invite + role PATCH endpoint; Design admin page wires it; audit row on change |
| [ ] | BI-INF-E14 | **Billing & subscription page** — `/admin/billing` is `AdminComingSoon`; quotes checkout `provider: 'mock'` | Both | Seats + plan + invoices from Plus billing; render-credit top-up moves here; keep `AdminComingSoon` until provider is real |

### P3 — parked

| Status | ID | Task | Owner | Why parked |
|--------|----|------|-------|-----------|
| [ ] | BI-INF-E15 | Sales **Order** entity (Infurnia Sales order management) | Both | Lamna stance: Sales = Designer mode, not a fifth portal. Open only if a dealer deal asks |

---

## Wave F — Designer leftovers after Wave E (this repo, unblocked)

Source: CAPABILITIES leftover column + D8/K4/K6/P1/E2 named leftovers. **Does not close demo steps 4 / 5 / 7.** Do not persist Y.Doc (REST autosave stays SoT). Do not one-side Plus nest/`label.scan`.

### P1 — Design, unblocked (run in this order)

| Status | ID | Task | Owner | Leftover of | Steps / exit gate |
|--------|----|------|-------|-------------|-------------------|
| [x] | BI-INF-F0 | **Playwright Wave E specs green** — E5/E10/E11 e2e written, not run | Design | Wave E verification | Chromium: `e2e/design-c1-c5-x1.spec.ts` (E5/E10) + `e2e/hierarchy-d7.spec.ts` (E11) + `e2e/production-f5-nest.spec.ts` green. 2026-09-15 |
| [x] | BI-INF-F1 | **Collab floors + buildings in Y.Map** — maps LWW; JSON snapshot on debounce | Design | D8 | Y.Map `floors` + `buildings` LWW. `persistYjsSnapshot` merges maps into JSON `DesignVersion` (no `yjs:` bytes). 2026-11-11 |
| [x] | BI-INF-F3 | **Extra shutter dado** that is not a full-span H/V split | Design | E2 | Short shutter-face groove → `shutter.dado` cutlist rows; full-span H/V stays split (E2). 2026-09-15 |
| [x] | BI-INF-F2 | **Browser OBJ + MTL** — Blender `import_obj` already reads MTL; catalog/interop client `.obj` ignores `.mtl` | Design | K4 | Client loader applies `Kd` / `map_Kd` from sibling `.mtl`. 2026-09-15 |
| [x] | BI-INF-F4 | **Persist `scheduleKind` on viewport Zod** incl. `unified-boq` | Design | K6 | `SheetViewportSchema.scheduleKind` includes `unified-boq`; SheetsPanel add-viewport. Auto sheet count 17 unchanged. 2026-09-15 |
| [x] | BI-INF-F5 | **Production nest tab = CutlistPanel** read-only on pinned revision | Design | P1 | `/production` Nest tab reuses `CutlistPanel` from coverage enriched rows. 2026-09-15 |
| [x] | BI-INF-F6 | **Wardrobe scribe-to-wall** — filler between last wardrobe and wall uses wall polyline | Design | K3 / TASK-ARCH-PANELS | `scribeFiller.ts` contour + `scribe:wall:` cutlist row. 2026-09-15 |

Follow-ons already listed below (do not duplicate): `TASK-IFC-RT`, `TASK-EST-TEMPLATES`. `BI-INF-P8` closed 2026-10-26.

### P1 — Module construction (opened 2026-10-30)

| Status | ID | Task | Owner | Steps / exit gate |
|--------|----|------|-------|-------------------|
| [x] | BI-INF-CONST | L and magic corners are an L in plan (bounding square × leg depth). Sliding wardrobes default to 600 mm deep with the shelf 100 mm back from the front. Site carcass rule unchanged: 8 mm back, 12 mm setback, shelf on the inner face, 40 mm front gap on hinged units. Blind corners stay a rectangle. | Design | Plan shows six corners and a notch. A 900 mm kitchen L uses a 580 mm leg. |

---

## Demo (definition of beat)

All on **base tier**, no Blender, no Enterprise flag. Fail 1, 3, or 4 → Infurnia still wins the room. Fail 7 → Infurnia Sales wins the dealer.

1. Custom tall unit in CD 3D + swept shutter moulding + **grooved shutter face (D1)**; internals + moulding in 3D and auto-dimensioned elevation (D4).
2. One-click AI render, no Blender, 4K.
3. Generate sign-off pack; move one cabinet; stale badges; regenerate; every page same revision.
4. Scope = Kitchen → publish → Plus nest + labels; Production previews nest + connectors, verifies (P1); station downloads **saw-preset** cutlist; scan advances WO through drilling / QC (P2).
5. Factory blocker in designer bell.
6. Quote vs Plus BOQ same material totals (± extras).
7. Sales mode: builder PDF (D2) → 3 priced rendered options → signed proposal, < 30 min.

---

## Follow-ons (still true)

| Status | ID | Task | Pri | Notes |
|--------|----|------|-----|-------|
| [x] | TASK-DW-MOVE | Door / window move along wall (walls already move) | P2 | MoveTool slides openings; tests in `MoveTool.test.ts` |
| [x] | TASK-ARCH-PANELS | Arched panels / scribes / custom one-offs (sketch-3d arc + massing path) | P2 | Polyline → contour. Scribe-to-wall closed F6 |
| [x] | TASK-WARDROBE-UI | Dedicated wardrobe-internal panel + shutter-plane snap grid | P2 | 32 mm mm-offsets, not 0–1 UV |
| [ ] | TASK-IFC-RT | web-ifc full IFC4 import ↔ export golden | P2 | Regex import live; WASM ~6 MB not pulled |
| [x] | TASK-SKP-ETAG | SketchUp add-in ETag cache | P3 | RBZ 1.3 `If-None-Match` + sidecar |
| [x] | TASK-OEM-PORTAL | Partner registry portal + CI Maestro round-trip | P2 | Admin CRUD. No Maestro CI round-trip |
| [x] | TASK-MFG-SCRIPT-UI | Admin UI for `MfgRule.script` + sandbox run | P2 | Textarea + `POST /mfg-rules/sandbox` |
| [ ] | TASK-EST-TEMPLATES | Design admin UI for estimator template sync + polygon wall↔room | P2 | Plus-blocked |
| [x] | TASK-USDZ | Non-bake glTF from design state | P3 | Live GLB from `panelsOf` boxes. USDZ still bake |
| [x] | TASK-MOBILE-LINKS | Design list / preview deep links in mobile shell | P2 | `lamna://design/:id` |
| [x] | TASK-RENDER-SLA | Render SLA dashboard + bake queue backpressure | P3 | `/admin/render-sla` + `RENDER_MAX_INFLIGHT` |

UX leftovers (stage strip, tray/dialog, site welcome) — add a row here if still wanted. **Outputs hub = shipped** (see CAPABILITIES).

---

## Closed on Design (do not re-open)

| Status | ID | Closed |
|--------|----|--------|
| [x] | BI-INF-A1 | 2026-09 — `panelsOf` + cutlist share solids |
| [x] | BI-INF-A2 | 2026-09 — CD 3D pane |
| [x] | BI-INF-A3 | 2026-09 — elevation over solids + jaali + auto-dim (**A3-HW closed with D4**) |
| [x] | BI-INF-A4 | 2026-09 — Design status chip + pin/hash/nest-% |
| [x] | BI-INF-A4-LIVE | 2026-09-22 — Plus `label.scan` walk on local Plus |
| [x] | BI-INF-A5 | 2026-09-14 — Design workscopes + `orderQuantity` (**Plus/PD remain A5-***) |
| [x] | BI-INF-A6 | 2026-09-14 — machine keep-out rotate / blocker |
| [x] | BI-INF-A7 | 2026-09-14 — `SweepSolid.bindTo` + profile cutlist + elevation |
| [x] | BI-INF-D1 | 2026-09-14 — shutter face inspector + cutlist grooves; 2026-09-15 3D sketch-on-shutter groove |
| [x] | BI-INF-D4 / A3-HW | 2026-09-14 — ElevationView Auto-dim + hardware centres |
| [x] | BI-INF-D3 | 2026-09-14 — extend / draft-arc / leader / area-tag |
| [x] | BI-INF-D5 | 2026-09-14 — 3-point arc-wall + VCB radius + openings along arc |
| [x] | BI-INF-D2 | 2026-09-14 — AI openings + PDF first-page raster |
| [x] | BI-INF-K1 | 2026-09-14 — Inspector Save as SKU |
| [x] | BI-INF-K6 | 2026-09-14 — unified BOQ PDF / CSV; F4 `unified-boq` on viewport Zod |
| [x] | BI-INF-C2 | 2026-09-14 HD/FHD; 2026-09-15 default CTA `ai_viewport` + `panelsOf` scene + concurrency 2 |
| [x] | BI-INF-C3 | 2026-09-14 — quote↔BOQ report in Outputs hub |
| [x] | BI-INF-P1 | 2026-09-14 — republish existing WO + nest % + connectors; F5 nest tab CutlistPanel |
| [x] | BI-INF-P4 | 2026-09-14 — cutlist Finish column |
| [x] | BI-INF-D7 | 2026-09-14 — floor slab + building clone/move + room sheet |
| [x] | BI-INF-D8 | 2026-09-14 — Yjs rooms LWW + advisory lock; F1 floors/buildings Y.Map (Y.Doc not persisted) |
| [x] | BI-INF-K2 | 2026-09-14 — shutter system SKU → schedule + cutlist |
| [x] | BI-INF-K3 | 2026-09-14 — wardrobe shelf/drawer/divisional-shutter; F6 scribe-to-wall |
| [x] | BI-INF-K5 | 2026-09-14 — org material albedo JPEG/PNG |
| [x] | BI-INF-P6 | 2026-09-14 — admin Project Hub live WIP |
| [x] | BI-INF-C1 | 2026-09-14 — org template swap + shared issueId |
| [x] | BI-INF-C5 | 2026-09-14 — sales funnel strip |
| [x] | BI-INF-M6 | 2026-09-14 — catalog GLB defaults to panelsOf |
| [x] | BI-INF-X1 | 2026-09-14 — lmk_ API keys |
| [x] | BI-INF-X2 | 2026-09-14 — generated OpenAPI client |
| [x] | BI-INF-D9 | 2026-09-15 — pencil + merged `panelsOf`; plain drag parametric (B1). E3 closed Shift+CSG leftover |
| [x] | BI-INF-E3 | 2026-09-15 — catalog/custom push/pull always parametric; CSG only massing+Shift or import mesh |
| [x] | BI-INF-E2 | 2026-09-15 — 3D H/V shutter splits, per-region finish, tiled 3D, sub-panel cutlist rows |
| [x] | BI-INF-E8 | 2026-09-15 — `chooseCncRotation` rejects W > `maxY`; clamp seed `maxY` 1600 |
| [x] | BI-INF-E1 | 2026-09-15 — `Material.boardSizes` + nest `boards[]` (Plus contract untouched) |
| [x] | BI-INF-E6 | 2026-09-15 — `resolveWorkscopeRooms` on schedules / BOQ / labels / DXF |
| [x] | BI-INF-E7 | 2026-09-15 — unified BOQ `materials[]` |
| [x] | BI-INF-E5 | 2026-09-15 — unissued sign-off packs auto re-sample; issued PDFs frozen |
| [x] | BI-INF-E4 | 2026-09-15 — Blender camera = viewport pose |
| [x] | BI-INF-E9 | 2026-09-15 — per-user monthly free render credits |
| [x] | BI-INF-E10 | 2026-09-15 — sales funnel Estimate step |
| [x] | BI-INF-E11 | 2026-09-15 — floor elevation + `baseShape`; room W×D×H + floor finish |
| [x] | BI-INF-E12 | 2026-09-15 — Design `.ban` / `.tcn` goldens (P7 Plus-side remains) |
| [x] | BI-INF-K4 | 2026-09-15 — Blender `import_obj` / `import_fbx`; F2 browser OBJ+MTL |
| [x] | BI-INF-K7 | 2026-09-15 — `CatalogItem.ownerUserId` list filter |
| [x] | BI-INF-X3 | 2026-09-15 — additive `BusinessUnit` + `?businessUnitId=` |
| [x] | BI-INF-F0 | 2026-09-15 — Playwright Wave E + F5 nest e2e green |
| [x] | BI-INF-F1 | 2026-09-15 — Y.Map floors + buildings LWW (Y.Doc not persisted) |
| [x] | BI-INF-F3 | 2026-09-15 — extra shutter dado ≠ full-span H/V |
| [x] | BI-INF-F2 | 2026-09-15 — browser OBJ + MTL albedo |
| [x] | BI-INF-F4 | 2026-09-15 — `scheduleKind` incl. `unified-boq` on viewport Zod |
| [x] | BI-INF-F5 | 2026-09-15 — Production Nest tab = read-only CutlistPanel |
| [x] | BI-INF-F6 | 2026-09-15 — scribed filler cutlist from wall polyline |

Verified shipped in the 2026-09-14 audit (never ticket these): walkthrough, triple viewport, section planes, layer sets, unit switching, version history + restore, edit lock, `.blend` export, design tours, WebXR + USDZ AR, branded share + e-sign, quote DSL/revisions/diff/FX, DXF + DWG export, photometric PDF, bell + push + webhooks, stairs (straight/L/U/spiral), constraint solver, snaps, K&W global prefs, smart placement, per-face finish + per-edge band, door style + handle SKU, 8 vendor hardware packs, sales-channel pricing, design templates, construction methods, mfg predicate rules, machine keep-outs, MES usage ledger, render credits.

Engine consolidation Phase 0 is complete. Do not re-litigate SoR.

---

## Wave QA — agentic QA architecture leftovers

Source: `qa/testing-roadmap.md` phases 1–4 + plan audit. Harness and Critical-risk oracles shipped; product fixes for `it.fails` / `test.fail` stay as product tickets (do not weaken tests).

| Status | ID | Task | Owner | Steps / exit gate |
|--------|----|------|-------|-------------------|
| [ ] | QA-VIS-BASE | Commit Linux visual baselines for `tests/visual` (3 fixtures × plan/3D/elevation). 2026-11-11 evening: 8 of 9 pngs on disk; `wardrobe-3d` still missing (`byModuleId` 0). Do not commit the partial set | Design | `npm run test:visual:update` on a machine with Docker + sibling `lamnaplus/backend/cutlist-engine`; commit `tests/visual/**-snapshots` |
| [x] | QA-EXP-PERSONA | Fix designer-blocking defects from the 2026-11-10 live pass | Design | Audit `qa/independent-audit.md`. EXP-2026-11-10-001 fixed: blank design is Room 5000×4000×2700. EXP-2026-11-10-002 display fixed: door and window millimetre fields show whole millimetres (`precision={0}`); placement is not snapped to 50 mm. EXP-2026-11-10-003 rejected (unfocused automation, not a save bug). |
| [x] | QA-COV-PKG | 2026-11-10 — baselines in `qa/coverage-baseline.json` (parametric 72.32% lines, dwg 56.88%, server-unit 10.24%, web 11.33%). Ratchet writes reports on test failure. Guillotine overlap, Redis `bullmq` mode, and two web nest timing tests still fail outside this ticket. |
| [x] | QA-EXP-RUN | 2026-11-10 — five charters run; material round-trip geometry bound locked in `tests/e2e/exploratory-charters.spec.ts`. Report: `qa/reports/exploratory/2026-11-10-charters.md` |
| [x] | QA-QUAR | 2026-11-10 — b1-c2 CTA, Infurnia wardrobe, E5, E10 untagged and passing |
| [x] | QA-R01… | 2026-11-10 — server risk specs R-01, R-02, R-11, R-12, R-13, R-14 are normal `it` (no remaining `it.fails` under `server/test/risks`) |
| [x] | QA-R04… | 2026-11-10 — export oracles R-04, R-05, R-10, R-17, R-18, R-19 are normal `it` (no remaining `it.fails` under `tests/3d-engine`) |

---

## Commercial stance (not tickets)

| Infurnia | Lamna |
|----------|-------|
| ₹2 / processed panel | MES **flat** per factory; `panel.cut` = telemetry |
| AI / own template / API = Enterprise | Base tier + self-host |
| 5th Sales / Warehouse portal | No. Mode + Admin catalogue |

---

Evidence (not a backlog): [`comparison/infurnia-2026-09-13.md`](../comparison/infurnia-2026-09-13.md) — scrape date 2026-09-13; §3 status column is stale (A5–A7 Design shipped after).

When done: `[x]` → TRACKER revision → CAPABILITIES if user-visible.
