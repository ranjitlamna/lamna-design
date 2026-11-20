# SketchUp 2026 vs Lamna Core Design — unsugared comparison (rev 17)

> Revision 17 · 14 Jun 2026 · Post **rev 16 P0–P3 execution** + full-app audit (36/36 PASS).  
> Live proof: [`.tmp-shots/full-app-audit-results.json`](../.tmp-shots/full-app-audit-results.json) · orbit synth: [`.tmp-shots/orbit-fps-deck.json`](../.tmp-shots/orbit-fps-deck.json) · elevation parity: [`.tmp-shots/elevation-parity-report.json`](../.tmp-shots/elevation-parity-report.json)  
> Canvas: [sketchup-2026-vs-lamna-core-design.canvas.tsx](/Users/ranji/.cursor/projects/d-App-Development-InterioFlow-lamna-design/canvases/sketchup-2026-vs-lamna-core-design.canvas.tsx)

## No-sugar headline

**Lamna is still a factory operating system with a SketchUp-migrant UX** — not a SketchUp replacement for presentation-led interior design.

Rev 17 closes **rev 16’s ranked backlog in code and tests** (live orbit capture script, photoreal demo compose, polygon L-corner runs, render scene-save, sheet trim/extend, live-link guardrails, DWG tags→layers, live MES E2E spec, elevation parity validator, OEM checklist, self-host npm script, touch orbit, publish prep). That moves several items from “missing” to **“shipped with caveats”** — still not full **product parity** with SketchUp 2026.1.

