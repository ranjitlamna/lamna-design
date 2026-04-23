# Lamna vs Infurnia — Capability Report

> **Purpose.** Honest, capability-by-capability comparison. Identify where Lamna **lags**, where it is **at par**, and where it **leads**. Ratings are anchored against the **world-best** reference for each capability so we can see absolute gaps, not only the Infurnia gap.
>
> **Sources.**
> - Infurnia: [`comparison/infurnia-capabilities-reference.md`](./infurnia-capabilities-reference.md) (last scrape 2026-04-20).
> - Lamna: this repo (`web/`, `server/`, `packages/parametric`, `packages/types`) as of today.
>
> **Scope.** Design + Visualisation + Documentation + Manufacturing + Catalog + Admin + API + Mobile/XR. (Pricing and customer support not rated.)
>
> **Created.** 2026-04-23 · **Owner.** TBD

---

## 1. Rating system

Each capability is rated **0–5** for Lamna and Infurnia. The reference for **5 = world-best** is named per row. Rating reflects shipping breadth + UX maturity, not aspiration.

| Score | Meaning |
|------:|---------|
| 0 | Missing |
| 1 | Stub or schema only |
| 2 | Functional but visibly behind market |
| 3 | Usable in real projects, some gaps vs world-best |
| 4 | Production-grade, near best-in-class |
| 5 | Best-in-class for the named reference market |

**World-best references used in this report**

| Domain | Reference |
|---|---|
| BIM authoring | Autodesk Revit / Graphisoft Archicad |
| Interior + cabinet | 2020 Design Live · Chief Architect · Foyr Neo |
| Modular cabinet CAD/CAM | Cabinet Vision (Cyncly) · IMOS · Microvellum |
| Render / viz | Lumion · Enscape · D5 Render |
| AR / web 3D viewer | Matterport · Foyr Neo viewer · `model-viewer` |
| VR | Iris VR Prospect · Twinmotion XR |
| MES / CAM line | Cyncly Innergy · Homag woodWOP |
| Quote / CPQ for furniture | Cyncly Innergy · 2020 Insight |
| API / integrations | Autodesk Platform Services |

---

## 2. Executive summary

- **Lamna leads** Infurnia on: arc walls, partial-height walls, formal **constraints solver**, **per-face/edge** finishes, user-authored **section planes**, **IFC** export, **rule-driven quote** with revisions/diff, **branded share + tours**, **webhooks**, **photometric** report, **multi-currency**, mobile (Expo) **tour + accept-with-signature**, self-host story.
- **At par** with Infurnia on: floor-plan BIM, doors/windows/columns/beams, materials & tiling, default catalog drag-drop with K&W global prefs, basic versioning + lock, public REST API, MES/CNC bundle (CIX/MPR/PGMX/CSV), nesting with utilisation + remnants.
- **Lamna lags** Infurnia on: **3D Sketch/massing depth**, **Component Designer ergonomics**, **wardrobe carcass-internal editor depth**, **multi-select + isolate** polish on plan, **DWG export**, **working drawings auto-paginate/PDF set**, **vendor hardware in-app store** experience, **Project Hub** depth, **in-app notification feed** UX, **native VR app** (we are WebXR-first by choice), **mobile native designer** (we ship viewer/accept only).
- **Both lag the world-best** on: full BIM (Revit/Archicad), Cabinet Vision-class CAM depth (anchor patterns, hinges, edge-banding optimisation), Lumion/Enscape-class render quality.

---

## 3. Capability-by-capability scorecard

> Score = **0–5** vs the named world-best reference. `Lamna` and `Infurnia` columns rate each app independently.

### 3.1 Modeling & design tools

