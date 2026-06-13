# Lamna Design E2E Tests

Browser-based end-to-end tests using Playwright.

## First-time setup (Windows)

Browsers install to **`.playwright-browsers/`** in the repo root (not `%LOCALAPPDATA%`).
This avoids Windows `EPERM` errors on `ms-playwright\.links` when global Playwright versions drift.

```bash
npm run playwright:install
```

## Run tests

```bash
npm run test:e2e
```

Walkthrough smokes only:

```bash
npm run test:e2e -- e2e/walkthrough-retest.spec.ts
```

Shared mocks live in `e2e/helpers/mock-api.ts` (auth via `/lamna-auth` proxy, design API fallback, walkthrough fixture).

## Run with UI

```bash
npm run test:e2e:ui
```

Opens the Playwright UI for debugging and watching tests.

## Test coverage

- **Login**: Default credentials (9999999999 / 000000), auth API mocked
- **Design workspace**: Toolbar, Save, Export, Logout
- **Catalog & Build Module**: Tab switching, Add Panel
- **Views**: Top, Front, Left, Right, Back, Bottom
- **Draw tools**: Door, Window, Column, Beam
- **Draw Walls**: Wall drawing mode

## Auth mocking

Tests mock the auth API (`/auth/login`, `/auth/logout`, etc.) so they run without a backend.

## Walkthrough retest smokes (`walkthrough-retest.spec.ts`)

Covers the 12 Jun designer walkthrough items that were marked “needs retest”:

- Elevation dimension overlay (not blank gray)
- Plan view modules inside Kitchen
- Nesting server path vs offline fallback when Plus returns 403
- SketchUp toolbar IA (Pattern Array, Jaali, Edit/Build/Outputs flyouts)
- Command palette discoverability
- **Full walkthrough without TopRibbon Edit/Build menus** (10/10 shell tools)
- **Placement bounds guard** — fixture modules must stay inside room polygons (`e2e/helpers/placement-bounds.ts`)

Uses a fixture design (`e2e/fixtures/walkthrough-design.ts`) with mocked `/api/v1/designs` responses.

### Manual checklist — 12 Jun walkthrough without TopRibbon menus

Complete every step using **SketchUp shell only** (toolbar, ViewModeSwitcher, tray, Ctrl+K). Do **not** open TopRibbon **Edit** or **Build** dropdowns.

| # | Step | Shell entry (not TopRibbon) |
|---|------|----------------------------|
| 1 | Plan view — Kitchen modules visible | ViewModeSwitcher → **Plan (1)** |
| 2 | Elevation — dimension overlay (not blank gray) | ViewModeSwitcher → **More** → **Elevation** → **front** |
| 3 | Pattern array dialog | Toolbar **Pattern array** icon (`sketchup-pattern-array`) |
| 4 | Boolean subtract | Toolbar **Edit** flyout → Boolean subtract |
| 5 | Construction methods panel | Toolbar **Build** flyout → Construction methods |
| 6 | Outputs hub panel | Toolbar **Outputs** flyout → Outputs hub |
| 7 | Sheets panel | Toolbar **Outputs** flyout → Sheets |
| 8 | Manufacturing + run nesting | Toolbar **Outputs** flyout → Manufacturing |
| 9 | Jaali wizard | Toolbar **Jaali** icon (`sketchup-jaali`) |
| 10 | Command palette search | **Ctrl+K** — find pattern array, subtract, sheets, manufacturing, jaali |

TopRibbon **Save**, sync, and Projects link are OK. Workflow tools must come from the SketchUp toolbar or command palette.

Automated guard: `e2e/helpers/walkthrough-shell.ts` — Playwright fails if `top-ribbon-edit` or `top-ribbon-build` is clicked during the full-walkthrough test.

```bash
npm run playwright:install   # first time only
npm run test:e2e
# or just the walkthrough smokes:
npm run test:e2e -- e2e/walkthrough-retest.spec.ts
```
