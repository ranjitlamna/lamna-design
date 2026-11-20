# Lamna vs Infurnia - Capability Audit and Improvement Tracker

> Date: 2026-04-25
> Source baseline: `comparison/infurnia-capabilities-reference.md`
> Lamna evidence: code scan of `web/`, `server/`, `packages/`, `apps/mobile/`, `docs/`, `deploy/`, `addins/`, and the BI trackers.
>
> Scope: design authoring, catalog, render/XR, docs, manufacturing/MES, admin, API, mobile, deployment, and reliability.

---

## Rating Rubric

Scores are 0-5, using the existing `lamna-vs-infurnia-report.md` rubric.

| Score | Meaning |
|------:|---------|
| 0 | Missing |
| 1 | Stub or schema only |
| 2 | Functional but visibly behind market |
| 3 | Usable in real projects, with gaps |
| 4 | Production-shaped / strong in scope |
| 5 | Best-in-class for the named market |

`Gap = Lamna - Infurnia`.

---

## Executive Summary

Lamna is now broadly ahead of the previous comparison baseline because most April BI tickets are closed (see [`docs/TRACKER.md`](../docs/TRACKER.md)). The strongest leads are platform openness, self-hosting, webhooks, IFC/DXF direction, branded sharing, phone AR, photometric reporting, constraint-style CAD features, and quote/rule depth.

The remaining risk is not "missing category" coverage. It is product depth: Infurnia still looks more mature in native VR, SketchUp-style 3D sketching, polished cabinet/component authoring, wardrobe internals, native DWG/blocks, and MES shop-floor event depth.

### Aggregate Re-baseline

| Section | Lamna | Infurnia | Gap | Reading |
|---|---:|---:|---:|---|
| Modeling and design tools | 3.55 | 3.20 | +0.35 | Lamna leads on constraints, walls, sections; still lags on generic 3D sketch and selection polish. |
| Modular cabinet design | 3.75 | 3.83 | -0.08 | Catalog volume is now strong; component UX and wardrobe internals still trail. |
| Visualization, render, XR | 3.55 | 3.00 | +0.55 | WebXR/phone AR and photometric reports offset native Quest gap. |
| Sharing, collab, tours | 3.90 | 3.00 | +0.90 | Branded share, tour shell, comments, locks, presence are strong. |
| Documentation and interop | 3.55 | 3.13 | +0.42 | Sheets/schedules improved; native DWG and full IFC round-trip still gaps. |
| Quote, manufacturing, MES | 3.80 | 3.85 | -0.05 | Strong WO/CNC/cutlist; panel-level MES and assembly UX need depth. |
| Catalog, admin, ops | 3.65 | 3.50 | +0.15 | Admin shell and channels are good; billing and vendor UX need polish. |
| Platform, API, mobile | 3.60 | 2.10 | +1.50 | OpenAPI, webhooks, self-host are major leads; mobile remains first-slice. |
| Reliability and deployment | 4.00 | 2.50 | +1.50 | Metrics, smoke tests, self-host docs, rate limits are strong. |
| Overall | 3.71 | 3.12 | +0.59 | Lamna leads overall, with obvious demo-depth gaps. |

---

## Capability Scorecard

### 1. Modeling and Design Tools