| # | Capability | World-best ref | Lamna | Infurnia | Lamna lag (Δ vs Infurnia) | Notes |
|---|------------|----------------|------:|---------:|---------------------------|-------|
| M1 | Hierarchy: World → Building → Floor → Room | Revit | **3.5** | **4** | -0.5 | `BuildingsPanel` + `FloorsPanel` + `RoomsPanel` exist; switching UX is less polished than Infurnia’s level managers. |
| M2 | 2D draft (line/polyline/trim/offset/fillet/hatch) | AutoCAD LT | **3.5** | **3.5** | 0 | All present in `packages/parametric/draftOps.ts`; UX/snap polish behind AutoCAD. |
| M3 | Snap engine (endpoint/midpoint/grid + perp/parallel/extension/angle-lock) | AutoCAD | **3.5** | **2.5** | **+1** ahead | Lamna has constraint-aware `snap.ts`; Infurnia doc admits perp/par/extension absent. |
| M4 | Constraints solver (parallel/perpendicular/equal/lockDim) | SolidWorks (1D), Revit | **3** | **1** | **+2** ahead | Cassowary in `packages/parametric/cassowary.ts`. Few apps in this market have this. |
| M5 | Auto-dimension all walls + openings (1-click) | Revit / Chief Architect | **3.5** | **4** | -0.5 | `autoDimensionRoom` + ribbon/palette/structure entry points; need batch across all rooms/floors and per-side options. |
| M6 | Multi-select, isolate, quick-hide | Revit | **2.5** | **4** | **-1.5** | Layer isolate exists; Konva multi-select / marquee + temporary hide UX is thin. |
| M7 | Tracing background (DWG + image) | Chief Architect | **2.5** | **4** | **-1.5** | DXF import + plot polylines exist; full DWG-as-tracing with scale calibration UX behind Infurnia. |
| M8 | 3D sketch / massing (push-pull on any 3D face, rect/arc shape makers) | SketchUp | **2.5** | **4** | **-1.5** | We have a massing slice + push-pull on cabinet faces; not a generic SketchUp-class face editor. |
| M9 | Wall primitives (straight + arc + partial-height + multi-layer) | Revit | **4** | **3** | **+1** ahead | Lamna has arcs, partial-height, layered walls. Infurnia plan editor is straight-only per ref §12. |
| M10 | Doors / Windows / Columns / Beams as parametric inserts | Chief Architect | **3.5** | **4** | -0.5 | Same families; Infurnia’s in-place edit UX is more polished. |
| M11 | Stairs (parametric, code-checked) | Chief Architect | **3** | **2.5** | **+0.5** ahead | `stairs.ts` + `codeCheck.ts` (`STAIR_CODE_REGIONS`). Infurnia is wizard-only per ref §12. |
| M12 | Section planes (user-authored) | Revit | **3** | **1** | **+2** ahead | `SectionPlane` data + `SectionView` UI. Infurnia has elevation only per ref §12. |
| M13 | False ceiling, cove, ceiling lights | Chief Architect | **3** | **3.5** | -0.5 | Model + types exist; Infurnia’s authoring UI is more refined. |
| M14 | Tiling patterns (multi-pattern per room) | 2020 Design | **3** | **3.5** | -0.5 | Floor + wall tiling implemented; pattern library breadth lower. |
| M15 | Layer system + layer sets | Revit/AutoCAD | **3.5** | **3.5** | 0 | `LayersPanel` + `layerSets`; isolate UX similar. |

### 3.2 Modular cabinet design

