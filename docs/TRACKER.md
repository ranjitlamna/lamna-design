# Lamna Design — tracker

> **Progress, milestones, and session log.**  
> **Capabilities:** [`CAPABILITIES.md`](CAPABILITIES.md) · **Open work:** [`BACKLOG.md`](BACKLOG.md)

---

## How to use

1. **Start of session:** Read BACKLOG top P0/P1 row; skim this file’s last revision.
2. **During work:** Log notable commits / PRs under **Revision history**.
3. **End of session:** Tick BACKLOG; update CAPABILITIES if surface changed; add a revision line here.
4. Do **not** start a new tracker markdown. Dated `comparison/` scrapes are evidence, not the live list.

Same protocol as `lamnaplus/docs/TRACKER.md`.

---

## Current metrics (baseline)

| Signal | Value | Command |
|--------|-------|---------|
| Portals | 4 (Designer / Production / MES / Admin) | [`docs/portals.md`](portals.md) |
| Parametric tests | A1–A7 gates green (2026-09-14) | see Test gates below |
| Web typecheck | clean (2026-09-15 Wave F) | `npm -w web run typecheck` |
| Server typecheck | **pre-existing** ioredis / `render-worker` errors | not a new regression |
| Graphify | 8389 nodes after C6+P3 (2026-09-16) | `graphify update .` |
| Infurnia parity | 74 ✅ / 16 🟡 / 2 ❌ on 92 code-verified rows (2026-09-22 A5-NEST/PD) | BACKLOG → Infurnia gap audit |
| Plus contract | Design expands `qty` on nest/labels/mapper; machining + `importIntent` + Hardware BOQ on push; Plus file boards[] untouched | `lamnaplus/.../cutlist-data-contract.md` |

Refresh numbers when a session actually re-runs the command.

### Test gates (Q1 Design)

```bash
npm -w packages/parametric test -- src/panelsOf.test.ts src/engine.test.ts src/autoDim.test.ts src/factoryHandoffMeta.test.ts src/cutlistHash.test.ts src/boundSweep.test.ts src/machineKeepOut.test.ts src/workscope.test.ts src/shutterFace.test.ts src/quoteBoqReconcile.test.ts src/schedules.test.ts
npm -w web test -- src/lib/elevationProjection.test.ts src/lib/componentDesignerDraft.test.ts src/lib/factoryHandoffStatus.test.ts src/components/workspace/panels/OutputsHubPanel.test.tsx src/lib/publishSignOffPack.test.ts src/lib/salesMode.test.ts src/stores/design.store.draft-tools.test.ts src/stores/design.store.ai-openings.test.ts src/lib/falseCeilingOps.test.ts src/lib/wallTreatmentMask.test.ts src/stores/design.store.false-ceiling.test.ts
npm -w server run test:unit -- src/services/sketch-vision.service.test.ts src/services/render-pricing.service.test.ts src/services/production-design-republish.test.ts
```

---

## Major milestones completed

### Engine consolidation (Phase 0 — 2026-06)

Single `@lamna/cutlist-engine` consumed at build time. Nest + labels SoR = Plus. Design quote kept. Bidirectional sync + factory bell events. No local QR fallback.

### Design depth / manufacturing first slices (2026-06)

SketchUp muscle memory, push/pull + infer3d, wardrobe internals inspector, drawing sheets v1, IFC/DWG slice, CNC goldens (Homag/Biesse/PGMX), true-shape + guillotine nest proxy, construction methods, S2M machine queue, AI assist / enhance hooks, asset packs, OpenAPI client.

### Beat Infurnia Wave A — Q1 (2026-09)

| Slot | Theme | Status |
|------|-------|--------|
| BI-INF-A1 | `panelsOf` + cutlist share solids; custom `ModuleMesh` | ✅ Design |
| BI-INF-A2 | Component Designer 3D pane; click solid → expr | ✅ Design |
| BI-INF-A3 | Elevation over solids + jaali + auto-dim | ✅ Design (HW centres closed with D4) |
| BI-INF-A4 | One status chip + pin / hash / nest-% | ✅ Design (live scan e2e open) |
| BI-INF-A5 | Workscopes + `orderQuantity` | ✅ Design + PD 1:N + offcut reuse (Plus contract file still open) |
| BI-INF-A6 | Machine keep-out rotate / `factory.blocker` | ✅ Design |
| BI-INF-A7 | `SweepSolid.bindTo` + profile cutlist + elevation | ✅ Design |
| BI-INF-C1…C6 | Sign-off pack, AI-default render, quote↔BOQ, MES UX, sales mode, Plus presets | 🟡 C1/C3/C5 Design (sheets snapshots; funnel not timed SLA); **C2 AI CTA closed**; **C4 exploded+pack closed**; **C6 saw preview + B15 picker** |
| BI-INF-D1…D9 | Designer gaps from 2026-09-14 audit | ✅ Design (F1 floors/buildings Y.Map). Collab maps merge into JSON `DesignVersion` (2026-11-11) |
| BI-INF-K1…K7 | Catalog parity | 🟡 K4 browser MTL leftover → F2 closed; K1–K7 Design |
| BI-INF-P1…P8 | Production / MES feel | 🟡 P1 nest tab leftover → F5 closed; P1–P6 + P8 Design; P7 open |
| BI-INF-X1…X3 | Platform (API keys, generated SDK, BU segregation) | 🟡 X1/X2/X3 Design (X3 not team RBAC) |

---

## Revision history

### 2026-11-11 — Regression rerun red, Linux 3D partial

- `npm run test:e2e:regression`: **74 passed, 1 skipped, 2 failed**, 8.0 min, exit 1. Failures: `r20-undo-atomicity` Delete key timed out in `openDesign` waiting for tagged 3D modules; Windows `kitchen 3d` got `byModuleId` 0 (expected 5) while the panel still showed MODULES 5 and the canvas was axes only.
- Linux `npm run test:visual:update`: **8 passed, 1 failed**, 1.4 min. `kitchen-3d-chromium.png` and `living-3d-chromium.png` written. Wardrobe 3D still received 0 tagged modules (expected 1) on both retries, so `wardrobe-3d` was not written. Plan and front elevation were regenerated. Snapshots are not committed. Grade stays **NOT READY FOR RELEASE**.

### 2026-11-11 — Regression green, Linux baselines partial

- `npm run test:e2e:regression`: **76 passed, 1 skipped** (golden full render), 8.7 min, exit 0. Includes the kitchen audit.
- Linux visual update: plan and front-elevation snapshots written for kitchen, wardrobe, and living (6 pngs). The three 3D shots were not written. After the scene was stable, `byModuleId` was empty (kitchen expected 5, wardrobe 1, living ≥ 2, all received 0). `scripts/visual-baselines-docker.mjs` uses `npm install` because the Playwright image's npm 11 rejects `npm ci` while the cutlist-engine file override is missing from the lock. Snapshots are not committed. Grade stays **NOT READY FOR RELEASE**.

### 2026-11-11 — Kitchen audit retry

- `e2e/kitchen-designer-audit.spec.ts` 1/1 in 26s. The earlier failures were a partial LamnaPlus links payload (now ignored instead of thrown) and a Job tree click with no timeout. Recorded findings stay: K&W not in the Build menu, no auto-generate sheets control, sheets PDF not obvious, no board-layout download, job tree and labels not on the Outputs menu. Full 77-test regression was not re-run as one job. Linux `docker run` still does not return. Grade stays **NOT READY FOR RELEASE**.

