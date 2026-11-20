# Lamna Design - Web App Conventions (for AI agents)

This file documents project-specific guardrails that have been learned the
hard way. Read it before editing any file under `web/src/`.

Product planning (Plus pattern): [`docs/CAPABILITIES.md`](../docs/CAPABILITIES.md), [`docs/BACKLOG.md`](../docs/BACKLOG.md), [`docs/TRACKER.md`](../docs/TRACKER.md). Do not create a new tracker markdown.

## 1. Zustand selector stability

We use Zustand 5, which compares snapshots with `Object.is` to decide whether
a component should re-render. **A selector that returns a new array, object
or function on every call is an infinite-loop time bomb** because the parent
will re-render → new snapshot → re-render → repeat.

### Rules

- **Always select primitives, identifier strings or already-stable references.**
- If you need to select multiple values, call the hook **once per value** -
  do **not** return `{ a: state.a, b: state.b }` from a single selector.
- For derived collections, either:
  - Compute them in `useMemo` *outside* the selector with the raw inputs as
    deps (preferred), or
  - Memoise inside the store using `subscribeWithSelector` + `Map`.
- The exported convenience hook is `useWorkspace((s) => s.something)`. Pass
  it a **scalar selector**.

### Examples

```ts
// Bad - returns new object every call
const { tool, view } = useWorkspaceStore((s) => ({ tool: s.activeTool, view: s.viewMode }));

// Good - one hook per primitive
const tool = useWorkspaceStore((s) => s.activeTool);
const view = useWorkspaceStore((s) => s.viewMode);

// Bad - derives an array inline
const ids = useDesignStore((s) => s.state.rooms.map((r) => r.id));

// Good - select the raw input then memoise
const rooms = useDesignStore((s) => s.state.rooms);
const ids = useMemo(() => rooms.map((r) => r.id), [rooms]);
```

A regression test (`web/src/stores/__tests__/workspace-snapshot.test.ts`)
guards against this for the workspace store.

## 2. Dock layout & panel registry

- All dockable panels go through `panelRegistry` (see
  `components/workspace/dock/PanelRegistry.tsx`). Add new panels by editing
  `dock/panels.tsx` - never mount panels directly inside `DockManager`.
- Each panel is rendered inside a `<PanelHost panelId="…" />`. The host
  owns the chrome (header, collapse, popout, hide). Don't roll your own.
- Layout state (zone, collapsed, visible, sizes) lives in `workspaceStore`
  and is persisted both locally (zustand `persist`) **and** to the server
  via `useLayoutSync`. The local store is the source of truth in-session.

## 3. Canvas tools

- A "tool" is anything in the `Tool` union in `workspace.store.ts`.
- Each tool with custom canvas behaviour must export a `ToolHandler`
  (`components/floor-plan/tools/types.ts`) and be registered in
  `tools/index.ts`.
- The Konva stage runs in **world coordinates (mm)**. Tools always receive
  world points; they never need to undo a manual scale.
- Press **Esc** to clear any in-flight tool state - call `resetAllTools()`.

## 4. Domain types

- All persisted shapes live in `@lamna/types`. When adding a new domain
  entity, edit `packages/types/src/design.ts` first, then update the
  `designStore` mutators, then surface it in the inspector.
- Server validation uses the same Zod schemas - keep them additive (use
  `.optional()` for new fields) so old payloads keep parsing.

## 5. Server endpoints

- All authenticated endpoints live under `/api/v1`. Route registration is in
  `server/src/routes/v1/index.ts`.
- Always scope queries by `req.user.orgId`. There are no admin bypasses
  outside of `requireRole('admin')` routes.

## 6. ESLint

- Config: `web/eslint.config.js` (flat config, ESLint 9+).
- Scope: `src/**/*.{ts,tsx}` only (`npm run lint` / `npm run lint:fix`).
- Rules: TypeScript recommended + classic `react-hooks` (`rules-of-hooks` error,
  `exhaustive-deps` warn) + `react-refresh/only-export-components` warn.
- React Compiler lint rules (`set-state-in-effect`, `refs-during-render`, …) are
  intentionally off until the codebase is ready for that migration.
- `npm run lint` fails on warnings (`--max-warnings 0`). Use `npm run lint:fix` for auto-fixes.
- React Refresh is off for tool/registry/route boilerplate (see `REACT_REFRESH_OFF` in `eslint.config.js`).

## 7. Working with the editor shell

- `routes/design.tsx` is the only place that wires the shell together. Add
  new global overlays (modals, palettes, tours) here so they sit above the
  dock layer.
- Keyboard shortcuts go through `hooks/useKeyboardShortcuts.ts`. Document
  the binding in the `SHORTCUTS` array so it shows up in the help dialog.
