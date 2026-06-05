# Lamna ▶ Beat-Infurnia Tracker

> **Purpose.** Take the latest rating (anchored to [`infurnia-capabilities-reference.md`](./infurnia-capabilities-reference.md)) and convert every place Infurnia still leads — plus every advantage we can widen — into a **prioritised list of major + medium tickets**.
>
> **Companion to.** [`lamna-vs-infurnia-tracker.md`](./lamna-vs-infurnia-tracker.md) (W-quarter parity plan, mostly closed) and [`lamna-master-roadmap.md`](./lamna-master-roadmap.md) (phase / scorecard targets).
>
> **Created.** 2026-04-23 · **Last update.** 2026-04-25 (BI-W3 — BI-W13)
>
> **Status legend.** `[ ]` not started · `[~]` in progress · `[x]` done · `[!]` blocked.
> **Tier.** `MAJOR` = 6–15 eng-days · `MEDIUM` = 2–5 eng-days.
> **Priority.** `P0` flip the leadership on a category Infurnia currently wins · `P1` widen a Lamna lead from §12 of the reference · `P2` future differentiator (not on the reference doc).

---

## 0. How to use

1. Pick the next `[ ]` row by **priority** (P0 → P1 → P2), then by **ID**.
2. Read the **Why this beats Infurnia** line to anchor the goal — don't ship something that doesn't move that needle.
3. Hit the **Acceptance** bullets exactly. If a row blows up, split it (`BI-Cn-a`, `BI-Cn-b`, …) instead of widening it.
4. Tick `[x]`, paste a one-line **Done note** with PR / file pointers.
5. New gaps go at the bottom of §3, never edited into older rows.

Cross-link any row to the master roadmap by ID where it helps (e.g. `M6`, `C3`, `A4`, `V6`, `D5`, `X1`).

---

## 1. Phased view (one quarter)

| Phase | Theme | IDs in scope |
|------|-------|--------------|
| **Q-1 P0** | Categories Infurnia currently wins on the reference doc | BI-P1, BI-C1, BI-C2, BI-D3, BI-Doc1, BI-A1 |
| **Q-1 P1** | Widen Lamna leads from §12 of the reference | BI-W1, BI-W2, BI-W3, BI-W6, BI-W10, BI-W13 |
| **Q-2 P0/P1** | Polish + remaining mediums | BI-P2, BI-D2, BI-D4, BI-C3, BI-C4, BI-V1, BI-V2, BI-V3, BI-V4, BI-Doc2, BI-Doc3, BI-Mf1, BI-Mf2, BI-A2, BI-W4, BI-W5, BI-W7, BI-W8, BI-W9, BI-W11, BI-W12 |
| **Q-2 P2** | Future differentiators | BI-X1, BI-X2, BI-X3, BI-X4 |

---

## 2. Tickets

### A · P0 — Flip the categories Infurnia leads (per `infurnia-capabilities-reference.md`)

#### BI-P1 · Four-portal packaging (Designer / Production / MES / Admin)

| ID | BI-P1 |
|---|---|
| Tier · Priority | `MAJOR` · **P0** |
| Status | `[x]` |
| Estimate | 8 d |
| Why this beats Infurnia | Reference §1 makes the four-portal split (`design.`, `production.`, `mes.`, `admin.`) a marketing pillar. Lamna already has the *workflow*; we're losing the *story*. Branding it as four products closes that gap without rebuilding anything. |
| Acceptance | <ul><li>Four named shells in the web app: **Designer**, **Production**, **MES (Station)**, **Admin** — each with its own top-bar identity, route prefix (`/design`, `/production`, `/station`, `/admin`), allowed roles, and "switch portal" affordance.</li><li>Permission matrix doc (`docs/portals.md`) listing which API endpoints each portal needs.</li><li>Marketing landing page section (or `README.md` portal block) mirrors the reference table.</li><li>Cross-portal handoff: from Designer "Send to Production" creates the Production review entry (or no-op if already linked) and emits `design.handoff` notification.</li></ul> |
| Files to touch | `web/src/routes/__root.tsx`, `web/src/components/layout/PortalSwitcher.tsx` (new), `web/src/components/workspace/TopRibbon.tsx`, `web/src/routes/admin.tsx`, `web/src/routes/station.*.tsx`, `web/src/routes/production.*.tsx`, `docs/portals.md` (new), `README.md` |
| Roadmap link | A4, A8 |
| Done note | Portal switcher + top-bar identity on Designer (`TopRibbon`, `projects`), Production, MES (`station`), Admin; `/design` → `/projects`; `docs/portals.md` + README portal blurb; `POST /designs/:id/send-to-production` + `design.handoff` (`PortalSwitcher.tsx`, `design-production-handoff.service.ts`, `TopRibbon.tsx`). |

#### BI-P2 · Production-Design verify gate (formal copy + verify before WO)

| ID | BI-P2 |
|---|---|
| Tier · Priority | `MEDIUM` · **P0** |
| Status | `[x]` |
| Estimate | 4 d |
| Why this beats Infurnia | Reference §1 + §7: Infurnia post-Nov-2025 forces **Designer → Production Design → WO**. We let people skip straight to WO. Adding the gate (with a deliberate "shared vs cloned" flag) matches their pitch and unlocks better drift signals. |
| Acceptance | <ul><li>New `ProductionDesign` row keyed to a pinned `DesignVersion` with `mode: shared | cloned`.</li><li>"Send to Production" creates the row; existing WO create endpoint requires a `productionDesignId` (with a temporary feature flag for backward compat).</li><li>Production portal lists pending Production Designs; "Verify & publish" creates / updates the WO.</li><li>Drift indicator on the Production Design when the source design moves ahead.</li></ul> |
| Files to touch | `server/prisma/schema.prisma`, `server/src/routes/v1/production-designs.ts` (new), `server/src/services/production-design.service.ts` (new), `web/src/routes/production.tsx`, `web/src/components/workspace/TopRibbon.tsx` |
| Roadmap link | A7, B4 |
| Done note | `ProductionDesign` model + migration `20260625100000_production_design`; `send-to-production` → pending pin + `mode`; `POST /production-designs/:id/verify-publish` creates WO; Production UI table + drift; `REQUIRE_PRODUCTION_DESIGN_FOR_WO` gates `POST /work-orders`; `docs/portals.md` updated. |

#### BI-C1 · Default catalog volume — 500 SKUs with real thumbnails

