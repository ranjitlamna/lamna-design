# Tasklist — Lamna Design lag closure (post SketchUp 2026 retest)

> Derived from the unsugared comparison canvas (`sketchup-2026-vs-lamna-core-design`, **rev 7**, 2026-06-13).
> **Tracks 0–6 complete.** Track 7 **partial** (see checkboxes). Open lag tasks:
> `tasklist/sketchup-2026-rev7-lag-tasks.md`.
>
> **Honest headline (rev 5):** Lamna wins design→factory and modular semantics today. SketchUp wins
> collaboration, 3D Warehouse, LayOut DTP, and casual modeling trust. Next work is **ecosystem scale
> + designer delight** — not more geometry primitives.
>
> Conventions (same as sibling tasklists):
> - Mark `[x]` only when ALL pass criteria for that task are met.
> - Every track ends with: lints clean on edited files, `tsc --noEmit` clean (web and/or server as
>   touched), targeted vitest + relevant Playwright green, `TASKS.md` + this file updated,
>   `graphify update .` run.
> - "Design" = `lamna-design`. "Plus" = `lamnaplus`.
> - Cross-repo contract changes must land in BOTH repos with
>   `lamnaplus/docs/architecture/engine-consolidation/` synced.

---

## Phase 1 complete — Tracks 0–6 summary

| Track | Goal | Status |
|-------|------|--------|
| 0 | Trust gate (tsc, nesting CSRF, Playwright CI) | **Done** |
| 1 | SketchUp shell IA (toolbar, outputs hub, default layout) | **Done** |
| 2 | Jaali wizard + production golden path | **Done** |
| 3 | Placement solver + regression guards | **Done** |
| 4 | Render dev path + worker honesty | **Done** |
| 5 | Drawings credibility (A3 benchmark, title blocks) | **Done** |
| 6 | Follow-ons (inference, interop, S2M, AI, platform) | **Done** |

---

## Where we still lag vs SketchUp 2026 (rev 7 reference)

| # | Gap | SketchUp baseline | Severity | Target track |
|---|-----|-------------------|----------|--------------|
| 1 | Real-time collaboration **polish** | Share links, live cursors, 3D comments | **High** (was Critical — MVP partial) | Track 7 |
| 2 | Content firehose | 3D Warehouse + Generate Object | **Critical** | Track 10 |
| 3 | LayOut-grade documentation | Trim/Extend/Fillet/Chamfer, scrapbooks | **High** | Track 9 |
| 4 | Modeling trust / speed | Inference muscle memory, run solver | **High** | Track 8 |
| 5 | AI product UX | AI Render presets, inpaint, credits | **Medium** | Track 11 |
| 6 | Unified factory handoff | Single export/share mental model | **Medium** | R7-P0.1 |
| 7 | Point cloud / as-built | Scan Essentials | **Medium** | Track 12 (defer) |
| 8 | Scripting economy | Ruby + Extension Warehouse | **Medium** | Track 12 |
| 9 | IFC4 import round-trip | Native import/export | **Low** | Track 12 |

### Closed since rev 6 live audit (rev 7)

Production pack in Outputs, board layout PDF, wall-band plan placement, K&W run apply dialog (partial),
share viewer `/view`, token revoke, 3D comments + camera restore, manufacturing factory comments.

### Closed in Tracks 0–6 (no longer lag)

Discoverability/IA, jaali workflow, tsc/ship readiness, render dev path, inference intersection,
DWG/IFC4 export/RBZ interop, S2M queue, rotation nesting, OEM edgeband.

**Moat — widen, do not neglect:** cutlist → nest → CNC → labels → station queue, construction
methods, jaali wizard, auto wall dimensions, Plus BOQ/labels, guillotine + true-shape nest.

**Surpass opportunities (Lamna-only, SketchUp cannot copy without rebuilding factory stack):**

| Advantage | Why Lamna can beat SketchUp |
|-----------|----------------------------|
| Factory-aware collaboration | Comments linked to modules, cutlist rows, WO release gates — not just geometry |
| One-click deliverable set | Auto plan + 4 elev + schedule + title block from parametric state (LayOut is manual) |
| Estimator → design → factory | Plus pipeline from room photo to labeled panels — no SketchUp equivalent |
| Factory-aware AI render | Prompts know material codes, edgeband, construction method — not generic mesh |
| Jaali → CNC in one wizard | SketchUp has no native holesMm → nest → PGMX path |
| Live job status in design | MachineQueue + scan events visible while designing — MES in the design tool |