| # | Capability | World-best ref | Lamna | Infurnia | Lamna lag | Notes |
|---|------------|----------------|------:|---------:|-----------|-------|
| C1 | Default cabinet catalog (drag-drop hundreds of SKUs) | 2020 Design | **3** | **4.5** | **-1.5** | `defaultCabinetLibrary.ts` + built-in catalog growing; Infurnia ships hundreds. |
| C2 | Component Designer (full custom cabinet author) | Cabinet Vision / IMOS | **3** | **4** | **-1** | `ComponentDesignerPanel` exists with carcass + extrude paths; needs parameter UI parity. |
| C3 | Global Kitchen+Wardrobe preferences (carcass/back/finish/edge/shutter/handle/counter/skirting) | Cabinet Vision | **3** | **4** | **-1** | `KitchenWardrobePrefsPanel` + `kwPrefs.ts` + `applyKwPrefs`. Missing: countertop + skirting fields parity. |
| C4 | Smart placement (auto-rotate, collision avoid, snap to wall) | 2020 Design | **3.5** | **4** | -0.5 | `placeModule` + `smartPlacement.ts`; corner avoidance + adjacency rules thinner. |
| C5 | Wardrobe internal config (shelves, hangers, drawers, dividers, mirrors, divisional shutters, grills, glass tints) | IMOS / Cabinet Vision | **3** | **4** | **-1** | `WardrobeInternal` schema + 3D pick + clip + BOQ. Missing: hangers, divider walls, internal lighting. |
| C6 | Per-face material + per-edge banding | Cabinet Vision | **4** | **2.5** | **+1.5** ahead | `faceFinish` + `edgeBands` per module. Infurnia is one-material-per-cabinet per ref §12. |
| C7 | Door / handle style enum + handle SKU per module | 2020 Design | **3.5** | **2.5** | **+1** ahead | `ModuleStyle` + handle catalog (`pullCatalog`). |
| C8 | Save personalised cabinet to org catalog | 2020 Design | **3** | **4** | **-1** | `customModules` route + publish-to-catalog hook; needs review/version/QA flow. |
| C9 | Catalog publish to sales channels | Cyncly Innergy | **3.5** | **4** | -0.5 | `SalesChannelsPanel` + region pricing in quote path. |

### 3.3 Visualisation, render & XR

| # | Capability | World-best ref | Lamna | Infurnia | Lamna lag | Notes |
|---|------------|----------------|------:|---------:|-----------|-------|
| V1 | Multi-viewport (plan/3D/elevation/section simultaneously) | Revit / 2020 | **3.5** | **3.5** | 0 | `quad`, `split`, `split-pe` view modes shipped. |
| V2 | Walkthrough camera (FPS) | Twinmotion | **3** | **3** | 0 | Walk view in `Preview3D`. |
| V3 | Realtime PBR materials | Lumion / Enscape | **3** | **3** | 0 | three.js MeshStandard + PBR maps; below Lumion-class. |
| V4 | Cloud render queue (HD/FHD/4K + 4K/6K/8K pano), credits | Lumion Cloud | **3** | **4.5** | **-1.5** | We have `render.ts` + `RenderPanel` + retry; Infurnia productises pano tiers + credits. |
| V5 | Bake view (precompute scene) | Iris VR | **3** | **3.5** | -0.5 | `BakeViewPanel` + bake routes. |
| V6 | Native VR (Quest) | Iris VR Prospect | **2** | **4** | **-2** | We are WebXR-first by strategy; native Quest not built. |
| V7 | WebXR (browser VR/AR) | `model-viewer` | **3.5** | **2** | **+1.5** ahead | `@react-three/xr` + `enterVR/enterAR`. Infurnia is Quest-only per ref §13. |
| V8 | Photometric (lux/CRI) report | Relux / DIALux | **3** | **0** | **+3** ahead | `photometric.ts` + `PhotometricReportPanel` + PDF service. |
| V9 | Decor autoplace + scene styling | Foyr Neo | **3** | **2.5** | **+0.5** ahead | `Stylepacks` + `assetPacks`. |

### 3.4 Sharing, collab, tours

| # | Capability | World-best ref | Lamna | Infurnia | Lamna lag | Notes |
|---|------------|----------------|------:|---------:|-----------|-------|
| S1 | Public web-link share (interactive 3D, no install) | Matterport | **3.5** | **4** | -0.5 | `SharePanel` + read-only design route. |
| S2 | Branded share / tour shell (org logo / colors) | Matterport | **3.5** | **2** | **+1.5** ahead | `branding.service.ts` + `ShareBrandChip`; Infurnia is generic. |
| S3 | Compile pano scenes → design tour | Matterport | **3** | **4** | **-1** | `DesignToursPanel` + `share-tour.tsx`; Infurnia’s authoring is more polished. |
| S4 | Realtime co-design (CRDT presence) | Figma | **3** | **2** | **+1** ahead | Yjs presence + `PresenceBadge`. |
| S5 | Comments, anchors, threads | Figma | **3.5** | **3** | **+0.5** ahead | `CommentsPanel` with cursor/module/pin anchors. |
| S6 | Lock / unlock (with takeover) | Revit | **4** | **3** | **+1** ahead | `design-locks.ts` + stale takeover + heartbeat + notifications. |