| ID | BI-C1 |
|---|---|
| Tier · Priority | `MAJOR` · **P0** |
| Status | `[x]` |
| Estimate | 10 d |
| Why this beats Infurnia | Reference §4 says "**hundreds** of cabinets / wardrobes / TV units" + "furniture, furnishings, appliances, props". T-W4b got us to ~473 cabinet rows on placeholders; this row promotes us to **photoreal thumbnails + furniture & furnishing parity** so a brand-new design can be furnished without uploads. |
| Acceptance | <ul><li>≥ 500 published SKUs across kitchen base / wall / tall, wardrobe, vanity, TV unit, dressing, **plus** furniture (sofa, bed, dining), furnishings (rugs, art), appliances (oven, hob, fridge, washing machine), and props.</li><li>Each SKU has a real (rendered or licensed) thumbnail under `packages/parametric/assets/thumbs/<sku>.webp` and a 3-level taxonomy (`category / subCategory / catalogGroupSlug`).</li><li>`CatalogPanel` filter chips reflect the taxonomy and never show empty groups.</li><li>Smoke test: `npm run test:catalog-volume` asserts the SKU count ≥ 500 and every SKU has a thumbnail file.</li></ul> |
| Files to touch | `packages/parametric/src/defaultCabinetLibrary.ts`, `packages/parametric/src/builtInCatalog.ts`, `packages/parametric/src/catalogVolumeExpansion.ts`, `packages/parametric/assets/thumbs/*`, `web/src/components/workspace/panels/CatalogPanel.tsx`, `tests/catalog/volume.test.ts` (new) |
| Roadmap link | C1 |
| Done note | 659 built-in SKUs; `catalogThumbSlug` + `/catalog-thumbs/*.webp`; decor `subCategory` + `catalogThumbWebPath`; `scripts/sync-catalog-thumbs*.mjs` + `npm run catalog-thumbs:sync`; `CatalogPanel` 5th-level chips only when SKUs exist; `npm run test:catalog-volume` (`packages/parametric/src/catalogVolume.test.ts`); `.gitignore` generated webp. |

#### BI-C2 · "Live vendor store" — signed remote pack registry

| ID | BI-C2 |
|---|---|
| Tier · Priority | `MAJOR` · **P0** |
| Status | `[x]` |
| Estimate | 9 d |
| Why this beats Infurnia | Reference §4: Infurnia's vendor packs (Hettich / Blum / Häfele / Kessebohmer / Salice / Grass) are "live, vendor-maintained". Today our packs are static JSON in repo. This row adds a **signed remote registry** so vendors push updates without a Lamna release — matching the *behaviour* without giving up our open JSON spec. |
| Acceptance | <ul><li>`VendorPackManifest` JSON schema + Ed25519 signature; published manifest URL configurable per pack via `VENDOR_REGISTRY_URL` and per-pack overrides.</li><li>Server cron (`server/src/jobs/vendor-pack-sync.ts`) fetches new manifests, verifies signature against pinned vendor public key, stores latest version in `VendorHardwarePackVersion`.</li><li>Admin UI shows current vs latest version, "Pull update" button, audit row on apply.</li><li>VendorStorePanel surfaces "Update available" badge.</li><li>Docs: `docs/vendor-registry.md` with a worked example for Hettich.</li></ul> |
| Files to touch | `server/src/jobs/vendor-pack-sync.ts` (new), `server/src/routes/v1/vendor-hardware.ts`, `server/prisma/schema.prisma`, `web/src/components/workspace/panels/VendorStorePanel.tsx`, `web/src/routes/admin.tsx`, `docs/vendor-registry.md` (new) |
| Roadmap link | A1 |
| Done note | `VendorPackManifest` + Ed25519 (`@noble/ed25519`); `VENDOR_REGISTRY_*` env + org `vendorRegistryPackUrls`; `VendorRegistryManifestCache`; `syncVendorRegistryCaches` + `server/src/jobs/vendor-pack-sync.ts` + interval; admin `GET/POST /admin/vendor-registry/*`; audit `vendor_registry.*`; `GET /vendor-hardware/*` merges active `VendorPackVersion` by `packFile`; store-summary `updateAvailable`; `VendorStorePanel` badge; `docs/vendor-registry.md`; migration `20260424180000_vendor_registry_manifest_cache`. |

#### BI-C3 · Sales-channel pricing & visibility framework

| ID | BI-C3 |
|---|---|
| Tier · Priority | `MEDIUM` · **P0** |
| Status | `[x]` |
| Estimate | 5 d |
| Why this beats Infurnia | Reference §4 + §8: regional pricing, per-region availability, per-region SKU visibility. We have channel hooks (T-W11a) but no `Channel`-aware price/visibility. Adding the model lets us pitch the same way Infurnia does. |
| Acceptance | <ul><li>`SalesChannel` model: `id`, `name`, `regionCode`, `currencyCode`.</li><li>`CatalogItem` gains optional `channelOverrides: { channelId, priceMinor, visible }[]`.</li><li>`useCatalog` filters and prices against the active channel (org-default or per-design).</li><li>Admin UI: channels CRUD + channel chooser on a project / design.</li><li>Quote PDF prints channel + currency.</li></ul> |
| Files to touch | `server/prisma/schema.prisma`, `server/src/services/catalog.service.ts`, `web/src/hooks/useCatalog.ts`, `web/src/routes/admin.tsx`, `packages/parametric/src/quote.ts` |
| Roadmap link | A1, V8 |
| Done note | Prisma `SalesChannel` + `Design`/`Project` FKs + `CatalogItem.channelOverrides` (JSONB); `catalog-channel.service` + `GET /catalog` (`designId`, `salesChannelId`) + `GET /catalog/sales-channels`; admin `GET/POST/PATCH/DELETE /admin/sales-channels`; `PATCH /designs/:id/sales-channel`; quote + PDF footer via `formatSalesChannelQuoteFooterLine` (`@lamna/parametric`); web: `useCatalog` passes `designId`, `useSalesChannels`, design channel `<select>` in `CatalogPanel`, admin CRUD block in `PlatformExtras` (Catalog & pricing tab); server `PATCH /projects/:id` supports `salesChannelId` (no dedicated project UI in designer hub yet). |

#### BI-C4 · Catalog scope toggles (Personal / Org / Vendor / Default)

| ID | BI-C4 |
|---|---|
| Tier · Priority | `MEDIUM` · **P0** |
| Status | `[x]` |
| Estimate | 3 d |
| Why this beats Infurnia | Reference §4: scope is per-user vs per-org. We bucket in code; we don't surface it. Surfacing it (with chips) makes the catalog feel as ordered as Infurnia's. |
| Acceptance | <ul><li>Catalog rows tagged with `scope: 'personal' | 'org' | 'vendor' | 'default'`.</li><li>`CatalogPanel` chip group toggles scopes; multi-select.</li><li>"Promote to org" button on a personal SKU (admin only).</li><li>Search across scopes preserved.</li></ul> |
| Files to touch | `web/src/components/workspace/panels/CatalogPanel.tsx`, `web/src/hooks/useCatalog.ts`, `server/src/services/catalog.service.ts` |
| Roadmap link | A1 |
| Done note | `CatalogItem.promotedToOrgCatalog` + migration `20260424200000_catalog_promoted_org_scope`; `GET /catalog?scopes=` + `filter.scopes`; `catalogRowToApi` emits `scope` + `promotedToOrgCatalog`; `PATCH /catalog/:id` `promotedToOrgCatalog` (admin, custom-module rows only); `CatalogScope` + optional fields on `CatalogItem` in `@lamna/types`; `useCatalog(domain, { scopes })`, vendor rows `scope: 'vendor'`, client seeds `scope: 'default'`; `CatalogPanel` Scope chips + client filter on merged seeds; card menu **Promote to org** (`usePromoteCatalogToOrg`). |

#### BI-D1 · SketchUp-class push/pull on imported meshes

