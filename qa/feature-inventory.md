# Lamna Design feature inventory

Audit date: 2026-11-10

## Status definitions

- **Verified implemented** — connected production code plus meaningful existing automated-test evidence.
- **Appears implemented but unverified** — code or UI exists, but end-to-end evidence is weak or absent.
- **Partially implemented** — usable subset exists with known limits.
- **Missing** — no operative implementation found.
- **Potentially defective** — concrete implementation mismatch is likely to produce incorrect behavior.

No fresh browser, build, or test execution was performed for this static audit.

## Workspace and views

- Application routing and design workspace — **Verified implemented**.
- 2D plan editor — **Verified implemented**.
- Interactive 3D preview — **Verified implemented**.
- Shared 2D/3D design model — **Verified implemented**.
- Split, triple, and quad layouts — **Verified implemented**.
- Elevation view — **Verified implemented**.
- Section view — **Partially implemented**; curved walls are intersected as straight segments.
- Walkthrough mode — **Verified implemented**.
- Presentation mode and viewport capture — **Appears implemented but unverified**.
- SketchUp-style editor layout — **Verified implemented**.
- Lamna and SketchUp keymaps — **Verified implemented**.
- Downloadable shortcut PDF — **Appears implemented but unverified** in a fresh browser.
- Persisted panel and tray layout — **Verified implemented**.
- Command palette — **Verified implemented**.

## Floors, rooms, and structure

- Floor hierarchy and elevations — **Verified implemented**.
- Room creation and editing — **Verified implemented**.
- Room/floor outliner hierarchy — **Verified implemented**.
- Straight walls — **Verified implemented**.
- Arc walls in authoring and interactive rendering — **Verified implemented**.
- Arc walls in dimensions, sections, DXF, and IFC — **Potentially defective**.
- Doors on straight walls — **Verified implemented**.
- Windows on straight walls — **Verified implemented**.
- Doors and windows on arc walls — **Potentially defective** in export and measurement paths.
- Partial-height walls — **Verified implemented**.
- Wall hide/show controls — **Appears implemented but unverified**.
- Slabs and ceilings — **Appears implemented but unverified**.
- False ceilings — **Verified implemented**.
- Stairs — **Appears implemented but unverified**.
- Roof geometry — **Appears implemented but unverified**.
- Section and elevation markers — **Verified implemented**.
- Multiple rooms per floor — **Verified implemented** in the editor; some exports remain partial.

## Furniture and modular components

- Module/catalog picker — **Verified implemented**.
- Catalog filtering and sales-channel context — **Appears implemented but unverified**.
- Catalog thumbnail synchronization — **Appears implemented but unverified**.
- Standard base, wall, and tall cabinets — **Verified implemented**.
- Wardrobes — **Verified implemented**.
- Sliding wardrobes and internals — **Verified implemented**.
- L-corner and magic-corner cabinet geometry — **Verified implemented**.
- Shelves, drawers, shutters, and grooves — **Verified implemented**.
- Cabinet stack, skirting, and countertop rules — **Verified implemented**.
- Fillers and scribes — **Verified implemented**.
- Worktops — **Verified implemented**.
- Custom panel modules — **Verified implemented**.
- Component Designer — **Appears implemented but unverified** end to end.
- Imported mesh modules — **Partially implemented**; several outputs use only bounding boxes.
- Massing modules — **Partially implemented**.
- Parametric face push/pull — **Verified implemented**.
- Pattern arrays — **Appears implemented but unverified**.
- Design-side module order quantity and workscope assignment — **Verified implemented**.
- Plus-side order-quantity/workscope contract — **Partially implemented**.
- Hardware placement and machining derivation — **Verified implemented**.

## Geometry and manufacturing parity

- `panelsOf()` canonical panel-solid compilation — **Verified implemented**.
- Shared cabinet geometry between 3D, cutlist, elevation, and Blender boxes — **Verified implemented** for covered module types.
- Construction-method variants — **Verified implemented**.
- Board-stock and grain-aware outputs — **Verified implemented**.
- Cabinet-to-cutlist parity — **Verified implemented** for tested construction cases.
- Imported mesh-to-manufacturing parity — **Missing**.
- Curved CSG opening fidelity — **Potentially defective**.
- Lathed/swept profile cutlist measurement — **Potentially defective** for circumference-sensitive parts.

## Materials, lighting, and visualization

- Reusable material library — **Verified implemented**.
- PBR texture maps — **Verified implemented**.
- Per-face finishes — **Verified implemented**.
- Material tint, roughness, and metalness controls — **Verified implemented**.
- Material selection highlighting — **Potentially defective** because cached materials are mutated.
- Texture/material cache lifecycle — **Partially implemented**; loading exists, eviction does not.
- Daylight and time-of-day controls — **Verified implemented**.
- Artificial lighting — **Verified implemented**.
- IES/photometric functionality — **Appears implemented but unverified**.
- Lux heatmap and photometric report — **Appears implemented but unverified**.
- HDRI/environment lighting — **Verified implemented**.
- Quality effects and postprocessing — **Verified implemented**.
- Interactive GPU resource cleanup — **Partially implemented**.
- Photoreal Blender rendering — **Appears implemented but environment-dependent**.
- CPU preview fallback — **Verified implemented**.
- 360-degree panorama output — **Appears implemented but unverified**.
- Progressive/live render — **Missing**.
- AI viewport enhancement — **Partially implemented**; provider and feature-flag dependent.

## CAD interaction