### 2026-11-11 — Constraint solve, collab flush, render proofs

- Adding a constraint runs `solveCassowary` in the same edit. Wall geometry edits and the move tool do too. Playwright R-09: 5/5, including move + undo for parallel, perpendicular, equal, and lockDim.
- Collab: last peer leave flushes the JSON snapshot immediately; a connected peer flushes on a 250ms debounce. `r03-collab-flush.test.ts` 2/2 on `lamna_test` after that change (debounce case ~340ms). The API process that listened at 05:21 UTC started after `presence.ts` was saved, so it is on 250ms. Hard kill while peers remain can still drop edits younger than that window, plus an in-flight write. Live restart spec not run (would kill port 3000).
- Render credit refund and frozen revision: `r01` + `r02` 15/15 on `lamna_test` (port 5432; 5433 stayed down).
- Save after a focused number field commits on blur. QA junior living now has one base module, material `laminate-white BWP`, width 660 mm (revision 13). Undo of that width was local only; the follow-up Save conflicted.
- Nightly leak spec: `tests/perf/leak-cycles.spec.ts` 2/2 (geometry 1.3m, materials 3.5m). `test.fail` is off. Locator clicks `[data-tour="view-mode"]` by title `3D (2)`. Regression and Linux visual baselines not green yet. Grade stays **NOT READY FOR RELEASE**.

### 2026-11-11 — Collab snapshot, cache cap, constraints, render pin

- `persistYjsSnapshot` merges Y.Maps into JSON `DesignVersion`. Restart can restore edits that never hit REST. `yjs:` bytes still refused.
- Preview material and texture caches capped at 256 / 128. Evicted entries are disposed. Nightly leak spec still `test.fail`.
- Structure **Solve** calls `solveCassowary`. coincident, lockX, lockY, collinear are in the kind menu. Playwright: those four options are choosable (1 passed). Four drag tests still miss the plan pane.
- Failed renders refund `purchasedDebit` only. Missing field refunds 0. Render and retry refuse a missing `designVersionId` instead of loading the latest revision. `.blend` export still uses the latest version.
- Production `web` build is current. `qa-inspector-prod-check` found no `__lamnaQA`. Playwright smoke 18/18. Live collab, R-01/R-02 integration, regression, and Linux visual baselines were not green.

### 2026-11-11 — Guillotine cuts follow LamnaPlus

- Local `@lamna/cutlist-engine` was a June snapshot. It is now a junction to `lamnaplus/backend/cutlist-engine` (`maxrects-guillotine@1`).
- Design smoke test uses the Plus contract: skip kerf-inflated strip checks, keep through-cuts and coverage. 6/6 pass.
- Saw appendix header uses the engine algorithm id. Layout-run placements read engine `w`/`h` when `width`/`length` are absent, and still store `guillotineCuts`.

### 2026-11-11 — Release audit, signed-in smoke

- LamnaPlus auth on port 5000 was down (`/lamna-auth/api/auth/login` 500). Started the backend. Phone login reached Projects.
- Smoke design `cmway40oi001915d07taawjb5`: room 5000×4000×2700, door fields 3100 / 900 / 2100 / 40. Undo restored a position edit. Save left the door at 3100. `__lamnaQA` absent. Recommendation stays **NOT READY FOR RELEASE**.

### 2026-11-11 — Release audit, second pass

- Guillotine “overlap” re-measured. Four tests still fail. Finished parts do not intersect; gap is 4 mm kerf. Validator adds kerf again. Saw line for the kitchen bottom is 573 mm vs finished end 569 mm.
- `localhost:5173` reaches the login form. No design session. Recommendation stays **NOT READY FOR RELEASE**. Detail in `qa/final-release-audit.md`.

### 2026-11-10 — Release audit

- Independent pass. No application source changed. Report: `qa/final-release-audit.md`.
- Serial results: web 338/338, root 157/157, dwg 16/16, parametric 273 pass / 4 guillotine overlap fail, server unit 142 pass / 3 env-isolation fail. Integration, Playwright, and browser workflows not run (5433 down, no app port up).
- Recommendation: **NOT READY FOR RELEASE**.

### 2026-11-10 — Entity Info opening fields show whole millimetres (EXP-2026-11-10-002)

- Confirmed display defect only. Click placement stays the raw projection. No 50 mm snap.
- `NumberField` gained optional `precision`. Door and window millimetre fields use `0`. Fields that omit it, including IBL intensity, keep the raw number.
- Regression: `web/src/components/workspace/inspector/DoorInspector.float.test.tsx` (red on `108.92116182572613`, then green). Live door click on `cmway40oi001915d07taawjb5` landed on `3100` and Entity Info showed `3100`.

### 2026-11-10 — Blank room matches the dialog (EXP-2026-11-10-001)

- Independent audit confirmed the blank-design contract bug and rejected EXP-2026-11-10-003. EXP-2026-11-10-002 stays open as an Entity Info display issue only.
- `getDefaultDesign()` now seeds a room named Room, 5000 × 4000 × 2700 mm, wall thickness 150. `NewDesignDialog` reads `blankRoomPlanLabel()` so both steps stay on that plan. Saved designs are not rewritten.
- Regression: `web/src/components/projects/NewDesignDialog.blank-room.test.tsx` (red before, green after). Live create on Smoke Project `smkmppl3fok`: `cmway40oi001915d07taawjb5` shows Entity Info `5000 × 4000 × 2700 mm`.

### 2026-11-10 — Architecture and QA audit

