# CNC `.mpr` (Homag WoodWOP) and `.cix` (Biesse b_solid) round-trip contract

> Companion to `docs/cnc-pgmx-roundtrip.md`. Same `parseMachiningOps`
> micro-DSL feeds all three emitters so Homag, Biesse, and SCM operators
> see the **same bore/dado/System-32 layout** for a given panel.

## Source: `CutlistRow.info` micro-DSL

Identical to PGMX (case-insensitive, `,` or `;` separated):

| Token | Meaning | Defaults |
|------|--------|----------|
| `bore F x=32 y=37 d=5 z=12.5` | Drill on face `F` (top) or `B` (bottom) at `(x,y)`, diameter `d`, depth `z` | `d=5`, `z=12.5` |
| `dado F x1=0 y1=20 x2=720 y2=20 z=10` | Groove on face `F`/`B` from `(x1,y1)` → `(x2,y2)`, depth `z` | `z=10` |
| `system32 F y=37 d=5 z=13` | System-32 line of holes on face `F`/`B`, row offset `y`, dia `d`, depth `z` | spacing fixed 32 mm, first hole 32 mm from short edge |

`F` = face 1 (top, BSX=1 / FACE=1) · `B` = face 6 (bottom, BSX=6 / FACE=6).

## Homag `.mpr` mapping (WoodWOP)

| DSL op | MPR block | Keys |
|--------|-----------|------|
| `bore`     | `TY=21` | `XA`, `YA`, `TI` (depth), `DU` (dia), `BSX` (face) |
| `dado`     | `TY=51` | `XA/YA` start, `XE/YE` end, `TI`, `BSX` |
| `system32` | `TY=21` (row macro) | `XA=32`, `XE=L-32`, `XL=32` (grid spacing), `KOMM="System32"` |

Block ids start at `[002]` (the workpiece is always `[001]`). CRLF line
endings — WoodWOP rejects LF-only files.

### Verifying in WoodWOP

1. Open file → workpiece header preview shows `L`, `B`, `D` matching `length`, `width`, `thick`.
2. "Drill" tab lists every `TY=21` block; `BSX` chip selects face.
3. "Groove" tab lists `TY=51`; press `F4` for the toolpath preview.
4. Round-trip test: save → re-open → diff against original; all blocks must persist.

## Biesse `.cix` mapping (TPA / b_solid)

Single panel program; machining lives in `BEGIN MACRO ... END MACRO`:

```
SETUP=<n> TYPE=BH      X=...  Y=...  Z=depth DIA=...  FACE=1|6
SETUP=<n> TYPE=GROOVE  X1=... Y1=... X2=... Y2=...  Z=depth FACE=1|6
SETUP=<n> TYPE=SYS32   Y=...  PITCH=32 Z=depth DIA=... FACE=1|6 XSTART=32 XEND=L-32
```

`SETUP` is monotonic — controllers load one tool per setup. Group your
DSL ops by `(face, depth, diameter)` upstream if you want fewer tool
changes; the emitter preserves DSL order.

### Verifying in b_solid / Cabinet Vision

1. Import → "Workpiece" panel shows `DL/DH/DS` = `length/width/thick`.
2. "Macros" tab lists every `SETUP` row; `TYPE` filters BH/GROOVE/SYS32.
3. `Simulate` (F9) → toolpaths render exactly where the DSL placed them.
4. Round-trip test: export back to `.cix` and `diff` — all `SETUP` rows must persist.

## Round-trip contract

For any cutlist row, the following must hold across PGMX, MPR, and CIX:

1. **Stock identity.** `(L, W, T)` matches `(row.length, row.width, row.thick)` to 2 dp.
2. **Edge banding.** `KAN1..4` (MPR) / `Edges F/B/L/R` (PGMX) / `# Edge banding` comment (CIX) preserve the edge-band labels in `F R B L` order.
3. **Material.** `MAT` / `material` round-trips byte-for-byte (controllers truncate to 40 chars; we don't).
4. **Bore order.** Bore N in the DSL string ⇒ bore N in MPR `[00N+1]` ⇒ `SETUP=N` in CIX (modulo grouping for PGMX).
5. **Face encoding.** `F` ⇒ MPR `BSX=1` and CIX `FACE=1` and PGMX `face="F"`.
6. **System-32.** First hole `32` mm in from `x=0`, last hole `L-32` mm; spacing always `32` mm.
7. **CRLF.** MPR + CIX use `\r\n`; PGMX uses `\n` (XML).

## Test fixture

See `packages/parametric/src/postprocessor.test.ts` (`baseRow` covers
all four op types). Snapshot the file across a Homag and a Biesse
controller before changing any of the field names above.
