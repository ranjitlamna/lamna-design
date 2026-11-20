# Parametric SDK — public surface (rev 15 P3.15)

Headless design→factory kernel: `@lamna/parametric` on npm (Apache-2.0).

## Install (when published)

```bash
npm install @lamna/parametric @lamna/types
```

Monorepo dev: workspace link via root `package.json`.

## Entry points

| API area | Export examples |
|----------|-----------------|
| Cutlist | `generateCutlist`, `moduleToCutlist` |
| Nesting | `nestPanels`, true-shape v2 |
| CNC | MPR, CIX, PGMX postprocessors |
| Kitchen | `defaultCabinetLibrary`, `computeRunPlacement` |
| Schedules | `buildHardwareSchedule`, BOQ helpers |
| Drawings | working-drawing generators |

Full index: `packages/parametric/src/index.ts` · deep dive: [parametric-engine.md](./parametric-engine.md).

## Publish checklist

1. `npm -w packages/parametric run build`
2. `npm -w packages/parametric test`
3. `npm publish -w packages/parametric` (see `packages/parametric/PUBLISH-NPM.md`)
4. Bump `@lamna/types` peer dependency in lockstep.

## Stability

Golden tests in `packages/parametric/src/*.golden.test.ts` gate breaking changes. Semver 0.x until first OEM integrator signs SDK contract.