- Added `qa/application-architecture.md`, `qa/feature-inventory.md`, `qa/technical-risk-register.md`, and `qa/existing-test-coverage.md`.
- Static audit covers React/Konva/Three.js architecture, geometry and manufacturing parity, persistence, collaboration, exports, rendering, technical risks, current test coverage, and prioritized test targets.
- No application behavior or configuration changed.
- Added proposed testing architecture: `qa/qa-architecture.md`, `qa/test-strategy.md`, `qa/testing-roadmap.md`, `qa/bug-severity-guidelines.md`. Covers test layers, test-only read-only Three.js and plan inspector (`window.__lamnaQA`, env-gated), visual regression, perf, save/load, fault injection, AI exploratory loop, CI stages, reporting, and S1-S4 severity.
- **QA infrastructure (Phase 0):** root Vitest (`vitest.config.ts`, `tests/unit`, `tests/3d-engine`), Playwright QA mode (port 5174, `VITE_QA_INSPECTOR=1`, HTML/JUnit reports, trace/video/screenshot on failure), `e2e/support/{base-test,monitor,inspector,interactions,fixture-design}`, `fixtures/*` catalog, env-gated `web/src/qa/*` + `QaSceneProbe`, `tests/e2e/qa-infrastructure.spec.ts`, `tests/README.md`, `scripts/qa-inspector-prod-check.mjs`, npm scripts `test:unit:root` … `test:all`. Verified: `npm run test:unit:root`, `npm run test:e2e -- tests/e2e/qa-infrastructure.spec.ts`, `npm run test:qa:inspector-check` (vite build).
- **QA plan audit fixes:** `__lamnaQA.plan()` now reads tagged Konva nodes (`qa:<kind>:<id>` names on wall/arc-wall/door/window/dimension/module shapes) instead of returning `[]`. `renderer().contextLost` reads the GL context. Nested inspector objects are frozen. Monitor self-test added. The `/api/v1/designs` network allowlist entry is removed; it hid a lock-route 401 that logged the QA spec out. `mockDesignState` now uses `route.fallback()`. `orbit-fps.spec.ts` no longer injects fake FPS: it orbits the Three.js canvas and annotates FPS without gating. Walkthrough "Boolean subtract" strict-mode locator fixed. CI: `CORS_ORIGINS` adds :5174; Playwright artifact path is `qa/reports/`. Smoke 15/15 green.
- **Build + CI browser path:** `npm -w web run build` is green. Live-sync module creates stay sequential and the promise (not the resolved result) is what `Promise.allSettled` waits on. Board PDF and production-pack read optional `boardId` through a cast because the installed cutlist-engine typings predate that field. E2E job sets `PLAYWRIGHT_BROWSERS_PATH=.playwright-browsers` so install and `npm run test:e2e` use the same browser folder.
- **QA phases 1–4 harness:** Monitored E2E on all specs; persistence suite; server `test/fault/*`; `screenPoint`/`clickModuleOnCanvas`; visual + perf + a11y `@nightly`; exploratory charters + runners; CI coverage artifact, blocking smoke/persistence/visual, regression on `main`, `nightly-qa.yml`. Smoke **18/18** locally. Per-risk Phase 2 matrix (R-01…R-20) remains incremental—add specs as bugs are triaged, not weakened.
- **QA phases 1–4 completion pass:** Real risk tests for R-01…R-14 (server `test/risks/`, many `it.fails` known bugs), export oracles R-04/R-05/R-10/R-17/R-18/R-19 (`tests/3d-engine/`, `dxf-parser` + `web-ifc`), E2E risks R-06/R-09/R-10/R-20 + selection parity + `@live` R-03 + perf 50/200/500 + leak cycles + R-21 rerenders. CI: coverage ratchet (`qa/coverage-baseline.json`), audit ratchet (`qa/audit-baseline.json`), sharded regression, nightly with live job gated on `E2E_LIVE_ENABLED`. Legacy specs rewritten to shared mocks (`e2e/app`, `new-surfaces`, `mes-factory-loop`); stale ones tagged `@quarantine`. Smoke **18/18**, root unit **157/157**, web typecheck green. Remaining: Linux visual snapshot commit (`QA-VIS-BASE`), exploratory charter runs (`QA-EXP-RUN`), product fixes for known-bug tests.

### 2026-11-10 — Live designer exploratory pass

- Smoke project only (`smkmppl3fok`). Created `QA junior living 2026-11-10` (`cmwawuawy000115d01hcqhm3g`). Client project rows were not opened. No product code changed.
- High: Entity Info door position/width display the typed values, Save returns 200, the stored door stays at `108.92116182572613` / width 900 (EXP-2026-11-10-003). Click-placed position is that float (EXP-2026-11-10-002).
- Medium: Blank design dialog says 5m×4m; created room is Kitchen 4000×3000×2700 (EXP-2026-11-10-001).
- Report: `qa/exploratory-testing-report.md`. Kitchen, wardrobe, furniture, and drawing export were not reached.

### 2026-11-10 — QA leftovers

- Server risk specs R-01, R-02, R-11, R-12, R-13, R-14 and export oracles R-04, R-05, R-10, R-17, R-18, R-19 are normal `it` (QA-R01, QA-R04).
- Quarantine cleared: presentation CTA opens the Render panel, E5 logo route echoes `Origin`, E10, wardrobe module `wh-sliding` (QA-QUAR). Playwright on port 5179: E5, E10, wardrobe passed; CTA passed on 5181.
- Selection highlight clones materials instead of writing emissive onto the shared `mat()` cache (R-06). Pattern array and radial array push copies in one undo step. `hydrateFromServer` no longer clears undo when the incoming state already matches the store (R-20, autosave echo).
- Exploratory charters ran against the QA inspector. Report `qa/reports/exploratory/2026-11-10-charters.md`. Material round-trip keeps textures flat and geometries within `* 1.1 + 2` (QA-EXP-RUN).
- Coverage baselines for parametric, dwg, server-unit, and web are in `qa/coverage-baseline.json` (QA-COV-PKG). `scripts/coverage-ratchet.mjs` writes the report relative to each package and still emits it when tests fail.
- QA-VIS-BASE still open. `docker run hello-world` hung after the image pull. Existing containers are Exited 255. No Linux screenshots were hand-written.
- Still known failures, not weakened: R-03 (no Y.Doc persist), R-07/R-08 leak cycles, R-09 Cassowary kinds.

### 2026-10-30 — Shortcut reference download

- Design toolbar **Shortcuts**, and **Download shortcuts** in the `?` dialog, save `lamna-keyboard-shortcuts.pdf` for Lamna keys and SketchUp keys. H hides a selection only in Lamna keys. SketchUp H pans. SketchUp B opens Materials.

### 2026-10-30 — Catalog card pictures

- Components tray cards draw the isometric cabinet when the built-in `/catalog-thumbs` file is missing or only a few pixels. A real uploaded photo still replaces that drawing.

### 2026-10-30 — L corner plan and sliding shelf

- L-shape and magic corners draw as an L. The bounding square is the return. Each leg is 580 mm on a kitchen base, 320 mm on a wall, and 600 mm on a wardrobe. A catalog row that still stores the leg in `depth` places and draws the square. Blind, lazy, and diagonal corners stay rectangles.
- Sliding wardrobe catalog depth is 600 mm. The shelf stops 100 mm behind the front. Cards that still say 650 or 700 mm place at 600 mm.

### 2026-10-30 — Site back and shelf construction

- Catalog carcass back is 8 mm, set 12 mm in from the rear. Dragging that board changes the setback. Dragging the rear face of the carcass still changes depth.
- Shelf stops 40 mm behind the front and on the inner face of the back (500 mm on a 560 mm carcass at the 12 mm / 8 mm default). Reducing the setback to 10 mm makes that shelf 502 mm. A 6 mm back at that setback makes it 504 mm. Pulling the back forward shortens the shelf the same way. 0.5 mm side clearance.
- Door units get a shutter (1 mm inset, two leaves above 800 mm). Drawer units get a box: 85 mm front, 150 mm sides, 13.5 mm runner gap, 8 mm bottom. Sinks get 100 mm top rails. Base and tall units cut plinth boards. Sliding wardrobes extend the sides 32 mm and narrow the top 17 mm. Blind corners split a shutter and a fixed panel without changing the footprint.
- `edgeBands` on the module are written onto the cut panels. Wardrobe inserts stay on wardrobe modules. L-corner plan geometry is still open (`BI-INF-CONST`).

### 2026-10-30 — Module construction audit

- Compared `panelsOf` standard carcass, `buildStandardCarcass`, and the live Kitchen cut path with Infurnia help 9662030, 9662097, 9668925, 8473086, 9646476, 9662451.
- Height stack from the same day still matches. The panel generator does not: no shutter, no drawer box, 18 mm flush back, shelf clash, full top on sinks, skirting missing from the base cutlist, corner SKUs are rectangles, two carcass formulas. Ticket `BI-INF-CONST`. No construction code change in this pass.

### 2026-10-30 — Module families follow Infurnia construction