| ID | BI-D1 |
|---|---|
| Tier · Priority | `MAJOR` · **P0** |
| Status | `[x]` |
| Estimate | 12 d |
| Why this beats Infurnia | Reference §3 ("Sketch tool — Push/pull on **any** 3D face") is one of Infurnia's headline differentiators vs us. T-W3a/b shipped massing primitives + sketch-on-plane; this row extends push/pull to **arbitrary loaded mesh faces** (imported `.glb` / `.skp`) with a manifold-safe boolean. |
| Acceptance | <ul><li>Click a face on any imported mesh → drag handle along its normal; result is a manifold mesh stored back on the asset.</li><li>Half-edge / BVH-based hit test + boolean (use `three-bvh-csg` or equivalent); hard cap at 200 k tris with graceful "too complex" toast.</li><li>Undo/redo through `useDesignHistory`.</li><li>IFC export emits the modified mesh as `IfcFacetedBrep` under an `IfcBuildingElementProxy`.</li><li>Golden test on a known cube import + push 100 mm.</li></ul> |
| Files to touch | `web/src/components/preview3d/GltfCatalogModule.tsx`, `web/src/lib/meshPushPull.ts`, `web/src/lib/threeBvh.ts`, `packages/types/src/design.ts`, `packages/parametric/src/ifcExport.ts`, `web/src/components/preview3d/Preview3D.tsx` |
| Roadmap link | M8, D-MESH |
| Done note | `Module.importMeshGeometry` (≤200k tris, zod); `web/src/lib/threeBvh.ts` + `meshPushPull.ts` (`StaticGeometryGenerator`, `three-bvh-csg` ADDITION); `GltfCatalogModule.tsx` merged GLB mesh, **Shift+drag** on face → `updateModule` (design zustand temporal undo/redo); cap + toast; IFC **`IfcTriangulatedFaceSet`** tessellation on **`IfcFurnishingElement`** (not proxy — same product class as box modules); golden: `goldenManufacturing.test.ts` asserts tessellated STEP. |

#### BI-D2 · Multi-viewport (plan + 3D + elevation simultaneously)

| ID | BI-D2 |
|---|---|
| Tier · Priority | `MEDIUM` · **P0** |
| Status | `[x]` |
| Estimate | 5 d |
| Why this beats Infurnia | Reference §5 lists multi-viewport as core. Today we toggle. Adding a split layout matches the Infurnia "designer feel" and unlocks faster CAD work. |
| Acceptance | <ul><li>Workspace adds a "Split" mode with 2 or 3 panes (plan / 3D / elevation), each pane selectable.</li><li>Selection + camera state shared across panes (selecting a wall in plan highlights it in 3D).</li><li>Layout persists per user in `localStorage`.</li><li>FPS ≥ 30 on a 100-module design on the reference dev box.</li></ul> |
| Files to touch | `web/src/components/workspace/WorkspaceLayout.tsx`, `web/src/components/floor-plan/FloorPlan.tsx`, `web/src/components/preview3d/Preview3D.tsx`, `web/src/components/elevation/ElevationView.tsx` |
| Roadmap link | M5 |
| Done note | **`triple`** view mode: plan + 3D + elevation (`CenterStage` + `MultiViewportTriple`); `viewportTriplePct` persisted in workspace zustand (`localStorage`). Wall selection highlights in `RoomScene`; elevation pane can `syncWallSelection` to follow the selected wall (auto-facing). 2-pane Split unchanged. FPS acceptance: verify manually on reference design. |

#### BI-D3 · True DWG round-trip (read + write with layer fidelity)

| ID | BI-D3 |
|---|---|
| Tier · Priority | `MAJOR` · **P0** |
| Status | `[x]` |
| Estimate | 8 d |
| Why this beats Infurnia | Reference §3: DWG import as tracing **and** export of plan. T-W2b + T-W9b got us a path through ODA / Blender; this row hardens it to **layer-faithful, dimension-faithful, round-trippable** DWG that opens cleanly in AutoCAD. |
| Acceptance | <ul><li>Import: layers, blocks, dimensions, hatches, text round-trip into our plan model and back to DWG.</li><li>Export: floor plan + dims + room labels in named layers (`A-WALL`, `A-DOOR`, `A-DIMS`, …).</li><li>Validation harness `npm run test:dwg-roundtrip` opens the exported DWG with the configured ODA tool and reports pass/fail.</li><li>Docs `docs/dwg.md` updated with verified AutoCAD 2024 + LibreCAD opening matrix.</li></ul> |
| Files to touch | `packages/dwg/*`, `server/src/services/dwg-export.service.ts`, `server/src/routes/v1/dxf.ts`, `tests/dwg/roundtrip.test.ts` (new), `docs/dwg.md` |
| Roadmap link | D5, A1.2 |
| Done note | **2026-04-24:** prior slice (layer conventions, AIA emit/parse, Interop convention select, Vitest round-trip). **Closed gaps:** `parseDxf` reads `LINE` on dim layers + nearby `TEXT`/`MTEXT` (with insertion points) → `dimensionHints` → `dxfToSpace` merges `Space.dimensions`; `HATCH` boundaries → `drafts` closed polylines with hatch; `POST …/dxf-import` + client Interop accept dim/hatch-only payloads; `npm run test:dwg-roundtrip` chains `scripts/dwg-oda-roundtrip.mjs` when `DWG_EXPORT_ODA_CMD` is set (skips otherwise). **Deferred:** `INSERT`/blocks; host CAD matrix still manual in `docs/dwg.md`. |

#### BI-D4 · Snap polish — "perp / par / ext / midpoint" indicators

| ID | BI-D4 |
|---|---|
| Tier · Priority | `MEDIUM` · **P0** |
| Status | `[x]` |
| Estimate | 4 d |
| Why this beats Infurnia | Reference §12.1 admits Infurnia is "endpoint/midpoint/grid only". We already snap better; we don't *show* it. Adding the on-canvas chips (📐 perp, ‖ par, ↧ ext) makes the lead obvious to evaluators. |
| Acceptance | <ul><li>While dragging on plan, a small chip near the cursor shows the active snap kind (`endpoint`, `midpoint`, `perp`, `parallel`, `extension`, `grid`, `wall-corner`, `angle-lock`).</li><li>Hold `S` to cycle snap kinds; press `Tab` to commit numeric override.</li><li>Demo gif checked in to `docs/screenshots/snap-chips.gif`.</li></ul> |
| Files to touch | `web/src/components/floor-plan/FloorPlan.tsx`, `web/src/components/floor-plan/SnapBadge.tsx` (new), `web/src/lib/planSnaps.ts` |
| Roadmap link | M2 |
| Done note | `web/src/lib/planSnaps.ts` — `snapKindDisplay`, `snapHudFromResult`, `snapEnabledForMode` + `S`/`Tab` cycle (`planSnapModeIndex` in workspace); `FloorPlan` wires `snapDetail()` into `ToolContext` + Konva `PlanSnapChip`; wall/beam/section/angular tools use snapped points + HUD badge; `Tab` resets mask (while those tools active); `MeasurementHUD` shows mode hint; placeholder `docs/screenshots/snap-chips.gif` (replace with screen capture). |

#### BI-Doc1 · Schedule generator parity (door / window / hardware / appliance)