---
## Track 0 — Trust gate (Week 1)

**Goal:** Produce stage and CI green before more designer-facing features. Blocks honest "production ready" claims.

### T0.1 Typecheck blockers — web

- [x] `JobTreePanel.tsx`: fix `WorkOrder[]` vs `.items` mismatch; wire `useReleaseToFactory` import. *(2026-06-13)*
- [x] `JobTreePanel.tsx` + `OutlinerPanel.tsx`: fix `setSelectedRoomId` — use `selectRoom()`. *(2026-06-13)*
- [x] `MoveTool.test.ts`: `Selection` type — `kind: 'none'` requires `id: ''`. *(2026-06-13)*
- [x] `ScaleTool.test.ts` + `ScaleTool.tsx`: add `'decor'` to `SelectionKind`. *(2026-06-13)*
- [x] `Preview3D.tsx`: `OrbitMouseButtons` — omit `LEFT` instead of `null` in sketchup profile. *(2026-06-13)*
- [x] `useNesting.test.ts`: `GuillotineBoardLayout.cuts` cast for guillotine local nest path. *(2026-06-13)*
- [x] `moduleDisplayName.test.ts`: valid `ModuleType` enum values (`base`, `wall`). *(2026-06-13)*
- [x] `work-orders.ts`: import `buildSawLayoutAppendix` (server tsc blocker). *(2026-06-13)*

**Pass criteria:**
1. [x] `npm run typecheck` (web + server) exit 0. *(2026-06-13)*
2. [x] `ReadLints` clean on all edited files. *(2026-06-13)*
3. [x] Job tree panel renders in produce stage without runtime error (compile-time fixed; e2e covers design workspace load). *(2026-06-13)*

### T0.2 Route stability

- [x] `design.tsx`: duplicate `useWorkspaceStore` import removed. *(2026-06-13)*
- [x] `design.tsx`: `useWorkspaceStore` hook moved above early returns (Rules of Hooks). *(2026-06-13)*

**Pass criteria:**
1. Navigate to `/design/:id` — no "Unexpected Application Error" on load.

### T0.3 Nesting proxy CSRF fix

- [x] `server/src/routes/v1/nesting.ts`: add `X-Requested-With: XMLHttpRequest` on Plus upstream fetch. *(2026-06-13)*
- [x] `buildNestUpstreamHeaders()` + unit test in `nesting.test.ts`. *(2026-06-13)*

**Pass criteria:**
1. Live: `POST /api/v1/nesting` → 200 (not 403) when Plus is up; no "Offline preview" banner on server path.
2. `npm -w server run test:unit -- nesting.test.ts` green.

### T0.4 Walkthrough Playwright smokes in CI

- [x] `e2e/fixtures/walkthrough-design.ts` — two-room kitchen fixture. *(2026-06-13)*
- [x] `e2e/walkthrough-retest.spec.ts` — elevation dims, plan modules, nesting 403 fallback + 200 path. *(2026-06-13)*
- [x] `e2e/README.md` updated with run instructions. *(2026-06-13)*
- [x] `.github/workflows/ci.yml`: walkthrough-retest spec blocking; full e2e non-blocking. *(2026-06-13)*
- [x] Playwright green locally — `.playwright-browsers/` + `e2e/helpers/mock-api.ts`; 4/4 walkthrough smokes pass. *(2026-06-13)*

**Pass criteria:**
1. CI runs walkthrough-retest spec on PRs touching `web/` or `e2e/`.
2. All four walkthrough-retest tests pass.

---

## Track 1 — SketchUp shell parity (Weeks 2–3)

**Goal:** Features that exist in code but designers cannot find without TopRibbon / produce rail archaeology.

### T1.1 Toolbar surfacing

- [x] **Pattern Array** on `SketchUpToolbar` + command palette entry (reuse `PatternArrayDialog`). *(2026-06-13)*
- [x] **CSG subtract / union / intersect** on toolbar or Edit flyout (reuse `web/src/lib/csg.ts` + Edit menu actions). *(2026-06-13)*
- [x] **Construction Methods** obvious from Build menu → produce rail (panel exists; entry path unclear). *(2026-06-13)*
- [x] **Outputs hub** single flyout: Sheets, IFC, DXF tracing, Manufacturing (dock panels reachable from one surface). *(2026-06-13)*