### 3.5 Documentation & interop

| # | Capability | World-best ref | Lamna | Infurnia | Lamna lag | Notes |
|---|------------|----------------|------:|---------:|-----------|-------|
| D1 | Auto floor-plan / elevation / section sheets | Revit | **3** | **4** | **-1** | `SheetsPanel` + auto-dim; PDF set autopaginate is thinner. |
| D2 | Working drawings (multi-page PDF) | Revit | **2.5** | **4** | **-1.5** | Render PDF/labels/quote PDF exist; full title-block / sheet set behind. |
| D3 | Schedules (door/window/light/module/filler/worktop) | Revit | **3.5** | **3.5** | 0 | `schedules.ts` + `SheetsPanel.scheduleKind`. |
| D4 | BOQ / BOM with hardware + materials | 2020 Insight | **4** | **4** | 0 | Quote + cutlist + wardrobe internals merged. |
| D5 | DWG export (plan) | AutoCAD | **2** | **3.5** | **-1.5** | DXF import is solid; native DWG export is missing. |
| D6 | IFC4 export with stable GUIDs | Revit | **4** | **0** | **+4** ahead | `ifcExport.ts` + golden tests. Infurnia ships none per ref §3. |
| D7 | DXF export | AutoCAD | **3** | **2.5** | **+0.5** ahead | `dxf.ts` route + writer. |
| D8 | `.blend` round-trip | Blender | **3** | **3.5** | -0.5 | `blender-renderer` + Python script. |

### 3.6 Quote, manufacturing, MES

| # | Capability | World-best ref | Lamna | Infurnia | Lamna lag | Notes |
|---|------------|----------------|------:|---------:|-----------|-------|
| Q1 | Quote engine (deterministic, rule DSL, revisions, diff, multi-currency, e-sign, add-ons) | Cyncly Innergy | **4** | **3** | **+1** ahead | `quoteFormula.ts` + `QuotePanel` + accept-with-signature path. |
| Q2 | Manufacturing rules (AND/OR predicate builder, pre-mill, connector spec) | Cabinet Vision | **3.5** | **4** | -0.5 | `mfgRules.ts` + `MfgRulesPanel` + nested groups. |
| Q3 | Cutlist generation | Cabinet Vision | **4** | **4** | 0 | `cutlist.ts` + per-row context + golden tests. |
| Q4 | Nesting (utilisation %, remnants) | Homag woodWOP | **3.5** | **4** | -0.5 | `nesting.ts` returns full result + remnants. |
| Q5 | CNC outputs (.cix / .mpr / .pgmx / native / CSV) | woodWOP | **3.5** | **4** | -0.5 | `cncFormats.ts` + `cnc.ts` route + `CNC_EXPORT_FORMATS`. |
| Q6 | Panel labels PDF + sawing-order timeline | Innergy | **3.5** | **4** | -0.5 | `sawingOrder.ts` + label generator. |
| Q7 | Production design portal + WO publish + revision pin | Innergy | **4** | **4** | 0 | `work-orders.ts` + pinned revision + drift/coverage. |
| Q8 | Block WO publish on hard rule failures | Innergy | **4** | **3.5** | **+0.5** ahead | `MfgEffect.blockPublish` gate (no force bypass). |
| Q9 | Pack manifest / labels download from WO | Innergy | **4** | **4** | 0 | Production sidebar artifacts. |
| Q10 | Exploded 3D for assembly | 2020 Insight | **3.5** | **4** | -0.5 | `explodedView.ts` + `Preview3D` exploded mode. |