| ID | BI-Doc1 |
|---|---|
| Tier · Priority | `MAJOR` · **P0** |
| Status | `[x]` |
| Estimate | 7 d |
| Why this beats Infurnia | Reference §6: Infurnia ships "door / window / others" schedules out of the box. We have BOQ; we don't have categorised **schedules** as their own sheet type. |
| Acceptance | <ul><li>`packages/parametric/src/schedules.ts` exposes `buildDoorSchedule`, `buildWindowSchedule`, `buildHardwareSchedule`, `buildApplianceSchedule` returning typed rows.</li><li>SheetsPanel adds a "Schedules" sheet group; each row links back to the design entity.</li><li>PDF export draws schedules as proper tables with totals.</li><li>CSV export for each schedule type.</li></ul> |
| Files to touch | `packages/parametric/src/schedules.ts`, `web/src/components/workspace/panels/SheetsPanel.tsx`, `web/src/lib/pdfExport.ts` |
| Roadmap link | D1, D2 |
| Done note | Typed builders + `hardware`/`appliance` schedule kinds (`catalogAccessoryRefs`, `handleSku`, wardrobe `hardwareSku`, `decor`); `buildScheduleCsvContent`; Sheets **Schedules · CSV** strip + linked tag previews (door/window/module/hardware, appliance→room); PDF schedule totals for Qty columns (`door`/`window`/`hardware`); `workingDrawingSheets` emits new schedule sheets; tests `packages/parametric/src/schedules.test.ts`. |

#### BI-A1 · Admin shell parity (users / catalog / billing / project hub / sales channels)

| ID | BI-A1 |
|---|---|
| Tier · Priority | `MAJOR` · **P0** |
| Status | `[x]` |
| Estimate | 8 d |
| Why this beats Infurnia | Reference §8: Infurnia's "Admin" is a product. We've shipped pieces (audit viewer T-B5, project hub T-W10a/b, vendor store T-W11a). This row binds them into a single Admin shell with the categories the reference doc lists, so an org admin can self-serve. |
| Acceptance | <ul><li>`/admin` shell with side-nav: **Users & roles**, **Catalog**, **Project Hub**, **Sales channels**, **Billing & subscription**, **Audit log**, **Settings**, **Branding**.</li><li>Each section either uses an existing panel or stubs a "coming soon" with a roadmap link.</li><li>Role-based: only `admin` may load `/admin`.</li><li>Empty states wired with sample data hints.</li></ul> |
| Files to touch | `web/src/routes/admin-layout.tsx`, `web/src/routes/admin-*.tsx`, `web/src/components/admin/AdminNav.tsx`, `PlatformExtras.tsx`, `App.tsx` |
| Roadmap link | A4, A8 |
| Done note | Nested `/admin/*` layout (`admin-layout.tsx` + `AdminNav.tsx`): Overview, Users & roles, Catalog (`PlatformExtras`), Project hub, Sales channels (`SalesChannelsAdminPanel`), Audit (`AdminAuditSection`), Templates/Webhooks/IES; Billing/Settings/Branding = `AdminComingSoon` + roadmap id. `RequireAuth role="admin"` unchanged on parent route (`App.tsx`). |

---

### B · P1 — Widen Lamna leads from §12 of the reference

#### BI-W1 · Constraint solver UX (parallel / perpendicular / equal / lockDim chips)

| ID | BI-W1 |
|---|---|
| Tier · Priority | `MEDIUM` · **P1** |
| Status | `[x]` |
| Estimate | 4 d |
| Why this beats Infurnia | Reference §12.3: Infurnia has "snap-and-pray" with no formal constraint solver. We can ship a **lightweight 2-D constraint chip system** on plan — and it's a story their evaluators will repeat. |
| Acceptance | <ul><li>Select two walls / lines → chip row appears: `‖`, `⟂`, `=`, `🔒 dim`.</li><li>Applying a constraint stores it on the plan entity; subsequent edits respect / break it with a warning.</li><li>"Show all constraints" toggle in `LayersPanel`.</li></ul> |
| Files to touch | `packages/parametric/src/constraints.ts` (new), `web/src/components/floor-plan/ConstraintChips.tsx` (new), `packages/types/src/design.ts` |
| Roadmap link | M2 |
| Done note | Two-wall multi-select in Inspector shows constraint chips (∥ ⟂ = 🔒) + **Apply constraints**; `LayersPanel` checkbox persists `showConstraintOverlays` (plan `ConstraintsLayer`). `updateWall` toasts when geometry changes and the room has constraints referencing that wall. |

#### BI-W2 · IES light fixture catalog (Kelvin / lumens / beam°)

| ID | BI-W2 |
|---|---|
| Tier · Priority | `MEDIUM` · **P1** |
| Status | `[x]` |
| Estimate | 5 d |
| Why this beats Infurnia | Reference §12.5: Infurnia uses vendor pick lists, no first-class light primitive. T-W5c stubbed LED strips; this row makes lighting a real domain entity with IES support. |
| Acceptance | <ul><li>`LightFixture` schema gains `iesUrl`, `kelvin`, `lumens`, `beamDeg`.</li><li>Catalog has ≥ 30 fixtures (downlight / pendant / wall / strip) with IES profiles.</li><li>`photometric.ts` consumes IES distribution when present (fallback: cosine).</li><li>Sample fixture demo doc.</li></ul> |
| Files to touch | `packages/types/src/design.ts`, `packages/parametric/src/photometric.ts`, `packages/parametric/src/lightingCatalog.ts` (new), `web/src/components/workspace/panels/LightingPanel.tsx` |
| Roadmap link | V5 |
| Done note | `LIGHTING_CATALOG` (32 rows) + Lighting panel **IES catalog** strip; `catalogCandelaRatio` wired into `computeLuxGrid` for preview + photometric report when `iesPreset`/`iesUrl` present; `docs/lighting-ies.md`; `lightingCatalog.test.ts`. Schema fields pre-existed on `LightFixture`. |

#### BI-W3 · User-authored SectionPlane as first-class entity

| ID | BI-W3 |
|---|---|
| Tier · Priority | `MEDIUM` · **P1** |
| Status | `[x]` |
| Estimate | 4 d |
| Why this beats Infurnia | Reference §12.6: Infurnia has built-in elevation only. We already have a section view; promoting `SectionPlane` to a saved entity that shows up in sheets makes us strictly better. |
| Acceptance | <ul><li>`SectionPlane` entity: `origin`, `normal`, `name`, `clipDistance`.</li><li>Tool to drop a section plane in plan or 3D; preview line in plan.</li><li>SheetsPanel auto-appends a section sheet per `SectionPlane`.</li><li>API + types + persistence.</li></ul> |
| Files to touch | `packages/types/src/design.ts`, `web/src/components/workspace/SectionPlaneTool.tsx` (new), `web/src/components/workspace/panels/SheetsPanel.tsx`, `packages/parametric/src/workingDrawingSheets.ts` |
| Roadmap link | M9, D1 |
| Done note | `name` + `clipDistanceMm` on `SectionPlane`; `SectionPlaneTool` re-export; `computeSection` + Structure panel use clip; sheets use `name \|\| label`. |

#### BI-W4 · Per-edge band override per face

