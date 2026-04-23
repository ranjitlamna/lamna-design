# Lamna Design — Master roadmap (design + manufacturing)

> **Purpose:** Close gaps vs [`infurnia-capabilities-reference.md`](./infurnia-capabilities-reference.md) and exceed Infurnia on measurable dimensions (open BIM, rules, collab, self-host, integrations).  
> **Living doc:** Bump the **Revision** footer when you change scope or dates.  
> **Owners:** placeholders (`TBD`) — assign real names at kickoff.

**Revision:** 12 · **Created:** 2026-04-21 · **Last update:** 2026-04-21

### Phase A — implementation log (rolling)

| Date | IDs | Notes |
|------|-----|--------|
| 2026-04-21 | **G1 — pilot smoke** | **Automated run (PASS):** `npm run test:pilot-smoke` at repo root — Vitest drives `createApp()` + Supertest: `POST /designs` → `POST /work-orders` → `GET …/coverage?withDiff=1` (drift + `rowDiff`) → `POST …/cnc-bundle` (artifact) → `POST /render` → DB flip to `failed` → `POST …/render/:id/retry` → second job completes. **DB:** set `TEST_DATABASE_URL` to a disposable Postgres URL whose name/host contains `test` (see `server/test/global-setup.ts`). **`prisma db push --force-reset`** in global setup: from Cursor/agents, Prisma may require `PRISMA_USER_CONSENT_FOR_DANGEROUS_AI_ACTION` set to your explicit consent string for that wipe. |
| 2026-04-21 | **G1/G2 gate** | **Migration applied:** `RenderJob.payload` (and related) on deploy DB. **Automated audit:** `npm run audit:playbook` (`scripts/playbook-audit.mjs`) — P0-01…05 presence signals **DONE**. **G2 — Ops / API:** `/metrics` (Prometheus + optional `METRICS_TOKEN`), HTTP duration histogram, `logOpsEvent` on design create / quote revision save / WO create+transition+resync / share quote accept / render; **stricter rate limit** on `/api/v1/share/designs/*` via `RATE_LIMIT_SHARE_MAX`. **OpenAPI parity:** `npm run openapi:check`. **Pilot smoke (manual):** run once per release in staging — create design → publish WO (`POST /work-orders`) → open Production coverage with drift/diff (`withDiff`) → attach or download CNC bundle / labels → render retry with stored payload. |
| 2026-04-21 | **X2**, **B2+** | **X2 — Observability breadcrumbs:** `server/src/services/observability.service.ts` (`logOpsEvent` / `logOpsWarn`); **share** invalid-token warns on tour/design/accept; **render** enqueue info after audit. **B2+ — WO CNC artifact:** **`POST /work-orders/:id/cnc-bundle`** (`production`+): loads pinned `DesignVersion` (same as coverage), `buildCncBundleText`, writes `UPLOAD_DIR/work-orders/<woId>/cnc-bundle-r<rev>-<ts>.txt`, appends artifact `{ kind: cnc_bundle, url }` (absolute URL from request host). **`ArtifactSchema`** allows `cnc_bundle` + http(s) or root-relative URLs. **Web:** `useAttachCncBundleWorkOrder`, **Production** “Attach CNC bundle”; **Station** copy points at Production + artifacts PUT. |
| 2026-04-21 | **B2** | **CNC exports (feature-flag):** `packages/parametric` adds `cncFormats.ts` — **`rowToPgmx`** (`.pgmx` stub XML) + **`buildMachineCamCsv`** + `CNC_BUNDLE_FORMATS` / `isCncBundleFormat`; **`pgmx`** vendor in `POSTPROCESSORS`. **Server:** `CNC_EXPORT_FORMATS` env (`*` or comma list; empty = off in prod, dev default `cix,mpr,pgmx,csv`), `server/src/services/cnc/cnc-bundle.service.ts`, **`GET /cnc/formats`** + **`POST /cnc/bundle`** (`server/src/routes/v1/cnc.ts`). **Web:** `downloadServerCncBundle` in `services/cnc.ts`; **CutlistPanel** + **Manufacturing** “API CAM” download. |
| 2026-04-21 | **B1**, **B3** | **B1 — Nesting:** `nestPanels` returns `summary` (overall sheet utilisation, placed rect count, unplaced count, board vs placed mm²) plus per-sheet `remnants[]` (significant free rectangles / off-cut hints). **`POST /v1/nesting`** returns the full `NestingResult` (fixes prior flattened shape vs `BoardLayout`). **Manufacturing** shows roll-up + remnant list per board. **B3 — WO shop outputs:** **Production** sidebar adds **Pack manifest (CSV)** + **Labels PDF** from pinned coverage snapshot + link to **`/manufacturing/:designId`** for nesting. |
| 2026-04-21 | **B4**, **B5**, **X1** | **B4 — WO vs live design:** `GET /work-orders` joins `design.currentVersion.revision`; `GET /work-orders/:id/coverage` evaluates mfg rules on the **pinned** `DesignVersion` snapshot (not only live head), returns `drift`, `liveSummary`, `publishBlocked`, and slim `enriched` rows. **Production** + **Station** show live vs pinned revision and drift. **B5 — Hard WO gate:** `MfgEffect.blockPublish` + `publishBlockReasons` on enriched rows; `POST /work-orders` rejects when any panel is blocked (**no** `force` bypass). Review flags still gate unless `force=true`. **X1:** `goldenManufacturing.test.ts` — cutlist panel-name snapshot + minimal IFC smoke (`IFCPROJECT` / `IFCBUILDING` / `IFCFURNISHINGELEMENT`). **CutlistPanel** + **MfgRulesPanel** surface WO-block vs review. |
| 2026-04-21 | **A6.1**, **A4.2**, **A1.1** | **A6.1 — Catalog defaults:** `catalogDropModuleStyle()` + `hasCatalogPlacementDefaults` includes door style; **FloorPlan** drag-drop and **FurnishTool** now apply the same K&W + per-face/edge + `defaultDoorStyle` path as **CatalogPanel**. **`fillRow`** (`rowFill`) merges `applyCatalogModuleDefaults` on each generated module. **A4.2 — Lock request:** notifications use kind `design.lock.request`; **`NotificationToastBridge`** toasts unread lock requests; **`useNotifications`** refetches on tab focus/visibility; **`useRequestLockRelease`** invalidates the feed after POST. **A1.1 — Sun in Blender:** `blenderSunFromDesignState()` in `@lamna/parametric` / `daylight.ts` merges `world.lat`/`lon`/`northRotationDeg` into `sun` before `sunDirection`; **`blender-renderer`** `projectStateToScene` feeds `lighting.sun` from design JSON. **WorldSitePanel** copy documents server merge. |
| 2026-04-21 | **A1.3** (cutlist/labels/quote), **A5.1**, **A5.2** | **Exports + display unit:** `@lamna/parametric` adds `exportLengthFormat.ts` + `CutlistCsvOptions.displayUnit` — human CSV keeps mm columns, optional `#` comment + `Thick_disp`/`Width_disp`/`Length_disp` from workspace unit. **CutlistPanel** passes `displayLengthUnit`. **Labels PDF** shows formatted L×W×T + second line `Model: … mm` when unit ≠ mm. **Quote PDF** optional `displayLengthNote` under Scope from cutlist export path. **Quote + rules:** `MfgPredicateEditor.tsx` shared by **Mfg Rules** + **Quote** panel; Quote adds live **rule vs selected module** preview (first cutlist row `contextFor`), scratch AND/OR tree, **Add rule to design**, **Open Mfg Rules**. |
| 2026-04-21 | **A3.2**, **A7.1**, **A7.2** | **Branded tour shell:** `share-tour.tsx` top overlay uses `ShareBrandChip` (org logo / tour title / tagline) like read-only design share. **WO revision pin:** `WorkOrder.pinnedDesignRevision` (nullable) set on `POST /work-orders` from design `currentVersion.revision`; migration `20260421140000_work_order_pinned_revision`. Shown on **Production** detail + **Station** header. **Station “Open all”** opens every artifact URL in a new tab (batch download without new deps). **Production filter:** search box filters flagged + enriched cutlist rows by panel label. |
| 2026-04-21 | **A3.1** | **Public tour share:** `scope: tour` + `tourId` on `POST /share/designs/:id`; HMAC token body `…\|tour\|<tourId>` (legacy 4-part unchanged). `GET /share/designs/:id/tours/:tourId` returns `{ tour, branding, … }` only; full design `GET` + quote **accept** reject tour tokens. Web: `/share/:id/tour/:tourId?t=` + `share-tour.tsx` (`TourPlayer`, absolute `panoUrl`); **Design tours** panel **Public link**. |
| 2026-04-21 | **A1.2** | **Plot import:** GeoJSON (WGS84 → local mm via centroid tangent plane, or raw mm) + ASCII **DXF** closed LWPOLYLINE on SITE/PLOT/BOUNDARY-style layers → `world.plotPolygon`. `@lamna/dwg` adds `plotPolylines` + `firstSitePlotPolygon()`. `patchWorld` clears keys when set to `undefined`. |
| 2026-04-21 | **A2.2** | Render job list shows `error` text + **Retry** (re-enqueues with current panel settings; credits charged again). |
| 2026-04-21 | **A2.1**, **A4.1**, **A1.1** (MVP) | `blender-render.py` honours `--pano-resolution` (4k/6k/8k); `renderWithBlender` + BullMQ worker pass `engine`, `lighting`, `panoResolution`; `/render` credits scale with pano tier; `RenderPanel` sends `panoResolution` for panos only. **Lock:** `POST …/lock/takeover` + `DESIGN_LOCK_STALE_MINUTES` (default 5); admins may always take over; normalised lock POST JSON to `{ designId, … }`; **heartbeat** every 2 min while holder edits so stale ≠ idle timeout. **World:** `WorldSitePanel` dock + `setWorld` / `patchWorld` on design store. |