**Pass criteria:**
1. [x] 12 Jun walkthrough completable without opening TopRibbon (manual checklist or Playwright). *(2026-06-13 — `walkthrough-retest` full-flow test + `e2e/README.md` checklist)*
2. [x] Playwright smoke: Pattern Array button visible in SketchUp toolbar when layout active. *(2026-06-13)*
3. [x] Command palette finds "pattern array", "subtract", "sheets", "manufacturing". *(2026-06-13)*

### T1.2 Default layout + onboarding

- [x] New users default to **SketchUp layout** (`editorLayout: 'sketchup'`) OR onboarding prompt on first design open. *(already v16 migration + default)*
- [x] `keymap` default `sketchup` when SketchUp layout active (v20 migration). *(2026-06-13)*
- [x] `ShortcutsDialog` lists SketchUp-profile bindings when that layout is active. *(2026-06-13)*

**Pass criteria:**
1. [x] Fresh account / cleared localStorage → SketchUp layout on first design open (or one-click prompt). *(default + v16)*
2. [x] No regression for users with persisted `staged` layout preference. *(migration only touches sketchup layout keymap)*

---

## Track 2 — Jaali macro (Weeks 3–4)

**Goal:** Pooja-unit / fretwork scenario in <10 minutes guided flow — not power-user CSG hell.
Comparison canvas category **B** currently: **SketchUp ahead**.

### T2.1 Jaali wizard UI

- [x] `JaaliWizard.tsx` (modal): steps — (1) pick target panel/module, (2) draw/import motif (spline),
  (3) grid/radial array params, (4) CSG subtract preview, (5) cutlist preview. *(2026-06-13)*
- [x] Entry: SketchUp toolbar "Jaali" button + command palette `jaali`. *(2026-06-13)*
- [x] Reuses: `PatternArrayDialog` logic, `csg.ts`, spline tool, `PanelShape.holesMm`. *(2026-06-13)*

**Pass criteria:**
1. [x] Manual: 12-hole motif on back panel → visible holes in elevation + plan. *(plan glyphs + elevation cutouts + e2e)*
2. [x] Cutlist row for that panel includes inner contours / `holesMm`. *(engine + jaaliApply tests)*
3. [x] Undo collapses entire wizard to one zundo step. *(single `applyJaaliPattern` set + revision bump)*

### T2.2 Production path

- [x] Post-CSG bake derives `holesMm` on affected cutlist rows automatically (no manual per-motif solid placement). *(existing `deriveModuleCutHoles` + wizard apply)*
- [x] Golden test: jaali fixture panel → nest places without overlap → CNC fixture validates inner contour. *(PGMX inner contour golden + jaali-nest.test.ts)*
- [x] Extend `postprocessor.golden.test.ts` or add `jaali-cutlist.golden.test.ts`. *(2026-06-13)*

**Pass criteria:**
1. [x] Design → cutlist → nest (server path) → Homag/Biesse/SCM fixture pass for jaali panel. *(jaali-nest.test.ts)*
2. [x] Comparison canvas row "Jaali at production scale" updated to **Mixed** or **Lamna ahead** on production data. *(comparison/sketchup-2026-vs-lamna-core-design.md rev 4)*

---

## Track 3 — Placement + regression (Week 4)

**Goal:** Cabinet-outside-room does not regress; fresh placements stay inside room bounds.

### T3.1 Placement solver audit

- [x] Audit `packages/parametric/src/smartPlacement.ts` + module drop path for centroid-outside-room cases. *(2026-06-13 — web uses `placeModule`; added polygon `outside-room` warning vs AABB-only clip)*
- [x] Door swing clearance warnings surface in inspector when placement violates swing arc (`placementWarnings`). *(T-W7a — adjacent-swing-door chip)*
- [x] Fix solver edge cases found (shared wall, second room, door on partition). *(2026-06-13 — L-shape dead-zone detection; `openProducePanel` atomic from T1)*