| ID | Capability | Lamna | Infurnia | Gap | Evidence | Lag / note |
|---|---|---:|---:|---:|---|---|
| M1 | World -> Building -> Floor -> Room hierarchy | 4.0 | 4.0 | 0.0 | `WorldSitePanel`, `BuildingsPanel`, `FloorsPanel`, `RoomsPanel`, `DesignState` world/building/floor fields | Comparable; level manager polish can improve. |
| M2 | 2D draft tools | 4.0 | 3.5 | +0.5 | Floor-plan tools include draft line/polyline, hatch, offset, fillet, trim | Lamna now slightly ahead on breadth. |
| M3 | Snap engine and visual snap chips | 4.0 | 2.5 | +1.5 | `planSnaps`, snap HUD, `BI-D4` done | Lead. Replace placeholder demo GIF with real capture. |
| M4 | Constraint chips / solver | 3.5 | 1.0 | +2.5 | `constraints`, `cassowary`, `ConstraintChips`, `ConstraintsLayer` | Lead; solver is custom/limited, not full CAD constraint engine. |
| M5 | Auto-dimension walls/openings | 3.5 | 4.0 | -0.5 | `autoDim`, sheet exports, dimension tools | Batch options and UX still behind. |
| M6 | Multi-select / isolate / quick-hide | 3.0 | 4.0 | -1.0 | Layer/isolate support exists; plan UX still thin | Lag. Needs marquee/select sets/temporary hide polish. |
| M7 | Tracing background, DWG/image scaling | 3.0 | 4.0 | -1.0 | DXF import/tracing, plot import, docs | Lag. Native DWG and scale-calibration UX still weaker. |
| M8 | 3D sketch / generic push-pull | 3.0 | 4.0 | -1.0 | `massing`, `sketch-3d`, `meshPushPull`, `GltfCatalogModule` | Lag. Not a generic SketchUp-class face editor yet. |
| M9 | Wall primitives: arc, partial-height, layered | 4.0 | 3.0 | +1.0 | `WallSchema`, arc/partial/layers | Lead. |
| M10 | Doors/windows/columns/beams | 3.5 | 4.0 | -0.5 | Parametric inserts and tools exist | Slight UX lag. |
| M11 | Stairs/code checks | 3.0 | 2.5 | +0.5 | `stairs`, `codeCheck` | Small lead. |
| M12 | User-authored section planes | 3.5 | 1.0 | +2.5 | `SectionPlane`, section tool, sheets | Lead. |
| M13 | False ceiling/cove/lights | 3.0 | 3.5 | -0.5 | False ceiling and lighting primitives | UI/library depth trails. |
| M14 | Tiling/wall treatment patterns | 3.0 | 3.5 | -0.5 | Floor/wall treatment entities and panels | Pattern library/polish trails. |
| M15 | Layers and layer sets | 3.5 | 3.5 | 0.0 | `LayersPanel`, `layerSets` | Parity. |

### 2. Modular Cabinet and Catalog

| ID | Capability | Lamna | Infurnia | Gap | Evidence | Lag / note |
|---|---|---:|---:|---:|---|---|
| C1 | Default catalog volume and thumbnails | 4.0 | 4.5 | -0.5 | `catalogVolume.test`, 500+ SKU assertion, thumbs sync | Much improved; real licensed/rendered thumbnails still need QA. |
| C2 | Component Designer | 3.2 | 4.0 | -0.8 | `ComponentDesignerPanel`, custom modules | Lag. Needs polished parameter authoring/review flow. |
| C3 | Global kitchen/wardrobe preferences | 3.5 | 4.0 | -0.5 | `KitchenWardrobePrefsPanel`, `kwPrefs`, defaults on drop | Slight gap: countertop/skirting/deep presets. |
| C4 | Smart placement | 3.5 | 4.0 | -0.5 | `smartPlacement`, catalog drop defaults | Slight gap around adjacency/collision UX. |
| C5 | Wardrobe internals | 3.0 | 4.0 | -1.0 | `WardrobeInternal`, wardrobe config | Lag. Hangers/dividers/internal lighting remain shallow. |
| C6 | Per-face material and per-edge banding | 4.0 | 2.5 | +1.5 | `faceFinish`, `edgeBands`, cutlist labels | Lead. |
| C7 | Door/handle SKU per module/side | 3.5 | 2.5 | +1.0 | `ModuleStyle`, per-side handle/door maps | Lead. |
| C8 | Save/custom/publish catalog modules | 3.2 | 4.0 | -0.8 | `custom-modules`, design templates, org catalog publish | Lag. Needs QA/review/versioning. |
| C9 | Sales-channel pricing and visibility | 3.8 | 4.0 | -0.2 | `SalesChannel`, catalog query, quote channel, admin CRUD | Near parity. |
| C10 | Personal/org/vendor/default scope toggles | 4.0 | 3.5 | +0.5 | Catalog scope chips, promote-to-org | Lead. |
| C11 | Live vendor hardware store | 3.5 | 4.5 | -1.0 | Signed registry, vendor pack sync, `VendorStorePanel` | Lag in in-app vendor-store feel and real vendor feed breadth. |
| C12 | Org design templates | 3.5 | 3.5 | 0.0 | `design-templates` API, admin/templates, new design dialog | Parity. |