- Base, rolling shutter, and vanity: height is carcass only, plus 100 mm skirting and a 40 mm counter, lifted 12 mm for floor tile.
- Tall units, appliance towers, storage bases, shoe units, crockery, and dressers: same plinth, no counter.
- Wall, suspended, loft, and TV back panel: typed height only. No pelmet.
- Swing and sliding wardrobes: height includes 100 mm wooden skirting. Side panels run to the floor. Cutlist adds front and back skirting only.
- Partition panels are a catalog family and sit on the floor tile. False ceiling stays the room drop.
- Infurnia default sizes added beside the existing matrix: base 600×720×560, tall larder 600×2040×560, sliding wardrobe 1800×2100×600.

### 2026-10-30 — Base cabinet height matches Infurnia

- Kitchen base H is carcass only. 720 mm places a 720 carcass on a 100 mm skirting with a 40 mm counter, lifted 12 mm for floor tile (860 mm cabinet). Wardrobe H includes the skirting, so side panels are shorter by that plinth. Wall and tall units stay as entered.

### 2026-10-27 — SketchUp tool icons

- Toolbar, left palette, and the staged tool rail use SketchUp tool shapes: select arrow, line pencil, arc, move, rotate, scale, push/pull, tape, paint bucket, component, follow me, orbit, pan, zoom extents, and the draft tools.

### 2026-10-27 — No page-level horizontal scroll

- The SketchUp toolbar was one nowrap row wider than the window, so the browser showed a horizontal scrollbar.
- The shell now stays inside the viewport. Tool icons wrap onto a second line instead of widening the page. Plan, keymap, and the Edit menu stay on screen.

### 2026-10-27 — Blender 5.1 is the live still path

- `server/.env` `BLENDER_PATH` is Blender 5.1.2. A headless HD still wrote a real PNG. EEVEE id on 5.1 and 5.2 is `BLENDER_EEVEE` (the script already falls back from `BLENDER_EEVEE_NEXT`).
- Redis is not running, so the BullMQ worker cannot register. Worker-count checks now fail within 2s instead of hanging. Health reports photoreal ready and stills run inline in the API.
- Render panel default on this machine is HD (free), FHD 1 cr, 4K 5 cr. AI enhance stays unavailable until a real provider is set.

### 2026-10-26 — Render preview vs real enhance, HD default when Blender is ready

- Viewport grab is Preview (`intent: preview`, 0 credits). It does not local-tone and it is not labeled AI.
- AI enhance charges `RENDER_CREDIT_AI_VIEWPORT` only when `aiEnhanceReady` (flag + Plus secret + provider other than `sharp`). Otherwise `POST /render/ai-viewport` with `intent: enhance` returns 422. The original image stays next to a real result. Provider failure keeps the grab and does not claim an enhance.
- When `photorealReady`, the default still is HD (`still_hd`). FHD default credit is 1. 4K uses `RENDER_CREDIT_4K` on EEVEE as well (default 5). 360° stays separate.
- Sales funnel button is “Queue 3 previews”.

### 2026-10-26 — BI-INF-P8 review/print workflow lock

- `Design.workflowLock` (`review` | `print`) is a hard content freeze. Advisory `lockedByUserId` still does not block REST writes.
- Locked file rejects PUT state, world patch, version restore, and collab snapshots (423). Pipeline stage still moves.
- Ribbon: Lock for review / Lock for print. Canvas edits, undo, and autosave stop. Save-first before locking. Holder or admin unlocks.

### 2026-10-26 — Infurnia public recount

- New evidence [`comparison/infurnia-2026-10-26.md`](../comparison/infurnia-2026-10-26.md). Reference header and comparison index point at it. September delta §3 left stale on purpose.
- Help center: no dated article after Sweep (2 Apr 2026). India price cards unchanged. Global page contradicts them. Belmetio is a pilot (19 days vs a 7-day claim), not a help feature.
- This pass’s §4–§7 rows: 22 ✅ / 24 🟡 / 7 ❌, plus 12 leads. Seven misses: AI design options, MES phone, phone measure, user invite, billing, sales Order, Belmetio. Old 74 / 16 / 2 code audit not re-opened file by file.
- No product code changed.

### 2026-09-22 — BI-QA-WALK designer+Plus browser blockers

- Factory chip: live publish blocks and pin-drift beat a stale “Released”. Pin line shows Live r.
- Create design from a numeric Plus project writes `Design.lamnaPlusProjectId`. Links GET falls back to project / numeric `projectId`. Open from Projects sends `?lp=` and rebinds a mismatched link.
- Live sync re-runs when the Plus project id changes.
- Leftover “Shop width gate” 500 mm → 1220 mm at eval. Preset button matches.
- Plus BOQ ₹0 shows Design preview. Manufacturing `#boq` is a full-width first card; Render panel is last.
- Projects list hides E2E/smoke jobs unless toggled.
- Plus UI dist still a local Plus frontend build (Angular path). Not a Design contract change.
- Live-sync: hydrate (`serverRevision`) also ticks reconcile. Space create + module create same pass — leftover 0-module tray after open is gone.
- Live-sync Plus POST `/space-item` now sends `space_items[]` (Plus already required that). Plus create returns the new row ids (was oldest-N).
- Duplicate cabinet labels (four `wall 600×720×320`) no longer share one Plus space-item. Stolen ids get a new row.
- Live-sync cutlist: Design `mdf-18` now matches Plus `mdf-18 MDF`. Empty `lpCutlistIds` or a new space-item id re-pushes. Ensure no longer duplicates the same laminate.
- Plus login walked: Super Admin phone `9999999999` / `000000` (same as Design). SPA also serves `/cutlist` (was API 404).

### 2026-09-22 — A5-NEST + A5-PD (Design pair; unique primary kept)

- Nest: `expandCutlistQtyForFactory` before Plus optimizer; `totalParts` uses expanded copies. A5-PLUS contract markdown **not** written.
- Nest: GET Plus `/cutlists/offcuts/nest` → `offcutBoards` (material+thick match). After save, POST `layout-runs/:id/offcuts/register`. Persist still `boards[]`.
- Prisma: `WorkOrder.productionDesignId` N:1 + backfill from `PD.workOrderId`. **Did not drop** unique primary. Extras + POST `/work-orders` set the FK. List/verify return `workOrders[]`. Republish accepts sibling ids.
- Tests: nest qty+offcut unit; PD extras integration (3); link helper. Local `lamnadesign_db` migrate deploy applied.
- SoT: A5-NEST + A5-PD `[x]`. A5-PLUS stays Plus. Parity 74 / 16 / 2.

### 2026-09-22 — A4-LIVE Plus `label.scan` walk (local Plus = staging)

- `E2E_LIVE=1` `e2e/mes-factory-loop.live.spec.ts`: 3 passed, blocker skipped (no production-rank).
- Scan path is Plus `POST /api/cutlists/labels/scan` → Design webhook. No Design inject.
- Design fixes: Plus list reads `{ projects }`; GET `/cutlists` sends `project_id`; `toPlusWoodType` maps PLY→BWR / PB→BOARD.
- Live helper: kitchen design + fresh Plus project per run; `/lamna-auth/api` + `X-Requested-With`; 429 retry.
- Nest `boards[]` untouched. Raise-blocker UI not proven.
- Counts **72 / 18 / 2** at close. Later same day: A5-NEST + A5-PD → **74 / 16 / 2**.

### 2026-09-22 — Server boot: stale `@lamna/parametric` dist