---

## 1. Scorecard (quarterly)

Rate each **0–5** (0 = missing, 5 = best-in-class for target segment). Review every quarter; block “Phase complete” if any row &lt; target.

| Dimension | Phase A target | Phase B target | Phase C target |
|-----------|----------------|----------------|----------------|
| Design CAD (draft, snap, dims) | ≥3.5 | ≥4 | ≥4.5 |
| 3D / BIM (geometry, sections, IFC) | ≥3.5 | ≥4 | ≥4.5 |
| Viz & render (pano, bake, queue) | ≥3.5 | ≥4 | ≥4.5 |
| Catalog & ecosystem | ≥3.5 | ≥4 | ≥4.5 |
| Collab, lock, share, tours | ≥3.5 | ≥4 | ≥4.5 |
| Quote & commerce | ≥3.5 | ≥4 | ≥4.5 |
| Cutlist & nesting | ≥3 | ≥4.5 | ≥5 |
| CNC / MES / WO | ≥3 | ≥4.5 | ≥5 |
| Admin, API, ops | ≥3 | ≥3.5 | ≥4.5 |
| Mobile / VR | ≥2 | ≥3 | ≥4 |
| Reliability & perf | ≥3 | ≥4 | ≥4.5 |
| Onboarding & docs | ≥3 | ≥3.5 | ≥4 |