### 3. Visualization, Render, XR, Tours

| ID | Capability | Lamna | Infurnia | Gap | Evidence | Lag / note |
|---|---|---:|---:|---:|---|---|
| V1 | Multi-viewport | 4.0 | 3.5 | +0.5 | `CenterStage`, split/triple modes | Lead. |
| V2 | Walkthrough camera | 3.0 | 3.0 | 0.0 | `Preview3D` | Parity. |
| V3 | Realtime PBR materials | 3.0 | 3.0 | 0.0 | three.js pipeline | Parity; both below Enscape/Lumion. |
| V4 | Cloud render queue and credits | 3.8 | 4.5 | -0.7 | `RenderPanel`, `render.ts`, credits pricing | Lag in production render polish/quality. |
| V5 | Bake view/precompute | 3.2 | 3.5 | -0.3 | `BakeViewPanel`, `bake.ts`, `jobs/bake.ts` | First-slice; worker must persist baked assets reliably. |
| V6 | Native Quest/VR app | 2.0 | 4.0 | -2.0 | WebXR-first roadmap, no native app | Major intentional lag, gated by revenue. |
| V7 | WebXR/phone AR | 3.8 | 2.0 | +1.8 | `ShareInRoomAR`, `model-viewer`, `ar.glb/usdz` | Lead, but USDZ pipeline is partial. |
| V8 | Photometric lux/CRI report | 3.5 | 0.0 | +3.5 | `photometric-report`, IES profiles | Clear lead. |
| V9 | Decor stylepacks/autoplace | 3.2 | 2.5 | +0.7 | stylepacks and decor autoplace | Lead but library breadth can grow. |
| V10 | Pano design tours | 3.8 | 4.0 | -0.2 | `DesignToursPanel`, `TourPlayer`, `share-tour` | Near parity; authoring polish remains. |

### 4. Sharing, Collaboration, Client Review

| ID | Capability | Lamna | Infurnia | Gap | Evidence | Lag / note |
|---|---|---:|---:|---:|---|---|
| S1 | Public web share | 4.0 | 4.0 | 0.0 | `share.tsx`, `SharePanel`, `Preview3D` | Parity. |
| S2 | Branded share shell | 4.0 | 2.0 | +2.0 | `PublicShareShell`, `ShareBrandChip`, branding admin | Lead. |
| S3 | Public tour share | 4.0 | 4.0 | 0.0 | `share-tour.tsx`, token scope `tour` | Parity. |
| S4 | Realtime co-design/presence | 3.5 | 2.0 | +1.5 | `DesignPresenceProvider`, presence overlays | Lead. |
| S5 | Comments/anchors | 3.5 | 3.0 | +0.5 | `CommentsPanel`, server comments | Small lead. |
| S6 | Lock/unlock/takeover | 4.0 | 3.0 | +1.0 | `design-locks`, heartbeat/stale takeover | Lead. |
| S7 | Quote share/e-sign | 4.0 | 3.0 | +1.0 | `share-quote`, `QuoteAcceptance`, SVG/PNG signature | Lead. |

### 5. Documentation and Interop