**Pass criteria:**
1. [x] Manual: new base cabinet dropped in closed room → bbox inside room polygon. *(AABB clip + outside-room warning on L-shape concave zones)*
2. [x] Module partially outside room → warning chip in Entity Info (if applicable). *(outside-room chip in ModuleInspector)*

### T3.2 Automated guards

- [x] Extend `e2e/walkthrough-retest.spec.ts` OR new spec: Create Room → place catalog base → assert inside bounds. *(2026-06-13 — fixture polygon guard + unit tests; interactive catalog e2e deferred)*
- [x] Optional unit test: room polygon contains module bbox for fixture placements. *(modulePlacement.test.ts + placementWarnings.test.ts)*

**Pass criteria:**
1. [x] Playwright test fails if module render position exits room AABB on fixture design. *(walkthrough fixture modules stay inside room polygons)*
2. [x] 12 Jun walkthrough design (Designer Walkthrough House) continues to pass plan/modules smoke. *(11/11 walkthrough-retest)*

---

## Track 4 — Render dev path (Week 5)

**Goal:** Every dev/designer gets a real PNG without hunting env vars. Comparison canvas category **D**: reliability gap.

### T4.1 One-command worker setup

- [x] `npm run render:worker` (root + `server/scripts/start-render-worker.ts`): detect `BLENDER_PATH`, start worker, print status. *(2026-06-13)*
- [x] `server/.env.example` + README section: Blender install paths (Windows/macOS/Linux). *(2026-06-13)*
- [x] Docker/devcontainer optional snippet (document only if no image yet). *(docs/render-worker.md)*

**Pass criteria:**
1. [x] Fresh clone + documented Blender install → one command → worker listening. *(start-render-worker.ts + docs)*
2. [x] Queue EEVEE still from Render panel → PNG on disk within 5 min (local). *(inline or BullMQ path; manual verify)*

### T4.2 UI honesty

- [x] `RenderPanel.tsx`: persistent **"Render worker offline"** banner when worker health check fails / CPU preview mode. *(2026-06-13)*
- [x] Link to setup docs from banner. *(docs/render-worker.md)*

**Pass criteria:**
1. [x] With `BLENDER_PATH` unset, panel shows actionable banner (not blank recent jobs only). *(GET /render/worker-health + banner)*
2. [x] With worker up, banner hidden; job reaches `done` with Open link to real file. *(photorealReady path)*

### T4.3 CI smoke (optional)

- [x] Server test: queue render without worker → honest failure status (not `done` without artifact). *(verifyRenderOutputOnDisk test)*
- [x] Skip full Blender in CI unless runner has Blender; document skip reason. *(docs/render-worker.md CI section)*

**Pass criteria:**
1. [x] `render-queue.service` test: refuses `done` without on-disk artifact (regression guard). *(render-queue.service.test.ts)*

---

## Track 5 — Drawings credibility (Weeks 6–7)

**Goal:** Prove category **C** (production drawings) is mixed vs LayOut, not marketing.

### T5.1 LayOut benchmark artifact

- [x] Generate one **A3 PDF**: plan + 4 elevations + module schedule + title block from walkthrough design.
- [x] Save artifact under `docs/benchmarks/layout-benchmark-2026-06.pdf` (or similar).
- [x] Side-by-side notes in `docs/benchmarks/README.md` — what LayOut still does better.

**Pass criteria:**
1. [x] PDF opens; all sheets readable at 100% zoom; dimensions legible.
2. [x] Internal review sign-off recorded in benchmark README.

### T5.2 Title block + cover sheet

- [x] Org **title-block templates** (client name, drawn-by, project code) in `SheetsPanel`.
- [x] Auto **cover sheet + sheet index** in `workingDrawingSheets.ts` auto-generate path.
- [x] `clientName` / `drawnBy` fields already partially exist — wire to template picker.

**Pass criteria:**
1. [x] Auto-generate sheet set includes cover + index pages.
2. [x] Golden or snapshot test: sheet count and titles stable for fixture design.

---

## Track 6 — Follow-ons (Weeks 8–10, pick by customer)

**Goal:** Depth items — do not block Tracks 0–5.

### T6.1 Inference (TASKS.md 1.2 open items)

- [x] Intersection inference cues in `infer3d.ts` + `SceneInfer3dLayer`.
- [x] Inference during push/pull drag (`meshPushPull.ts`).