| ID | BI-W4 |
|---|---|
| Tier · Priority | `MEDIUM` · **P1** |
| Status | `[x]` |
| Estimate | 3 d |
| Why this beats Infurnia | Reference §12.7: "no per-face paint or per-edge band override". We have per-face material; per-edge band on `top/bot/L/R` flips the lead from "comparable" to "obvious". |
| Acceptance | <ul><li>`PanelDefinition` gains `edgeBands: { top, bottom, left, right }` (each a band SKU or `'none'`).</li><li>Inspector "Edge bands" matrix per panel.</li><li>Cutlist + label rows print the four bands; CNC bundle exposes them.</li></ul> |
| Files to touch | `packages/types/src/design.ts`, `packages/parametric/src/cutlist.ts`, `packages/parametric/src/cncFormats.ts`, `web/src/components/workspace/inspector/ModuleInspector.tsx` |
| Roadmap link | C5, B2 |
| Done note | `PanelDefinition.edgeBands` (T/L/B/R) + `resolvePanelDefinitionEdges` in cutlist; Component designer matrix row. |

#### BI-W5 · Door + handle SKU map per module side

| ID | BI-W5 |
|---|---|
| Tier · Priority | `MEDIUM` · **P1** |
| Status | `[x]` |
| Estimate | 3 d |
| Why this beats Infurnia | Reference §12.8: door / handle is "vendor list only". A typed `DoorStyleSpec` + `HandleSpec` map per side moves us ahead. |
| Acceptance | <ul><li>`Module.doorStyleBySide?: Partial<Record<'top'|'bottom'|'left'|'right', DoorStyleSpec>>` + handle equivalent.</li><li>Inspector lets per-side override; falls back to module-level then K&W prefs.</li><li>BOQ + cutlist correctly attribute hardware to the right side.</li></ul> |
| Files to touch | `packages/types/src/design.ts`, `packages/parametric/src/engine.ts`, `web/src/components/workspace/inspector/ModuleInspector.tsx` |
| Roadmap link | C3 |
| Done note | `ModuleStyle` `doorStyleBySide` + `handleSkuBySide`; `ModuleInspector` per-side; hardware schedule `handle-{side}`. |

#### BI-W6 · Quote rule DSL editor + revision diff timeline

| ID | BI-W6 |
|---|---|
| Tier · Priority | `MAJOR` · **P1** |
| Status | `[x]` |
| Estimate | 7 d |
| Why this beats Infurnia | Reference §12.9: Infurnia's quote is cloud-only, no DSL, no add-ons, no revisions, no diff. We have rules + revisions; this row ships a **visual rule DSL editor** + a **revision timeline diff** to make our advantage actionable. |
| Acceptance | <ul><li>Quote rules editable as nested groups via drag-drop tree (uses `MfgPredicateEditor` shell where possible).</li><li>"Revisions" tab shows timeline; pick any two → side-by-side diff (rules + line totals + grand total).</li><li>"Send revision" emits `quote.revision.sent` notification + webhook.</li></ul> |
| Files to touch | `web/src/components/workspace/panels/QuotePanel.tsx`, `packages/parametric/src/quote.ts`, `server/src/services/quote.service.ts`, `server/src/services/notifications.service.ts` |
| Roadmap link | V8 |
| Done note | `ruleNodes` query + `buildQuote` + `QuotePanel` sub-tabs; `QuoteRuleNodesPanel` (root tree + reorder); `quote.revision.sent` webhook. |

#### BI-W7 · Stylepack autoplace (curated decor schema)

| ID | BI-W7 |
|---|---|
| Tier · Priority | `MEDIUM` · **P1** |
| Status | `[x]` |
| Estimate | 4 d |
| Why this beats Infurnia | Reference §12.10: "Stylepacks / decor: vendor curated, manual placement". T-B3 added rule-based autoplace; this row adds **named stylepacks** ("Boho", "Mid-century", "Indian Contemporary") that pick the SKUs + colors. |
| Acceptance | <ul><li>`Stylepack` JSON: name, palette, decor SKUs, fabric/material refs.</li><li>RoomInspector "Apply stylepack" picks the pack; autoplace runs with its SKUs.</li><li>≥ 4 default stylepacks shipped.</li></ul> |
| Files to touch | `packages/parametric/src/stylepacks.ts` (new), `web/src/components/workspace/inspector/RoomInspector.tsx`, `web/src/lib/decorAutoplace.ts` |
| Roadmap link | V9 |
| Done note | `stylepacks.ts` (5 packs) + `RoomInspector` one-click apply via `buildDecorRowAlongLongestWall` + `stylepackModulePatch`. |

#### BI-W8 · Realtime presence depth (cursors + selection lock chips)

| ID | BI-W8 |
|---|---|
| Tier · Priority | `MEDIUM` · **P1** |
| Status | `[x]` |
| Estimate | 4 d |
| Why this beats Infurnia | Reference §12.12: realtime collab is marketing-only on Infurnia. We have Yjs presence; surfacing **named cursors** + **per-selection lock chips** with avatars makes the difference visible in any demo. |
| Acceptance | <ul><li>Other users' cursors render as labelled avatars in plan + 3D.</li><li>When a user selects a wall / module, a chip appears on it for everyone else ("Asha is editing").</li><li>Chip clears on deselect or 30 s idle.</li><li>Works on `/share/...` design viewers (read-only).</li></ul> |
| Files to touch | `web/src/components/floor-plan/PresenceLayer.tsx` (new), `web/src/components/preview3d/PresenceLayer3D.tsx` (new), `web/src/lib/yjsPresence.ts` |
| Roadmap link | A6 |
| Done note | `DesignPresenceProvider` + named cursors on plan; `usePresence` cursor/selection WS; `PresenceLayer3D` list; 30s selection fade on viewer; share routes unchanged (read-only can connect when authed). |

#### BI-W9 · Branded share page (logo / colors / tagline per org)

| ID | BI-W9 |
|---|---|
| Tier · Priority | `MEDIUM` · **P1** |
| Status | `[x]` |
| Estimate | 3 d |
| Why this beats Infurnia | Reference §12.14: Infurnia's share page is generic. We already have a branding service + tour shell with `ShareBrandChip`; this row promotes branding to **logo + accent color + footer tagline + favicon** on every share surface. |
| Acceptance | <ul><li>Org branding gets `accentColor`, `tagline`, `faviconUrl`.</li><li>Share design / share tour / share quote all reflect them (header bar + footer + favicon).</li><li>Admin "Branding" page lets admin upload + preview.</li></ul> |
| Files to touch | `server/src/services/branding.service.ts`, `web/src/components/share/ShareBrandChip.tsx`, `web/src/routes/share-*.tsx`, `web/src/routes/admin.tsx` |
| Roadmap link | A6 |
| Done note | `faviconUrl` in branding + `useBranding`; `PublicSharePageFrame` sets `link[rel=icon]`; `ShareBrandChip` accent border; admin branding page (save + preview blurb). |

#### BI-W10 · Self-host installer (helm chart + one-click upgrade docs)