| ID | Capability | Lamna | Infurnia | Gap | Evidence | Lag / note |
|---|---|---:|---:|---:|---|---|
| D1 | Auto plans/elevations/sections | 3.5 | 4.0 | -0.5 | `SheetsPanel`, `workingDrawingSheets` | Still needs richer pagination/titleblock polish. |
| D2 | Working drawing PDF set | 3.3 | 4.0 | -0.7 | sheet PDF export, ZIP, schedules | Lag in fully customer-ready multi-page sets. |
| D3 | Schedules | 4.0 | 3.5 | +0.5 | door/window/hardware/appliance/light/module schedules | Lead. |
| D4 | BOQ/BOM | 4.0 | 4.0 | 0.0 | cutlist, quote, labels, schedules | Parity. |
| D5 | Native DWG export/round-trip | 3.0 | 3.5 | -0.5 | DXF/DWG path, ODA command optional | Lag: blocks and CAD matrix remain manual. |
| D6 | IFC4 export | 4.0 | 0.0 | +4.0 | `ifcExport`, versioned IFC endpoint | Major lead. |
| D7 | IFC import/round-trip | 3.0 | 0.0 | +3.0 | server `ifc-import`, parametric `ifcImport`; `packages/ifc-import` stub | Lead vs Infurnia, but full GUID round-trip still open. |
| D8 | DXF export/import | 3.5 | 2.5 | +1.0 | `packages/dwg`, `dxf.ts`, tests | Lead. |
| D9 | `.blend` export/import | 3.0 | 3.5 | -0.5 | Blender route/worker, env-dependent | Slight lag; operationally dependent on Blender path. |
| D10 | Presentation deck | 3.0 | 4.0 | -1.0 | `presentationDeck.ts`, Sheets button | First-slice; no actual plan/render thumbnails yet. |
| D11 | Revision verification on exports | 3.2 | 2.5 | +0.7 | label verify route/page, CSV/CNC/quote metadata | Lead but version ID propagation is optional. |

### 6. Quote, Manufacturing, MES

| ID | Capability | Lamna | Infurnia | Gap | Evidence | Lag / note |
|---|---|---:|---:|---:|---|---|
| Q1 | Quote engine/rules/revisions/e-sign | 4.0 | 3.0 | +1.0 | `QuotePanel`, `quote.service`, public accept | Lead. |
| Q2 | Manufacturing rules builder | 3.7 | 4.0 | -0.3 | `MfgRulesPanel`, nested predicates, block publish | Slight lag in shop-tested rule breadth. |
| Q3 | Cutlist generation | 4.0 | 4.0 | 0.0 | `cutlist`, golden tests | Parity. |
| Q4 | Nesting/utilization/remnants | 3.5 | 4.0 | -0.5 | `nesting`, manufacturing route | Slight lag in board layout production UX. |
| Q5 | CNC output formats | 3.8 | 4.0 | -0.2 | CIX/MPR/PGMX/CSV/Felder/G-code, `CNC_EXPORT_FORMATS` | Near parity; needs machine validation. |
| Q6 | Panel labels and sawing order | 3.7 | 4.0 | -0.3 | labels PDF, revision QR, sawing appendix | Near parity. |
| Q7 | Production Design gate/WO publish | 4.0 | 4.0 | 0.0 | `ProductionDesign`, verify-publish, drift | Parity. |
| Q8 | Hard block on rule failures | 4.0 | 3.5 | +0.5 | publish-block reasons and WO gate | Lead. |
| Q9 | WO artifacts/pack manifest/download all | 4.0 | 4.0 | 0.0 | Production and station artifacts | Parity. |
| Q10 | Exploded assembly view/PDF | 3.0 | 4.0 | -1.0 | `assemblyPdf`, `explodedView` | Lag. First-slice PDF only; no linked interactive station UX. |
| Q11 | MES usage billing | 3.0 | 4.0 | -1.0 | `MesUsageRecord`, admin usage, WO events | Lag. Missing panel-sawn shop-floor path. |

### 7. Admin, Ops, Ecosystem

| ID | Capability | Lamna | Infurnia | Gap | Evidence | Lag / note |
|---|---|---:|---:|---:|---|---|
| A1 | Admin shell | 3.8 | 4.0 | -0.2 | `/admin/*`, AdminNav, overview, users, catalog, webhooks | Near parity; billing/settings pages need depth. |
| A2 | Users/roles | 3.5 | 4.0 | -0.5 | `auth.ts`, admin users | Slight lag in enterprise IAM/SSO polish. |
| A3 | Project hub/WIP pipeline | 3.5 | 4.0 | -0.5 | `ProjectHubPanel`, pipeline stages | Slight lag in live manager analytics. |
| A4 | Sales channels | 3.8 | 4.0 | -0.2 | sales-channel admin/API | Near parity. |
| A5 | Billing/subscription admin | 2.5 | 4.0 | -1.5 | render credits and MES usage only | Lag. Needs real billing provider/subscription UX. |
| A6 | Audit log | 3.0 | 3.0 | 0.0 | admin audit, audit service | Parity/basic. |
| A7 | Notifications/webhooks | 4.0 | 2.0 | +2.0 | signed webhooks, examples, delivery retry | Lead. |
| A8 | Self-host/deploy | 4.0 | 0.0 | +4.0 | Helm, Docker Compose, docs | Major lead. |

