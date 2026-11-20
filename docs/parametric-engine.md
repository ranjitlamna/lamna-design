# Open parametric engine — `@lamna/parametric`

> Rev 12 P3 · OEM / integrator story Trimble cannot match natively.

## What it is

Apache-2.0 TypeScript kernel shipped in this monorepo as `@lamna/parametric`. It powers Lamna Design cutlists, nesting, schedules, working drawings, and Indian OEM CAM postprocessors — **without** a SketchUp or Trimble runtime.

## Public surface (stable contracts)

| Export area | Use case |
|-------------|----------|
| `generateCutlist` | Panel rows from parametric modules |
| `nestPanels` / nesting helpers | Guillotine nest for sheet goods |
| `POSTPROCESSORS` | Homag MPR, Biesse CIX, SCM PGMX, Felder, G-code |
| `buildSchedule` / `buildHardwareSchedule` | Door/window/module/BOQ schedules |
| `buildWorkingDrawingSheets` | Auto sheet set layout |
| Jaali `holesMm` → PGMX inner contours | Indian decorative panel CNC |

## Jaali → PGMX product path

See [`docs/jaali-pgmx-cnc.md`](jaali-pgmx-cnc.md) and golden tests:

```bash
npm -w @lamna/parametric test -- jaali postprocessor.golden
```

Sample partner handoff: [`docs/cnc-validation/samples/jaali-back-panel.pgmx.xml`](cnc-validation/samples/jaali-back-panel.pgmx.xml)

## Quickstart (integrators)

```bash
npm install @lamna/parametric   # when published — today: npm run build:packages && file:packages/parametric
npm run build:packages
node --input-type=module -e "
import { generateCutlist, rowToPgmx } from '@lamna/parametric';
const rows = generateCutlist([{ id:'m1', type:'base', x:0,y:0, width:600, height:720, depth:580, thick:18, shelves:1, drawers:0, material:'mdf-18' }]);
console.log(rowToPgmx(rows[0]).slice(0, 200));
"
```

## npm / API stability (rev 13 P3)

- **Stable:** `generateCutlist`, `nestPanels`, `POSTPROCESSORS`, schedule builders, `buildWorkingDrawingSheets`
- **Semver:** breaking changes only on major bumps; golden tests in `packages/parametric` gate CAM output
- **Publish:** `packages/parametric/PUBLISH-NPM.md` — `@lamna/parametric` on npm for OEM integrators

## Publish checklist

See `packages/parametric/PUBLISH-NPM.md` for npm release steps.

## Self-host factory stack

Design server + render worker + LamnaPlus webhook contract: [`docs/self-host-factory.md`](self-host-factory.md)

```bash
docker compose -f deploy/docker-compose.self-host.yml up -d
./scripts/setup-self-host.sh   # or factory-smoke only:
./scripts/factory-smoke.sh
```
