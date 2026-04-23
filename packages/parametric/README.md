# @lamna/parametric

> Headless parametric kernel for cabinets, wardrobes, and interior modules.
> Powers [Lamna](https://github.com/lamna-design/lamna), but ships as a
> standalone, framework-free TypeScript library so you can build cutlists,
> CNC bundles, and nesting plans without dragging in the rest of the
> platform.

[![npm](https://img.shields.io/npm/v/%40lamna%2Fparametric.svg)](https://www.npmjs.com/package/@lamna/parametric)
[![License](https://img.shields.io/npm/l/%40lamna%2Fparametric.svg)](./LICENSE)

## What's inside

| Area | Highlights |
| --- | --- |
| **Modules** | Base / wall / corner / tall cabinets, wardrobes, panels — all parametric. |
| **Joinery** | Dowels, cam-locks, dadoes, System-32 line bores, edge-banding. |
| **Cutlist** | Deterministic cutlist rows, grain-aware, with a stable `panelId`. |
| **CNC formats** | PGMX (SCM/Biesse), MachineCAM CSV, with optional `pgmxFull` machining DSL. |
| **Nesting** | First-fit-decreasing strip-pack with kerf and grain locking. |
| **Auto-dim** | `autoDimensionWall` / `autoDimensionRoom` for chained wall dimensions. |
| **Defaults** | `defaultCabinetLibrary()` — a curated, deterministic starter library. |

## Install

```bash
npm install @lamna/parametric @lamna/types
```

This package depends on [`@lamna/types`](https://www.npmjs.com/package/@lamna/types)
for its shared schemas. Both packages are pure ESM and ship `.d.ts` types.

## Quickstart

```ts
import {
  defaultCabinetLibrary,
  libraryItemToModule,
  generateCutlist,
  rowToPgmx,
  buildMachineCamCsv,
  autoDimensionRoom,
} from '@lamna/parametric';

// 1. Pick a starter cabinet from the default library.
const lib = defaultCabinetLibrary();
const module = libraryItemToModule(lib[0], { x: 0, y: 0 });

// 2. Generate a cutlist.
const cutlist = generateCutlist([module]);

// 3. Emit PGMX or MachineCAM CSV.
const xml = cutlist.rows.map((row) => rowToPgmx(row, { pgmxFull: true })).join('\n');
const csv = buildMachineCamCsv(cutlist.rows);

// 4. Auto-dimension a room.
const dimensions = autoDimensionRoom(room.walls, room.doors, room.windows);
```

## Design goals

- **Deterministic.** The same input modules produce the same cutlist rows,
  the same PGMX, the same nesting layout — every time. Snapshot-test it.
- **Framework-free.** No React, no Express, no Prisma. Use it from a
  Node.js script, a Cloudflare Worker, or a CLI.
- **Manufacturer-friendly.** PGMX output is verified against SCM and
  MachineCAM round-trip notes — see `docs/cnc-pgmx-roundtrip.md` in the
  Lamna repo for the contract.

## Stability

Pre-`1.0.0`: minor versions may change types as the parametric model
matures. We follow semver from `1.0.0` onwards. The `panelId` format,
PGMX element names, and `MesUsageKind` enums in particular are
considered part of the public contract.

## License

Apache-2.0 © Lamna