- `tsx` loads `packages/parametric/dist` (`parsedMachiningToOps` missing). Source already re-exported it from `@lamna/cutlist-engine`.
- `npm -w @lamna/parametric run build` was failing: stale `@lamna/types` dist + `state.moduleStyles` (styles live on rooms) + `PackRow.copies` optional vs `packagingMetrics`.
- Fix: rebuild types; `generateCutlistFromState` / production cutlist read `room.moduleStyles`; stationPack pass `copies ?? 1`. Restart `npm run dev`.

### 2026-09-16 — Assessment canvas rev 17 (C6 + P3)

- Canvas `architecture-infurnia-sketchup-assessment.canvas.tsx` **rev 17**: C6 saw L×W + B15 picker and P3 `boardId` `A1`… / QR `bid` on the board. Production/MES **10 / 5 / 0**. Counts **71 / 19 / 2**. Factory ops **7→8**. Demo **4 / 5 / 7 still fail** (A4-LIVE staging, not missing boardId). Next: **A4-LIVE**.
- Evidence `comparison/architecture-phd-assessment-2026-09.md` **rev 12** header.

### 2026-09-16 — C6 station presets + P3 boardId (Both)

- C6: Design Outputs hub read-only saw L×W grouped qty + edge band-per-edge + declared sheets. Plus B15 L12/L30/C70 picker. No Prisma `CutlistPreset`. Plus B12 stock already shipped.
- P3: `@lamna/cutlist-engine` stamps nest `boardId` `A1`… (Plus persist `boardCode`). Design nest view / board PDF use it. QR v1 optional `bid` additive (`v` stays 1). Plus mint, Cutting Bay, thermal, layout-run labels pass `boardId`. Nest `boards[]` untouched.
- Counts **71 / 19 / 2**. Next: **A4-LIVE**.

### 2026-09-16 — Assessment canvas rev 16 (P2 + C4/P5)

- Canvas **rev 16**: P2 eight WO stages + C4/P5 packing on the board. Counts **69 / 21 / 2**. Demo **4 / 5 / 7 still fail**. Next: **C6** / **P3** / **A4-LIVE**.

### 2026-09-16 — P2 WO stages + C4/P5 packing (Both)

- WO states: `draft|cutting|edging|drilling|assembly|qc|dispatch|shipped`. Shared `@lamna/parametric` `workOrderStates`. Timeline on coverage. Station queues drilling/qc/packing.
- Plus `normalizeDesignScanType` keeps `drilling|qc|packing`. Onsite no longer marks factory cut.
- Station: exploded 2D, packing cartons, red missing-cut rows, ship `MISSING_PANELS`. `POST /work-orders/:id/panels/mark-stage`.
- Unit: parametric 7 + Design 12 + Plus 7. OpenAPI **193** paths. Nest `boards[]` untouched. A4-LIVE still staging. C6 / P3 open.
- Recount **69 / 21 / 2**. Demo **4 / 5 / 7 still fail** (presets / boardId / live staging / sales clock).

### 2026-09-16 — Assessment canvas rev 15 (H2 + P2-0)

- Canvas `architecture-infurnia-sketchup-assessment.canvas.tsx` **rev 15**: H2 + P2-0 on the board. Counts stay **67 / 22 / 3**. Demo steps **4 / 5 / 7 still fail** (WO depth / packing / sales clock). Next: **P2** extra WO states or **C4** packing.
- Evidence `comparison/architecture-phd-assessment-2026-09.md` **rev 11** header.

### 2026-09-16 — H2 Hardware BOQ + P2-0 label.scan correlation (Both)

- H2: pick list upserts Plus project Hardware section. Match Hardware Master `(category, name)`. Unmatched SKUs listed, Master not invented. Shop-added BOQ lines stay. `POST /cutlists/design-hardware-boq` for replace-with-zero-new-panels.
- P2-0: Plus scan + Cutting Bay emit `scanId` / `designId` / `panelKey`. Design resolves WO by workOrderId → factoryJobId → designId → Plus project. Panel key from mint `Panel#copy` or L×W×T.
- Unit: Design 19 + parametric 5; Plus 10. Integration `release-to-factory` not re-run (postgres `:5433` down). Nest `boards[]` untouched. Full P2 extra WO states still open.
- Leftover: A4-LIVE staging; C4 packing; C6 CutlistPreset; P3 `boardId`; no UI “discard factory edits”.

### 2026-09-15 — Assessment canvas rev 14 (H1)

- Canvas `architecture-infurnia-sketchup-assessment.canvas.tsx` **rev 14**: Wave E + Wave F + H1 on the board. Factory interaction **8→9**. Counts stay **67 / 22 / 3** (H1 is pin contract, not a new Infurnia row). Demo steps **4 / 5 / 7 still fail**. Next: **H2** Hardware BOQ or **P2-0** `label.scan`.
- Evidence `comparison/architecture-phd-assessment-2026-09.md` **rev 10** header.

### 2026-09-15 — H1 factory pin machining + Plus overrides (Both)

- Design cutlist emits hinge cups / handle bores / system32 DSL (`hardwareMachining.ts`). Mapper sends Plus `machining` + `importIntent.source=lamna-design`.
- Republish `planCutlistReplace` skips `plusOverride` rows. Factory push uses replace, not duplicate-create.
- PGMX `pgmxFull` no fake 4-corner drills.
- Plus: `CUTLIST_UPDATED`/`_DELETED` full snapshots; Generate save stamps `plusOverride`.
- Leftover: H2 Hardware BOQ lines; P2-0 `label.scan` correlation; no UI “discard factory edits”.

### 2026-09-15 — Wave F F0–F6 (Design)

Designer leftovers after Wave E. Plus nest/`label.scan` untouched. Y.Doc still not persisted.

- **F0** Playwright Chromium 9/9: `e2e/design-c1-c5-x1.spec.ts` (C1/C5/X1/E5/E10) + `e2e/hierarchy-d7.spec.ts` (E11) + `e2e/production-f5-nest.spec.ts`. Sales toggle on SketchUp toolbar. SheetsPanel no longer uses allocating zustand selector. Unissued resample banner sticky across Strict remount.
- **F1** Y.Map `floors` + `buildings` LWW. REST autosave SoT. `persistYjsSnapshot` no-op.
- **F3** Extra shutter dado (`shutter.dado`) ≠ full-span H/V split.
- **F2** Browser OBJ + sibling MTL `Kd` / `map_Kd`.
- **F4** Viewport `scheduleKind` includes `unified-boq`. Auto sheet count 17 unchanged.
- **F5** `/production` Nest tab = read-only `CutlistPanel` on pinned coverage rows.
- **F6** Scribed filler cutlist contour from nearest wall polyline.
- Graphify **8255** nodes. Next executable: **P2** (Plus-blocked).

### 2026-09-15 — Assessment canvas rev 12 + Wave F tickets (Design)

Refresh after Wave E. No product code in this revision.

- Canvas `architecture-infurnia-sketchup-assessment.canvas.tsx` **rev 12**: counts **67 / 22 / 3**; Wave E E0–E12 completed; rubric drawings representation 7→8, render interaction 6→7; demo steps **4 / 5 / 7 still fail**.
- Evidence `comparison/architecture-phd-assessment-2026-09.md` **rev 9** header.
- BACKLOG **Wave F**: F0 Playwright Wave E specs · F1 floors/buildings Y.Map · F3 extra dado · F2 browser OBJ+MTL · F4 `scheduleKind` · F5 Production nest tab · F6 wardrobe scribe. Run-order step 17. Plus pair remains step 18 / P2.
- SketchUp 2026 scorecard canvas stays June rev 17; pointer to live architecture canvas.

