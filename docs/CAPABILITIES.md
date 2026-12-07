# Lamna Design — product capabilities

> **Single source of truth** for what the product does today.  
> **Open work:** [`BACKLOG.md`](BACKLOG.md) · **Progress / history:** [`TRACKER.md`](TRACKER.md)  
> **Last updated:** 2026-11-10 (QA leftovers)

Lamna Design is the **designer + production + shop-station canvas** for Indian modular factories. Auth, projects, stock, nest, labels, and MES SoR live in sibling **LamnaPlus**. This repo owns parametric geometry, design-time quote, drawings, CNC emit, and the factory-handoff pin.

**ICP:** design-build studio or modular factory that needs one path from room model → cutlist → Plus nest/labels → station scan → designer blocker.

**Do not add a fifth Sales or Warehouse shell.** Sales is a *mode* inside Designer (see BACKLOG `BI-INF-C5`). Warehouse is Admin catalogue.

---

## Table of contents

1. [Platform & access](#platform--access)
2. [Designer](#1-designer)
3. [Component Designer](#2-component-designer)
4. [Outputs, quote, cutlist](#3-outputs-quote-cutlist)
5. [Drawings & sheets](#4-drawings--sheets)
6. [Manufacturing & CNC](#5-manufacturing--cnc)
7. [Factory handoff](#6-factory-handoff)
8. [Production](#7-production)
9. [MES station](#8-mes-station)
10. [Admin](#9-admin)
11. [Share & public](#10-share--public)
12. [Render & lighting](#11-render--lighting)
13. [Interop](#12-interop)
14. [Shared packages](#13-shared-packages)
15. [Testing & deploy](#14-testing--deploy)
16. [Preview / not production-ready](#15-preview--not-production-ready)
17. [Industry parity (honest)](#16-industry-parity-honest)

---

## Platform & access

### Architecture

| Layer | Technology |
|-------|------------|
| Web | React 18, Vite, R3F, Konva, Zustand + zundo, TanStack Query |
| API | Express + Prisma (`server/`) |
| DB | PostgreSQL (SQLite acceptable for some local paths) |
| Realtime | WebSocket presence + Yjs rooms / floors / buildings. Debounced JSON snapshot into `DesignVersion` (not `yjs:` bytes) |
| Queue | BullMQ + Redis for photoreal render (optional) |
| Auth | Plus JWT **or** org API key (`Bearer lmk_…`, Admin → API keys) |
| SoR | LamnaPlus — org, project, nest, labels, production BOQ, MES scans |

Four portals in one SPA. Portal switcher in the top bar. Role gates: [`docs/portals.md`](portals.md).

| Portal | Prefix | Min role |
|--------|--------|----------|
| Designer | `/projects`, `/design/:id`, `/manufacturing/:id`, `/component-designer` | Authenticated |
| Production | `/production` | `production` |
| MES (Station) | `/station`, `/station/queue/:kind` | Authenticated / production for queues |
| Admin | `/admin/*` | `admin` |

### Authentication

- Login via Plus-compatible JWT (`JWT_SECRET` / `JWT_ALGORITHM` must match).
- Integrator keys: Admin → API keys mints `lmk_…` once (SHA-256 stored). `Authorization: Bearer lmk_…` on tabled `/api/v1`. Scopes `*` / `read` / `write` = HTTP method class, not resource ACLs. Per-key rate limit `RATE_LIMIT_API_KEY_MAX` (default 60/min).
- All tabled APIs (except public share / verify-label) sit behind `authMiddleware` + `orgId` from the JWT **or** API key.
- Public: `/share/:id`, `/share/:id/quote`, `/share/:id/tour/:tourId`, `/view/:designId`, `/verify-label/:id`.

### Systems of record (do not invert)

| Concern | SoR | Design does |
|---------|-----|-------------|
| Parametric modules, CD, drawings, design-time quote | **This repo** | Own UX; emit canonical `CutlistRow` |
| Nest / optimizer | **LamnaPlus** | Proxy `POST /api/v1/nesting` |
| Labels / QR | **LamnaPlus** | PDF from Plus-minted v1 payloads; **no local QR fallback** |
| Production BOQ | **LamnaPlus** | Proxy `GET /lamnaplus/projects/:id/boq-sections` |
| MES / `label.scan` | **Plus + Design webhooks** | Pin WO revision; consume scans; show blockers |
| Cutlist engine code | `@lamna/cutlist-engine` in Plus | `file:` consume; re-export via `@lamna/parametric` |

Contracts: `lamnaplus/docs/architecture/engine-consolidation/` (`adr-0001`, `cutlist-data-contract.md`, `label-qr-payload-spec.md`). Pointer: [`engine-consolidation.md`](engine-consolidation.md).

### Self-host

Compose + Helm: [`self-host.md`](self-host.md), [`self-host-factory.md`](self-host-factory.md). Factory smoke: `./scripts/factory-smoke.sh`.

---

## 1. Designer

| Route | `/design/:id` |
| Entry | `/projects` |

**Purpose:** Floor-plan + 3D room model, parametric cabinets, style, quote, drawings, publish.

- Blank design (no template) starts as a room named Room, 5000 × 4000 × 2700 mm, wall thickness 150. The new-design dialog prints that plan. Designs already saved keep their stored walls and room name.
- Door and window Entity Info millimetre fields show and commit whole millimetres. Click placement still stores the raw wall offset until that field is committed. The 50 mm step is the spinner and label-scrub, not a placement snap.

### Canvas

- 2D plan (Konva) + 3D preview (R3F). View modes: top / front / left / right / back / bottom.
- Tools: wall, **arc-wall** (3-point + VCB radius), door, window, column, beam, stair, module place, filler, CAD line, **extend / draft-arc / leader / area-tag**, move / rotate / scale + VCB.
- Keymap profiles: `lamna` | `sketchup`. Zoom extents, tool persistence. LAMNA `a` = draft-arc (SketchUp profile keeps polyline). The toolbar **Shortcuts** button, and **Download shortcuts** in the `?` dialog, save `lamna-keyboard-shortcuts.pdf` with both profiles.
- **Sales mode** (stage-bar toggle, SketchUp toolbar **Sales**, or `VITE_SALES_MODE=1`) keeps layout/fitout tools; hides draft/3D categories. Funnel strip: Import PDF → **Place run + quote** (kitchen-run kit + `QuoteRevision` + `quote.pdf`) → Queue 3 previews → Issue + share (`SalesFunnelStrip`). Not a timed 30-min SLA.
- 3D inference (`packages/parametric/src/infer3d.ts`) — midpoint, on-edge, perpendicular, Shift+arrow axis lock.
- Push/pull: **plain drag** on a pristine catalog/custom module (massing tool) updates W/H/D or custom panel `thick` via `commitParametricFacePull` and **never** writes `importMeshGeometry`. Interior shelf/divider/drawer-side thickness hits patch `customPanelsRaw.thick`. Catalog / custom **stay parametric even with Shift** (toast “Use Massing for freeform”). **CSG** (`importMeshGeometry`) only on an existing import mesh or **Shift+massing**. Inspector Right `+` / dim gizmo stay parametric AABB.
- 3D sketch (`sketch-3d`): rect / circle / arc / **pencil polyline** (dblclick or Enter to close). On a shutter/door front, a full-span H/V line **splits** `shutterFace` panel regions; a short stroke appends a groove (cutlist + elevation + PGMX). Stopped and bent grooves stay on the host shutter as depth- and width-specified front-face operations. The inspector exposes groove width, per-groove depth and per-region finish. Draw a shutter inlay on the face diagram by clicking corners or entering X/Y in millimetres from the lower left. A separately cut polygon keeps its outline in the rich PGMX export. The viewport and HD renderer share the finish polygons. New split and shaker presets use finish regions on a single routed door. Designers can issue individual regions as separate parts and set their stock thickness. Older designs preserve the per-tile stock setting. Else massing extrude (`massingProfile` polygon). UV loop must normalize as a contour (`archPanelContourFromUv`). Scribed filler (`Filler.scribed`) follows nearest wall polyline into cutlist contour (`scribeFiller.ts`).
- Constraints on design entities. Dimensions, angular dims, area tags, leader notes. A length lock on a closed room moves the walls that share that corner, including a wall drawn in reverse, and a second lock on the same wall replaces the first. A corner more than 0.1 mm away is left alone. A stem that sat on the middle of a wall and falls off after the shorten is reported. Plan dimensions that lay on the edited wall are rebuilt from the new length. Moving or deleting a door or window rebuilds that wall's measured chain; a written note stays. Wall Entity Info edits that centreline length directly, can keep end A or end B, and shows the inside and outside span for a centred wall of the same thickness. An axis-aligned room can be locked from finished inside width and depth: 3600 × 3000 inside with 150 mm walls locks the centrelines to 3750 × 3150. The plan labels each room with the centreline area and the clear area inside the wall faces (a 3600 × 3000 room with 150 mm walls is 10.80 m² on axis and 9.8325 m² inside). The worktop tool can be clicked on a base run: a straight run stays a rectangle, an L keeps the empty corner out, and a sink base stores a cutout on the worktop. Moving one of those bases rebuilds the top unless the outline was edited by hand.
- Background trace (image **or PDF first page** via `pdfjs-dist`). Floor tiling patterns. False ceiling (**custom polygon + cove strip** inspector; cove emits `LightFixture` `kind:'cove'`). Wall side treatments + **shape mask** (0–1 along/height).
- Multi-floor / rooms. **Floor settings** (slab mm / material / height / **elevation input** / optional `Floor.baseShape` polygon JSON). **Building clone / origin / rotation**. Room sheet: name, category, **W×D×H** (`roomSheetDims`), **floor finish id**, IBL, wall paint. Stylepacks. Kitchen & wardrobe wizard + run placement kits.
- Undo via zundo on `design.store`. Pattern array (grid and radial) is one history step. Autosave does not clear that history when the saved state already matches the store. A 3D face highlight clones the material so other modules that share the finish stay unlit.

### Design state (selected)

Persisted Zod in `packages/types/src/design.ts`:

- `Module` — `base` / `wall` / `corner` / `open` / `custom` / `massing`; carcass, shelves, drawers, wardrobe internals (`shelf` / `drawer` / `divisional-shutter` plus kit kinds), finishes, optional `shutterFace` (regions + grooves), `Leaf.shutterSystemSku` (hinged / sliding), `orderQuantity?` (default 1).
- `Wall`, `Door`, `WindowOpening`, `Column`, `Beam`, `Stair`.
- `SweepSolid` — room-level or **bound** (`bindTo` panel face or wall edge).
- `Workscope` + `activeWorkscopeId` — named room / floor / all subset for outputs.
- `MachineProfile` + keep-out rects (mixed `fraction` | `mm`).
- Lights, constraints, tiling, traces, CSG ops, custom panels. Adding a constraint solves it immediately. Moving a constrained wall solves again. Structure **Solve** still runs the same solver.

`moduleSignature` includes `activeWorkscopeId`, `orderQuantity`, sweep `bindTo`.

### Workscopes

Named scopes on `DesignState`. Outputs hub picker + **Scope this room**. Active scope filters cutlist, quote, sheets, BOQ preview, manufacturing route, `buildProductionRowsFromState`, `evaluateRulesForDesign`.

`generateCutlistFromState(state)` = active workscope + walls + keep-outs. Same room filter (`resolveWorkscopeRooms`) on schedules, unified BOQ, labels, DXF.

Pin `factory_handoff` may carry optional `scopeId` / `scopeName` (same pin scheme — no second pin).

### Bound sweeps

`SweepSolid.bindTo`:

- `{ kind: 'panel', moduleId, panelId, face }` — path 0–1 UV on face (empty path → full perimeter).
- `{ kind: 'wall', wallId, edge: 'top'|'bottom'|'start'|'end' }`.

Resolver: `packages/parametric/src/boundSweep.ts`. Bound sweeps emit **one** cutlist row `kind: 'profile'` (`runningMm` in `info`). Unbound plan sweeps still emit contoured panels (jaali path unchanged). Elevation feature kind `'profile'`. 3D: `SweepSolidMesh` resolves bind before mesh.

### Catalog & modules

- Components tray cards show an isometric cabinet. A photo replaces that drawing only when `thumbnailUrl` loads and is at least 8 px on each side. Built-in `/catalog-thumbs/*.webp` files are 1×1 placeholders, so they do not cover the drawing.
- Org catalog + accessory refs. Ozone / Ebco JSON vendor packs (`integrations/vendor-hardware/`). A new, duplicated, arrayed, or swapped placement of a retired or unresolved catalog item is refused on create, update, and collab save. The module already on the design stays. Only an admin can change `purchasingStatus`.
- Placed-module inspector **Save as SKU** → personal/org catalog via existing custom-module publish (no new route). `CatalogItem.ownerUserId` hides other users’ unpromoted personal SKUs (`?admin=all` for admins).
- Catalog / Interop uploads: `.glb` / `.gltf` / `.obj` / `.fbx` / `.skp` / `.blend`. Server `blender-convert.py` modes `import_obj` / `import_fbx` need `BLENDER_PATH`. For browser Catalogue OBJ uploads, select the OBJ, its single MTL and referenced PNG, JPEG or WebP texture files together. Lamna embeds local `map_Kd` images and retains `Kd`. Lit `Ns` approximates perceptual roughness as `(2 / (Ns + 2))^0.25` with zero metalness. Use a self-contained GLB for authored PBR materials.
- Inspector **shutter system SKU** per leaf (`SYS-HINGED` / `SYS-SLIDING`) → hardware schedule + track/profile cutlist.
- Org **Material** albedo JPEG/PNG (`POST /materials/:id/albedo`) → `pbr.albedo` on GET; 3D + Blender consume the URL. No Prisma column (file under `UPLOAD_DIR/materials/`).
- Asset packs: `GET/POST/DELETE /api/v1/asset-packs`, org `subscribedAssetPackIds`, signed remote manifests. Docs: [`asset-packs-authoring.md`](asset-packs-authoring.md), [`asset-packs-sdk.md`](asset-packs-sdk.md).
- Construction methods: Prisma `ConstructionMethod` + `/v1/construction-methods`; `MethodsPanel` in produce stage.
- Catalog carcass in 3D uses `panelsOf` even when a GLB URL exists. Pretty mesh only if `CatalogItem.displayOnlyModel` and exploded = 0. Massing stays extrude. Flag is Zod-only (API never sets it yet).
- Kitchen base and vanity height is the carcass only (Infurnia 8271714). A 720 mm base is 720 carcass + 100 mm skirting + 40 mm counter, then lifted 12 mm for floor tile (860 mm cabinet, 872 mm to the counter from the slab). Tall units, appliance towers, storage bases, shoe units, crockery, and dressers use the same plinth with no counter. Wall, suspended, loft, and TV back panels keep the typed height and add no pelmet. Wardrobe height includes a 100 mm wooden skirting: side panels run to the floor and only front and back skirting are cut (8473086). Partition panels sit on the 12 mm floor tile. False ceiling stays a room drop with cove, not a catalog carcass. Rolling-shutter bases are in the kitchen catalog at the Infurnia 720×560 size. A catalog carcass back is an 8 mm board set 12 mm in from the rear face (pull the board to change that setback; pull the rear face to change carcass depth). Shelves stop 40 mm behind the front and on the inner face of the back. Defaults are a 12 mm setback and an 8 mm back, so a 560 mm carcass gets a 500 mm shelf. A designer can change either number: setback 10 mm makes that shelf 502 mm, and a 6 mm back with that setback makes it 504 mm. Side clearance is 0.5 mm. Door cabinets get a shutter at 1 mm inset. Drawer cabinets get a 200 mm set: 85 mm front, 150 mm box, 13.5 mm runner gap, 8 mm bottom. Sinks use 100 mm top rails. Base and tall units cut a plinth. Sliding wardrobes are 600 mm deep, the shelf stops 100 mm behind the front, the sides extend 32 mm, and the top is 17 mm narrower. An L-shape or magic corner is an L in plan: the bounding square is the return (900 × 900 for a kitchen L) and each leg is the standard carcass depth (580 mm kitchen, 320 mm wall, 600 mm wardrobe). Blind corners stay a rectangle with a shutter and a fixed panel.

### Collaboration

Yjs rooms + floors + buildings maps LWW over a **shared** design socket (presence + updates). Nested `floor.rooms` / `building.floors` stay local. REST autosave remains the usual save path. Autosave marks saved only the client revision it sent; edits made during the request stay dirty and are written to `localStorage` (`lamna.designDraft.v1`) so a reopen on the same server revision can restore them. A newer server copy while the canvas is dirty shows **Load server copy**. A failed load with a local draft and a clean canvas shows the offline copy. Closing a wall loop inside the room being drawn does not spawn a second empty room. A partition with the same endpoints in the next room follows a length change, and door/window positions stay in world space. A kitchen run whose equal gap is over 100 mm asks before it places. A debounced server snapshot merges those maps into the JSON `DesignVersion` so a restart keeps edits that never reached REST. `yjs:` bytes are still not written (`parseState` expects JSON). Edit lock is advisory. A separate review/print workflow lock (`POST /designs/:id/workflow-lock`, reason `review` or `print`) freezes content writes and the canvas until the holder or an admin unlocks. It does not replace the advisory edit lock. Not Infurnia-grade persist co-edit.

### AI assist (flagged)

`POST /ai/assist` proxies to Plus LLM. `auto_layout_kitchen` returns `patches[]` (zundo). Sketch→walls **and openings** (`addDoor` / `addWindow`) via `sketch-vision` / Plus vision (`AI_PROVIDER`). PDF first page rasterised client-side before vision. Default `AI_PROVIDER=none` → preview banner, buttons disabled.

---

## 2. Component Designer

| Route | `/component-designer` |
| Role | `designer` |

**Purpose:** Author org SKU as panel solids + expressions; push to floor as `custom` module.

- Live 3D pane over `panelsOf` solids.
- Click solid → edit dim / expression.
- Push-to-floor stamps `customPanelsRaw`.
- Publish org SKU → place on canvas. Bake-off without a GLB is the intended path.

---

## 3. Outputs, quote, cutlist

### Outputs hub

Panel `outputs-hub`: quote, BOQ/schedules, cutlist, CNC, render, photometric, sheets, production verify, WO publish, MES events, **workscope picker**, factory-handoff **status chip** (unlinked / Plus down / pending verify / live cutlist blocked / released / released-drift / blocker). Chip prefers live publish blocks over a stale “Released”. Pin line shows Live r when drifted. Plus BOQ falls back to Design preview when Plus sections are ₹0. Opening a design from Projects binds `?lp=` to that Plus job. Live-sync also ticks after server hydrate (not only canvas `revision`) and creates space-items in the same pass as a new space. Same display name does not reuse one Plus space-item. A second Plus row whose description starts with that module id is deleted when the row has no cutlist panels. On project 24 the empty `mod-ld18-proof` 600 mm row was removed and the 650 mm row remained; both proof rows were then deleted. Design material names (`mdf-18`) resolve to Plus laminate+wood catalog rows (`mdf-18 MDF`). Shop-width demo gate is 1220 mm (legacy 500 mm leftover is canonicalized). Read-only **what the saw will get** (L×W grouped qty + edge band-per-edge + declared sheets) and Plus **label preset** picker (L12 / L30 / C70 = CUT-EASE-B15). No Infurnia `CutlistPreset` table. Generated working drawings are one elevation per wall. An empty section is skipped. Empty schedules go on an exception register. The PDF scale is `SCALE 1:n` only when the geometry fits the viewport; otherwise the label is NTS, with a 1000 mm scale bar when the scale is true. Plan doors and windows are drawn from `wallId`, `position`, and `width`.

### Quote

Design-time quote engine + org rule pack. Quote revisions; Razorpay payment links + e-sign relay to Plus when linked (`Design.lamnaPlusQuotationId`). Demo checkout when payments `provider: mock`. A material missing from `pricePerSqmByMaterial` is `rateStatus: 'missing'` and prints Missing. An approved 0 stays 0. The old silent ₹450 stand-in is gone. Manufacturing preview uses the same priced / zero / missing / fallback split.

Quote ↔ Plus BOQ **reconciliation report** lives in Outputs hub (`quote-boq-reconcile`, ±2 % / 0.02 m²). Extras listed, not compared to a live Plus after-release payload.

### Cutlist

- `generateCutlist(modules, keywords, sweeps, ctx?: { walls })` → `CutlistRow[]`.
- Additive row fields: `qty?`, `kind?: 'panel'|'profile'`, `cncRotation?: 0|90|180|270`.
- `Module.orderQuantity` → row `qty` (one row, no duplication). Plus-safe fallback: `expandCutlistQtyForFactory` / `copies * (qty ?? 1)` on label mint, Plus panel mapper, **and** release nest orchestration.
- Contour + rect `shape.holesMm` on Zod (CNC bundle keeps jaali holes).
- Cutlist panel + manufacturing route share `generateCutlistFromState`. **Finish** column = `cutlistFinishLabel` (material already face-aware; CSV unchanged).
- Nest: local preview OK when Plus down; **release + labels disabled** until reconnect. Production portal shows PD nest utilisation % (`pd-nest-util`). Org `Material.boardSizes` JSON (L×W×qty[]) drives Cutlist / manufacturing `boards[]` (Plus optimizer still has no `sheets[]`; qty is inventory hint). Release nest pulls Plus org offcuts (`offcutBoards`) then registers remnants. Fallback sheet 1220×2440 when catalog empty. Nest view labels Plus-stable **`A1`…** (`boardId` / persist `boardCode`), not `Board i+1`.
- Unified BOQ (`unifiedBoqSchedule`) merges panels + hardware + appliances + **materials** (m² + estimated sheets). `BoqSummaryBlock` `boq-materials-block`. Viewport `scheduleKind` includes `unified-boq` (F4). The finish schedule adds `Inside face (m2)` once per cabinet, from the interior panel faces. Shutters, drawer fronts, and the front role are not in that area. The decorative BOQ material stays the face finish.

---

## 4. Drawings & sheets

- Working drawing sheets (`workingDrawingSheets.ts`): plan, elevations, schedules, cover + index, org title-block templates.
- Elevation projector (`elevationProjection.ts`) over **panel solids + jaali + bound profiles + shutter-face grooves** + auto-dim chains (`autoDim.ts`). ElevationView **Auto-dim** persists `Wall.elevationDimensions` including hinge / handle / system32 centres. A wall elevation with room splits into a shutter band and an internal band. The section draws the stone slab and the sink gap, and the note ends on a blank fitter line. A unit can name its mechanism, shutter gap, mesh drawer, vents, and inside finish. A worktop can name the water stop, inset, retained slab, and fixing. Sockets are listed with their height above finished floor. Continuation pages repeat the room, sheet, revision, and scale. DXF import lists entities it does not convert.
- Publish drawing set: merged PDF (cover, index, plan, elevations, schedules). **Sign-off pack planner** one-clicks that set from Outputs hub (`publishSignOffPack.ts`). Every issued page shares one `issueId` + `linkedModelRevision` + title-block stamp. **Unissued** packs auto re-sample when the model revision moves (`maybeResampleSignOffOnOpen`); issued `issueId` PDFs stay frozen.
- `regenerateStaleSheets` exists. **Apply org template** (`applySignOffOrgTemplate`) swaps cover/footer/logo/client from `/branding` without rebuilding viewports.
- Unissued sheets **re-sample** from the live model; issued packs stay snapshots ([`drawings-export.md`](drawings-export.md)).
- DWG: [`dwg.md`](dwg.md). Native DWG geometry import `POST …/dwg-import`.

---

## 5. Manufacturing & CNC

| Route | `/manufacturing/:id` (`#boq` scrolls to Bill of Quantities; BOQ is the first full-width card, renders last) |
| Role | `designer` |

- Mfg rules panel + optional `MfgRule.script` (server `vm`, 50 ms). Textarea + `POST /mfg-rules/sandbox`.
- **Clamp keep-out:** seeds an SCM-style `MachineProfile` keep-out + `maxY` 1600 mm. `chooseCncRotation` skips any 0/90/180/270 whose post-rotation workpiece **W > maxY**, then requires holes/bores/dados/system32 miss keep-outs; else `factory.blocker` (message names `maxY` when that rule fires) + `publishBlockReasons`. Default demo 4-corner drills are **not** keep-out-checked.
- `rowToPgmx` always emits `cncRotation="0|90|180|270"`. CNC bundle `--- LAMNA-META ---` may include `cncRotation=…`. Labels: `info: cncRotation=N` when set.
- Postprocessors: Homag MPR, Biesse CIX, SCM PGMX, Felder `.nc`, G-code, **KDT / Nanxing `.ban`**, **Felder TPA `.tcn`**. Jaali holes → PGMX inner contours. Docs: [`jaali-pgmx-cnc.md`](jaali-pgmx-cnc.md), [`cnc-validation/`](cnc-validation/README.md). Plus-side P7 still owns factory 1-click `.NC` parity.
- Edgeband CSV bundle on WO. Saw layout appendix on CNC bundle.
- Nest machine selector: `beam-saw` | `panel-saw` | true-shape. Cut-sequence SVG in Cutlist + Manufacturing.
- Field kit: [`cnc-validation/OEM-FIELD-KIT.md`](cnc-validation/OEM-FIELD-KIT.md).

---

## 6. Factory handoff

**Publish to factory** (Outputs hub) chains:

1. `POST /api/v1/designs/:id/send-to-production` — pins pending `ProductionDesign` (`mode`: `shared` | `cloned`).
2. Plus release (cutlist, labels, WO).

`POST /designs/:id/release-to-factory` accepts `workscopeId`. WO lookup by `pinnedDesignRevision` **+** `scopeId`. The order is created as `draft` and stays `draft` after Plus returns a layout run id. `jobwork.status` of `cutting`, `shop_start`, or `started` moves that order to `cutting` only when the layout step is stored. A missing run leaves the order draft, and that status does not start cutting. Live cutlist replace requires the saved revision. Replacing a revision that already has a work order returns 409. A later revision leaves every issued revision's rows in place and inserts the new panels beside them. On Plus project 24, revision 8101 kept a 614 mm top while revision 8102 inserted a 624 mm top; those proof rows were deleted. A repeat label mint for `mod-ld05-proof|Top#1` and `mod-ld05-proof|Top#2` returned the same identifiers. A label lookup that returns 404 or 500 does not mint. On a drifted work order, Keep issued leaves the pin and Accept live moves it. Issued Plus panels stay either way. The release response includes an issue envelope (`lamna.issue.v1`) whose receipt is draft, failed, accepted, or superseded. A failed acknowledgement is stored as `failed` and is not reported as accepted. Retry stays on the same release key. A scanned label from another revision returns a retired disposition and does not cut another copy. A named hinge or runner without a signed hole table blocks issue and is not drilled from the catalogue name. Two sheets with the same finish and gauge keep their own stock ids. A withdrawn sheet stops issue. `GET /api/v1/lamnaplus/projects/:id/machining-zip?format=ban|tcn|xxl` downloads the Plus OEM zip. A section sheet names the wall, finish, hinge, fixing, service, drip, and skirting. The fitter line stays blank until someone signs it. The saw sheet prints the finished part beside the kerf-inclusive saw span. The reservation key is `org:design:revision:scope`, stored on `WorkOrder.releaseKey`. Each panel intent keeps that revision and a stable release line id. An edge code with no edge master is not sent. A material thickness does not attach to a catalog row that has no thickness. A new Plus material is created only when the Design catalog has one board size (`1220X2440`) and a wood token; catalog grain direction wins over the name. A Plus row that reports no board size is not used. Cutlist rows, hardware, and working drawings follow the active workscope. A per-module push sends that module's hardware only, with the construction method id and version on each line. An unresolved or retired catalogue variant cannot be placed. A later revision whose width, height, or depth moves by more than 0.5 mm asks for reapproval before a new factory issue. The cutlist names the saw blank after edge tape. A mixed grain group stays held until the operator accepts it. A failed release says it is not an accepted factory issue. A purchased hinge or runner is drilled only when one signed sheet binds a document digest, revision, datum, handedness, target part, and face, and every hole sits inside that panel. Two bindings for the same role block the issue. TANDEM-450 and BLUM-110 stay unresolved until a supplier sheet is attached. An offcut enters the nest only with an id and status available. Plus reserves that id after the nest uses it. A second order that loses the reservation replans without it, and an unused remnant stays available. The issue envelope stores the saw blank and a release identity. That identity hashes the lockfile, the render-script bytes, the migration SQL bytes, and the compiled parametric and cutlist bundles. A finished render job stores the same identity on its payload. A plain millimetre gauge and `CODE*gauge*width` are the same tape thickness. The saw blank adds that gauge. Unknown notation blocks the issue. A remnant reservation belongs to one issue token. The same token can retry a dropped commit. Another token cannot release or consume it. A commit that does not match the owner deletes that layout and releases the hold. A qualified hardware sheet is hashed from the stored file. A missing or replaced file blocks release before a work order. A retired label names the replacement revision. A save that is not acknowledged tells the designer the local edits are still on this computer. Copying a placed module checks the catalogue status before the copy is made. A later accepted revision marks each earlier accepted envelope superseded and leaves that envelope's content hash in place. Repeating the same revision does not create a second work order or a second layout. DXF plan export draws a column as a rectangle on the wall layer, in millimetres. A render retry charges again only when the job status is failed. A second retry of that same failed job returns the replacement already queued and does not debit again. A supplier code that contains a hyphen, such as `ABS-WHITE*2*22`, keeps its gauge in the nest. The issued saw blank adds that gauge and the nest packs the finished size minus that gauge. A bad edge string fails instead of packing the full finished size. A qualified hardware sheet is found by its digest in any attachment order. Release also reads a server-owned hole table for that digest, and an edited hole blocks the issue when the file bytes are unchanged. The release identity hashes every compiled JavaScript file in the parametric and cutlist builds. A production issue refuses an unbuilt engine. A printed part label states the saw command, the finished size, and the issue blank. The saw command is the finished size minus the tape. The issue blank adds the tape and is not a saw cut. For a 600×400 part with `ABS-WHITE*2*22` on the front only, the saw command is 600×398, the finished size is 600×400, and the issue blank is 600×402. The 4 mm gap is that 2 mm gauge added and subtracted. Kerf stays on the sheet footprint and is not a part trim. The QR code stays the finished size. A used remnant is committed only when the reservation token and the stored layout run both match. A different run is rejected and the stored run is left as it was.

Verify-publish stamps scope on PD-linked WO. Extra named scopes create **additional WOs** (same revision) with `WorkOrder.productionDesignId`. `ProductionDesign.workOrderId` stays unique as the **primary** pointer. List returns `workOrders[]` (id / state / scope). POST `/work-orders` still blocked once the primary is linked.

When `REQUIRE_PRODUCTION_DESIGN_FOR_WO=1`, `POST /work-orders` is rejected; WOs only via verify-publish.

Plus WO artifacts can show Design revision + cutlist hash + nest %. One status chip — not four toasts.

Push maps Design cutlist → Plus `Cutlist`/`Panel` with **`machining_json`** (hinge cups, handle bores, system32, shutter dados) and `importIntent.source=lamna-design`. Construction-method hardware SKUs ride on `importIntent.hardware` **and** upsert Plus project **Hardware** BOQ lines (match Hardware Master by `(category, name)`; unknown SKUs land as `unmatched`; shop-added lines stay). Republish replaces only Design-tagged BOQ rows.

Plus may correct any production row after pin. Republish **keeps** `plusOverride` rows (same `panelKey`) and does not re-insert them. Plus `CUTLIST_UPDATED` / `_DELETED` audit stores dims + copies + machining + intent. PGMX no longer invents 4-corner dowels when `info` has no bores.

---

## 7. Production

| Route | `/production` |
| Role | `production` |

- `GET /production-designs` (`?status=pending|verified`).
- `POST /production-designs/:id/verify-publish` accepts `{ workOrderId? }` → **republish** same WO (new pinned revision) instead of always creating.
- Work orders: list, coverage (Finish + nest %), **Nest tab** = read-only `CutlistPanel` on pinned coverage rows (`pd-tab-nest`), `PATCH …/transition`, `POST …/resync`, CNC / edgeband attach.
- `POST /work-orders/:id/panels/mark-cut` → MES `panel.cut` ledger. `POST …/mark-stage` for drill / qc / pack. Coverage includes packing list, exploded boxes, timeline, missing-cut keys.

---

## 8. MES station

| Routes | `/station/:id?`, `/station/queue/:kind` |
| Role | Authenticated; queues need `production` |

- Tablet / QR-oriented WO UI. Mark cut / drill / qc / pack. Exploded 2D assembly + packing cartons. Station timeline from `wo.transition` ledger.
- Machine queue pull (`MachineQueue`). Shop tablets per station kind including **drilling / qc / packing**.
- Plus `label.scan` → MES kind from `scanType` (`production`→cut, `drilling`, `qc`, `packing`; **onsite does not mark factory cut**). Scan payload carries `scanId` + `designId` / `panelKey`; Design also resolves WO by linked Plus project id. Cutting Bay print-label `markCut` emits the same event. All-cut still advances cutting→edging; all-drill drilling→assembly; all-qc qc→dispatch. Ship blocked if any panel never cut (`MISSING_PANELS`).
- Public label check: `/verify-label/:id`.
- Live `e2e/mes-factory-loop.live.spec.ts` Plus `label.scan` walk (cutting→edging→drilling→assembly→qc→dispatch) green on local Plus (`BI-INF-A4-LIVE`, 2026-09-22). Raise-blocker control still hidden without production-rank. Per-panel usage meter exists; **pricing stays flat** (never ₹/panel).

---

## 9. Admin

| Route | `/admin/*` |
| Role | `admin` |

| Page | Path | Notes |
|------|------|-------|
| Overview | `/admin` | Org KPIs |
| Users | `/admin/users` | Invites a designer through Plus and can set designer, production, or admin on an address in the same organization. A password is not returned |
| Estimator templates | `/admin/estimator-templates` | Lists Plus room lines (`GET /api/estimator/templates`). Does not edit them |
| Catalog | `/admin/catalog` | SKUs / warehouse-equivalent + **core-material board sizes** JSON editor |
| Project hub | `/admin/project-hub` | Project counts + designer WIP + pipeline stage (`GET /admin/project-hub/wip`, **HTTP poll over audit rows, not realtime push**) |
| Sales channels | `/admin/sales-channels` | Multi-channel, not a Sales portal |
| Billing | `/admin/billing` | Shows seats. Stripe subscriptions and invoices appear only after an operator binds the organization. Otherwise the page says billing is not connected. Cancellation is the provider portal |
| Audit | `/admin/audit` | Admin audit |
| Settings | `/admin/settings` | Org settings |
| Branding | `/admin/branding` | Share / sheet brand |
| Templates | `/admin/templates` | Design templates |
| Webhooks | `/admin/webhooks` | Signed HTTPS + replay ([`webhooks.md`](webhooks.md)) |
| API keys | `/admin/api-keys` | Mint `lmk_…` once; list prefix/scopes; revoke |
| Business units | `/admin/business-units` | Additive branches. Lists stay org-wide unless `?businessUnitId=` |
| OEM partners | `/admin/oem-partners` | Field-kit registry. No Maestro CI round-trip |
| Render SLA | `/admin/render-sla` | 7d wait + inflight; cap `RENDER_MAX_INFLIGHT` (0 = unlimited) |
| MES usage | `/admin/mes-usage` | Telemetry ledger |
| IES | `/admin/ies` | Photometric presets |
| Plus sync | inspector | Outbox health + retry (`GET /api/v1/admin/lamnaplus-sync`) |

---

## 10. Share & public

- Branded share `/share/:id` (orbit / look). Quote share `/share/:id/quote`. Walkthrough `/share/:id/tour/:tourId`.
- Read-only view `/view/:designId`.
- Mobile accept flow uses `@lamna/api-client` (`postShareAcceptance`).
- Mobile shell: `lamna://design/:id` and `…/preview` via `parseLamnaDeepLink` + `Linking`.
- E-sign / share-accept stored on share APIs. No `share.*` webhook yet.

---

## 11. Render & lighting

- **Preview** is a free viewport grab (`intent: preview` on `POST /render/ai-viewport`). It is not an AI render. **AI enhance** runs only when `RENDER_AI_ENHANCE`, `LAMNAPLUS_WEBHOOK_SECRET`, and a provider other than `sharp` are set (`aiEnhanceReady` on `GET /render/credits`). That job charges `RENDER_CREDIT_AI_VIEWPORT` and keeps the original next to the result. A missing provider returns 422. No local-tone fallback.
- When Blender is ready (`photorealReady`), the default still is **HD** (`enqueueClientRender`, `still_hd`, EEVEE). **FHD** uses `RENDER_CREDIT_FHD` (default 1). **4K** uses `RENDER_CREDIT_4K` (default 5) on every engine, including EEVEE. 360° stays a separate job. Without Blender the default button is Preview.
- CPU viewport preview always. Photoreal: Blender worker + Redis (`REDIS_URL`, `BLENDER_PATH`). Discrete still kinds: `still_hd` (1280×720), `still_fhd` (1920×1080), `still_4k`. Worker `RENDER_WORKER_CONCURRENCY` (default **2**). Org inflight cap `RENDER_MAX_INFLIGHT` (default 24, `0` = unlimited) → 429 when full. Still enqueue sends `camera {pos,target,fovDeg}` from the 3D viewport (Y-up → Blender Z-up). A camera that misses the cabinet, or sits inside it, is replaced. A single cabinet is framed from at least 2.2 m. CPU preview uses the same look yaw/pitch. A failed still can be retried. Two concurrent retries of the same failed job create one replacement and take one debit. Docs: [`render-worker.md`](render-worker.md).
- Free still/pano/AI grant is **per user / UTC month** (`RENDER_FREE_CREDITS_PER_USER`, default **200**). Purchased wallet stays org-shared. `GET /render/credits` returns `freeRemaining` + `purchasedBalance`.
- `projectStateToScene` / CPU-preview emit one Blender box per `panelsOf` solid (vertical `y` centre). Massing and CSG imports stay a single AABB. Sales laptop, no Blender: CPU-preview is not blocked by worker-offline.
- IES catalog + lux heatmap ([`lighting-ies.md`](lighting-ies.md)). Photometric report. Not a full in-browser IES parser.

---

## 12. Interop

| Path | Status |
|------|--------|
| IFC4 export | `GET /designs/:id/export.ifc` + pinned version. Audit in `ifcExport.test.ts`. [`ifc.md`](ifc.md) |
| IFC import | Regex STEP merge into the first room. `ifc-roundtrip.test.ts` opens that export in web-ifc and recovers the wall ends. The browser does not load the WASM |
| DWG import | `POST …/dwg-import` |
| glTF / GLB | Pinned `GET /designs/:id/versions/:versionId/export.glb`. Outputs hub **Live .glb (no bake)** from `panelsOf` boxes. USDZ still bake-only |
| SketchUp add-in | `addins/sketchup/` RBZ v1.3; `If-None-Match` + sidecar cache |
| Webhooks | HMAC `X-Lamna-Signature`. Events: design, quote, WO, render, `mes.usage.recorded` |
| Open API / SDK | [`api-sdk.md`](api-sdk.md), `@lamna/api-client` (`createGeneratedClient` + hand-written helpers), OpenAPI CI drift gate |
| Parametric SDK | [`parametric-sdk.md`](parametric-sdk.md), [`parametric-engine.md`](parametric-engine.md) |

---

## 13. Shared packages

| Package | Role |
|---------|------|
| `@lamna/types` | Zod `DesignState`, `CutlistRow`, sweeps, workscopes, machine profiles |
| `@lamna/parametric` | `panelsOf`, cutlist, bound sweep, keep-out rotate, auto-dim, IFC, lighting, postprocessors |
| `@lamna/cutlist-engine` | Plus package; nest / saw / true-shape; re-exported here |
| `@lamna/api-client` | Hand-written share/nest helpers + generated `createGeneratedClient` from OpenAPI |
| `@lamna/ifc-import` | Re-export `importIfc` |

---

## 14. Testing & deploy

```bash
npm run typecheck
npm run lint
npm -w @lamna/parametric test
npm -w web test
docker compose -f docker-compose.test.yml up -d   # host 5433
npm test --workspace server
```

E2E: `e2e/` Playwright (canvas, station, collab, MES loop). Live MES spec needs Plus staging.

CI: typecheck + tests + build on PR. Deploy: static `web/dist` + long-running `server/` + optional Redis/Blender. Env: [`ENV.md`](ENV.md), root `README.md`.

Factory handbook (shop floor docs, i18n): [`factory-handbook/README.md`](factory-handbook/README.md).

---

## 15. Preview / not production-ready

| Surface | Signal | Honest status |
|---------|--------|----------------|
| AI assist | `AI_PROVIDER=none` | Banner; disabled |
| Payments | `provider: mock` | Demo checkout label |
| Blender photoreal | `BLENDER_PATH` unset | Placeholder URL ~1.5s |
| IFC import | regex parser in the designer | Golden covers our own two-wall export. Other IFC authors are still best-effort |
| Vendor registry remote | `VENDOR_REGISTRY_URL` unset | Admin fetch/pull only |
| Sales mode | `VITE_SALES_MODE` / stage-bar toggle + funnel strip | Guided steps, not a timed 30-min SLA; 3 previews ≠ 3 priced SKUs (`C5`) |
| Live-linked sign-off pack | planner + hub + org template + shared `issueId` | Sheets still snapshots (`C1`) |
| Plus `CutlistRow.qty` / WO `scope` contract | `lamnaplus/docs/architecture/engine-consolidation/cutlist-data-contract.md` | Plus stores `num_of_copies`. Scope stays on the Design work order |
| N scoped WOs ↔ one PD | `WorkOrder.productionDesignId` N:1 | Primary `PD.workOrderId` stays unique |

Label stubs in UI. Do not market as production-ready.

---

## 16. Industry parity (honest)

Beat Infurnia on **designer outcome quality**. Plus stays manufacturing SoR.

| Area | Today | Still behind |
|------|-------|----------------|
| Custom internals in 3D + cutlist | `panelsOf` shared (A1); catalog GLB defaults to `panelsOf` (M6) | Massing stays extrude; pretty GLB opt-in `displayOnlyModel` |
| Sign-off document | Planner + org template + shared `issueId`; unissued packs auto re-sample (E5) | Issued PDFs stay frozen snapshots |
| Default render | Preview is a free viewport grab. AI enhance only with a real provider (original kept). Blender ready → HD default, FHD/4K on the credit ladder. Viewport camera → Blender/CPU-preview (E4). Per-user monthly free credits (E9) | No live/progressive viewport render. Quest stays a tethered baked viewer |
| Sales funnel | PDF → kitchen-run first estimate + `quote.pdf` → 3 previews → issue + e-sign (C5 / E10) | Not a timed SLA; 3 previews ≠ 3 priced SKUs; Order entity parked (E15) |
| Component Designer 3D | Live pane (A2) | — |
| Elevations | Solids + jaali + Auto-dim UI + HW centres (D4 / A3-HW) | — |
| Factory status | One chip + pin/hash/nest-% (A4 Design); live Plus scan walk (A4-LIVE) | Raise-blocker UI still skip without production-rank |
| Workscopes + order qty | Design-side (A5) + PD 1:N + offcut reuse | Plus `qty`/`scope` contract file (A5-PLUS) |
| Clamp keep-out CNC | Rotate / blocker (A6) + `maxY` Y-travel (E8) | — |
| Bound shutter/wall sweep | `bindTo` + profile row (A7) | — |
| Station cutlist presets | Fixed columns | Plus C6 |
| Shutter face design | Inspector shaker / H-V + per-region finish; 3D H/V split + groove + extra dado (D1 / E2 / F3) | — |
| AI plan import | Walls + doors/windows + PDF first page (D2) | Vision goldens / Plus accuracy |
| 2D draft set | line / polyline / spline / offset / fillet / trim / dimension / angular / hatch / extend / arc / leader / area-tag (D3) / **arc-wall** (D5) / **false-ceiling polygon + cove + wall shape mask** (D6) / **floor slab + elevation + baseShape + room W×D×H / floor finish** (D7 / E11). Toolbar **Dimension** = two-click `measureTool` (E0, 2026-09-15) | — |
| Workscopes on outputs | cutlist → nest, quote, sign-off / drawing set / schedules / BOQ / labels / DXF; BOQ materials block (E6 / E7) | Plus `qty`/`scope` contract file |
| Realtime co-edit | Presence + advisory lock + Yjs rooms / floors / buildings LWW, merged into JSON `DesignVersion` on a 250ms debounce and on last-peer leave | `yjs:` bytes still refused. A hard kill can drop only that window |
| Shutter system SKU | Per-leaf catalogue SKU → schedule + cutlist (K2) | — |
| Wardrobe internals | `shelf` / `drawer` / `divisional-shutter` kinds + cutlist (K3) + dedicated panel + 32 mm U/V snap; scribed filler to wall polyline (F6) | — |
| Material albedo | Org JPEG/PNG upload → 3D + Blender (K5) | LP materials stay on Plus |
| Admin live WIP | `/admin/project-hub` designer stage table (P6) | — |
| Save placed module → SKU | Inspector Save as SKU (K1) + `ownerUserId` list filter (K7) | Platform SKUs stay visible |
| Production portal | Republish same WO + nest % + Finish + Nest tab CutlistPanel (P1 / P4 / F5) | — |
| WO pipeline | draft → cutting → edging → drilling → assembly → qc → dispatch → shipped + timeline (P2); live Plus scan walk (A4-LIVE); scoped extras on one PD (A5-PD); nest reuses Plus org offcuts (A5-NEST) | Plus `qty`/`scope` contract file |
| Packaging | Station packing list + exploded 2D + missing-cut gate on ship (P5 / C4) | Plus packing scanner page not added; C6 presets |
| Public API auth | JWT / cookie **or** `Bearer lmk_…` (X1) | Scopes = HTTP method class only |
| Typed SDK | `createGeneratedClient` + CI drift on `generated.ts` (X2) | Thin `request()`, not per-op methods |
| Business units | Additive `BusinessUnit`; `?businessUnitId=` filter (X3) | Not full team RBAC; empty query = org-wide |

**Code-verified parity with Infurnia (2026-09-22 A5-NEST/PD, 92 rows: 74 ✅ / 16 🟡 / 2 ❌ — do not re-ticket the ✅):** walkthrough, triple viewport, section planes, layer sets, unit switching, version history + restore, edit lock, `.blend` / IFC / DXF / DWG export, design tours, WebXR + USDZ AR, branded share + e-sign, quote DSL / revisions / diff / FX, photometric PDF, bell + push + webhooks, stairs (straight / L / U / spiral), constraint solver, snaps, K&W global prefs incl. hinge / countertop / skirting, smart placement, per-face finish + per-edge band, door style + handle SKU, 8 vendor hardware packs, sales-channel pricing, design templates, construction methods, predicate mfg rules, machine keep-outs (rects + `maxY` Y-travel), MES usage ledger, render credits (per-user free grant), Homag / Biesse / SCM / Felder `.nc` / KDT `.ban` / TPA `.tcn` / CSV / gcode goldens, core-material board sizes, 193-path OpenAPI + `lmk_` keys, live Plus `label.scan` WO walk. **Missing outright on that 92:** billing & subscription (E14), sales `Order` entity (E15 parked). **2026-10-26 public recount** ([`comparison/infurnia-2026-10-26.md`](../comparison/infurnia-2026-10-26.md)): no new Infurnia help article after Sweep (2 Apr 2026). Belmetio is a Bengaluru manufacturing pilot, not software we have. That pass’s §4–§7 rows are 22 ✅ / 24 🟡 / 7 ❌. Factory UI (custom cutlist formats, label templates, scan-into-box, reject reason), real cloud render, billing, and sales orders are the honest lags. Full gap table: [`BACKLOG.md` → Infurnia gap audit](BACKLOG.md#infurnia-gap-audit--2026-09-15-recount-code-verified-92-rows). Next Plus-blocked: **A5-PLUS** (contract file), then E13 / E14.

Dated competitor scrapes stay in [`comparison/`](../comparison/) — evidence, not the backlog.

---

When you add or change a **user-visible capability**, update the section here and log completion in [`TRACKER.md`](TRACKER.md). Open work goes **only** in [`BACKLOG.md`](BACKLOG.md).