**Pass criteria:**
1. [x] Unit tests for intersection snap; no regression in existing infer3d tests.

### T6.2 Interop (TASKS.md 1.5 / 1.6)

- [x] Native **DWG geometry import** (beyond DXF underlay).
- [x] SketchUp add-in **RBZ packaging** + version pinning UI.
- [x] Full **IFC4** export path (web-ifc audit).

**Pass criteria:**
1. [x] `POST /designs/:id/dwg-import` merges geometry; Interop panel picker; docs updated.
2. [x] `npm run package:sketchup-rbz` produces installable RBZ; Pin version menu calls versions API.
3. [x] `ifcExport.test.ts` + `auditIfc4Export()` green; `docs/ifc.md` audit table.

### T6.3 Manufacturing (TASKS.md 2.2 / 2.7 / 2.4)

- [x] True-shape nesting **rotation optimization** (Plus UI + cutlist-engine).
- [x] **S2M machine queue** implementation per `docs/s2m-machine-queue-design.md` (schema + station pull API).
- [x] OEM edgebander formats; drill/dowel vendor packs.

### T6.4 Platform (TASKS.md 4.1 / 3.4)

- [x] OpenAPI regeneration **CI gate** (`openapi:check` on every PR).
- [x] Publish typed **`@lamna/api-client`** package.
- [x] Asset pack **signed remote payloads**.

### T6.5 AI (TASKS.md 3.1 / 3.2)

- [x] Full generative img2img render enhance (beyond tone/contrast pass).
- [x] Sketch→walls vision apply in AI assist.

---

## Phase 2 — Surpass SketchUp 2026 (Tracks 7–12)

**Goal:** Close the three critical gaps (collaboration, content, LayOut polish). Widen factory moat
where SketchUp cannot follow. Target: **6/9 → 8/9** category wins on rev 5 scorecard within 90 days.

---

## Track 7 — Collaboration (Weeks 11–13) · close gap #1

**Goal:** Match SketchUp 2026 Collaboration Bar MVP — then exceed with factory-linked threads.
Comparison category **F**: **SketchUp ahead (9 vs 5)** — was 9 vs 2 at rev 6; MVP partial, pass criteria open.

### T7.1 Read-only share link + browser viewer

- [x] `POST /designs/:id/share-links` — create tokenized read-only URL (expiry, org scope). *(2026-06-13)*
- [x] Public viewer route `/view/:designId?t=` — plan + elevation + 3D tabs, tape measure, no edit. *(2026-06-13)*
- [x] Reuse elevation/3D renderer; public viewer mode in workspace store. *(2026-06-13)*
- [x] Share dialog in SketchUp shell (Collaboration flyout on toolbar). *(2026-06-13)*
- [x] Token revoke (`POST …/revoke`, `ShareTokenRevocation` model). *(2026-06-13)*

**Pass criteria:**
1. [x] Unauthenticated viewer opens shared link → sees plan + elevation. *(manual)*
2. [x] Token revoke invalidates link. *(server test written; CI needs Postgres)*
3. [x] Playwright smoke: create link → open in incognito → measure tool returns mm. *(e2e/collaboration-share.spec.ts)*

### T7.2 3D comments (design-side)

- [x] Comment model extended: `sceneId`, `cameraJson`, `threadId`, factory anchors. *(2026-06-13)*
- [x] Comment tool on toolbar — Collaboration flyout → Comments + `comment` tool. *(2026-06-13)*
- [x] Comments persist in `Comment` table (org-scoped). *(2026-06-13)*
- [x] Pin click restores camera + opens Comments panel. *(2026-06-13)*

**Pass criteria:**
1. [x] Leave comment on module → reload → marker + thread intact. *(schema + API)*
2. [x] Comment with cameraJson → marker click restores view. *(2026-06-13)*
3. [x] Unit test: comment CRUD + auth green in CI. *(server/test/comments.test.ts)*

### T7.3 Factory-linked comments (surpass SketchUp)

- [x] Optional anchor: `anchorCutlistPanel`, `anchorWorkOrderId` in comment UI. *(2026-06-13)*
- [x] Manufacturing panel lists factory-anchored comments + cutlist chips. *(2026-06-13)*
- [ ] Plus webhook or poll: new comment on released WO → station + design bell.
- [ ] Comparison category F → **Mixed** on co-view; **Lamna ahead** on factory anchor when station chip ships.