Next in this repo: **F0** then **F1**. Next for factory demo: **P2** (Plus-blocked).

### 2026-09-15 — Wave E Design-unblocked E1–E12 (Design)

Closed remaining Designer-portal tickets. Plus nest contract **untouched** (`boards[]`, no `sheets[]`).

- **E1** `Material.boardSizes` JSON + admin `/admin/catalog` editor + nest `boards[]` from catalog. `FALLBACK_BOARD_SIZE` 1220×2440. Qty = inventory hint.
- **E6** `resolveWorkscopeRooms` on schedules / unified BOQ / labels / DXF.
- **E7** `unifiedBoqMaterials` + `BoqSummaryBlock` materials list.
- **E5** unissued sign-off packs auto re-sample; issued `issueId` frozen; banner “updated from model”.
- **E4** still enqueue `camera {pos,target,fovDeg}` (Y-up → Blender Z-up); `blender-render.py` + CPU preview yaw/pitch.
- **E9** `RENDER_FREE_CREDITS_PER_USER` default 200; spend keyed `createdByUserId`; org inflight cap unchanged.
- **E10** sales funnel step Estimate: kitchen-run kit + `QuoteRevision` + `quote.pdf` + ₹ total.
- **E11** floor elevation input + `baseShape` JSON; room sheet W×D×H + `floorFinishId`.
- **E12** `rowToKdtBan` / `rowToFelderTcn` + goldens; Interop lists `.ban` / `.tcn`. P7 stays Plus-side.

Counts **67 / 22 / 3**. Next: **P2** (Plus-blocked — report first). Do not start E13/E14 without Plus invite/billing APIs.

### 2026-09-15 — E8 MachineProfile.maxY in CNC rotation (Design)

`chooseCncRotation` skips any 0/90/180/270 whose post-rotation workpiece W > `profile.maxY`. If every rotation fails, `factory.blocker` names `maxY`. `applyMachineKeepOutsToRows` now runs when keep-outs are empty but `maxY` is set (engine + production-cutlist already pass `state.machineProfiles`). Mfg Rules clamp seed sets `maxY: 1600`.

Tests: `machineKeepOut.test.ts` 5/5 (A6 + E8). Counts **58 / 30 / 4**. Next: **E1** (verify Plus nest `sheets[]` first).

### 2026-09-15 — E3 catalog CSG guard + E2 shutter 3D tiling (Design)

Freeform axis vs Infurnia (not SketchUp): push/pull stays on the manufacturing graph; shutter face tiles in 3D.

- **E3** `facePullCommitMode` takes `moduleType`. Catalog / custom → `parametric` even with Shift; toast “Use Massing for freeform”. CSG only if `importMeshGeometry` or `massing`+Shift. Hook `useMeshFacePushPull` passes type.
- **E2** `classifyShutterSketchUv` / `mergeShutterSplit` / `setShutterRegionFinish` / `shutterFaceSubpanelRows`. `sketch-3d` full-span H/V → split (no groove prompt); inspector per-panel finish; Preview3D tiled quads; cutlist host shutter still has groove holes + one `shutter.subpanel` row per tile.
- E2E `e2e/b1-c2-parametric-render.spec.ts` toolbar hint names split + groove. Inspector Right `+` 600→610 still the parametric path.
- Rubric: Freeform **interaction 7→8**. Representation stays 8 (no B-rep). Counts **57 / 31 / 4**. Next: **E8**.
- Canvas rev 10; comparison md rev 7.

Tests: parametric `parametricFacePull` / `shutterFace` / `shutterFaceSketch` / `panelsOf` / `engine` / `goldenManufacturing` / `boundSweep`; web typecheck; Playwright `e2e/b1-c2-parametric-render.spec.ts` 2/2 (inspector 600→610 + sketch-3d split/groove hint). Vite ws `ECONNREFUSED` expected without Plus.

### 2026-09-15 — Independent Infurnia re-scan (rev 9 canvas, no new features)

Re-opened the Wave E file:line claims. **Counts held: 55 ✅ / 33 🟡 / 4 ❌ on 92 rows. Rubric unchanged.**

- Confirmed still true: Shift+CSG (`facePullCommitMode`), `maxY` unread, `DEFAULT_BOARD_SIZE`, no `CutlistPreset`/`boardId`, five WO states, `persistYjsSnapshot` no-op, schedules skip workscope, unified BOQ has no materials block, Blender auto-frame camera, render credits per `orgId`, `/admin/billing` ComingSoon, users list-only, no `.ban`/`.tcn`, station has no packing/exploded.
- Nuance: `FloorsPanel` **displays** `+elevation mm` and already edits slab/height — E11 leftover is an elevation **input** + base-shape polygon + room W×D×H/floor finish, not “floors have no elevation.”
- OpenAPI generated.json = **192** paths.
- **On par = 3 products** written into BACKLOG (Designer this repo / Factory Plus pair / Sales mode). Softened “no designer-visible Infurnia row left after E1–E12.”
- Canvas rev 9; comparison md rev 6. Next executable: **E3**.

### 2026-09-15 — 92-row Infurnia code recount → Wave E (Design)

Five parallel code audits (hierarchy · design tools + catalog · render + docs · manufacturing incl. `lamnaplus` · admin + API + sales + mobile) opened every `infurnia-capabilities-reference.md` §2–§9 row by file:line. Rule applied: ticked ticket with named leftover = 🟡.

- **Recount:** 55 ✅ / 33 🟡 / 4 ❌ on 92 rows (was 63 / 8 / 2 on 73 rows). Missing outright: packing + missing-panel gate, billing & subscription, core-material board sizes admin, sales `Order`.
- **Rubric:** rendering output 7→6 (default AI CTA without Plus secret = viewport capture + `sharp` tone). All other axes held: Modular 9/9/9/7 · Freeform 8/7/4/6 · Drawings 7/8/8/7 · Render 7/6/**6**/8 · Factory 9/8/9/7.
- **Bug fixed (E0):** SketchUp toolbar **Dimension** tool had no `TOOL_HANDLERS` entry → dead on plan. `dimension: measureTool` in `web/src/components/floor-plan/tools/index.ts`; test `tools/toolHandlers.test.ts` (2/2) guards every toolbar draft tool.
- **Schema-vs-behaviour gaps found:** `MachineProfile.maxY` never read (E8); `/admin/billing` `AdminComingSoon` while CAPABILITIES said “Credits / flags” (wording fixed); project-hub WIP is HTTP poll not realtime (wording fixed).
- **BACKLOG:** gap table replaced with 92-row recount; new **Wave E** (E0 done; E1–E12 Design-unblocked in run order; E13–E14 Plus pair; E15 parked); run order steps 16–17.
- **Canvas** `architecture-infurnia-sketchup-assessment.canvas.tsx` rev 8; `comparison/architecture-phd-assessment-2026-09.md` rev 5 header.

Tests: web `toolHandlers.test.ts` 2/2; web typecheck clean.

Next run-order: **E3** catalog CSG guard (Design, S).

### 2026-09-15 — B1 parametric pull / C2 AI default / D1 3D groove (Design)

