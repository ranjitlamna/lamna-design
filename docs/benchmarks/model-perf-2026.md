# Model performance benchmarks (rev 12 P0)

> Sources: `web/src/lib/nestBenchmark.test.ts` · `web/src/lib/modelPerfMatrix.test.ts` · `npm run benchmark:model-perf`

## Documented ceilings (local dev, Node 22)

| Scenario | Modules | Cutlist rows | Nest time (local) | CI gate |
|----------|---------|--------------|-------------------|---------|
| Full kitchen run (4 bases + tall + appliance + wall + loft) | ~8–12 | ≥ 8 | **< 2000 ms** | `nestBenchmark.test.ts` |
| Medium kitchen run (10 bases + tall + appliance + wall + loft) | ~24–32 | ≥ 20 | **< 4000 ms** | `modelPerfMatrix.test.ts` |
| Large kitchen run (18 bases + tall + appliance + wall + loft) | ~40–50 | ≥ 35 | **< 8000 ms** | `modelPerfMatrix.test.ts` |
| Keya Lake Kitchen (live audit) | ~48 modules | 48 | not automated | manual WebBridge |
| Walkthrough fixture (2 bases) | 2 | varies | see automated samples | `benchmark:model-perf` |

## Viewport FPS (rev 13 P0)

Heuristic CI gate via `web/src/lib/viewportPerfBudget.ts` + `viewportPerfMatrix` in `modelPerfMatrix.test.ts`.

| Load score (modules + 2× rooms) | Target FPS | Tier |
|---------------------------------|------------|------|
| ≤ 12 | 60 | ok |
| ≤ 35 | 30 | ok |
| ≤ 55 | 20 | warn |
| > 55 | 15 | critical |

DevTools orbit capture on reference hardware remains authoritative for sales demos.

## Interpretation

- Matrix proves **cutlist → local nest** stays within ceilings for typical Indian kitchen scales.
- If nest exceeds gate in CI, check `@lamna/parametric` cutlist row explosion before blaming the nesting engine.
- SketchUp 2026 markets native large-model perf; Lamna publishes nest ceilings first — viewport matrix is next.

## Run locally

```bash
npm -w web test -- nestBenchmark modelPerfMatrix viewportPerfBudget
npm run benchmark:model-perf
```

## Automated samples

Last run: _run `npm run benchmark:model-perf` to refresh walkthrough row._

Orbit FPS still requires DevTools capture on reference hardware.