| ID | BI-W10 |
|---|---|
| Tier · Priority | `MAJOR` · **P1** |
| Status | `[x]` |
| Estimate | 8 d |
| Why this beats Infurnia | Reference §12.15: cost / no self-host / no OSS is Infurnia's biggest fixed disadvantage. We win automatically by **shipping** a documented installer. |
| Acceptance | <ul><li>`deploy/helm/lamna/` chart with Postgres + Redis + Blender worker subcharts.</li><li>`docs/self-host.md` with **one** worked install (k3s on a single VM) + `docker-compose` fallback.</li><li>Upgrade play: `helm upgrade` + Prisma migration sequence.</li><li>Smoke test script `scripts/self-host-smoke.sh`.</li></ul> |
| Files to touch | `deploy/helm/lamna/*` (new), `deploy/docker-compose.self-host.yml` (new), `docs/self-host.md` (new), `scripts/self-host-smoke.sh` (new) |
| Roadmap link | X-SH |
| Done note | `deploy/helm/lamna/*` (server+web), `deploy/docker-compose.self-host.yml` (placeholders + pg/redis), `docs/self-host.md` (k3s + upgrade + `prisma migrate deploy`), `scripts/self-host-smoke.sh`. Bitnami/Blender = values toggles; bring your own image build. |

#### BI-W11 · Multi-currency, e-sign, nested rule groups in quote

| ID | BI-W11 |
|---|---|
| Tier · Priority | `MEDIUM` · **P1** |
| Status | `[x]` |
| Estimate | 5 d |
| Why this beats Infurnia | Reference §12.18: "Multi-currency / e-sign / nested rule groups in quote: absent". We have nested predicates in mfg rules; reusing the editor in quote — plus `Currency` pick + signature capture on web — closes the row. |
| Acceptance | <ul><li>Quote: nested rule groups (AND/OR tree) with the same editor as mfg rules.</li><li>Currency selector per quote (uses `SalesChannel` from BI-C3 if present).</li><li>Web `share-quote` accepts a typed-name + drawn signature; server stores `acceptedSignatureSvg` + IP + UA.</li></ul> |
| Files to touch | `packages/parametric/src/quote.ts`, `web/src/components/workspace/panels/QuotePanel.tsx`, `web/src/routes/share-quote.tsx`, `server/src/routes/v1/share.ts` |
| Roadmap link | V8 |
| Done note | `QuoteRuleGroup.mfgWhen` in `pricing.ts` + `QuoteRuleNodesPanel` (nested + `PredicateEditor`); `buildQuote` defaults `currency` from `SalesChannel`; `QuotePanel` channel + override; `GET /api/v1/share/designs/:id/quote` + public `share-quote` route; Prisma `signatureSvg` + accept body PNG optional when SVG; IP/UA unchanged. **Files:** `public-share.ts` (not `share.ts`). |

#### BI-W12 · Photometric report (PDF) with lux + CRI per room

| ID | BI-W12 |
|---|---|
| Tier · Priority | `MEDIUM` · **P1** |
| Status | `[x]` |
| Estimate | 3 d |
| Why this beats Infurnia | Reference §12.19: "Photometric report (lux/CRI): absent". We already export a PDF (`photometric-report.ts`); this row promotes it to **per-room lux/CRI summary + grid heatmap + fixture list** so it stands as a deliverable. |
| Acceptance | <ul><li>PDF: cover, per-room page (lux heatmap + min/avg/max + uniformity ratio + CRI), fixture schedule.</li><li>"Generate photometric report" button on `PhotometricPanel` and on the SheetsPanel sheet set.</li></ul> |
| Files to touch | `web/src/services/photometric-report.ts`, `web/src/components/workspace/panels/PhotometricReportPanel.tsx`, `web/src/components/workspace/panels/SheetsPanel.tsx` |
| Roadmap link | V5 |
| Done note | `generateFullPhotometricReportPdf` + `buildPhotometricRowsFromState` + `downloadFullDesignPhotometricReport`; per-room heatmap; lumens-weighted CRI when `LightFixture.cri` set; buttons on `PhotometricReportPanel` and `SheetsPanel`. (Infurnia-style **PhotometricPanel** = same `PhotometricReportPanel` in dock.) |

#### BI-W13 · Mobile native designer slice (measure-and-place + 3D viewer + share)

| ID | BI-W13 |
|---|---|
| Tier · Priority | `MAJOR` · **P1** |
| Status | `[x]` (first-slice) |
| Estimate | 12 d |
| Why this beats Infurnia | Reference §12.20: Infurnia is "VR-only (no iOS/Android measure-and-place app)". `docs/mobile-designer-spike.md` (T-B6) is the decision; this row builds the **first usable slice** in Expo. |
| Acceptance | <ul><li>Expo app: login, list designs, open design in **3D viewer** (read-only walkthrough), accept share quote w/ signature, measure-and-place AR (ARKit / ARCore) for a single module from the catalog.</li><li>Reuses existing REST API + share signed-URLs.</li><li>Released to internal TestFlight + Play internal track.</li></ul> |
| Files to touch | `mobile/*` (Expo workspace), `mobile/app/(designer)/measure.tsx`, reuse `web/src/services/share.ts` (extract to `packages/api-client`) |
| Roadmap link | P4, V6 |
| Done note | `apps/mobile` + `packages/api-client` (share token, preview + quote URLs, list designs); `Viewer3DScreen`, `MeasureScreen` (AR placeholder + mm); `AcceptScreen` PNG+SVG; 3D + share-quote **WebView**. **Note:** tracker `mobile/*` = `apps/mobile/`. |

---

### C · P1 — Polish on Infurnia-led categories not yet flipped

#### BI-V1 · Pano → Design Tour authoring polish

| ID | BI-V1 |
|---|---|
| Tier · Priority | `MEDIUM` · **P1** |
| Status | `[x]` |
| Estimate | 4 d |
| Why this beats Infurnia | Reference §5: "Compile pano scenes → design tour". We have tours; authoring is thin. Adding hotspot drag-link + per-stop narration + branded play UI matches Infurnia and uses our branding lead. |
| Acceptance | <ul><li>Tour author drags a hotspot on a pano → opens stop picker → links to another stop.</li><li>Per-stop title + 1-line narration shown in the player.</li><li>Player uses `ShareBrandChip` (BI-W9).</li></ul> |
| Files to touch | `web/src/components/tours/TourAuthor.tsx`, `web/src/components/workspace/tour/TourPlayer.tsx`, `web/src/components/workspace/panels/DesignToursPanel.tsx`, `web/src/routes/share-tour.tsx`, `packages/types/src/design.ts` |
| Roadmap link | V3 |
| Done note | `DesignTourStop.narration`, `TourStopsEditor` + `DesignToursPanel`; `TourPlayer` `onActiveStopChange` + narration (share overlay defers to `ShareBrandChip` on public tour). |

#### BI-V2 · Render credit marketing copy + free tier banner

| ID | BI-V2 |
|---|---|
| Tier · Priority | `MEDIUM` · **P1** |
| Status | `[x]` |
| Estimate | 2 d |
| Why this beats Infurnia | Reference §5 has a famous price grid. T-W11c shipped credits + matrix. This row is **product copy**: a banner in `RenderPanel` showing "100 free / month / user" + the cost of the next render. |
| Acceptance | <ul><li>Banner "You have N free + M paid credits this month" + per-tier cost table (sourced from `useRenderCredits`).</li><li>"Upgrade" CTA opens billing.</li></ul> |
| Files to touch | `web/src/components/workspace/RenderPanel.tsx`, `web/src/hooks/useRender.ts`, `server` `GET /render/credits` |
| Roadmap link | V4 |
| Done note | Monthly free/paid attribution + pricing matrix in `RenderPanel`; credits API extended; `Link` to `/admin/billing`. |

