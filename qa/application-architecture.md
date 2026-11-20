# Lamna Design application architecture

Audit date: 2026-11-10

## Scope and method

Static, read-only audit of the web application, server, shared packages, mobile application, SketchUp add-in, deployment configuration, and automated tests. No runtime, browser, build, or test execution was used for this assessment.

In this audit, **verified implemented** means connected production code plus meaningful existing automated-test evidence. It does not mean fresh manual validation.

## Technology

Lamna Design is a TypeScript monorepo built primarily on:

- React 19 and Vite for the web application.
- Konva and react-konva for the 2D plan editor.
- Three.js, React Three Fiber, and Drei for interactive WebGL rendering.
- Zustand, Immer, and zundo for client design state and history.
- TanStack Query for server-owned client state.
- Express, Prisma, and PostgreSQL for the backend.
- WebSocket and in-memory Yjs documents for live collaboration.
- BullMQ, Redis, and Blender for queued photoreal rendering.
- React Native for the mobile companion.
- Ruby for the SketchUp extension.

`docs/CAPABILITIES.md` describes React 18, while `web/package.json` specifies React 19. Documentation should follow the package manifest.

## Repository structure

- `web/` — primary design application.
- `server/` — REST API, persistence, collaboration, rendering, and integrations.
- `packages/types/` — shared model and API contracts.
- `packages/parametric/` — geometry, cabinet construction, dimensions, cutlists, CNC, drawings, and IFC.
- `packages/dwg/` — DXF generation.
- `packages/api-client/` — generated and handwritten API client.
- `apps/mobile/` — mobile companion.
- `addins/sketchup/` — SketchUp integration.
- `e2e/` — Playwright workflows.

## Frontend architecture

`web/src/routes/design.tsx` is the main design-workspace composition root. `web/src/components/workspace/CenterStage.tsx` selects plan, 3D, split, elevation, section, walkthrough, and multi-pane layouts.

State is divided across three systems:

- `web/src/stores/design.store.ts` owns durable design state: floors, rooms, modules, walls, openings, dimensions, materials, selection, and workflow state.
- `web/src/stores/workspace.store.ts` owns persisted editor preferences: layout, active tool, keymap, view mode, panel arrangement, and rendering preferences.
- TanStack Query owns server data such as projects, jobs, catalogs, and collaboration metadata.

Design history uses zundo with a revision-based equality check and a 30-entry limit. Selection exists in both design and workspace stores, creating a synchronization boundary that needs regression coverage.

Several files are unusually large, especially `Preview3D.tsx`, `design.store.ts`, and the design route. They combine many responsibilities and increase regression coupling.

## 2D and 3D synchronization

The plan and 3D views consume the same Zustand design model. There is no separate 2D document model.

Coordinate convention:

- Plan X/Y represent floor coordinates in millimetres.
- Three.js maps plan X/Y to world X/Z.
- Three.js Y represents elevation.

Store edits therefore feed both views directly. This provides strong basic synchronization but requires every consumer to apply the same coordinate and rotation conversions.

## Geometry architecture

`packages/parametric/src/panelsOf.ts` is the central module compiler. It produces `PanelSolid[]` used by:

- 3D cabinet rendering.
- Cutlists and schedules.
- Exploded views.
- Elevations.
- Blender scene boxes.
- Manufacturing outputs.

This shared compiler is a major architectural strength because visual and manufacturing geometry derive from the same solids.

Important exceptions:

- Component Designer invokes `buildStandardCarcass()` directly.
- Plan symbols frequently use module bounding dimensions.
- Client GLB export consumes raw panel-local coordinates.
- Imported and massing objects use bounding boxes in several outputs.
- Arc walls have dedicated interactive geometry, but several downstream systems treat them as straight start-to-end segments.

Rooms can exist in top-level `state.rooms` or under `state.floors[].rooms`. Consumers do not consistently normalize both representations. Export and analysis utilities that iterate only one shape may omit valid geometry.

## Building model

Implemented building concepts include:

- Floors and floor elevations.
- Rooms and room hierarchy.
- Straight and arc walls.
- Partial-height walls.
- Doors and windows attached to walls.
- Slabs, ceilings, false ceilings, stairs, and roofs.
- Wall visibility controls.
- Elevation and section planes.

Straight-wall behavior is substantially more complete than curved-wall behavior. Arc authoring and display exist, but dimensions, sections, DXF, IFC, and opening projection still contain chord-based logic.

## Furniture and modular components

Modules carry position, dimensions, orientation, construction parameters, materials, internals, and manufacturing metadata.

Implemented systems include:

- Base, wall, tall, and wardrobe cabinets.
- Sliding wardrobes.
- L-corner and magic-corner modules.
- Shelves, drawers, and shutter faces.
- Fillers, worktops, and cabinet stacks.
- Custom panels and component design.
- Catalog placement and module thumbnails.
- Imported and massing objects.

## Materials, lighting, and rendering

Interactive 3D supports:

- Reusable materials and per-face finishes.
- PBR albedo, normal, roughness, metalness, AO, and displacement maps.
- Artificial lights, daylight controls, and IES profiles.
- HDRI/environment configuration.
- Postprocessing and quality modes.
- Lux and photometric reporting.

`Preview3D.tsx` maintains module-global material and texture caches. Cache entries are not evicted. Cached material instances are also mutated for hover and face-selection emissive state. Modules sharing the same cached material can therefore leak visual selection state to each other.

Photoreal rendering has three execution paths:

1. BullMQ and Redis to a Blender worker.
2. Inline Blender.
3. CPU preview fallback.

Render jobs persist settings but not a frozen design version. Blender and CPU workers load the latest `DesignVersion` when work starts. A queued render may therefore represent edits made after submission.

## Dimensions, selection, and manipulation

Implemented interaction systems include:

- Object, face, and multi-selection.
- Marquee selection.
- Move, rotate, and scale.
- Grid and object snapping.
- Inference guides.
- Alignment and distribution.
- Face push/pull.
- Keyboard shortcuts and SketchUp-compatible keymap.
- Linear dimensions and automatic wall dimension chains.

The production store uses `solveConstraints()` for basic constraints. `packages/parametric/src/cassowary.ts` implements an extended solver, but no production caller was found. Supported UI/type-level constraint kinds may therefore exceed runtime enforcement.

## Undo, redo, and history

Local undo/redo uses zundo around the design store. Durable history uses immutable `DesignVersion` rows. Version restore creates a controlled transition back to a prior snapshot.

Complex multi-step actions need transaction-boundary testing. A user action that performs several store mutations can otherwise require several undo operations or leave partial state.

## Save, load, and persistence

Normal persistence flow:

1. Store mutation increments revision.
2. Autosave waits approximately six seconds.
3. Client sends JSON design state with expected revision.
4. Server validates the payload.
5. Server creates an immutable `DesignVersion`.
6. Current-version pointer advances.
7. Revision conflicts return HTTP 412.

This is a sound optimistic-concurrency model.

Yjs is not durable persistence. `server/src/realtime/presence.ts` deliberately leaves `persistYjsSnapshot()` as a no-op because `DesignVersion.state` expects JSON. Live Yjs documents remain in process memory; REST autosave is the source of truth. Realtime edits can disappear after process restart if equivalent REST state was not saved.

## Backend and API

The backend uses:

- Express routers under `server/src/routes/v1/`.
- Zod request validation.
- Prisma services and transactions.
- JWT-derived tenant identity.
- Organization scoping on most reads and writes.
- OpenAPI generation and a generated TypeScript client.
- Audit, notification, webhook, render, and integration services.

Prisma is frequently accessed through `(prisma as any)` in newer services and routes. These casts bypass schema-level compile-time checking and make migration drift harder to detect.

## Collaboration and workflow control

Implemented collaboration mechanisms include:

- WebSocket presence.
- Live Yjs updates.
- Advisory design locks.
- Workflow/factory locks.
- Comments and notifications.

Realtime collaboration is partial because Yjs persistence and restart recovery are absent. Presence and edit synchronization should not be described as a durable collaborative document system.

## Exports and technical drawings

Output paths include:

- Working drawings and sheet snapshots.
- Cutlists, schedules, and BOQ data.
- DXF.
- IFC.
- GLB.
- Blender scene data.
- CNC postprocessors.
- PGMX and MachineCAM-related outputs.
- PDF-oriented documentation and drawing paths.

Export fidelity varies by format. Straight, axis-aligned geometry has the strongest support.

Known limitations:

- DXF writes arc walls as lines between endpoints.
- IFC wall extrusion uses endpoint chord length.
- Arc openings use straight-wall interpolation.
- Section intersection uses straight wall segments.
- Auto-dimensioning uses endpoint distance.
- IFC slab output uses only the first room's axis-aligned bounds per floor.
- Client GLB output omits module world translation, rotation, materials, and floor-contained rooms.

## Performance and memory management

Positive measures include:

- Revision-based store equality instead of full JSON comparison.
- Shared Three.js materials and textures.
- Web performance-budget checks.
- CPU render fallback.
- BVH/CSG dependencies for geometry-heavy paths.

Risks include:

- Unbounded material and texture caches.
- Missing disposal in some roof, stair, rail, and imported-geometry paths.
- Large React components and broad store subscriptions.
- No blocking runtime WebGL memory benchmark.
- No production-scale design stress test in CI.

## Architectural strengths

- Shared typed monorepo.
- Unified cabinet manufacturing geometry.
- Immutable design versions.
- Optimistic save conflict handling.
- Strong parametric and CNC test base.
- Clear render fallback strategy.
- Broad tenant scoping.

## Architectural weaknesses

- Large route, store, and rendering files.
- Dual room representations.
- Split constraint engines.
- Ephemeral Yjs collaboration.
- Uneven curved-geometry support.
- Export paths bypassing canonical transforms.
- Global GPU caches without lifecycle management.
- Widespread Prisma type escapes.
- Remote factory operations without cross-system transactions.