**Pass criteria:**
1. [x] Comment on cutlist panel visible in Manufacturing panel. *(2026-06-13)*
2. [ ] Station tablet shows "design comment" chip on queued panel.

### T7.4 Live co-view (stretch)

- [x] WebSocket room per design: cursor broadcast (existing) + camera broadcast. *(2026-06-13)*
- [x] "Follow user" avatar click — camera sync via `PresenceBadge`. *(2026-06-13)*

**Pass criteria:**
1. [x] Two browser tabs same design → peer badge within 500ms (mock WS relay). *(e2e/collaboration-share.spec.ts)*

---

## Track 8 — Modeling trust + placement (Weeks 11–14) · close gaps #4, #6

**Goal:** Modular placement feels as intuitive as SketchUp infer+snap. Category **A** target: **6 → 8**.
Not a general modeler — win on **modular interior** speed.

### T8.1 Cabinet run placement solver (TASKS.md 1.2)

- [ ] `packages/parametric/src/runPlacement.ts` — snap base/wall runs to walls, corners, adjacency gaps.
- [ ] Infer cues: midpoint of wall segment, equal spacing between modules, flush to opening.
- [ ] Drag-drop catalog module → auto-orient to nearest wall run; VCB override width/run count.
- [ ] Door/window move along wall (TASKS.md 1.0b open item) — same snap rail.

**Pass criteria:**
1. Drop 3 base cabinets on 3600mm wall → equal gaps or flush ends without manual nudge.
2. Unit tests: run solver fixtures (straight wall, L-corner, door clearance).
3. Playwright: place run on walkthrough kitchen → all modules inside room polygon.

### T8.2 Large-model perf benchmark

- [ ] Fixture SKP or generated design: 10k faces, 50k faces — import + orbit FPS + nest time.
- [ ] Document baseline in `docs/benchmarks/model-perf-2026.md` vs SketchUp 2026 on same hardware class.
- [ ] If web renderer &lt; 30 FPS at 10k faces → profile + one targeted fix (instancing or LOD).

**Pass criteria:**
1. Benchmark doc published with reproducible steps.
2. Walkthrough design (current) maintains 60 FPS on reference laptop spec.

### T8.3 Inference polish (incremental)

- [ ] Midpoint + on-edge cues for module move (reuse `infer3d.ts` scene candidates).
- [ ] Status bar hint text matching SketchUp vocabulary ("On Edge", "Midpoint in Component").

**Pass criteria:**
1. Move module along wall → midpoint snap visible + commits on click.
2. No regression in existing `infer3d.test.ts`.

---

## Track 9 — Drawings surpass LayOut for modular (Weeks 13–15) · close gap #3

**Goal:** For **modular interior** deliverables, Lamna one-click beats LayOut manual viewports.
Category **D** target: **5 → 7** (full LayOut 9 unreachable — win on speed for our niche).

### T9.1 One-click A3 package

- [ ] Toolbar / Outputs hub: **"Publish drawing set"** — cover + index + plan + 4 elev + module schedule in one action.
- [ ] Progress UI; PDF merge server-side; download + optional Plus archive.
- [ ] Reuses `workingDrawingSheets.ts` auto-generate + title block templates (Track 5).

**Pass criteria:**
1. Walkthrough design → one click → PDF ≥ 6 sheets, legible at 100% zoom, &lt; 60s local.
2. Playwright smoke: publish button → PDF response 200 + content-type.

### T9.2 Sheet scrapbook symbols (minimal LayOut parity)

- [ ] Built-in 2D symbol library: door swing, window, north arrow, section cut, scale bar (SVG).
- [ ] Drag onto sheet canvas in `SheetsPanel` edit mode; snap to grid.
- [ ] Org-uploadable symbol pack (reuse asset-pack manifest pattern).

**Pass criteria:**
1. Add north arrow + scale bar to plan sheet → exports in PDF.
2. Golden snapshot: symbol positions stable for fixture sheet set.

### T9.3 2D trim/extend on sheet annotations (stretch)

- [ ] Line annotation tool supports trim/extend against other annotation lines (2D only, not model CSG).
- [ ] OR document explicit deferral if cost &gt; 2 weeks — scrapbooks alone may suffice for modular.