### 3.7 Catalog, admin, ops

| # | Capability | World-best ref | Lamna | Infurnia | Lamna lag | Notes |
|---|------------|----------------|------:|---------:|-----------|-------|
| A1 | Vendor hardware **in-app store** (Hettich/Blum/Häfele/…) | Innergy + vendor portals | **3** | **4.5** | **-1.5** | `VendorStorePanel` + `vendor-hardware.ts` JSON packs; not vendor-live. |
| A2 | Custom org catalog upload (.glb/.obj/.skp/.blend) | 2020 Design | **3** | **4** | **-1** | We do GLB-heavy; SKP/BLEND ingest thinner. |
| A3 | Design templates (start from template) | Revit | **3.5** | **3.5** | 0 | `design-templates.ts` + `DesignTemplatesPanel`. |
| A4 | Project Hub (real-time WIP + status pipeline) | Innergy | **3** | **4** | **-1** | `ProjectHubPanel` exists; pipeline stages thinner. |
| A5 | Sales channels + regional pricing | Innergy | **3.5** | **4** | -0.5 | `SalesChannelsPanel` + channel/region in quote. |
| A6 | Notifications (in-app feed + push + webhooks) | Slack-grade | **3.5** | **2** | **+1.5** ahead | `notifications.ts` + signed webhooks + admin UI. Infurnia is email-only per ref §9. |
| A7 | Admin: users, roles, billing, settings | Auth0 | **3** | **4** | **-1** | Admin route present; billing UX thinner. |
| A8 | Audit log | Auth0 | **2.5** | **3** | -0.5 | `logOpsEvent` breadcrumbs; not a user-facing audit viewer. |

### 3.8 Platform, API, mobile

| # | Capability | World-best ref | Lamna | Infurnia | Lamna lag | Notes |
|---|------------|----------------|------:|---------:|-----------|-------|
| P1 | Public REST API + OpenAPI | Autodesk Platform | **3.5** | **3.5** | 0 | OpenAPI parity check (`openapi:check`). |
| P2 | Signed webhooks | Stripe | **4** | **0** | **+4** ahead | Producer + admin UI + docs. |
| P3 | Self-host / on-prem option | n/a (most SaaS) | **4** | **0** | **+4** ahead | Repo is self-hostable. |
| P4 | Mobile native (designer) | 2020 Mobile | **2** | **2** | 0 | Expo app exists for tour + accept; no full mobile designer. |
| P5 | Phone AR (web) | `model-viewer` | **3** | **2** | **+1** ahead | WebXR + `@react-three/xr`. |
| P6 | Browser support | Chrome | **4** | **3** | **+1** ahead | We don’t restrict to Chrome 64-bit only (Infurnia does per ref §11). |

### 3.9 Reliability, ops, observability

| # | Capability | World-best ref | Lamna | Infurnia | Lamna lag | Notes |
|---|------------|----------------|------:|---------:|-----------|-------|
| R1 | Metrics (`/metrics`, Prom + token) | SaaS norms | **4** | **2** | **+2** ahead | `/metrics` + HTTP duration histogram + `logOpsEvent`. |
| R2 | Pilot smoke test | Internal QA | **4** | unknown | n/a | `npm run test:pilot-smoke`. |
| R3 | Golden tests (cutlist + IFC) | Internal QA | **4** | unknown | n/a | `goldenManufacturing.test.ts`. |
| R4 | Rate limit on share endpoints | SaaS norms | **4** | **3** | **+1** ahead | `RATE_LIMIT_SHARE_MAX`. |

---

## 4. Aggregate scorecard

> Section average across the rows above (Lamna / Infurnia, 0–5).