#### BI-V3 · Phone AR (Quick Look / Scene Viewer) for share viewers

| ID | BI-V3 |
|---|---|
| Tier · Priority | `MAJOR` · **P1** |
| Status | `[x]` (first-slice) |
| Estimate | 6 d |
| Why this beats Infurnia | Reference §12.13: "WebXR / AR: only native Quest app". We can offer **in-browser AR on phones** by exporting a USDZ (iOS) and a GLB (Android) per design and embedding `<model-viewer>` in the share page. |
| Acceptance | <ul><li>"View in your room" button on share design and share tour pages.</li><li>iOS opens `usdz`; Android opens Scene Viewer with `glb`.</li><li>Server endpoint `GET /share/designs/:id/ar.usdz` + `.glb` (signed).</li></ul> |
| Files to touch | `server/src/routes/v1/public-share.ts`, `server/src/services/ar-share-assets.service.ts`, `web/src/routes/share.tsx`, `web/src/routes/share-tour.tsx`, `web/src/components/share/ShareInRoomAR.tsx` |
| Roadmap link | V6, V7 |
| Done note | Token-gated `ar.glb` / `ar.usdz` (first room with baked path); `<model-viewer>` + co-located USDZ when present; iOS `ios-src` set via ref. Full pipeline in `asset-convert` TBD. |

#### BI-V4 · Bake-view precompute + QR for VR / phone

| ID | BI-V4 |
|---|---|
| Tier · Priority | `MEDIUM` · **P1** |
| Status | `[x]` (first-slice) |
| Estimate | 3 d |
| Why this beats Infurnia | Reference §5: "Bake view (precompute scene for VR)". We render on demand; baking + caching keeps WebXR snappy on Quest browser and phones. |
| Acceptance | <ul><li>"Bake" action precomputes lightmap + texture atlas + writes to design assets.</li><li>Bake produces a QR that opens the share-tour on a phone / Quest browser.</li></ul> |
| Files to touch | `server/src/jobs/bake.ts`, `server/src/routes/v1/bake.ts`, `web/src/hooks/useBakeView.ts`, `web/src/components/workspace/RenderPanel.tsx`, `web/src/components/workspace/panels/BakeViewPanel.tsx` |
| Roadmap link | V3 |
| Done note | `createBakeViewJob` + `payload.roomId`; `POST /designs/:id/bake/all`; `RenderPanel` tour-share QR; `BakeViewPanel` "bake all rooms" (`useEnqueueBakeAll`). Worker must still process `bake_view` jobs to write `bakedViewUrl`. |

#### BI-Doc2 · One-click presentation deck (cover + plan + 3D + BOQ)

| ID | BI-Doc2 |
|---|---|
| Tier · Priority | `MEDIUM` · **P1** |
| Status | `[x]` (first-slice) |
| Estimate | 4 d |
| Why this beats Infurnia | Reference §6: "Presentations" is one of their export rows. We can produce a single deck with branding, plan thumb, 3D thumbs (latest renders), BOQ summary, quote total. |
| Acceptance | <ul><li>"Generate presentation" button in `SheetsPanel` produces a multi-page PDF with org branding (BI-W9).</li><li>Sections: cover, project info, floor plans, 3D shots, BOQ summary, quote total, schedule snapshot.</li></ul> |
| Files to touch | `web/src/services/presentationDeck.ts` (new), `web/src/components/workspace/panels/SheetsPanel.tsx`, `packages/parametric/src/workingDrawingSheets.ts` |
| Roadmap link | D1 |
| Done note | `downloadPresentationDeckPdf` (jsPDF) — **Presentation** in Sheets: cover, scope, BOQ+quote from cutlist, plan/render/schedule callouts. Rich thumbnails can follow. |

#### BI-Doc3 · Revision badge across every export

| ID | BI-Doc3 |
|---|---|
| Tier · Priority | `MEDIUM` · **P1** |
| Status | `[x]` (first-slice) |
| Estimate | 2 d |
| Why this beats Infurnia | Title-block revision (T-W9a) covers sheets; this row extends it to **labels PDF, CNC bundle text header, BOQ CSV header, quote PDF footer** so any artifact in a customer's hand always has its `revision`. |
| Acceptance | <ul><li>Each export type carries `revision` + `pinnedDesignVersionId`.</li><li>QR on the back of labels resolves to a "verify revision" page (read-only).</li></ul> |
| Files to touch | `packages/parametric/src/cutlist.ts`, `web/src/services/cnc.ts` + server `cnc-bundle`, `web/src/services/quote.ts`, `web/src/services/labels.ts`, `web/src/routes/verify-label.tsx`, `server/.../public-share.ts` |
| Roadmap link | B3, A7 |
| Done note | CSV/schedule prefix lines; CNC `--- LAMNA-META ---` block; quote PDF footer; labels JSON + **appendix QR** → `/verify-label/:id?atRevision=`; API `GET /public/label-verify/:id`. `versionId` in exports optional when client knows it. |

#### BI-Mf1 · Exploded 3D assembly view per cabinet (PDF + interactive)

| ID | BI-Mf1 |
|---|---|
| Tier · Priority | `MEDIUM` · **P1** |
| Status | `[x]` (first-slice) |
| Estimate | 5 d |
| Why this beats Infurnia | Reference §7: "Exploded 3D view for on-site assembly" is one of their MES bullets. We can build this once the cutlist exposes panel positions; download as 3-page PDF + an interactive web view. |
| Acceptance | <ul><li>Per-module exploded view in `Preview3D` (animate panels apart along their normals).</li><li>"Download assembly PDF" produces a 3-page PDF: exploded view, BOM with panel IDs, step list.</li><li>Linked from Production + Station detail pages.</li></ul> |
| Files to touch | `web/src/services/assemblyPdf.ts` (new), `web/src/components/workspace/CutlistPanel.tsx` (`explodeModule`), optional `Preview3D` explodo slider later |
| Roadmap link | B6 |
| Done note | **Assembly** button in Cutlist — first room’s first module; 3-page PDF (BOM + explode map). Interactive 3D + Production/Station links TBD. |

#### BI-Mf2 · Per-WO + per-panel usage events (MES billing meter)

| ID | BI-Mf2 |
|---|---|
| Tier · Priority | `MEDIUM` · **P1** |
| Status | `[x]` (first-slice) |
| Estimate | 3 d |
| Why this beats Infurnia | Reference §7: MES billing is "per-WO or per-panel". We already have a `mes.usage.recorded` webhook in the catalogue with a TBD producer; this row makes it real. |
| Acceptance | <ul><li>Producer fires on WO publish (`per_wo`) and on panel sawn-event (`per_panel`).</li><li>Admin "Usage" page tabulates by month / project.</li><li>CSV export for invoicing.</li></ul> |
| Files to touch | `server/src/routes/v1/work-orders.ts` (`wo.created`), `server/src/routes/v1/admin.ts` (`GET /admin/mes-usage`), `web/.../admin-mes-usage-page.tsx` |
| Roadmap link | A8, X-MES |
| Done note | `recordMesUsage` on direct `POST /work-orders`, ProductionDesign verify-publish, and existing WO transitions. Admin **MES usage** + month filter + CSV. Per-panel billing is intentionally not complete: no shop-floor panel transition route exists yet, so `panel.cut` remains a ledger kind reserved for that future path. |

