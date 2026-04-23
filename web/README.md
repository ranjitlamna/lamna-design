# Lamna Design — React + Vite client

This folder contains a React 19 + Vite 7 rewrite of the Angular SPA in `/src`. It is fully side-by-side with the original Angular app — both can coexist while migration is verified.

## Stack

- React 19 + TypeScript 5.9 + Vite 7
- React Router v7 (data router) — routing
- Zustand + immer + zundo — client state with 50-entry undo/redo
- TanStack Query v5 + axios — server state & HTTP
- React Hook Form — login form
- Tailwind CSS v4 — styling
- react-konva — 2D floor plan
- @react-three/fiber + @react-three/drei — 3D preview
- sonner — toasts

## Install & run

```bash
# from repo root
npm run web:install     # installs /web deps
npm run web             # starts Vite dev server on http://localhost:5173

# or
cd web
npm install
npm run dev
```

Production build:

```bash
cd web
npm run build           # outputs to web/dist
npm run preview         # serves the build locally
```

## Environment

Copy `.env.example` to `.env` and adjust if needed:

```
VITE_AUTH_API_URL=http://192.168.1.27:5000/api
VITE_DESIGN_API_URL=http://localhost:3000/api
VITE_CRM_API_URL=http://192.168.1.27:5000/api
```

The local Express backend (in `/server`) is reused without modification.

## Folder layout

```
src/
  main.tsx                 React entry, providers (QueryClient, Router, Toaster)
  App.tsx                  Router definition with lazy routes
  env.ts                   typed env access
  index.css                Tailwind v4 entry
  lib/api.ts               axios instances + JWT interceptor + refresh
  types/design.ts          DesignState / Module / Space etc. (1:1 with Angular)
  stores/
    auth.store.ts          user/token in localStorage/sessionStorage (same keys)
    design.store.ts        Zustand+immer+zundo store with 50-entry undo/redo
  services/
    parametric-engine.ts   module → cutlist rows
    cabinet-builder.ts     Three.js cabinet mesh (verbatim from Angular)
    cutlist.ts             panelsToCutlistRows, aggregateCutlist, CSV export
    mock-data.ts           offline catalog/materials + localStorage save/load
  hooks/
    useAuth.ts             login/logout mutations
    useDesigns.ts          designs CRUD via TanStack Query
    useProjects.ts         CRM projects list
    useCatalog.ts          stock modules + materials with mock fallback
    useCustomModules.ts    custom modules with localStorage fallback
    useKeyboardShortcuts.ts Ctrl+Z/Y, Ctrl+C/V, Delete
  routes/
    RequireAuth.tsx        guard with token refresh
    login.tsx              React Hook Form + identical default credentials
    projects.tsx           projects list
    design.tsx             workspace orchestrator
  components/
    workspace/             TopRibbon, PropertiesPanel, CreateRoomModal
    floor-plan/            FloorPlan (react-konva) + camera hook
    preview-3d/            Preview3D (react-three-fiber)
    catalog/               CatalogPanel, CatalogList (drag source), PanelBuilder
    cutlist/               CutlistView (collapsible bottom panel + CSV export)
```

## Compatibility with the Angular app

- localStorage / sessionStorage keys are identical: `lamna_design_user`, `lamna_design_token`, `lamna-design-state`, `lamna_custom_modules`. A user with a logged-in Angular session lands authenticated in the React app.
- `DesignState` JSON shape on the wire is unchanged: `{ designName, rooms[] }`. The legacy single `space` field is also written for backwards compatibility with the existing Express schema.

## Tests

The Playwright config in the repo root (`playwright.config.ts`) is wired to spawn the Vite dev server on port 5173. Run from the repo root:

```bash
npm run test:e2e
```

## Out of scope

- No changes to `/server` or `/server/prisma`.
- The original Angular app under `/src` is untouched and still runs via `npm start`.