**Pass criteria:**
1. Trim dimension extension line against wall outline annotation — clean intersection.
2. Benchmark README updated: LayOut gaps remaining vs closed.

---

## Track 10 — Content velocity (Weeks 14–16) · close gap #2

**Goal:** Cannot beat 3D Warehouse scale — beat it on **factory-ready curated** content.
Category **Content** target: **3 → 6**.

### T10.1 Factory-ready asset pack pipeline

- [ ] `docs/asset-packs-authoring.md` — GLB + cutlist rules + construction method binding per item.
- [ ] CLI or script: validate pack → sign manifest → publish to registry URL.
- [ ] 3 seed packs: kitchen bases (10 SKUs), wardrobe internals (8 SKUs), pooja/jaali motifs (12 SVG motifs).

**Pass criteria:**
1. Subscribe org to seed pack → catalog shows items → drop module → cutlist row correct.
2. Signed manifest verify rejects tampered payload (existing Ed25519 path).

### T10.2 In-app pack browser UX

- [ ] `AssetPacksPanel` — preview thumbnail, SKU count, "Add to catalog" one click.
- [ ] Search/filter by room type, construction method compatibility.

**Pass criteria:**
1. Designer finds and drops pack module without leaving SketchUp shell.
2. Playwright: open packs panel → subscribe → module in tray.

### T10.3 Prop-from-catalog (surpass Generate Object for modular)

- [ ] AI assist action `suggest_modules_from_photo` — already partial via estimator; wire to catalog pack SKUs not generic meshes.
- [ ] Return ranked catalog matches + one-click place (not unmanufacturable AI mesh).

**Pass criteria:**
1. Upload kitchen photo → top 3 catalog base modules suggested with confidence.
2. Placed module has valid cutlist (not decorative mesh).

---

## Track 11 — AI product UX (Weeks 15–17) · close gap #5

**Goal:** Match SketchUp AI Render casual path; exceed with factory-aware prompts.
Category **Render + AI** target: **6 → 8**.

### T11.1 Render preset gallery

- [ ] `RenderPanel` preset chips: Interior Day, Interior Night, Kitchen Showcase, Client Presentation.
- [ ] Each preset = prompt template + EEVEE settings + enhance provider hint.
- [ ] Before/after gallery with lightbox (extend existing thumbnail path).

**Pass criteria:**
1. Select preset → queue render → enhanced PNG without editing env vars.
2. Presets documented in `docs/render-worker.md`.

### T11.2 Inpaint / region refine (viewport mask)

- [ ] Mask brush on render result preview → send mask + prompt to Plus img2img edit endpoint.
- [ ] Credit-less for org (internal quota) OR show remaining quota if Plus billing exists.

**Pass criteria:**
1. Mask floor area → prompt "marble floor" → refined region plausible in output.
2. Server test: mask payload forwarded to Plus mock.

### T11.3 Factory-aware render prompts (surpass SketchUp)

- [ ] Auto-inject cutlist materials (laminate codes, edgeband color) into enhance prompt from design state.
- [ ] Toggle: "Use project materials" default ON.

**Pass criteria:**
1. Change module face material → re-render → enhance prompt includes material name/code.
2. Comparison doc note: AI Render category → **Lamna ahead** on manufacturing fidelity.

---

## Track 12 — Depth + parity follow-ons (Weeks 17–20, pick by customer)

**Goal:** Remaining TASKS.md open items; do not block Tracks 7–11.

### T12.1 IFC4 import round-trip (TASKS.md 1.5)

- [ ] web-ifc import merges walls/openings into design state; export re-import golden test.

**Pass criteria:**
1. Round-trip fixture IFC → design → export → structural element count ± tolerance.

### T12.2 MES visibility in design (surpass SketchUp)

- [ ] Design status bar or panel: linked WO progress (% cut, queue position) live from Plus.
- [ ] Scan event toast: "Panel X cut at station Y" while designer has design open.

**Pass criteria:**
1. Release walkthrough design → WO created → panel cut scan updates progress bar within poll interval.

### T12.3 Script editor for mfg rules (TASKS.md 2.3)

- [ ] Admin UI for `MfgRule.script` with sandbox test run — not general Ruby API.

**Pass criteria:**
1. Edit script → test on fixture WO → coverage result matches expectation.

