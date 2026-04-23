# Constraint solver (WS-D-21)

Roadmap: formal `parallel` / `perpendicular` / `equal` / `lockDim` relationships for floor-plan CAD parity vs Infurnia.

Planned modules:

- `solver.ts` — small numeric solver (Gauss-Newton or similar) over 2D variables.
- `model.ts` — constraint entities referencing wall endpoints / module snaps.
- Integration in `FloorPlan.tsx` via `ConstraintsLayer.tsx`.

This folder is intentionally scaffold-only until the first milestone (parallel + perp) lands.