**Differentiators (do not regress):** deterministic quote engine, nested rule groups, multi-currency, IFC4 + stable GUIDs, DXF/GLB/`.blend`, Yjs presence, self-host story, vendor hardware JSON packs in repo.

---

## 2. Phase overview

| Phase | Horizon | Theme |
|-------|---------|--------|
| **A** | 0–3 mo | Parity **shell**: every Infurnia *category* has a shippable surface |
| **B** | 3–9 mo | **Manufacturing depth**: nesting, CNC breadth, WO/MES operator UX |
| **C** | 9–18 mo | **Ecosystem & scale**: channels, API/webhooks, mobile, org templates |
| **D** | Ongoing | **BIM & design excellence**: IFC depth, CAD parity, component designer |

---

## 3. Phase A (0–3 months) — detailed backlog

**Program owner:** TBD · **Exit:** scorecard row minimum **≥3.5** everywhere; no “missing” category.

### A1 — World, buildings, units

| ID | Deliverable | Owner | Primary areas / stubs |
|----|-------------|-------|------------------------|
| A1.1 | **World panel** — north rotation, lat/lon (or stub), link to sun | Squad Design | `packages/types` `WorldSchema`, `SunSchema`; new panel under `web/src/components/workspace/panels/`; consume in Blender/sun if already wired |
| A1.2 | **Plot import** — GeoJSON + DXF footprint → `world` / site | Squad Design | `server/src/routes/v1/dxf.ts`, tracing; `design.store` / merge into `state.world` |
| A1.3 | **Global units** — mm / cm / m / ft-in toggle; labels + exports | Squad Design | `workspace.store` or `design.store`; format helpers; export headers in `packages/parametric`, server render metadata |

### A2 — Render pipeline honesty