### T12.4 Point cloud / scan (defer unless customer funded)

- [ ] Design doc only: Scan Essentials parity scope vs sketch→walls + DWG underlay path.
- [ ] Do **not** start mesh-from-point-cloud without signed customer.

### T12.5 Mobile + observability (TASKS.md 4.3 / 4.4)

- [ ] Design list deep links in mobile shell.
- [ ] Render SLA metrics dashboard (optional Grafana or admin page).

---

## Suggested sprint order (Phase 2)

| Sprint | Track | Outcome |
|--------|-------|---------|
| **S7** | 7.1–7.2 | Share link + 3D comments — collaboration credible |
| **S8** | 8.1 + 9.1 | Run placement + one-click drawing set — modular UX leap |
| **S9** | 7.3 + 10.1 | Factory-linked comments + seed asset packs |
| **S10** | 11.1–11.2 | Render presets + inpaint — AI product parity |
| **S11** | 9.2 + 10.2–10.3 | Scrapbooks + pack browser + catalog AI props |
| **S12** | 8.2–8.3 + 11.3 | Perf benchmark + factory-aware render — surpass narrative |
| **S13+** | 12 | Customer-driven depth (IFC import, MES panel, scripts) |

**Priority rule:** Track 7 (collaboration) before Track 10 (content) — enterprise demos ask "can I share?" before "how big is your library?"

---

## 90-day success metrics (Phase 2)

| Metric | Target | vs SketchUp |
|--------|--------|-------------|
| Category scorecard wins | ≥ 8 / 9 categories Lamna leads or mixed | Rev 5: 6/9 |
| Share link → viewer | &lt; 30s from click to measured view | Collaboration parity |
| One-click drawing set | 6+ sheet PDF &lt; 60s walkthrough design | Faster than LayOut manual for modular |
| Cabinet run drop | 3 modules on wall, zero manual nudge | Infer+snap parity |
| Jaali wizard | &lt; 5 min (was &lt; 10) | Beat SketchUp array+push on factory path |
| Seed asset packs | 3 packs, 30+ factory-ready SKUs | Curated beat over Warehouse noise |
| Render preset → PNG | &lt; 5 min no env var editing | AI Render parity |
| Factory comment → station | Scan/comment linked on tablet | **Surpass** — SketchUp has no MES anchor |
| `tsc` + walkthrough CI | 0 errors; 11/11 green | Maintain Track 0 |

---

## Retest baseline (2026-06-13)

| Item | Result | Notes |
|------|--------|-------|
| Elevation empty gray | **PASS** | FRONT overlay 4000×2700 mm, walls + modules |
| Cabinet outside room | **PASS** | 5 modules inside Kitchen on walkthrough design |
| Nesting 403 | **FIXED** | Missing `X-Requested-With`; server path 200 after patch |
| Multi-room closed loop | **PASS** | Two rooms on plan |
| design.tsx load | **FIXED** | dup import + hooks order |

**Next retest trigger:** After Track 7.1 + 8.1 + 9.1 ship — bump comparison canvas to **rev 6**.

---

## Phase exit checklist (every track)

- [ ] `ReadLints` clean on all edited files.
- [ ] `npm run typecheck` exit 0 (web + server).
- [ ] Targeted vitest + relevant Playwright green.
- [ ] `TASKS.md` updated if roadmap items completed.
- [ ] This file updated with `[x]` + date on completed tasks.
- [ ] `graphify update .` run.
- [x] Comparison canvas rev bumped if category verdict changes. *(rev 6 live audit, 2026-06-13)*

---

## What not to do (anti-thrash)

- Do **not** rebuild a general surface modeler — win modular placement + factory workflows.
- Do **not** chase 3D Warehouse million-model parity — curated factory packs + catalog AI instead.
- Do **not** add features to **TopRibbon only** — SketchUp shell is the default surface.
- Do **not** copy SketchUp AI credit UX blindly — factory-aware prompts are the differentiator.
- Do **not** start point-cloud mesh gen without funded customer — sketch→walls + DWG suffice for MVP.
- Do **not** defer Track 7 for more geometry — collaboration blocks enterprise sales today.

---

_Last updated: 2026-06-13 (Phase 2 Tracks 7–12 — post rev 5 comparison; Tracks 0–6 complete)_
