# Jaali → PGMX CNC path (SketchUp-proof positioning)

> Rev 11 P3 · validated by `packages/parametric` golden tests for inner contour loops.

## Why SketchUp falls short

SketchUp jaali / Follow Me holes are **visual**. Shops still hand-draw inner contours in CAM or re-traced DXF. Lamna carries **`holesMm`** on parametric panels through cutlist → nest → OEM postprocessors.

## Lamna path

1. Designer applies jaali pattern (`jaaliApply.ts`) — parametric hole grid on shutter/panel.
2. Cutlist engine emits panel rows with inner loops preserved.
3. CNC export (`packages/parametric` PGMX fixtures) validates **inner contours** against golden files (Homag/Biesse/SCM family).
4. Production pack delivers part-list + nest + board PDF — one hub, no extension chain.

## Positioning line (sales / factory onboarding)

> "SketchUp stops at pretty holes. Lamna ships **machine-ready PGMX inner contours** for Indian modular panels — grain, kerf, and station blockers included."

## Evidence

- `packages/parametric` jaali/PGMX golden tests (CI)
- `docs/self-host-factory.md` — factory stack + webhook loop
- Outputs hub production pack ZIP

## Not claimed (honest)

- Automatic jaali **design** parity with SketchUp freeform — Lamna is pattern/parametric first.
- Every OEM postprocessor variant — validated fixtures only; new machines need fixture addition.
