# Lamna Design existing test coverage

Audit date: 2026-11-10

## Scope and limitations

This is a static inventory of test files, configuration, and CI behavior. No tests, builds, coverage tools, browsers, Blender workers, or live integrations were executed.

Counts are approximate because the repository is changing rapidly and test-file totals alone do not measure behavioral coverage.

## Approximate inventory

- Parametric package: about 60 test files.
- Server: about 58 test files across `server/test/` and `server/src/`.
- Web: about 86 test files.
- DWG package: about 5 test files.
- Playwright: 17 E2E specifications.
- Overall: roughly 226 unit/integration files plus the E2E specifications.

## Test frameworks and configuration

- Vitest is used by web, server, and shared packages.
- Playwright is used for browser E2E tests.
- Supertest is available for server HTTP testing.
- Server integration tests use PostgreSQL migrations and serialized execution.
- Package tests run under npm workspaces.
- Playwright currently defines only a Chromium/Desktop Chrome project.

## Areas with strong existing coverage

### Parametric and manufacturing

- Cabinet carcass construction.
- `panelsOf()` and panel extraction.
- Construction-method variants.
- Board stock.
- Cabinet stacks.
- Shelves, drawers, shutters, fillers, and worktops.
- Hardware machining.
- Cutlist hashing.
- Quote/BOQ reconciliation.
- Nesting and jaali output.
- Machine keep-outs.
- Workscope and order quantity.
- Working-drawing sheets.
- CNC formats and golden postprocessor outputs.
- Factory handoff metadata.

These tests provide the strongest part of the repository's safety net.

### Server

- Design versioning and optimistic concurrency.
- ETag and revision behavior.
- Tenant isolation in covered routes.
- Workflow and advisory locks.
- Factory-release logic.
- Production-design and work-order behavior.
- Render queue helper logic.
- Notification and integration helpers.

Server coverage is split between integration tests under `server/test/` and source-unit tests under `server/src/`. Current CI does not run both sets.

### Web

- Zustand design-store operations.
- Wall, arc-wall, move, rotate, and scale tool helpers.
- Draft tools and hierarchy behavior.
- Workflow locking.
- False ceilings.
- AI opening helpers.
- Yjs bridge and live-sync helper behavior.
- Shortcut/VCB helpers.
- GLB box-list smoke behavior.

Coverage is strongest in pure functions and store actions. Complex React Three Fiber rendering behavior has much less direct coverage.

### End to end

- Walkthrough smoke flow.
- Collaboration/share mocked flow.
- Parametric and render workflows.
- Design-stage workflows.
- Hierarchy.
- Production and MES loops.
- Orbit/performance scenarios.
- Factory handoff scenarios.

Only the walkthrough retest is a blocking E2E gate.

## Critical CI configuration gap

`server/vitest.config.ts`, used by the default `npm test` script, includes only:

```text
test/**/*.test.ts
```

`server/vitest.unit.config.ts` separately includes:

```text
src/**/*.test.ts
```

CI runs:

```text
npm test --workspaces --if-present
```

It does not run:

```text
npm -w server run test:unit
```

Consequence: server tests colocated under `server/src/**/*.test.ts` appear excluded from blocking CI. This is a significant false-confidence risk.

## CI gates currently present

Blocking build-and-test job:

- Dependency installation.
- Shared-package build.
- Prisma generation.
- Database migration.
- Workspace typecheck.
- Web lint.
- Default workspace tests.
- Web build.
- Server build.
- OpenAPI generation.
- OpenAPI route-drift check.
- Generated API-client drift check.
- Web performance-budget check.
- CSP and Trusted Types static check.

E2E job:

- PostgreSQL service and migrations.
- Chromium installation.
- Blocking `walkthrough-retest.spec.ts`.
- Remaining E2E suite with `continue-on-error: true`.
- Playwright report upload.

Security dependency audit also uses `continue-on-error: true`.

## Major coverage gaps

### Coverage measurement

- No coverage provider is configured in the inspected Vitest configurations.
- No line, branch, function, or statement threshold blocks CI.
- Test quantity cannot demonstrate which production branches remain untouched.

### Browser and visual coverage

- Chromium only.
- No Firefox or WebKit/Safari project.
- No formal visual-regression baseline.
- No WebGL output comparison for cabinets, openings, materials, or shadows.
- No accessibility gate.

### Curved CAD geometry