Shipped (leftovers from D9 / C2 / D1):
- **B1 / D9 leftover** Plain massing-tool drag on catalog/custom `panelsOf` commits `commitParametricFacePull` (W/H/D or custom panel `thick`). Never writes `importMeshGeometry`. Shift or existing import mesh still CSG-bakes soup.
- **D1 leftover** `sketch-3d` on shutter/door front → `appendShutterGroove` (UV polyline + width prompt). Inspector tiling → sub-panels leftover.
- **C2 leftover** Default client CTA = `runClientRenderFlow` → `ai_viewport`. EEVEE still secondary. `moduleToBlenderBoxes` / `projectStateToScene` emit one box per `panelsOf` solid. `RENDER_WORKER_CONCURRENCY` default **2**.
- E2E `e2e/b1-c2-parametric-render.spec.ts`: inspector Right `+` 600→610; Outputs → Client presentation (AI) queues `ai_viewport`. Walkthrough lock mock `route.fallback()` so GET `/lock` is not swallowed.

Tests: parametric `parametricFacePull` / `blenderSceneBoxes` / `shutterFaceSketch`; web `clientRenderFlow` / `aiViewportRender` / `catalogPushPull`; server `blender-scene`; web typecheck; Playwright `e2e/b1-c2-parametric-render.spec.ts` (2/2: inspector 600→610 + AI CTA; sketch-3d shutter-groove hint).

**Parked:** P2 / C4 / C6 / A4-LIVE / A5-* Plus-blocked. Shift+CSG dual-graph remains on purpose. Enhance still Plus `RENDER_AI_ENHANCE`.

Next paper run-order: **P2** (Plus-blocked). Do not start.

### 2026-09-15 — D9 / K4 / K7 / X3 / TASK-* (Design)

Shipped:
- **D9** Sketch-3d **Pencil** polyline (dblclick / Enter) + massing extrude. Massing tool on `panelsOf` merges panel boxes into `MeshPushPullBody`. Leftover: CSG still writes `importMeshGeometry`.
- **K4** `import_obj` / `import_fbx` in `blender-convert.py`; Interop + catalog allow `.obj`/`.fbx`. Needs Blender. Browser OBJ ignores MTL.
- **K7** `CatalogItem.ownerUserId`; GET `/catalog` hides others’ unpromoted personal SKUs. Backfill from `CustomModule.authorId`. Platform SKUs stay visible.
- **X3** Additive `BusinessUnit` + admin CRUD; `?businessUnitId=` on projects/catalog. Empty query = org-wide. Not team RBAC.
- **TASK-DW-MOVE** already in MoveTool. **TASK-ARCH-PANELS** polyline → `massingProfile` (contour helper validates). **TASK-WARDROBE-UI** dedicated panel + 32 mm snap. **TASK-SKP-ETAG** SketchUp `If-None-Match`. **TASK-OEM-PORTAL** admin OEM CRUD (no Maestro). **TASK-MFG-SCRIPT-UI** textarea + sandbox POST. **TASK-USDZ** live GLB from panel boxes (USDZ still bake). **TASK-MOBILE-LINKS** `lamna://design/:id`. **TASK-RENDER-SLA** inflight cap + `/admin/render-sla`.

**Not done:** `TASK-IFC-RT` (regex SoT), Plus-blocked `TASK-EST-TEMPLATES` / P2 / C4 / C6 / A4-LIVE / A5-*. Prisma migration `20260915010000_p3_owner_bu_oem`. Env `RENDER_MAX_INFLIGHT`.

Tests: server unit `catalogScope` / `importKind` / `businessUnitAccess` / `renderQueueGuard` (11). web `sketch3dPolyline` / `catalogPushPull` / `wardrobeUvSnap` / `archPanelContour` / `designStateMeshBoxes` / `lamnaDeepLink` / `catalogModelUpload` (14). web typecheck. OpenAPI 237=237. `@lamna/api-client` generate. Integration not run — Prisma `db push --force-reset` blocked. e2e Chromium `EPERM` leftover.

### 2026-09-14 — C1 leftover C5 leftover M6 X1 X2 (Design P2 empty of unblocked rows)

Shipped:
- **C1 leftover** Sign-off pack stamps shared `issueId` + `linkedModelRevision` on every page. Apply org template from `/branding` without rebuilding viewports. Sheets still snapshots.
- **C5 leftover** Stage-bar funnel: Import PDF → Queue 3 AI looks → Issue + e-sign share. Not a timed SLA; 3 looks ≠ 3 priced SKUs.
- **M6** Catalog carcass viewport defaults to `panelsOf` even with `modelUrl`. GLB only if `displayOnlyModel && exploded===0`. Massing stays extrude. Flag never set by API yet.
- **X1** Prisma `ApiKey`; mint `lmk_…` once; SHA-256; revoke; scopes `*` / read / write; `RATE_LIMIT_API_KEY_MAX`; Admin `/admin/api-keys`. JWT path unchanged. Plus contract untouched.
- **X2** `createGeneratedClient` from OpenAPI; CI `git diff` on `packages/api-client/src/generated.ts`. Thin `request()`, not per-op SDK.

Tests: web `publishSignOffPack` / `salesFunnel` / `catalogViewport` / OutputsHub (17); server `apiKeyCrypto` (1); `@lamna/api-client` build; web typecheck; OpenAPI 231=231. Integration `server/test/api-keys.test.ts` **not run** — Prisma blocked `db push --force-reset` on disposable `lamna_test:5433`. e2e spec written; Playwright Chromium binary missing (`EPERM` install).

**Parked (Plus / report-first):** P2 WO stages, C4+P5 packing, C6 presets, A4-LIVE, A5-*, P3 boardId, TASK-IFC-RT, TASK-EST-TEMPLATES.

Next paper run-order: **P2** (Plus-blocked). Do not start.

### 2026-09-14 — D7 D8 K2 K3 K5 P6 (Design P2; Plus-blocked parked)

Shipped:
- **D7** Floor slab (Window → Floors), building origin/rotation/clone, room category + wall paint. e2e `hierarchy-d7.spec.ts`.
- **D8** `useYjsCollab` via shared design socket; rooms LWW; lock advisory; `persistYjsSnapshot` no-op (REST autosave SoT). e2e two-tab rename.
- **K2** `Leaf.shutterSystemSku` → hardware schedule + shutter cutlist rows. Inspector select `shutter-system-sku`.
- **K3** Wardrobe kinds `shelf` / `drawer` / `divisional-shutter` + cutlist. Inspector kind select.
- **K5** `POST /materials/:id/albedo` (JPEG/PNG on disk, no Prisma column). Materials tray upload. 3D `pbr.albedo` + Blender `albedo` path.
- **P6** `GET /admin/project-hub/wip` org-wide; admin Live WIP table.

Playwright (browser clicks): `e2e/infurnia-p2-wave.spec.ts` (D6/K2/K3/K5), `e2e/admin-project-hub-p6.spec.ts`.

**Parked (Plus / report-first):** P2 WO stages, C4+P5 packing, C6 presets, A4-LIVE, A5-*, P3 boardId, M6, X1 API keys, X2 generated client, P3 D9/K4/K7/X3.

Next Design P2: **X1** API keys — report blast radius before Prisma `ApiKey`.

### 2026-09-14 — D6 false-ceiling polygon + cove + wall shape mask

