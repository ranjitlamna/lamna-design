# Lamna Design E2E Tests

Browser-based end-to-end tests using Playwright.

## Run tests

```bash
npm run test:e2e
```

Starts the dev server on port 4201 (or reuses if already running), then runs all tests in Chromium.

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