- Object selection — **Verified implemented**.
- Face selection — **Verified implemented**.
- Multi-selection — **Verified implemented**.
- Marquee selection — **Verified implemented**.
- Shared 2D/3D selection — **Verified implemented**.
- Move tool — **Verified implemented**.
- Rotate tool — **Verified implemented**.
- Scale tool — **Verified implemented**.
- Grid snapping — **Verified implemented**.
- Object and endpoint snapping — **Verified implemented**.
- Inference and snap guides — **Verified implemented**.
- Alignment and distribution — **Verified implemented**.
- Face push/pull — **Verified implemented**.
- Basic lock-dimension, parallel, perpendicular, and equal constraints — **Verified implemented**.
- Extended Cassowary constraints — **Potentially defective**; solver has no production caller.
- Straight-wall automatic dimensions — **Verified implemented**.
- Arc-wall automatic dimensions — **Potentially defective**.
- Display-unit conversion — **Verified implemented**.

## Undo, redo, and project history

- Local undo/redo — **Verified implemented**.
- Revision-based history equality — **Verified implemented**.
- History size limit — **Verified implemented**.
- Immutable server versions — **Verified implemented**.
- Version restore — **Verified implemented**.
- Compound-operation transaction boundaries — **Appears implemented but unverified**.
- Collaborative undo semantics — **Partially implemented**.

## Save, load, and collaboration

- Project and design loading — **Verified implemented**.
- REST autosave — **Verified implemented**.
- Zod validation of persisted state — **Verified implemented**.
- Optimistic revision conflict detection — **Verified implemented**.
- HTTP 412 conflict handling — **Verified implemented**.
- Workflow locking — **Verified implemented**.
- Advisory edit locks — **Verified implemented**.
- Presence indicators — **Verified implemented**.
- Live Yjs updates — **Partially implemented**.
- Durable Yjs state — **Missing**; REST autosave is the source of truth.
- Server-restart collaboration recovery — **Missing**.
- Offline editing and later merge — **Missing**.
- Comments and notifications — **Appears implemented but unverified** end to end.

## Drawings and exports

- Working-drawing sheets — **Verified implemented**.
- Room sheets — **Verified implemented**.
- Issued-sheet snapshots — **Verified implemented**.
- Issued-sheet live linkage — **Partially implemented**; issued sheets are frozen snapshots.
- Straight-geometry DXF — **Verified implemented**.
- Curved-wall DXF — **Potentially defective**.
- IFC export — **Partially implemented**.
- Full IFC round trip — **Missing**.
- IFC doors and windows on straight walls — **Verified implemented**.
- IFC multi-room slab geometry — **Potentially defective**.
- Client GLB export — **Potentially defective**.
- Blender scene export — **Verified implemented** for supported box geometry.
- SketchUp add-in import workflow — **Appears implemented but unverified**.
- Imported OBJ/FBX/SKP/Blend conversion — **Partially implemented** and Blender-dependent.
- PDF drawing/document paths — **Appears implemented but unverified**.

## Cutlists, CNC, and production

- Cutlist generation — **Verified implemented**.
- Cutlist content hashing — **Verified implemented**.
- Quote/BOQ reconciliation — **Verified implemented**.
- Nesting — **Verified implemented**.
- Machine keep-outs — **Verified implemented**.
- Station packs — **Verified implemented**.
- Labels and packing outputs — **Verified implemented**.
- CNC postprocessors — **Verified implemented**.
- PGMX output — **Verified implemented**.
- MachineCAM/CSV-related output — **Verified implemented**.
- Work-order states — **Verified implemented**.
- Factory handoff metadata — **Verified implemented**.
- Factory-release workflow — **Verified implemented locally**; remote partial-failure handling remains risky.
- LamnaPlus cutlist synchronization — **Partially implemented**.
- LamnaPlus durable outbox — **Partially implemented**.
- Multi-instance outbox safety — **Missing**.
- Cross-work-order offcut sharing — **Missing**.
- Plus-side order-quantity/workscope contract — **Partially implemented**.

## Render jobs

- Render job creation and polling — **Verified implemented**.
- Render capacity guard — **Verified implemented**.
- BullMQ/Redis worker path — **Appears implemented but unverified** in this audit.
- Inline Blender fallback — **Appears implemented but unverified**.
- CPU fallback preview — **Verified implemented**.
- Output-file existence guard — **Verified implemented**.
- Render notifications and webhooks — **Appears implemented but unverified**.
- Frozen design snapshot per render — **Missing**.
- Stuck-job watchdog — **Missing**.
- Credit charging and refunding — **Potentially defective** for mixed free/purchased credits.

## Administration and commercial features

- Tenant-aware projects and designs — **Verified implemented**.
- Role-bearing user model — **Verified implemented**.
- Admin user invitation and role editing — **Missing**.
- Quotes — **Appears implemented but unverified** at HTTP level.
- Sales channels — **Appears implemented but unverified**.
- Sales Order domain entity — **Missing**.
- Billing — **Missing**.
- Webhooks — **Verified implemented** at service level.
- Audit trail — **Verified implemented**.

## Mobile and integrations

- Mobile application shell — **Verified implemented**.
- Mobile measurement workflow — **Partially implemented**.
- Deep links — **Appears implemented but unverified**.
- SketchUp extension — **Appears implemented but unverified**.
- LamnaPlus project/space/module linkage — **Partially implemented**.
- Live MES/factory-loop integration — **Appears implemented but environment-gated**.