| ID | Deliverable | Owner | Primary areas / stubs |
|----|-------------|-------|------------------------|
| A2.1 | Honour **`panoResolution`** (and resolution tiers) in Blender script | Squad Viz | `server/scripts/blender-render.py`; `server/src/services/blender-renderer.ts`; `web` render panel props |
| A2.2 | Job status UX — failed job reason, retry | Squad Viz | `server/src/routes/v1/render.ts`, `render-queue.service.ts`, web hooks/components |

### A3 — Public share & tours

| ID | Deliverable | Owner | Primary areas / stubs |
|----|-------------|-------|------------------------|
| A3.1 | **Token tour route** — fullscreen `TourPlayer`, no dock | Squad Viz | `server/src/routes/v1/public-share.ts` (extend); new `web` route e.g. `routes/share-tour.tsx`; reuse `TourPlayer` |
| A3.2 | Branded minimal shell (logo/colours from `getBranding`) | Squad Platform | `branding.service.ts`; share layout component |

### A4 — Lock policy & collab safety

| ID | Deliverable | Owner | Primary areas / stubs |
|----|-------------|-------|------------------------|
| A4.1 | Take-over only if **stale &gt; N min** OR lock holder release | Squad Platform | `server/src/routes/v1/design-locks.ts`; align with `lockedAt` in schema |
| A4.2 | Optional “request release” notification | Squad Platform | `notifications.service.ts`; web toast + bell |

### A5 — Quote & manufacturing rules UI

| ID | Deliverable | Owner | Primary areas / stubs |
|----|-------------|-------|------------------------|
| A5.1 | Visual **AND/OR** rule builder bound to existing AST | Squad Mfg | `web` `QuotePanel` / quote editor; `@lamna/parametric` mfgRules evaluator types |
| A5.2 | Live preview: selected module → matching rules | Squad Mfg | Inspector side panel or quote tab |

### A6 — Catalog defaults on drop

| ID | Deliverable | Owner | Primary areas / stubs |
|----|-------------|-------|------------------------|
| A6.1 | Per-face / per-edge defaults on **catalog row** | Squad Design | `CatalogPanel.tsx`; catalog types; merge on `addModule` / furnish tool |

### A7 — MES / WO operator slice v1

| ID | Deliverable | Owner | Primary areas / stubs |
|----|-------------|-------|------------------------|
| A7.1 | WO detail: artifact list, **download all**, revision pin | Squad Mfg | `server/src/routes/v1/work-orders.ts`; new or extended `web` route |
| A7.2 | Panel search by id / label from cutlist payload | Squad Mfg | Cutlist export shape; WO UI table |

---

## 4. Phase B (3–9 months)

**Exit:** pilot factory (1–2 sites) runs WO end-to-end; scorecard **cutlist/nesting/CNC/MES ≥4.5**.

| ID | Deliverable | Owner | Primary areas / stubs |
|----|-------------|-------|------------------------|
| B1 | Nesting utilisation %, remnant hints | Squad Mfg | `server/src/routes/v1/nesting.ts`; nesting lib / service |
| B2 | CNC exports by priority (feature-flag): `.mpr`, `.cix`, `.pgmx`, CSV | Squad Mfg | New `server/src/services/cnc/`; WO `kind` enum in `work-orders.ts` |
| B3 | Panel label PDF + pack manifest | Squad Mfg | Labels generator; link from WO |
| B4 | **Production revision** — publish snapshot; WO immutable pin; diff vs live | Squad Platform | `designs` revisions; WO schema |
| B5 | Block WO publish on **hard rule failures** | Squad Mfg | `mfgRules` eval at publish time |

---

## 5. Phase C (9–18 months)

**Exit:** enterprise checklist (SSO stub if needed, audit log, OpenAPI, webhooks).

| ID | Deliverable | Owner | Primary areas / stubs |
|----|-------------|-------|------------------------|
| C1 | Regional / channel catalog visibility + pricing | Squad Platform | `catalog` routes; `admin` |
| C2 | Vendor pack version pinning per org | Squad Platform | `vendor-hardware`; org settings |
| C3 | Template manager (roles, audit) | Squad Platform | `design-templates.ts`; web admin |
| C4 | OpenAPI publish + **signed webhooks** (WO, quote, design) | Squad Platform | `server/src/routes/v1`, new `webhooks` module |
| C5 | Expo app: login, read-only design, `TourPlayer`, accept signature | Squad Mobile | New `apps/mobile` or `mobile/` scaffold |
| C6 | Native Quest **only** if revenue requires — else WebXR first | Squad Viz | `Preview3D` XR store |

