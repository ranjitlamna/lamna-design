# Changelog

All notable changes to `@lamna/parametric` are documented here.
This project follows [Semantic Versioning](https://semver.org).

## 0.1.0 — Initial public release

- Parametric base / wall / corner / tall cabinet modules.
- Joinery: dowels, cam-locks, dadoes, System-32 line bores, edge-banding.
- Deterministic cutlist generation with a stable `panelId`.
- CNC exporters: PGMX (with optional `pgmxFull` machining DSL) and
  MachineCAM CSV.
- First-fit-decreasing strip-pack nesting with kerf + grain locking.
- `autoDimensionWall` / `autoDimensionRoom`.
- `defaultCabinetLibrary()` — curated starter cabinet set.
