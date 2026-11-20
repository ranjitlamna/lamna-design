# CNC validation — Jaali → PGMX product (rev 13 P3)

> Partner handoff kit for Indian decorative panel CNC. SketchUp stops at visual holes; Lamna emits machine-ready inner contours.

## What ships

| Asset | Purpose |
|-------|---------|
| [`samples/jaali-back-panel.pgmx.xml`](samples/jaali-back-panel.pgmx.xml) | Golden PGMX from jaali `holesMm` |
| [`fixtures/jaali-back-panel.json`](fixtures/jaali-back-panel.json) | Parametric module + hole pattern input |
| Homag / Biesse / SCM / KDT `.ban` / TPA `.tcn` fixture JSON | Side-L and contour regression inputs |
| Keep-out rotate / blocker | `@lamna/parametric` `machineKeepOut` + Mfg Rules **Clamp keep-out** |
| [`VALIDATION_PARTNER.md`](VALIDATION_PARTNER.md) | OEM validation checklist |

## Run golden tests

```bash
npm run build:packages
npm -w @lamna/parametric test -- jaali postprocessor.golden
```

## Generate PGMX from a module

```bash
node --input-type=module -e "
import { readFileSync } from 'node:fs';
import { generateCutlist, rowToPgmx } from '@lamna/parametric';
const mod = JSON.parse(readFileSync('docs/cnc-validation/fixtures/jaali-back-panel.json','utf8'));
const row = generateCutlist([mod]).find(r => r.panelRole === 'back') ?? generateCutlist([mod])[0];
console.log(rowToPgmx(row));
"
```

## Sales / OEM bundle

1. Golden PGMX sample + fixture JSON (this folder)
2. [`docs/jaali-pgmx-cnc.md`](../jaali-pgmx-cnc.md) — technical narrative
3. Live Outputs hub pack ZIP with PGMX postprocessor selected

Contact: see `VALIDATION_PARTNER.md` for machine-specific sign-off steps.