**If the job ends at a client PDF and a WhatsApp AI render in ninety minutes, SketchUp 2026.1 + LayOut still wins.** Trimble ships decades of presentation muscle: viewport → preset → photoreal in minutes; inpaint; overlay saved as scene; reference image; credit economy on desktop, iPad, and web ([2026.1 release notes](https://help.sketchup.com/en/sketchup-desktop-20261)).

**If the job ends when the model becomes money**, Lamna wins by a margin SketchUp cannot close without abandoning its extension economy: parametric cutlist, mfg-rule gates, nest, labels, work orders, priced BOQ, publish-to-factory, revision drift, shaped-part CNC, factory→designer feedback — **36 audit steps PASS** on Keya Lake Kitchen.

**What rev 17 adds honestly:** P0–P3 **code shipped**; several outcomes still need **runtime proof** (laptop orbit capture, photoreal demo on fresh clone, live MES on Plus staging). Sheet CAD is trim/extend only — not LayOut fillet/chamfer. Polygon kitchens cover **L-corner pairs with oblique legs** — not arbitrary free-form room polygons.

---

## Rev 16 P0–P3 — shipped status (14 Jun 2026)

| # | Backlog item | Shipped | Honest outcome |
|---|--------------|---------|----------------|
| 1 | Real orbit FPS on sales laptop | ✅ | `capture-orbit-fps-live.mjs` + `npm run capture:orbit-fps-live` — **needs dev server; laptop numbers not yet captured** |
| 2 | One-command photoreal demo | ✅ | `deploy/docker-compose.demo.yml` + `npm run demo:photoreal` — **ops must run docker + optional BLENDER_PATH** |
| 3 | Polygon kitchen rooms | ✅ | `findPolygonCornerPair()` — **L + oblique leg at shared vertex; not full arbitrary polygon layout** |
| 4 | AI Render product loop | ✅ partial | **Save scene** on render compare saves camera + overlay URLs — **no mobile path or credits UX like SU** |
| 5 | Sheet CAD depth | ✅ partial | **Extend +100 / Trim −100** on dim leaders — **not fillet/chamfer** |
| 6 | Live-link guardrails | ✅ | Stale banner copy + `sheet-live-link-callout` test id |
| 7 | DWG tags→layers | ✅ | `useLayerNamesAsTags` on `emitDxf()` — maps to design layer names (`Walls`, `Cabinets`, …) |
| 8 | Live MES on Plus staging | ✅ partial | `mes-factory-loop.live.spec.ts` blocker test — **requires `E2E_LIVE=1` + staging; not CI-default** |
| 9 | Elevation PDF↔thumb validation | ✅ | `validate-elevation-parity.mjs` — **PASS** on sales-deck proof |
| 10 | Jaali PGMX OEM sign-off | ✅ partial | OEM sign-off **checklist table** in field kit — **no partner PDF yet (tier D)** |
| 11 | Self-host one-click | ✅ | `npm run setup:self-host` → compose + migrate |
| 12 | Publish cutlist-engine + parametric | ✅ partial | `npm run publish:prep:all` green — **cutlist-engine npm publish from lamnaplus still blocked** |
| 13 | Touch/iPad orbit path | ✅ | `OrbitControls` touch mapping — one-finger rotate, two-finger dolly/pan |

---

## Audit honesty filter (36/36 is not 36/36 parity)

| Area | Audit / code | Honest read | Tier |
|------|--------------|-------------|------|
| Client render | PASS · photoreal:true | Blender/worker path works when ops configure it — demo compose helps, not SU one-click AI Render | A UI · B output |
| Orbit FPS | Live capture script + CI synth + e2e | **Laptop numbers still pending** — run `capture:orbit-fps-live` on sales hardware | B → A when captured |
| Oblique / polygon runs | `findPolygonCornerPair` + tests | L-corner with oblique leg — not free-form polygon layout | B partial |
| Freeform tools | Toolbar + Track F code | Sweep/CSG/spline in toolbar — still not hour-one Push/Pull culture | B discoverability |
| Render overlay | Save scene + compare slider | Closer to SU overlay-as-scene — **no mobile/credits loop** | B+ partial |
| Sheet dimensions | Trim/extend on dim leaders | Not LayOut fillet/chamfer | B partial |
| Corner cabinets | Wizard + library SKUs | Blind/L variants — not full magic-corner UX suite | B |
| MES factory loop | Mocked E2E + live spec | Live blocker test written — **Plus staging proof still manual** | B → A when live green |
| Hardware schedule | PASS · hwSchedule:true | Viewport live; elevation parity validator PASS | A |
| Parametric npm | `publish:prep:all` green | `@lamna/cutlist-engine` must publish from lamnaplus first | B platform |
| DWG export | `useLayerNamesAsTags` | Design layer names in DXF — per-page export still Lamna gap | B+ |
| Touch orbit | Shipped in Preview3D | Web-only — not native iPad app | B partial |

**Rule:** Tier-A PASS on button existence ≠ SketchUp-equivalent outcome. Sales and this doc must say the difference.

---

## Category scorecard (0–10, subjective — rev 17)

| Category | SketchUp 2026.0–2026.1 | Lamna rev 17 | Δ vs rev 16 | Verdict |
|----------|------------------------|--------------|-------------|---------|
| Modeling UX | 9.0 | 9.0 | — | **Near parity** — polygon L-corners + touch orbit; native canvas feel still SU |
| Modular / manufacturing | 9.5 | 9.5 | — | **Parity → Lamna on semantics** |
| Jaali / CNC | 7.0 | 7.5 | — | **Mixed** — OEM checklist shipped; partner sign-off still open |
| Drawings & documentation | 9.0 | 9.25 | +0.25 | **SketchUp ahead on live link** — trim/extend + guardrails; not full LayOut CAD |
| Render + AI viz | 8.5 | 7.5 | +0.25 | **SketchUp ahead** — save-scene overlay shipped; AI Render product loop still different |
| Collaboration | 9.0 | 6.5 | — | **SketchUp ahead** |
| Content ecosystem | 10.0 | 4.0 | — | **SketchUp ahead** — uncontested |
| Design→factory | 2.0 | 10.0 | — | **Lamna ahead** |
| Interop (IFC/DWG/CNC) | 8.0 | 8.5 | +0.25 | **Mixed** — tags→layers + Indian OEM CAM |

**Category leadership:** SketchUp **5** · Lamna **1** (design→factory) · Mixed/near-parity **3**

---

## Deep comparison (eight dimensions)

### 1 · Modeling trust, inference, and daily speed

**Lamna rev 17 additions:** `findPolygonCornerPair` for L + oblique legs; touch orbit (one-finger rotate); live orbit capture script. Orbit FPS meter + CI synth unchanged.

**Honest weaknesses:** WebGL ≠ native OpenGL. **Run laptop capture before enterprise pitch.** Arbitrary polygon rooms still manual beyond L-corner pairs.

**Verdict:** SketchUp wins hour-one comfort. Lamna closed another kitchen macro gap.

---

### 4 · Drawings, LayOut, and change management

| Capability | Status | Evidence |
|------------|--------|----------|
| Sheet dimension trim/extend | **Partial** | Extend +100 / Trim −100 on dim leaders |
| Live-link guardrails | **Shipped** | `sheet-live-link-callout` + expanded stale copy |
| Elevation parity validator | **PASS** | `.tmp-shots/elevation-parity-report.json` |
| Live-linked viewports | **No** | Batch regen ≠ LayOut semantics |
| Sheet-scale fillet/chamfer | **No** | — |

---

### 5 · Rendering and client presentation

**Lamna rev 17:** **Save scene** on `RenderModelCompare` persists camera + render/model overlay URLs to `CameraBookmark`. Photoreal demo compose for ops. Still no SU credits/mobile loop.

---

### 8 · Interop and CNC

**Lamna rev 17:** `emitDxf({ useLayerNamesAsTags: true })` emits entities on design layer names (`Walls`, `Cabinets`, …) for SketchUp-style tag parity.

---

## Improvement backlog — rev 17, ranked (next)

### P0 — Proof on reference hardware

| # | Work | Why |
|---|------|-----|
| 1 | **Capture orbit FPS on sales laptop** | Script shipped — need measured numbers in `orbit-fps-2026.md` |
| 2 | **Photoreal demo smoke on fresh clone** | Validate `demo:photoreal` end-to-end with Blender optional |
| 3 | **Live MES green on Plus staging** | Live E2E spec exists — run and attach evidence |

### P1 — Presentation depth

| # | Work | Why |
|---|------|-----|
| 4 | **AI Render credits + mobile path** | SU 2026.1 product loop still ahead |
| 5 | **Sheet fillet/chamfer** | Trim/extend shipped — LayOut CAD depth remains |
| 6 | **Per-page DWG export** | Tags→layers shipped — page parity open |

### P2 — Platform

| # | Work | Why |
|---|------|-----|
| 7 | **Publish @lamna/cutlist-engine to npm** | Unblocks `@lamna/parametric` public SDK |
| 8 | **PGMX OEM partner sign-off PDF** | Checklist shipped — tier D → B |
| 9 | **Full polygon room layout** | L-corner pairs ≠ arbitrary peninsula-first rooms |

### Defer

3D Warehouse · Ruby marketplace · Trimble Connect clone · full LayOut clone · Generate Object clone · point-cloud as-built

---

## Where SketchUp 2026 lags — widen these

| Area | SketchUp gap | Lamna rev 17 |
|------|--------------|--------------|
| Cutlist → nest → CNC | Extension chain | Outputs hub · 36-step audit |
| Mfg rule gates + Fix rule | None | 35× Fix rule live |
| Factory → designer | No concept | Blocker + bell · mocked + live E2E spec |
| DWG tags→layers | Native | **`useLayerNamesAsTags` shipped** |
| Self-host engine | Subscription lock-in | **`npm run setup:self-host`** |
| Open parametric kernel | Closed DC + extensions | **`publish:prep:all` green** |
| Touch presentation | Native iPad app | **Web touch orbit shipped** |

---

## Strategic read

**Bottom line rev 17:** Rev 16’s ranked backlog is **executed in code**. Remaining gap is **proof and polish**: laptop FPS, live MES on staging, OEM sign-off, cutlist-engine npm. SketchUp still wins presentation-led interior design. Lamna widens design→factory and Indian OEM CAM paths SketchUp will not build natively.

---

## Evidence index

- `.tmp-shots/full-app-audit-results.json` — **36 PASS** · 14 Jun 2026
- `.tmp-shots/orbit-fps-deck.json` — CI synthetic
- `.tmp-shots/elevation-parity-report.json` — **PASS**
- `scripts/capture-orbit-fps-live.mjs` · `deploy/docker-compose.demo.yml`
- `e2e/mes-factory-loop.spec.ts` · `e2e/mes-factory-loop.live.spec.ts` · `e2e/orbit-fps.spec.ts`
- `docs/benchmarks/orbit-fps-2026.md` · `docs/cnc-validation/OEM-FIELD-KIT.md`
- `npm run setup:self-host` · `npm run publish:prep:all`
- SketchUp [2026.0](https://help.sketchup.com/en/release-notes/sketchup-desktop-20260) · [2026.1](https://help.sketchup.com/en/sketchup-desktop-20261)
