# OEM field validation checklist (PROD-1201 / PROD-1246)

Use fixture **`kitchen-baseline`** before claiming beam-saw production handoff on a customer machine.

## Shop visit runbook (PROD-1246)

**UI:** `/cutlist/oem-signoff` — download golden files, mark Pass/Fail per step (saved per org).

### Pre-flight (before leaving office)

| Item | Done |
|------|:----:|
| LamnaPlus org login on laptop (cutlist update permission) | ☐ |
| Download all **kitchen-baseline** golden files from OEM sign-off page (or copy from `fixtures/oem/`) | ☐ |
| USB stick or shop hot-folder path agreed (`CUTLIST_OEM_EXPORT_DIR` or org OEM routes) | ☐ |
| Machine software versions noted (intelliDivide / NC500 / woodWOP / bSolid / edge controller) | ☐ |
| Operator name + shop contact for TRACKER log | ☐ |

### Recommended test order (one shop day)

1. **Homag beam saw** — H1–H7 (`kitchen-baseline.saw`, optional `.ptx`)
2. **Biesse beam saw** — pick **NC500** *or* **CPOUT** *or* **OSI** (N1–N4 / B1–B6 / O1–O5) for the shop’s post-processor
3. **MES queue** — M1–M3 (CSV + JSON sanity; optional webhook stub on staging)
4. **CNC router / drill** — pick the section for the shop's machine:
   - C1–C5 (Homag MPR ZIP) or X1–X5 (Biesse CIX ZIP)
   - K1–K5 (KDT/Nanxing BAN), T1–T5 (Felder/Vitap TCN), S1–S5 (SCM Xilog XXL)
   - G1–G5 (nesting router G-code — NcStudio/Syntec)
5. **Edgebander** — E1–E4 (Homag `.etq`) *or* E5–E8 (Biesse `.bedge`) from generate cutlist edge export
6. **Yield (PROD-1247)** — separate session; follow [`benchmark/YIELD_MEASUREMENT.md`](../benchmark/YIELD_MEASUREMENT.md)

Mark each step **Pass** or **Fail** in the app. Capture screenshots + controller error text on Fail.

### Close PROD-1246 (log in TRACKER)

When all required sections pass for the target OEM lane(s), append to [`docs/TRACKER.md`](../../../docs/TRACKER.md):

```markdown
### PROD-1246 field sign-off — YYYY-MM-DD
| Shop | Operator | Homag SAW | Biesse saw | CNC | Edge | MES | Notes |
|------|----------|-----------|------------|-----|------|-----|-------|
| __________ | __________ | ☐ H* | ☐ N/B/O* | ☐ C/X* | ☐ E* | ☐ M* | |
```

---

## Fixture location

| File | Purpose |
|------|---------|
| `kitchen-baseline.fixture.json` | Canonical layout input (3 parts, 4 guillotine cuts) |
| `kitchen-baseline.ptx` | Magi-Cut / CutListEvo PTX golden |
| `kitchen-baseline.saw` | Homag intelliDivide SAW golden |
| `kitchen-baseline.cpout` | Biesse Selco CPOUT golden |
| `kitchen-baseline.nc500` | Biesse Selco NC500 golden |
| `kitchen-baseline.osi` | Biesse Selco OSI/XML golden |
| `kitchen-baseline.mes-queue.csv` | MES cut queue golden |
| `kitchen-baseline.mes-queue.json` | MES JSON golden |

Regenerate goldens after intentional format changes:

```bash
cd backend/cutlist-engine
npm run build
node scripts/regenerate-oem-golden.mjs kitchen-baseline
npm -w backend test -- oemGoldenExport
```

## Homag beam saw (SAW + PTX)

Machine: _______________________   CADmatic / intelliDivide version: __________

| Step | Check | Pass | Fail | Notes |
|------|-------|:----:|:----:|-------|
| H1 | Import `kitchen-baseline.saw` via File Agent or manual copy | ☐ | ☐ | Expect `META;encoding=utf-8;shortname=0` header row |
| H2 | Job name = **Kitchen Baseline**, board **A1**, material **PLY-WBP-18** | ☐ | ☐ | |
| H3 | Cut count = **4** (1 rip + 3 crosscuts) | ☐ | ☐ | |
| H4 | Rip at **560 mm**, crosscuts at **560 / 720 / 400 mm** | ☐ | ☐ | |
| H5 | Released parts map to **P2, P1, P3** respectively | ☐ | ☐ | |
| H6 | Import `kitchen-baseline.ptx` (optional cross-check) | ☐ | ☐ | |
| H7 | Simulation runs without error | ☐ | ☐ | |

**Sign-off:** _________________ **Date:** __________

## Biesse Selco NC500

Machine: _______________________   NC500 version: __________