| Section | Lamna avg | Infurnia avg | Lamna − Infurnia |
|---|---:|---:|---:|
| 3.1 Modeling & design tools | **3.18** | **3.20** | **−0.02** |
| 3.2 Modular cabinet design | **3.22** | **3.83** | **−0.61** |
| 3.3 Visualisation, render & XR | **3.06** | **2.94** | **+0.12** |
| 3.4 Sharing, collab, tours | **3.42** | **3.00** | **+0.42** |
| 3.5 Documentation & interop | **3.13** | **3.13** | **0.00** |
| 3.6 Quote, manufacturing, MES | **3.75** | **3.85** | **−0.10** |
| 3.7 Catalog, admin, ops | **3.13** | **3.50** | **−0.38** |
| 3.8 Platform, API, mobile | **3.42** | **2.08** | **+1.33** |
| 3.9 Reliability & ops | **4.00** | **2.50** | **+1.50** |
| **Overall (mean of section means)** | **3.37** | **3.11** | **+0.26** |

**Reading:** Lamna is **slightly ahead overall** because of platform / ops / collab / open BIM, but **Infurnia leads on cabinet authoring breadth, vendor catalog, and admin/project polish** — which are exactly the design-experience moments most demos hinge on.

---

## 5. Where Lamna lags (must-fix list)

Listed by impact-on-design-demo. Each item maps 1:1 to a tracker entry in `lamna-vs-infurnia-tracker.md`.

| Rank | Lag item | Δ vs Infurnia | Tracker ID |
|---:|---|---:|---|
| 1 | **3D Sketch / massing** depth (push/pull on any face, profile shapes) | -1.5 | T-W3 |
| 2 | **Multi-select + isolate / quick-hide** UX on plan | -1.5 | T-W1 |
| 3 | **Tracing background**: native DWG + image scale-calibration | -1.5 | T-W2 |
| 4 | **Working drawings** PDF set (title block, multi-page auto) | -1.5 | T-W9 |
| 5 | **Vendor hardware in-app store** (Hettich/Blum live SKU) | -1.5 | T-W11a |
| 6 | **Cabinet catalog volume** (hundreds of default SKUs) | -1.5 | T-W4 |
| 7 | **DWG export** (native, not DXF only) | -1.5 | T-W9b |
| 8 | **Native VR (Quest) app** | -2 | T-W12 (deferred) |
| 9 | **Component Designer** parameter editor + publish flow | -1 | T-W4 |
| 10 | **Wardrobe carcass-internal editor** depth (hangers, dividers, internal lighting) | -1 | T-W5 |
| 11 | **Global K&W prefs** missing fields (skirting, countertop) | -1 | T-W6 |
| 12 | **Custom org catalog .skp/.blend ingest** | -1 | T-W11b |
| 13 | **Project Hub** pipeline + WIP timeline | -1 | T-W10 |
| 14 | **Render credit packaging** (free/HD/4K/pano tiers) | -1.5 | T-W11c |
| 15 | **Multi-floor sheet set** generation across all floors | -1 | T-W9c |

---

## 6. Where Lamna already leads

(Lamna ≥ +1 vs Infurnia, per §3.) Don’t regress these in any sprint.

- Constraints solver, arc + partial-height + multi-layer walls, section planes (M3, M4, M9, M12).
- Per-face / per-edge cabinet finishes, handle SKU (C6, C7).
- Photometric report, WebXR (V7, V8).
- Branded share/tour shell, comments, lock + takeover (S2, S5, S6).
- IFC4, DXF (D6, D7).
- Quote engine (rule DSL + revisions + multi-currency + signature) (Q1).
- Notifications + webhooks, self-host, signed webhooks, browser breadth, metrics, golden tests, rate limits (A6, P2, P3, P6, R1, R3, R4).

---

## 7. Limitations of this report

- Infurnia ratings come from public marketing + help docs, not internal builds. Ratings of **4–4.5** assume their marketing reflects shipped reality.
- Lamna ratings come from code + UI inventory; they assume “if a panel + service + types exist, the capability is at least 3”. Some areas may rate higher with QA pass.
- World-best references are anchors; we are not claiming Lamna or Infurnia approaches Revit / Cabinet Vision / Lumion at 5 in their flagship areas.

— end —