### 8. API, Mobile, Reliability

| ID | Capability | Lamna | Infurnia | Gap | Evidence | Lag / note |
|---|---|---:|---:|---:|---|---|
| P1 | REST API/OpenAPI | 3.8 | 3.5 | +0.3 | OpenAPI generated, parity check, API routes | Slight lead. |
| P2 | Signed webhooks | 4.0 | 0.0 | +4.0 | subscriptions, HMAC, retry, examples | Major lead. |
| P3 | API client/SDK | 2.5 | 3.0 | -0.5 | `packages/api-client` small fetch helpers | Lag. Needs generated/client SDK breadth. |
| P4 | Mobile native designer | 2.0 | 2.0 | 0.0 | Expo app, WebViews, measure placeholder | Parity only because Infurnia is VR-first; real mobile designer missing. |
| P5 | Phone AR | 3.5 | 2.0 | +1.5 | `ShareInRoomAR`, GLB/USDZ endpoints | Lead; pipeline partial. |
| P6 | Browser support | 4.0 | 3.0 | +1.0 | web app not Chrome-only by policy | Lead. |
| R1 | Metrics/ops | 4.0 | 2.0 | +2.0 | `/metrics`, ops logs | Lead. |
| R2 | Pilot smoke/golden tests | 4.0 | unknown | n/a | `test:pilot-smoke`, golden manufacturing, catalog volume | Strong. |
| R3 | Rate limits/share safety | 4.0 | 3.0 | +1.0 | `RATE_LIMIT_SHARE_MAX`, token scopes | Lead. |

---

## Improvement Tracker - Where Lamna Still Lags