| Step | Check | Pass | Fail | Notes |
|------|-------|:----:|:----:|-------|
| N1 | Import `kitchen-baseline.nc500` | ☐ | ☐ | |
| N2 | PROGRAM row matches **Kitchen Baseline** | ☐ | ☐ | |
| N3 | Four OPERATION rows with codes **4 / 5 / 5 / 5** | ☐ | ☐ | |
| N4 | Simulation runs without error | ☐ | ☐ | |

**Sign-off:** _________________ **Date:** __________

## Biesse Selco (CPOUT)

Machine: _______________________   NC500 / OptiCut version: __________

| Step | Check | Pass | Fail | Notes |
|------|-------|:----:|:----:|-------|
| B1 | Import `kitchen-baseline.cpout` | ☐ | ☐ | |
| B2 | Pattern 1, board **A1**, material **PLY-WBP-18** 1220×2440×18 | ☐ | ☐ | |
| B3 | Cut codes: **4** (rip), **5** (cross), **5**, **5** | ☐ | ☐ | |
| B4 | Positions **560 / 560 / 720 / 400 mm** | ☐ | ☐ | |
| B5 | Part indices **2 / 1 / 3** on releasing cuts | ☐ | ☐ | |
| B6 | Simulation runs without error | ☐ | ☐ | |

**Sign-off:** _________________ **Date:** __________

## Biesse Selco OSI/XML

Machine: _______________________   OptiCut / NC500 version: __________

| Step | Check | Pass | Fail | Notes |
|------|-------|:----:|:----:|-------|
| O1 | Import `kitchen-baseline.osi` | ☐ | ☐ | XML root `<OSI version="1.0" source="lamnaplus">` |
| O2 | Job code **KITCHEN-BASE**, board **A1** | ☐ | ☐ | |
| O3 | Four `<Cut>` rows with nc500 **4 / 5 / 5 / 5** | ☐ | ☐ | |
| O4 | Positions **560 / 560 / 720 / 400 mm** | ☐ | ☐ | |
| O5 | Simulation runs without error | ☐ | ☐ | |

**Sign-off:** _________________ **Date:** __________

## MES / custom integration

| Step | Check | Pass | Fail | Notes |
|------|-------|:----:|:----:|-------|
| M1 | CSV loads with **4** rows, status **PENDING** | ☐ | ☐ | |
| M2 | JSON parses; `version=1`, `runId=1`, `cuts.length=4` | ☐ | ☐ | |
| M3 | `released_parts` column matches part numbers above | ☐ | ☐ | |

**Sign-off:** _________________ **Date:** __________

## Homag woodWOP MPR (10-panel golden CNC set)

Machine: _______________________   woodWOP version: __________

| Step | Check | Pass | Fail | Notes |
|------|-------|:----:|:----:|-------|
| C1 | Import 10-panel MPR ZIP from machining export — no parser errors | ☐ | ☐ | |
| C2 | Hinge cups, dowels, dado, through-bore visible in woodWOP | ☐ | ☐ | |
| C3 | Horizontal groove imports with correct depth/width | ☐ | ☐ | |
| C4 | Tool table / `\Kr\` aggregates resolve without manual mapping | ☐ | ☐ | |
| C5 | Simulation / dry run completes on target controller | ☐ | ☐ | |

**Sign-off:** _________________ **Date:** __________

## Biesse bSolid CIX (10-panel golden CNC set)

Machine: _______________________   bSolid version: __________

| Step | Check | Pass | Fail | Notes |
|------|-------|:----:|:----:|-------|
| X1 | Import 10-panel CIX ZIP from machining export — no parser errors | ☐ | ☐ | |
| X2 | BG/BH/ROUTG/POCKET ops visible in bSolid | ☐ | ☐ | |
| X3 | Origin corner matches machine profile (top-left vs bottom-left) | ☐ | ☐ | |
| X4 | Through-bore overdrill matches profile | ☐ | ☐ | |
| X5 | Simulation completes on target controller | ☐ | ☐ | |

**Sign-off:** _________________ **Date:** __________

## KDT / Nanxing 6-side drill (BAN XML)

Machine: _______________________   KDT WS / drill software version: __________

| Step | Check | Pass | Fail | Notes |
|------|-------|:----:|:----:|-------|
| K1 | Export BAN ZIP from machining export (`format=ban`) | ☐ | ☐ | |
| K2 | Open `.ban` in KDT WS / BanCAD — `MicroDrawBan_XML 2.0` parses, outline matches panel | ☐ | ☐ | |
| K3 | Vertical holes on correct face (5=top / 6=bottom), diameters + depths match | ☐ | ☐ | |
| K4 | Horizontal edge holes on faces 1–4; grooves at correct XY/width/depth | ☐ | ☐ | |
| K5 | Dry run / first panel completes without controller error | ☐ | ☐ | |

**Sign-off:** _________________ **Date:** __________

## Felder / Vitap TPA (TCN)

Machine: _______________________   TpaCAD / controller version: __________

| Step | Check | Pass | Fail | Notes |
|------|-------|:----:|:----:|-------|
| T1 | Export TCN ZIP from machining export (`format=tcn`) | ☐ | ☐ | |
| T2 | Open `.tcn` in TpaCAD — `TPA\ALBATROS\EDICAD\02.00` header + `DL/DH/DS` dims parse | ☐ | ☐ | |
| T3 | `W#81` bores on correct SIDE (1 top, 2 bottom, 3–6 edges), diameter/depth right | ☐ | ☐ | |
| T4 | Grooves import as milling setup + line with correct width/depth | ☐ | ☐ | |
| T5 | Simulation / dry run completes on target controller | ☐ | ☐ | |