- Arc-wall authoring helpers have tests.
- End-to-end parity across plan, 3D, DXF, IFC, sections, and dimensions is not covered.
- Arc-attached door and window export behavior lacks strong evidence.

### Three.js lifecycle and performance

- No test measures texture, material, geometry, or renderer memory after create/delete cycles.
- No test detects shared cached-material mutation.
- No blocking runtime frame-rate benchmark.
- Orbit FPS coverage can use synthetic values and does not prove production rendering performance.

### Save and collaboration

- Autosave and revision helpers have coverage.
- No strong live two-browser test proves merge, conflict, reconnect, and restart behavior.
- Yjs restart data loss is not covered.
- Collaboration/share live tests are environment-gated.

### Render jobs

- Helper and queue logic has coverage.
- No full worker-crash matrix.
- No frozen-revision assertion.
- No stuck-job timeout test.
- Mixed free/purchased credit refund behavior lacks adequate coverage.
- Blender golden rendering is commonly environment-gated or skipped.

### HTTP routes and security

Weak or missing direct HTTP coverage was found for:

- Quote routes.
- Catalog routes.
- Material routes.
- Custom-module routes.
- Some admin routes.
- Role changes and privilege boundaries.
- JWT expiry and malformed-token matrices.
- Cross-tenant access across every resource family.
- Rate-limit and upload-limit behavior.

### External integrations

- LamnaPlus live workflows are gated.
- Outbox duplicate processing across multiple workers is not covered.
- Remote partial failure and retry compensation need stronger tests.
- Webhook retry and idempotency need full integration coverage.
- MES/factory live paths are environment-dependent.

### Export fidelity

- CNC output has useful golden coverage.
- GLB tests assert that boxes exist but not world placement, rotation, floors, or materials.
- IFC tests do not establish multi-room slab or curved-wall fidelity.
- DXF curved-wall fidelity is not covered.
- Independent viewer/import validation is absent.

### Mobile and add-ins

- Mobile workflow coverage is limited.
- SketchUp extension behavior lacks automated integration coverage.
- Deep-link and cross-application handoff behavior is weakly covered.

### Reliability and scale

- No production-scale project stress fixture.
- No chaos tests for Redis loss, worker death, database interruption, or external API timeouts.
- Fixed sleeps remain in some pilot and kitchen E2E scenarios, increasing flake risk.

## Coverage assessment

Current tests provide useful protection for parametric manufacturing logic, many store operations, server versioning, and core workflow behavior.

They do not yet provide release-grade confidence for:

- Curved CAD output.
- Durable collaboration.
- WebGL resource lifecycle.
- Render accounting and revision fidelity.
- Multi-browser interaction.
- External integration recovery.
- Export round-trip accuracy.

## Prioritized top 20 test areas

Prerequisite: enable `server/src/**/*.test.ts` in blocking CI before using this list as a release gate.

1. Render-credit debit, refund, failure, and retry accounting.
2. Render snapshot fidelity across queue delays and retries.
3. Arc-wall DXF/IFC geometry and opening placement.
4. Yjs restart and acknowledged-edit loss behavior.
5. GLB world transforms, rotations, materials, and floor-contained rooms.
6. Shared material selection-state contamination.
7. Cabinet 3D, cutlist, elevation, drawing, and CNC parity.
8. Factory-release partial failure, compensation, and idempotency.
9. Outbox concurrency, token protection, and replay.
10. Autosave conflicts, offline windows, recovery, and version restore.
11. Every constraint kind through UI, solver, undo, and persistence.
12. Dual room-representation parity across 3D, GLB, render, cutlists, sections, and multi-floor IFC.
13. Arc-wall sections and automatic dimensions.
14. Render worker crash, timeout, refund, and watchdog behavior.
15. Selection, snapping, and manipulation parity across 2D and 3D.
16. Undo/redo transaction boundaries for compound operations.
17. Texture, material, and geometry GPU lifecycle.
18. Real two-user WebSocket collaboration.
19. Tenant, authentication, and role coverage for every HTTP resource family.
20. Blocking multi-browser E2E and real runtime performance benchmarks.

## Recommended test-infrastructure sequence

1. Run `server/src/**/*.test.ts` in blocking CI.
2. Add coverage reporting and agreed thresholds.
3. Make critical E2E workflows blocking.
4. Add Firefox and WebKit projects.
5. Add deterministic curved-geometry export fixtures.
6. Add live collaboration restart tests.
7. Add render-accounting and revision-snapshot integration tests.
8. Add WebGL memory and visual-regression checks.