| ID | Priority | Capability | Gap | Problem | Next improvement | Suggested owner paths |
|---|---|---|---:|---|---|---|
| INF-LAG-01 | P0 | Native Quest / VR app | -2.0 | Infurnia has native Quest story; Lamna is WebXR-first. | Keep revenue gate, but prepare a read-only Quest feasibility spike and enterprise demo plan. | `web/src/components/preview3d`, `apps/mobile`, roadmap C6.1 |
| INF-LAG-02 | P0 | Billing/subscription admin | -1.5 | Admin billing is thinner than Infurnia's pricing/subscription surface. | Add subscription plan model, invoice/usage page, render/MES rollup, provider adapter. | `server/src/routes/v1/admin.ts`, `web/src/routes/admin-billing-page.tsx` |
| INF-LAG-03 | P0 | Generic 3D sketch / push-pull | -1.0 | Current massing and imported mesh push/pull do not feel like SketchUp-class free modeling. | Build face-pick, profile sketch, boolean history, and UX caps around arbitrary massing/imported meshes. | `web/src/components/preview3d`, `web/src/lib/meshPushPull.ts` |
| INF-LAG-04 | P0 | Multi-select / isolate / quick-hide UX | -1.0 | Layer hiding exists, but selection workflow is not as polished as Infurnia/Revit. | Add marquee multi-select, temporary hide/isolate set, selection chips, keyboard actions. | `web/src/components/floor-plan`, `workspace.store.ts` |
| INF-LAG-05 | P0 | Wardrobe internal editor | -1.0 | Shelves/drawers exist, but full wardrobe hardware/internal detail trails Infurnia. | Add hangers, dividers, internal lights, ventilation/grill placement, mirrored/glass shutter detail. | `packages/types/src/design.ts`, `web/src/components/workspace/inspector` |
| INF-LAG-06 | P0 | Exploded assembly and packaging | -1.0 | PDF exists, but interactive 3D and station/production linking are not complete. | Add per-module explode slider in `Preview3D`, station link, QR from labels to assembly view. | `web/src/components/preview3d`, `web/src/routes/station.tsx` |
| INF-LAG-07 | P0 | MES per-panel shop-floor events | -1.0 | MES usage records WO/transitions/render, but not real panel-sawn events. | Add station action `panel.cut` / `panel.sawn`, barcode/label scan path, monthly rollups by project. | `server/src/routes/v1/work-orders.ts`, `station.tsx`, `mes-usage.service.ts` |
| INF-LAG-08 | P1 | Presentation deck richness | -1.0 | Presentation PDF is first-slice, no live plan/render thumbnails yet. | Embed plan preview, latest render images, BOQ summary, quote totals, org branding and cover layouts. | `web/src/services/presentationDeck.ts`, `SheetsPanel.tsx` |
| INF-LAG-09 | P1 | Component Designer ergonomics | -0.8 | Functional but not Cabinet Vision/Infurnia-level authoring workflow. | Add visual param editor, validation, preview variants, publish/review/version flow. | `web/src/routes/component-designer.tsx`, `custom-modules` |
| INF-LAG-10 | P1 | Custom asset ingest | -0.8 | GLB path is stronger than `.skp`/`.blend` ingest UX. | Harden SKP/BLEND imports, conversion queue status, thumbnails, catalog publish from imports. | `server/src/routes/v1/imports.ts`, `blender-convert.ts`, `CatalogPanel.tsx` |
| INF-LAG-11 | P1 | Native DWG/blocks | -0.5 | DXF is strong; binary DWG and blocks remain external/partial. | Add block/INSERT round-trip, ODA matrix automation, CI fixture when `DWG_EXPORT_ODA_CMD` set. | `packages/dwg`, `docs/dwg.md`, `server/src/routes/v1/dxf.ts` |
| INF-LAG-12 | P1 | Render production polish | -0.7 | UI/credits exist, but quality/infra depend on Blender/Redis and worker setup. | Add render worker health, bake output verification, thumbnail gallery, deterministic failure retry UX. | `server/src/worker/render-worker.ts`, `RenderPanel.tsx`, `bake.ts` |
| INF-LAG-13 | P1 | Open-BIM round-trip | +lead but incomplete | Infurnia lacks IFC, but Lamna's full importer/GUID map is still open. | Implement real `packages/ifc-import`, stable GUID map, round-trip golden tests, Revit/SketchUp plugin code. | `packages/ifc-import`, `ifcExport.ts`, `addins/*` |
| INF-LAG-14 | P1 | SDK/API client breadth | -0.5 | `@lamna/api-client` is small fetch helper, not full public SDK. | Generate typed SDK from OpenAPI, publish examples, add auth/session helpers. | `packages/api-client`, `server/src/openapi` |
| INF-LAG-15 | P2 | AI assist implementation | future | AI panel and route are stubs. | Wire provider adapters for Ollama/OpenAI/Anthropic, write audit entries, and mutate design through undo-safe commands. | `server/src/routes/v1/ai.ts`, `AiAssistPanel.tsx`, `sketchToWalls.ts` |
| INF-LAG-16 | P2 | Mobile native designer/AR | 0.0 vs Infurnia, low absolute | Expo app is WebView-heavy and measure screen is placeholder. | Add native ARKit/ARCore measure-and-place for one catalog module, offline quote accept, push notifications. | `apps/mobile`, `packages/api-client` |

---

## Keep-Lead List

Do not regress these areas while closing lags:

- Constraint chips, advanced snaps, arc/partial-height/layered walls.
- Section planes and photometric reports.
- Per-face/per-edge cabinet finish and handle SKU mapping.
- Branded share, quote accept, public tours, phone AR.
- IFC/DXF direction, self-host story, signed webhooks, OpenAPI parity.
- Quote rule DSL, revisions, multi-currency, e-sign.
- Production design gate, WO drift, hard rule publish blocks.
- Catalog scope/channel/vendor registry model.

---

## Notes and Caveats

- Infurnia scores are based on public docs and marketing in `infurnia-capabilities-reference.md`; they may overstate actual product depth.
- Lamna scores are based on static code/docs scan, not a live QA walkthrough.
- Several `[x]` BI rows are first-slice. They count as category coverage but should not be treated as mature until customer workflow QA confirms them.
- `comparison/lamna-vs-infurnia-report.md` is now stale in several rows because many BI tickets have landed after it was written. This file is the newer re-baseline.

-- end --