**Sign-off:** _________________ **Date:** __________

## SCM / Morbidelli Xilog Plus (XXL)

Machine: _______________________   Xilog Plus version: __________

| Step | Check | Pass | Fail | Notes |
|------|-------|:----:|:----:|-------|
| S1 | Export XXL ZIP from machining export (`format=xxl`) | ☐ | ☐ | |
| S2 | Open `.xxl` in Xilog editor — `H` header parses; set shop tool file if not `DEF` | ☐ | ☐ | |
| S3 | `XBO` bores resolve tools by diameter; side faces `F=2..5` on correct edges | ☐ | ☐ | |
| S4 | Grooves (`GIN/G0/G1/GOUT`) run with shop groove tool (profile `grooveTool`) | ☐ | ☐ | |
| S5 | Simulation / dry run completes on target controller | ☐ | ☐ | |

**Sign-off:** _________________ **Date:** __________

## Nesting router G-code (NcStudio / Syntec)

Machine: _______________________   Controller + version: __________

| Step | Check | Pass | Fail | Notes |
|------|-------|:----:|:----:|-------|
| G1 | Export nested-sheet `.nc` from layout run (`format=gcode`) | ☐ | ☐ | |
| G2 | Program parses in controller; map T1–T4 to shop tool magazine | ☐ | ☐ | |
| G3 | Air-cut above sheet: drills → milled big holes (G2 arcs) → grooves → outlines | ☐ | ☐ | |
| G4 | Check tab/onion-skin strategy + outline depth vs spoilboard on first sheet | ☐ | ☐ | |
| G5 | Cut first sheet; part sizes ±0.2 mm, hole positions ±0.1 mm | ☐ | ☐ | |

**Sign-off:** _________________ **Date:** __________

## Homag edgebander (ETQ native)

Machine: _______________________   Controller / EDGETEQ version: __________

Export from LamnaPlus: Generate cutlist → **Edgeband program** → Homag native (`.etq`), or layout-run edgeband ZIP.

| Step | Check | Pass | Fail | Notes |
|------|-------|:----:|:----:|-------|
| E1 | Export `.etq` for a banded cutlist (≥1 panel, ≥1 edge) | ☐ | ☐ | |
| E2 | Import on edgebander — `ETQ;1.0;LAMNAPLUS` header + `EDGE;` rows | ☐ | ☐ | |
| E3 | Tape codes, run lengths, premill mm match source rows | ☐ | ☐ | |
| E4 | Dry run / first panel completes without controller error | ☐ | ☐ | |

**Sign-off:** _________________ **Date:** __________

## Biesse edge line (BEDGE native)

Machine: _______________________   bEdge / Stream version: __________

Export from LamnaPlus: Generate cutlist → **Edgeband program** → Biesse native (`.bedge`).

| Step | Check | Pass | Fail | Notes |
|------|-------|:----:|:----:|-------|
| E5 | Export `.bedge` for a banded cutlist | ☐ | ☐ | |
| E6 | Import on edge line — `BEDGE,1.0,lamnaplus` header + `RUN,` rows | ☐ | ☐ | |
| E7 | Tape codes and run lengths match source rows | ☐ | ☐ | |
| E8 | Dry run / first panel completes without controller error | ☐ | ☐ | |

**Sign-off:** _________________ **Date:** __________

Record API sign-offs via `PATCH /api/cutlists/oem/field-signoff` or complete this checklist manually.

## Failure protocol

1. Capture machine error message + screenshot.
2. Note which step failed (H*, B*, M*).
3. File issue with `PROD-1202` / `PROD-1203` / `PROD-1204` as appropriate.
4. Do **not** change golden files until root cause is fixed and regen script re-run.

Record completed sign-offs in [`docs/TRACKER.md`](../../../docs/TRACKER.md) session log.
