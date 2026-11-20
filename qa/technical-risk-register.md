# Lamna Design technical risk register

Audit date: 2026-11-10

Severity meanings:

- **Critical** — can corrupt durable work, produce materially incorrect manufacturing output, or create financial/security exposure.
- **High** — likely user-visible correctness, reliability, or scalability failure.
- **Medium** — maintainability or edge-case risk that can become a production defect.

## R-01 — Render-credit refund mismatch

Severity: **Critical**

Evidence:

- `server/src/routes/v1/render.ts` debits only the purchased portion returned by `splitRenderCharge()`.
- `server/src/services/render-queue.service.ts` refunds the job's full `creditCost` into purchased `renderCredits`.

Potential impact:

- A failed job covered partly or fully by free monthly allowance can add purchased credits that were never debited.
- Mixed free/purchased jobs can be over-refunded.
- Repeated failures could create financial leakage.

How to test:

- Exercise free-only, purchased-only, and mixed charges.
- Cover success, worker failure, artifact failure, retry, and concurrent failure.
- Assert free usage, purchased balance, and total spend after every transition.

## R-02 — Queued renders do not freeze the design revision

Severity: **Critical**

Evidence:

- Render jobs store `designId` and settings but no design-version identifier or state snapshot.
- `renderWithBlender()` and `renderPreviewForJob()` query the latest design version when work begins.

Potential impact:

- A queued render can contain edits made after submission.
- Approval images and client deliverables may not correspond to the intended revision.
- Retrying an old job can render a materially different design.

How to test:

- Save revision A and enqueue a blocked render.
- Save revision B before releasing the worker.
- Verify the output and scene JSON use revision A.
- Repeat for retry and CPU fallback.

## R-03 — Realtime collaboration state is process-memory only

Severity: **Critical**

Evidence:

- `persistYjsSnapshot()` in `server/src/realtime/presence.ts` intentionally performs no persistence.
- REST autosave remains the source of truth.

Potential impact:

- Acknowledged collaborative edits can disappear after server restart.
- Two clients can reconnect to an older REST snapshot.
- Presence may suggest successful collaboration without durable commit semantics.

How to test:

- Connect two users and make edits while blocking REST autosave.
- Restart the server.
- Reconnect and compare state on both clients.
- Repeat during autosave and revision-conflict windows.

## R-04 — Client GLB export omits world transforms and floor rooms

Severity: **Critical**

Evidence:

- `web/src/lib/designStateMeshBoxes.ts` iterates only `state.rooms`.
- Panel-local `origin` values are passed directly to `designStateGlb.ts`.
- Module X/Y translation, module rotation, materials, and `state.floors[].rooms` are not applied.

Potential impact:

- Exported cabinets overlap near the origin.
- Rotation and placement are wrong.
- Floor-based designs can export empty or incomplete models.
- Material identity is lost.

How to test:

- Export two translated and rotated modules on different floors.
- Parse the GLB and compare node bounds, transforms, count, and materials with the design.

## R-05 — Arc-wall outputs collapse curves to endpoint chords

Severity: **Critical**

Evidence:

- `packages/dwg/src/dxf/emit.ts` emits every wall as a line.
- `packages/parametric/src/ifcExport.ts` extrudes endpoint length.
- `packages/parametric/src/sections.ts` intersects straight wall segments.
- `packages/parametric/src/autoDim.ts` uses endpoint distance.

Potential impact:

- DXF and IFC geometry can be materially wrong.
- Door/window positions on curved walls can move.
- Sections and dimensions disagree with plan and 3D.
- Fabrication or site-setting-out drawings may be unsafe to trust.

How to test:

- Build quarter-circle, semicircle, and major-arc walls at several radii.
- Add openings near both ends and at the midpoint.
- Compare true arc length, opening coordinates, section cuts, DXF entities, and IFC geometry.

## R-06 — Cached Three.js materials leak selection state

Severity: **High**

Evidence:

- `Preview3D.tsx` returns shared cached `MeshStandardMaterial` instances.
- Face hover/selection mutates `emissive` and `emissiveIntensity` on those instances.
- The cache key excludes selection state.

Potential impact:

- Selecting one cabinet can highlight unrelated cabinets using the same finish.
- Cleared selection can leave stale emissive state.
- Screenshots and user feedback become misleading.

How to test:

- Place several modules with the same material.
- Hover and select one face.
- Inspect every module visually and compare material object identities and emissive values.

## R-07 — Material and texture caches are unbounded

Severity: **High**

Evidence:

- `MATERIAL_CACHE` and `TEX_CACHE` in `Preview3D.tsx` have no eviction or disposal path.

Potential impact:

- Large catalogs and long sessions retain CPU and GPU memory.
- Texture-heavy projects may degrade or crash the WebGL context.

How to test:

- Cycle through hundreds of unique materials and textures.
- Remove all modules and force garbage collection where available.
- Measure heap, texture count, and `renderer.info.memory`.

## R-08 — Geometry cleanup is incomplete

Severity: **High**

Evidence:

- Disposal is present in some paths but absent or unclear for roof, stair tube/rail, and imported-mesh geometry.

Potential impact:

- Repeated create/delete or project switching can leak WebGL buffers.
- Browser memory and frame time degrade over a design session.

How to test:

- Repeatedly create and delete each geometry type.
- Switch between large projects.
- Assert geometry and texture counts return near baseline.

## R-09 — Two constraint engines have different reach

Severity: **High**

Evidence:

- Production store mutations call `solveConstraints()`.
- `solveCassowary()` has tests but no production caller.
- The basic solver supports only a subset of represented constraint concepts.

Potential impact:

- UI or persisted state may expose constraints that are not enforced.
- Geometry can drift after later edits.

How to test:

- Create every constraint kind through the UI.
- Move each participating wall or endpoint.
- Verify invariants after editing, undo/redo, save/load, and collaboration.

## R-10 — Dual room representations can diverge

Severity: **High**

Evidence:

- Code supports both top-level `state.rooms` and `state.floors[].rooms`.
- Utilities and exporters do not consistently normalize them.

Potential impact:

- Valid rooms can be omitted from exports, renders, schedules, or analysis.
- Migrated projects may behave differently from newly created projects.

How to test:

- Represent the same design in both accepted shapes.
- Compare 2D, 3D, GLB, IFC, DXF, render, cutlist, sheets, and save/load output.

## R-11 — Factory release spans local and remote systems without atomicity

Severity: **High**

Evidence:

- Release workflows perform local database work and remote LamnaPlus operations.
- No distributed transaction or durable saga guarantees one all-or-nothing result.

Potential impact:

- Remote projects, spaces, or items can be orphaned.
- Local release can report failure after remote work succeeded.
- Retry can duplicate external resources.

How to test:

- Inject failure after every local and remote step.
- Retry the same release.
- Verify idempotency, compensation, status, and operator recovery.

## R-12 — LamnaPlus outbox stores plaintext access tokens

Severity: **High**

Evidence:

- `server/src/services/lamnaplus-outbox.service.ts` writes `_token` into serialized payload JSON.

Potential impact:

- Database readers, logs, dumps, and backups can expose live user credentials.
- Token rotation and expiry behavior is unclear for delayed retries.

How to test:

- Inspect persisted rows, backups, logs, and administrative responses.
- Verify encryption, redaction, expiry, revocation, and key-rotation requirements.

## R-13 — Outbox has no multi-instance lease

Severity: **High**

Evidence:

- Outbox comments explicitly identify a single in-process worker and missing row-level lease.

Potential impact:

- Multiple server replicas can execute the same external operation.
- Duplicate spaces, modules, materials, or cutlists may be created.

How to test:

- Start two workers against one pending row.
- Synchronize polling to force a race.
- Count external calls and resulting link rows.

## R-14 — No stuck-render watchdog

Severity: **High**

Evidence:

- Queue capacity counts `queued` and `running` jobs.
- No periodic stale-job transition or refund mechanism was found.

Potential impact:

- Crashed workers can leave jobs permanently in flight.
- Capacity can remain consumed.
- Users may remain charged without an artifact.

How to test:

- Kill a worker before start, during Blender, during upload, and during completion.
- Verify timeout, terminal status, refund, notification, and retry behavior.

## R-15 — Server source-unit tests are excluded from normal CI tests

Severity: **High**

Evidence:

- `server/vitest.config.ts` includes only `test/**/*.test.ts`.
- `server/vitest.unit.config.ts` includes `src/**/*.test.ts`.
- CI runs `npm test --workspaces --if-present`, not `npm -w server run test:unit`.

Potential impact:

- Many server library and service tests can fail without blocking a pull request.
- Developers may believe the full server unit suite is covered.

How to test:

- Add a controlled failing assertion to a source-unit test on a temporary branch.
- Confirm current CI remains green, then confirm the dedicated unit command fails.

## R-16 — Curved CSG openings use bounding approximations

Severity: **High**

Evidence:

- Curved cutters are reduced to rectangular/AABB-like holes in affected rendering paths.

Potential impact:

- Openings can be oversized, misplaced, or visibly detached from curved walls.
- Plan, 3D, and exported output can disagree.

How to test:

- Place openings on concave and convex walls at multiple radii and thicknesses.
- Measure cut geometry against the intended wall-local opening.

## R-17 — IFC slab output uses only the first room bounds

Severity: **High**

Evidence:

- `packages/parametric/src/ifcExport.ts` calls `room0(floor)` and creates one axis-aligned rectangular slab from that room's bounds.

Potential impact:

- Multi-room floors, L-shaped rooms, and disconnected spaces produce inaccurate slabs.
- BIM quantity and coordination workflows receive wrong floor geometry.

How to test:

- Export L-shaped, multi-room, and disconnected layouts.
- Validate slab polygons and areas in an independent IFC viewer.

## R-18 — Imported and massing geometry degrades to bounding boxes

Severity: **Medium**

Evidence:

- Several Blender/manufacturing/export paths intentionally use an AABB for imported or massing modules.

Potential impact:

- Rendered/exported shape can differ substantially from the interactive model.
- Collision, quantity, and presentation output can be misleading.

How to test:

- Import strongly non-box geometry.
- Compare interactive mesh, render scene, GLB, IFC, cutlist exclusion, and bounds.

## R-19 — Lathed or swept profile quantities may use the wrong length basis

Severity: **Medium**

Evidence:

- Sweep/profile cutlist paths need explicit distinction between profile/meridian length and circular circumference.

Potential impact:

- Edge band, linear material, or profile quantities can be understated or overstated.

How to test:

- Generate known circular, semicircular, and arbitrary-profile sweeps.
- Compare calculated quantity against analytic circumference and path length.

## R-20 — Compound undo operations may not be atomic

Severity: **Medium**

Evidence:

- Store history tracks mutations, while complex tools can perform multiple state updates.

Potential impact:

- One user gesture may require multiple undos.
- Partial undo can leave invalid references or mismatched selection.

How to test:

- Exercise wall plus opening moves, grouped transforms, floor deletion, module arrays, and factory metadata changes.
- Assert one gesture equals one undo and one redo.

## R-21 — Large components and stores increase regression coupling

Severity: **Medium**

Evidence:

- `Preview3D.tsx`, `design.store.ts`, and the main design route contain many unrelated responsibilities.

Potential impact:

- Small changes trigger broad rerender or regression surfaces.
- Unit isolation and ownership become difficult.

How to test:

- Use React Profiler during common editing operations.
- Record render counts and long tasks.
- Map component dependencies and store subscription breadth.

## R-22 — Prisma type escapes hide schema drift

Severity: **Medium**

Evidence:

- Numerous routes and services access Prisma through `(prisma as any)`.

Potential impact:

- Incorrect field or model names bypass TypeScript.
- Failures move from compile time to production runtime.

How to test:

- Replace casts incrementally in an isolated branch.
- Run typecheck and add route/service contract tests for every surfaced mismatch.

## R-23 — Render and collaboration failures can be silently downgraded

Severity: **Medium**

Evidence:

- Some notification, snapshot, and persistence failures log warnings and continue.
- Fallback rendering can return a CPU preview when Blender infrastructure is unavailable.

Potential impact:

- Operators may miss degraded service.
- Users can mistake fallback output for requested photoreal output.

How to test:

- Inject Redis, Blender, notification, WebSocket, and database failures.
- Verify UI status, monitoring signal, artifact labeling, and operator alerting.

## R-24 — Documentation and implementation drift

Severity: **Medium**

Evidence:

- React version documentation is stale.
- Some realtime comments describe persistence paths that are now intentionally disabled.
- Capability claims can exceed blocking automated coverage.

Potential impact:

- Developers and operators make decisions from inaccurate architecture assumptions.
- Tests and deployment configuration may target old behavior.

How to test:

- Add documentation checks for package versions and feature flags.
- Review capability claims during release gates.
