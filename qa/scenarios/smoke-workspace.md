# Scenario: Design workspace smoke

1. Log in (mocked or live).
2. Open a fixture design.
3. Confirm plan canvas and 3D canvas render.
4. Switch elevation once.
5. Save or wait for autosave.
6. Reload; design summary hash unchanged.

Automated: `e2e/walkthrough-retest.spec.ts`, `tests/e2e/qa-infrastructure.spec.ts`.
