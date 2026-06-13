# Live kitchen designer audit — LamnaPlus login (13 Jun 2026)

> Method: Kimi WebBridge · Microsoft Edge · LamnaPlus login (Super Admin) · Keya Lake project · design **Kitchen** (`cmo82ozfh0001159co0yrd84t`).
> Screenshots: `.tmp-shots/wb-01` … `wb-14`.

## Flow executed (mid-level designer)

| Step | Result | Evidence |
|------|--------|----------|
| LamnaPlus login | **PASS** | `wb-01-after-login.png` → Projects synced |
| Open Kitchen design | **PASS** | 3 base modules existing; plan 4000×3000 |
| Catalog: wall + tall + loft | **PASS** (with friction) | Category pills → place; **9 modules** total (`wb-04`) |
| 3D view + save | **PASS** | `wb-05-3d-stylepack.png` |
| Sheets → Generate sheet set | **PASS** | `wb-06`, `wb-07` |
| Manufacturing → Run nesting (Plus) | **PASS** | 10 boards, **85.7%** utilization (`wb-09`) |
| Build → Send to Production | **PASS** | Toast: pinned snapshot queued (`wb-11`) |
| Production portal → Verify & publish WO | **PASS** | WO draft, **48 cutlist rows** (`wb-14`) |
| Labels PDF / CNC / edgeband / pack CSV | **Present** | Production portal only — not in design Outputs |
| Render photoreal PNG | **FAIL** | Render worker offline banner (`wb-08`) |
| BOQ material pricing | **Weak** | 25.5 m² mdf-18, **₹0.00** rates (`wb-08`) |

## vs SketchUp 2026 + LayOut + OpenCutList (same designer task)

| Deliverable | SketchUp 2026 baseline | Lamna live result | Verdict |
|-------------|------------------------|-------------------|---------|
| Kitchen modules (base/wall/tall/loft) | Fast array + components | Catalog works; **wall units share floor Y on plan** | **Mixed** |
| Laminate / hardware finishes | Materials + DC options | Stylepack + Materials tab; **no guided K&W in flow** | **SketchUp easier** |
| 3D presentation | Native + extensions | 3D + explode/time — **good** | **Parity** |
| Client render | AI Render / Enscape | **Blocked** without Blender worker | **SketchUp ahead** |
| Production drawings (LayOut) | Viewports + scrapbooks | Generate sheet set + CSV schedules; **not LayOut editing** | **SketchUp ahead** |
| Cutlist / part list | OpenCutList extension | **48 rows** in WO; module CSV in Sheets | **Lamna ahead** |
| Board nesting layout | Extension / CAM | **Live Plus nest** 10 boards 85.7% | **Lamna ahead** |
| Board layout **PDF** | Shop drawings manual | **HTML print cut sheets** + on-screen boards | **Gap** |
| Labels PDF | Third-party | **Yes** — but only **Production portal** after WO | **Mixed** (exists, hidden) |
| Material requirement sheet | Manual spreadsheet | BOQ preview **unpriced**; pack manifest CSV in portal | **Gap** |
| Push to factory | Manual export chain | Send to Production → WO kanban | **Lamna ahead** |

## Weaknesses to strengthen (priority)

### P0 — Designer cannot finish job without portal hop

1. **Production outputs not in design Outputs hub** — Labels PDF, pack manifest CSV, CNC attach, edgeband CSV live under `/production` after WO publish. Mid designer stops at Manufacturing page and never sees them.
2. **Two handoff verbs** — “Send to Production” (pin snapshot) vs Job tree “Release to factory” (Plus label mint). Same mental model, different APIs; docs/tooling must unify or merge UI.
3. **Render path dead on typical dev machine** — Worker offline banner is honest but **blocks** render step in “SketchUp → LayOut → render” parity demo.

### P1 — Kitchen authoring gaps

4. **Wall/loft elevation on plan** — Wall cabinets placed at base Y; plan shows overlap with base run. Need wall-band snap or ghost elevation row (SketchUp does this visually in 3D only; Lamna plan misleads).
5. **Hardware + laminate not in happy path** — Components tray has Hardware/Finishes/Shutters tabs but “Module not found” on scope switch; no wizard tying shutter + Hettich/Blum + laminate to selected run.
6. **BOQ / material sheet** — Area computed (25.5 m²) but **zero pricing** and labeled “preview only” — not a material requirement sheet a factory manager can sign.

### P2 — Documentation & export polish

7. **Board layout PDF** — Nesting diagram is on-screen + “Print cut sheets” **HTML**, not a single **board layout PDF** bundle like many shops expect.
8. **Sheets ≠ LayOut** — Generate sheet set works; schedules export as **separate CSVs** (door, module, hardware…), not one coordinated PDF set by default (Track 9 one-click package still needed).
9. **Catalog discoverability** — Category pills (Base / Wall / Tall / Loft) work but are easy to miss; no “kitchen kit” macro placing a standard run.

### P3 — Nice to have

10. Stylepack click failed on stale @e ref during automation — minor; manual apply works in tray.
11. True-shape nesting checkbox present but session used default CNC router path (still got good utilization).
12. Job tree “Release to factory” not listed in Outputs flyout — only under produce rail / panel id `job-tree`.

## What exceeded SketchUp (confirmed live)

- **Plus nesting in one click** from design (85.7%, 10 boards, all panels placed) — SketchUp has no native equivalent.
- **WO kanban** with pinned revision, drift detection, enriched cutlist rows — MES-adjacent; SketchUp stops at geometry.
- **Integrated module schedules** (CSV) from same design state as cutlist.
- **SketchUp shell** usable end-to-end without TopRibbon archaeology (Build/Outputs flyouts).

## Recommended fixes (maps to Track 7–11)

| Fix | Track |
|-----|-------|
| “Production pack” in Outputs: labels PDF + board PDF + part list CSV + nest PDF in one download | Track 9 |
| Unify Send to Production + Release to factory | Track 7/12 |
| Wall-band placement solver on plan | Track 8 |
| K&W + hardware wizard on selected run | Track 10 |
| BOQ pricing from Plus when linked (not 0.00) | Track 12 MES |
| Render worker in dev bootstrap or cloud default | Track 11 |

---

_Evidence paths: `d:\App Development\InterioFlow\lamna-design\.tmp-shots\wb-*.png`_