Design P2 **D6** shipped:
- `FalseCeilingInspector` polygon vertex table (trace walls / use room outline) + cove strip toggle.
- Cove on writes `coveHeightMm` / inset / color and `LightFixture` `kind:'cove'` ids `fc-cove-*` (photoreal); 3D `CoveStrip` unchanged.
- `setFalseCeiling` now takes full `FalseCeiling` so drop/color patches no longer wipe polygon/cove.
- `WallTreatment.shapeMask` `{u0,u1,v0,v1}` — inspector + plan overlay clip + 3D face overlay.

Tests: `falseCeilingOps.test.ts`, `wallTreatmentMask.test.ts`, `design.store.false-ceiling.test.ts`. Rebuild `@lamna/types` so server Zod keeps `shapeMask`.

Next Design P2: **D7** floor + building settings.

### 2026-09-14 — D5 arc-wall authoring (P2 WO stages parked)

P2 drilling/QC/dispatch **not started** (Plus `label.scan` pair). Design P2 **D5** shipped:
- `arc-wall` tool: start → end → apex; VCB radius after chord (`commitArcWallRadiusMm`).
- `bulgeFromThreePoints` / `signedBulgeFromRadius` / `closestPointOnWall` in `@lamna/parametric`.
- Door/window snap + plan glyphs + move-slide use arc-length. Elevation `wallLen` unrolls.

Tests: parametric `arcs.test.ts`; web ArcWallTool / geometry / elevationProjection / applyVcbEnter. Typecheck clean.

Next Design P2: **D6** false-ceiling polygon + cove.

### 2026-09-14 — Wave C / D / K / P Design slice (not full backlog)

Design-owned run-order tickets implemented. **Plus-blocked tickets untouched** (P2 WO stages, C4/P5 packing, C6 presets, A4-LIVE, A5-PLUS/NEST/PD, M6).

Shipped this session:
- **D1** shutter-face inspector (shaker / H-V) → cutlist grooves + elevation lines. 3D face-sketch leftover.
- **D4 + A3-HW** ElevationView Auto-dim + hardware centres persisted on `Wall`.
- **D3** extend / draft-arc / leader / area-tag + LAMNA keymap `a`.
- **D2** `addDoor`/`addWindow` patches + PDF first-page raster (`pdfjs-dist`). Vision goldens still Plus.
- **K1** Inspector Save as SKU (existing publish routes).
- **K6** unified BOQ PDF/CSV. Viewport Zod `scheduleKind` leftover.
- **C1 [~]** sign-off pack planner + Outputs hub (org template / issued revision leftover).
- **C2** `still_hd`/`still_fhd` + `RENDER_WORKER_CONCURRENCY`. Default CTA not exclusively AI.
- **C3** quote↔BOQ report in Outputs hub.
- **C5 [~]** sales-mode toggle + tool allow-list. 30-min funnel leftover.
- **P1** republish to existing WO + nest % + connectors. In-portal nest tab leftover.
- **P4** cutlist Finish column.

Tests: parametric shutterFace/autoDim/quoteBoq/schedules; web typecheck clean; web targeted vitest 26; server `test:unit` sketch-vision + render-pricing. New dep: `pdfjs-dist` (web).

**Do not start P2 without go-ahead** — blast radius in session report (Prisma `WorkOrder.state` string, `WORK_ORDER_STATES`, Plus `label.scan` cutting→edging).

### 2026-09-14 — Infurnia gap audit → BACKLOG waves D / K / P / X

- Five parallel code audits against `comparison/infurnia-capabilities-reference.md` §2–§9 (~70 items; hierarchy, design tools, catalog, render/docs, MES/admin/API). Result: 37 ✅ · 32 🟡 · 3 ❌.
- ❌: custom shutter face design, packaging + missing-panel check, business-unit segregation. Notable 🟡: `useYjsCollab` never mounted; WO states stop at `shipped` with no drilling / QC / dispatch; AI plan import walls-only; `autoDimensionElevation` export-only; Production portal cannot republish to an existing WO; JWT-only public API.
- BACKLOG now has a **Run order** (15 steps) plus new tickets `BI-INF-D1…D9`, `K1…K7`, `P1…P8`, `X1…X3`. C2 absorbs HD/FHD render kinds + worker concurrency; C4 absorbs station exploded view; C6 absorbs Plus label-preset picker (Plus `CUT-EASE-B15`).
- CAPABILITIES §16 parity table extended; “code-verified parity” list added so shipped items are not re-ticketed.

### 2026-09-14 — Kitchen audits + UX redesign notes deleted

- Removed `comparison/live-kitchen-audit-*.md`, `lamna-ux-redesign.md`, `lamna-ux-gap-matrix.md`. Stage-rail comments in web no longer point at those files.

### 2026-09-14 — Planning archives deleted

- Removed `TASKS.md`, `tasklist/`, `comparison/beat-infurnia-plus-plan-2026-09.md`, `comparison/lamna-beat-infurnia-tracker.md`, `comparison/infurnia-video-parity-tracker.md`, `comparison/lamna-ux-implementation-backlog.md`, `comparison/lamna-ux-backlog.md`. History in git. Live list = this trio only.
- Dated `comparison/` scrapes kept (evidence).

### 2026-09-14 — Docs SoT (Plus pattern)

- Added `docs/CAPABILITIES.md`, `docs/BACKLOG.md`, `docs/TRACKER.md` as the **only** live planning trio.
- Cursor rule `.cursor/rules/docs-sot.mdc` points agents at this trio.

### 2026-09-14 — Q1 P1 A5–A7 (Design)

- **A7** `SweepSolid.bindTo` panel face / wall edge. Bound sweeps → one `kind:'profile'` cutlist row. Elevation `'profile'`. 3D resolves bind before mesh.
- **A6** `MachineProfile` keep-outs; rotate 0/90/180/270 or `factory.blocker`. `cncRotation` on PGMX + LAMNA-META + labels. Mfg Rules **Clamp keep-out** seed. Field kit docs.
- **A5** `Workscope` + `activeWorkscopeId`; `Module.orderQuantity` → row `qty` (no row dup). `generateCutlistFromState`. Outputs hub picker. Pin `factory_handoff` optional `scopeId`/`scopeName`. Release/verify accept `workscopeId`. Extra scopes → extra WOs; PD still 1:1.
- Plus-safe: `expandCutlistQtyForFactory` so nest/labels work **without** Plus contract edit.
- Bugfix: `workscopes ?? []` / `machineProfiles ?? []` were new arrays every render → Outputs hub loop. Use module-level empty constants.
- Tests: `boundSweep`, `machineKeepOut`, `workscope`, elevation profile, `factoryHandoffMeta` scope case. Web typecheck clean. `graphify update .` run.
- **Not done:** Plus `qty`/`scope` contract, cross-WO offcut share, Prisma PD↔N WOs, HW centres, live scan e2e, catalog GLB `panelsOf`.

### 2026-09 — Q1 P0 A1–A4 (Design)

- A1 `panelsOf` + `moduleToCutlist` share solids.
- A2 Component Designer 3D; push-to-floor `customPanelsRaw`.
- A3 elevation projector + auto-dim chains.
- A4 Outputs hub status chip; pin + cutlist hash + nest % on WO artifacts. Live MES spec written.

### 2026-09-13 — Infurnia re-scrape (research)

- Snapshot [`comparison/infurnia-2026-09-13.md`](../comparison/infurnia-2026-09-13.md). New tickets A5–A7, C5–C6; C1 widened to live-linked sign-off.

### 2026-06 — Engine consolidation + first-slice roadmap

- Phase 0 SoR locked. Factory handoff, no local QR, nest proxy.
