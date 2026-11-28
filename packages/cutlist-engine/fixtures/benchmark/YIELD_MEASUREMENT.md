# Yield benchmark — CutListEvo measurement protocol (PROD-1247)

Shop-floor checklist to replace placeholder CLE baselines with measured waste % on the three canonical jobs in this folder.

**LP tooling:** `/cutlist/oem-signoff` → **Yield measurement runbook** + benchmark table + **Save CLE baselines**  
**API:** `GET /api/cutlists/oem/yield-benchmark` · `PATCH /api/cutlists/oem/yield-benchmark/baselines`

---

## Shop visit runbook

### Pre-flight

| Item | Done |
|------|:----:|
| CutListEvo access with same kerf/trim as LamnaPlus (4 mm / 5 mm) | ☐ |
| Fixture JSON files copied or printed from `fixtures/benchmark/` | ☐ |
| LamnaPlus `/cutlist/oem-signoff` open on second screen | ☐ |
| Operator + date for TRACKER log | ☐ |

### Session flow (per job)

1. Load rows from fixture JSON into **CutListEvo** (respect grain / rotation / true-shape for l-cut job).
2. Run optimization on CLE → record **waste %** and **sheet count**.
3. Enter CLE waste % in LamnaPlus **CutListEvo measured baselines** → **Save**.
4. Confirm LP waste % and **Δ vs CLE** in the table (target ≤ 5%).

When all three jobs pass acceptance, log the TRACKER table at the bottom of this file.

---

## Fixed parameters (must match on CLE and LP)

| Parameter | Value |
|-----------|-------|
| Board | 1220 × 2440 mm (except MDF job uses same size) |
| Kerf / blade | 4 mm |
| Stock trim (per edge) | 5 mm |
| Rotation | See per-job table |
| Grain | See per-job table |

---

## Job 1 — `grain-heavy-shutters.json`

| Setting | Value |
|---------|-------|
| Label | Grain-heavy shutter bank (12 fronts) |
| Material | PLY-WBP-18, 18 mm |
| Grain matching | **On** |
| Rotation | **Off** |
| LP nest mode | `guillotine` |

**CutListEvo steps**

1. Enter all rows from the fixture JSON (panel codes, copies, W×L, grain on shutters).
2. Set kerf 4 mm, trim 5 mm, disable rotation, enable grain groups where CLE supports it.
3. Run guillotine / beam-saw optimization.
4. Record **waste %** and **sheet count**.

**LamnaPlus steps**

1. Open `/cutlist/oem-signoff` → note LP waste % for this job (or call yield-benchmark API).
2. Enter measured CLE waste % in the **CutListEvo measured baselines** field for this job → **Save**.

---

## Job 2 — `l-cut-panels.json`

| Setting | Value |
|---------|-------|
| Label | L-cut corner panels (6) |
| Material | MDF-18, 18 mm |
| L-cut notation | `L-cut 80x120 bl`, `L-cut 100x150 br` on LC rows |
| Rotation | **On** |
| LP nest mode | **`true-shape`** (not guillotine) |

**CutListEvo steps**

1. Import rows; ensure L-cut panels use true-shape / DXF-style footprint (not plain rectangles).
2. Same kerf 4 mm, trim 5 mm.
3. Record waste % and sheet count.

**LamnaPlus steps**

1. Confirm yield table shows nest mode **true-shape** for this job.
2. Save measured CLE baseline.

---

## Job 3 — `mixed-materials.json`

| Setting | Value |
|---------|-------|
| Label | Mixed thickness batch (same 18 mm material in fixture) |
| Material | PLY-WBP-18, 18 mm |
| Rotation | **On** |
| LP nest mode | `guillotine` |

Same flow as Job 1.

---

## Acceptance (close PROD-1247)

| Check | Target |
|-------|--------|
| All 3 CLE baselines saved in org settings | Required |
| LP waste recorded for each job | Required |
| \|Δ vs CLE\| ≤ 5% per job | Target (else log root cause in TRACKER) |
| Unplaced panels | 0 on all three |
| Results logged | `docs/TRACKER.md` § PROD-1247 measurement |

**TRACKER log template**

```markdown
### PROD-1247 measurement — YYYY-MM-DD
| Job | CLE waste % | LP waste % | Δ | Sheets CLE | Sheets LP | Notes |
|-----|-------------|------------|---|------------|-----------|-------|
| grain-heavy-shutters | | | | | | |
| l-cut-panels | | | | | | |
| mixed-materials | | | | | | |
```

---

## Fixture files

| File | `nestMode` |
|------|------------|
| `grain-heavy-shutters.json` | `guillotine` |
| `l-cut-panels.json` | `true-shape` |
| `mixed-materials.json` | `guillotine` |

Regenerate LP numbers after engine changes: `npm test -- prod1240-1247 -w backend`