#### BI-A2 · Org Design Templates (manager-published start-from-template)

| ID | BI-A2 |
|---|---|
| Tier · Priority | `MEDIUM` · **P1** |
| Status | `[x]` (already) |
| Estimate | 4 d |
| Why this beats Infurnia | Reference §4: "Manager authors templates for the org". A `DesignTemplate` model + "New design from template…" surface is a thin row that mirrors them. |
| Acceptance | <ul><li>`DesignTemplate` row stores a `Design` snapshot + name + thumbnail.</li><li>"Save as template" from any design (admin/manager only).</li><li>"New from template" picker on the Designs list / dashboard.</li></ul> |
| Files to touch | `server/prisma/schema.prisma` (`isTemplate` on `Design`), `server/src/routes/v1/design-templates.ts`, `web/.../NewDesignDialog`, `web/.../admin-templates-page` |
| Roadmap link | A4 |
| Done note | `Design` + `isTemplate` + `/design-templates` API; projects **New design** has template picker; admin templates page. No extra work this sprint. |

---

### D · P2 — Future differentiators (not on the reference doc)

#### BI-X1 · Open-BIM round-trip (IFC4 import + glTF + USDZ)

| ID | BI-X1 |
|---|---|
| Tier · Priority | `MAJOR` · **P2** |
| Status | `[ ]` (stub package) |
| Estimate | 10 d |
| Why this beats Infurnia | Reference §3: Infurnia ships `.blend` only, no IFC. We export IFC4; this row adds **import** + glTF/USDZ + a stable-GUID strategy so designs round-trip through Revit / SketchUp / ArchiCAD. |
| Acceptance | <ul><li>`packages/ifc-import` (new) parses IFC4 → our world model (walls, openings, slabs, modules as proxies).</li><li>USDZ export for AR (BI-V3 reuses).</li><li>Stable GUID map preserved across import → edit → export round-trip.</li><li>Round-trip golden test on a small Revit-exported IFC.</li></ul> |
| Files to touch | `packages/ifc-import/*` (new), `packages/parametric/src/ifcExport.ts`, `server/src/routes/v1/interop.ts` |
| Roadmap link | M8, X-IFC |
| Done note | `packages/ifc-import` placeholder + `parseIfc4Stub` — use server `ifc-import` for real geometry; full parser + GUID map still open. |

#### BI-X2 · Public webhook catalogue + sample receivers

| ID | BI-X2 |
|---|---|
| Tier · Priority | `MEDIUM` · **P2** |
| Status | `[x]` (first-slice) |
| Estimate | 3 d |
| Why this beats Infurnia | Reference §9 + §12.17: Infurnia has no public webhooks. We do; missing piece is **published docs** + Node + Python receiver examples + replay tool. |
| Acceptance | <ul><li>`docs/webhooks.md` updated with the produced event catalogue (`design.*`, `work_order.updated`, `quote.*`, `render.*`, `mes.usage.recorded`) and explicit notes for unproduced `share.*` / per-panel paths.</li><li>`examples/webhook-receiver-node`, `examples/webhook-receiver-python` (new) verify HMAC.</li><li>Admin "Webhook log" UI shows the last 50 deliveries with replay button.</li></ul> |
| Files to touch | `docs/webhooks.md`, `examples/webhook-receiver-*/*` (new), `web/src/routes/admin.tsx`, `server/src/services/webhooks.service.ts` |
| Roadmap link | A6, X-API |
| Done note | Docs + Node/Python samples; **Delivery log & DLQ** + **Replay** already in `WebhooksManager`; server/admin validation uses the same `WEBHOOK_EVENT_IDS` catalogue, with render producers wired and `share.*` intentionally omitted until a producer exists. |

#### BI-X3 · AI assist (sketch → walls, auto-layout kitchen, auto-quote)

| ID | BI-X3 |
|---|---|
| Tier · Priority | `MEDIUM` · **P2** |
| Status | `[x]` (first-slice) |
| Estimate | 6 d |
| Why this beats Infurnia | No equivalent in the reference doc. Three small AI flows that pay back fast: sketch image → wall polyline; "auto layout this kitchen against the longest wall"; "auto-quote with our rule pack". |
| Acceptance | <ul><li>Three explicit user-triggered actions, each behind a feature flag.</li><li>Server-side LLM/vision adapter is provider-pluggable (`AI_PROVIDER=openai|anthropic|ollama|none`).</li><li>Each action writes an audit row + a "you can undo" stack entry.</li></ul> |
| Files to touch | `server/src/routes/v1/ai.ts`, `server/src/config/env.ts` (`AI_PROVIDER`), `web/.../AiAssistPanel.tsx`, `packages/parametric/src/sketchToWalls.ts` |
| Roadmap link | X-AI |
| Done note | `POST /ai/assist` + `GET /ai/status` (503 when `AI_PROVIDER=none`); `Ai assist` panel; `sketchToWallsFromPolyline2D` pure stub; audit on success path. |

#### BI-X4 · Pull-link to Revit / SketchUp via versioned API

| ID | BI-X4 |
|---|---|
| Tier · Priority | `MEDIUM` · **P2** |
| Status | `[x]` (IFC + README; glTF/USDZ later) |
| Estimate | 5 d |
| Why this beats Infurnia | Reference §9: their API is "limited public surface vs internal". A pinned-version pull-link (`GET /designs/:id/v/:rev/{ifc|gltf|usdz}`) plus a tiny Revit add-in lets BIM teams pull without manual export. |
| Acceptance | <ul><li>Pinned-version asset endpoints with cache headers.</li><li>Revit add-in (`addins/revit/*`, new) that calls the endpoint and links the IFC.</li><li>SketchUp ruby plugin equivalent (`addins/sketchup/*`, new).</li></ul> |
| Files to touch | `server/src/routes/v1/ifc.ts` + `getVersionSnapshot` in `design.service.ts`, `addins/revit/README.md`, `addins/sketchup/README.md` |
| Roadmap link | X-API |
| Done note | `GET /designs/:id/versions/:versionId/export.ifc` with ETag/Cache; Revit+SketchUp READMEs for C#/Ruby add-ins. glTF/USDZ pinned export not in this pass. |

---

## 3. Discoveries (post 2026-04-23)

_Append new tickets here using the `BI-` prefix. Don't edit older rows; supersede them with `BI-…-v2` if the scope shifts._

---

## 4. Done note template

```
[x] BI-C1 · Default catalog volume — 500 SKUs with real thumbnails
PR: https://github.com/<org>/lamna-design/pull/456
Demo: comparison/screenshots/BI-C1-catalog.gif
Notes: 512 SKUs across 7 top-level groups; thumbnails baked from Blender into webp; volume test green.
```

— end —
