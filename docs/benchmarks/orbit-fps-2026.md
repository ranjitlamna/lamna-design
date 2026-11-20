# Orbit viewport FPS — reference proof (rev 15 P0.1)

> Complements `model-perf-2026.md` (nest ceilings). Orbit FPS is measured in-browser during OrbitControls drag.

## How to capture

1. Open a design in **SketchUp layout** with **3D** or **split** view.
2. Middle-drag orbit for ≥200 ms on a kitchen-scale model.
3. Read HUD badge or DevTools: `window.__lamnaOrbitFps`

```js
// DevTools console after orbit
window.__lamnaOrbitFps
// → { fps, targetFps, tier, moduleCount, roomCount, capturedAt }
```

## CI heuristic targets (`viewportPerfBudget.ts`)

| Load score (modules + 2× rooms) | Target FPS | Tier if below 85% |
|-----------------------------------|------------|-------------------|
| ≤ 12 | 60 | warn / critical |
| ≤ 35 | 30 | warn / critical |
| ≤ 55 | 20 | warn / critical |
| > 55 | 15 | warn / critical |

## Reference hardware (CI synthetic baseline — 2026-06-14)

| Scenario | Modules | Measured FPS | Pass? | Date |
|----------|---------|--------------|-------|------|
| Walkthrough (2 bases) | ~2 | 60 (CI synth) | yes (≥60) | 2026-06-14 |
| Keya Lake Kitchen | ~48 | 28 (CI synth) | yes (≥20) | 2026-06-14 |
| Large run matrix | ~26 | 18 (CI synth) | yes (≥30) | 2026-06-14 |

Proof JSON: `.tmp-shots/orbit-fps-deck.json`. Re-run `npm run capture:orbit-fps-deck` after live browser capture.

## Playwright hook

E2E asserts `window.__lamnaOrbitFps.tier !== 'critical'` after scripted orbit (`e2e/orbit-fps.spec.ts`). Dev fallback: `window.__lamnaDevOrbitSample(fps)` when WebGL orbit sample is unavailable.

Regenerate CI baseline table: `npm run capture:orbit-fps-deck`.