---

## 6. Phase D (ongoing) — BIM & design excellence

| ID | Deliverable | Owner | Primary areas / stubs |
|----|-------------|-------|------------------------|
| D1 | IFC: curved-wall openings, door swing geometry | Squad BIM | `packages/parametric/src/ifcExport.ts` |
| D2 | IFC: IfcSpace / classification / Psets for BOQ | Squad BIM | `ifcExport.ts`; types |
| D3 | Auto-dimension all walls + openings | Squad Design | Floor plan dimension tool; room loop |
| D4 | Isolate / quick-hide by layer | Squad Design | `layers` / `layerSets`; canvas filters |
| D5 | **Component designer** — param cabinet → org catalog | Squad Design | `custom-modules`; catalog schema |

---

## 7. Cross-cutting (all phases)

| ID | Deliverable | Owner | Notes |
|----|-------------|-------|--------|
| X1 | Golden designs in CI — IFC + cutlist snapshot tests | Squad Platform | `packages/parametric` tests; sample fixtures |
| X2 | Observability — render queue, WO gen, share errors | Squad Platform | Logging/metrics middleware |
| X3 | Update [`infurnia-capabilities-reference.md`](./infurnia-capabilities-reference.md) scrape date when marketing changes | PM | Keeps baseline honest |
| X4 | Release notes → internal “Lamna vs Infurnia” delta sheet | PM | One-pager per release |

---

## 8. Squad → repo map (quick reference)

| Squad | Typical paths |
|-------|-----------------|
| **Design** | `web/src/components/floor-plan/`, `web/src/components/workspace/panels/`, `web/src/stores/design.store.ts` |
| **Viz** | `web/src/components/preview3d/`, `web/src/components/workspace/tour/`, `server/scripts/blender-*.py`, `server/src/services/blender-*.ts` |
| **Mfg** | `packages/parametric/`, `server/src/routes/v1/nesting.ts`, `work-orders.ts`, `quotes.ts` |
| **BIM** | `packages/parametric/src/ifcExport.ts`, `server/src/routes/v1/ifc.ts` |
| **Platform** | `server/src/routes/v1/admin.ts`, `auth.ts`, `public-share.ts`, `design-locks.ts`, `notifications.ts` |

---

## 9. Risk register (short)

| Risk | Mitigation |
|------|------------|
| CNC format long tail | Feature flags + customer-prioritised backlog |
| SKU volume vs Infurnia | Importers + org catalog + param templates, not manual cloning |
| Native Quest scope creep | WebXR + share-first; Quest app only for closed deals |
| IFC complexity | Incremental exports + golden-file CI |

---

## Document control

| Version | Date | Notes |
|---------|------|--------|
| 1 | 2026-04-21 | Initial roadmap from Infurnia gap analysis |
| 2 | 2026-04-21 | Phase A batch: A2.1 pano res, A4.1 lock takeover, A1.1 world panel |
| 3 | 2026-04-21 | Phase A rolling log: A3.1 tour share, A1.2 plot import, A2.2 render retry, A2.1/A4.1/A1.1 batch |
| 4 | 2026-04-21 | A3.2 tour branding chip; A7.1 WO pinned revision; A7.2 coverage filter + station open-all |
| 5 | 2026-04-21 | A1.3 export display units; A5.1/A5.2 Quote panel + shared Mfg predicate editor + live rule preview |
| 6 | 2026-04-21 | A6.1 catalog drop parity + rowFill defaults; A4.2 lock-request toasts + notification refetch; A1.1 Blender sun from sun+world merge |
| 7 | 2026-04-21 | Phase B slice: B4 pin-aware WO coverage + drift UI; B5 `blockPublish` hard gate; X1 golden cutlist + IFC smoke tests |
| 8 | 2026-04-21 | B1 nesting summary + remnant hints; B3 WO pack CSV + labels from Production; nesting API returns full `NestingResult` |
| 9 | 2026-04-21 | B2 server CNC bundle + PGMX + machine CSV; `CNC_EXPORT_FORMATS`; client “API CAM” actions |
| 10 | 2026-04-21 | Gate G1/G2 doc + audit script: `audit:playbook`; roadmap log row; playbook §10 release lines; Infurnia §12 Lamna delta note |
| 11 | 2026-04-21 | G1 pilot smoke: `test/pilot-smoke.test.ts` + `npm run test:pilot-smoke` (root + server workspace) |
