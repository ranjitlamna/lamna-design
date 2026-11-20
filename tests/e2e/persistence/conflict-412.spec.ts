/**
 * Optimistic concurrency: stale If-Match returns 412 (mocked).
 */
import { MODULAR_KITCHEN_STATE } from '../../../fixtures/modular-kitchen';
import {
  blockOnboardingTour,
  E2E_MOCK_TOKEN,
  login,
  setupAuthMocks,
  setupDesignApiFallback,
} from '../../../e2e/helpers/mock-api';
import { test, expect } from '../../../e2e/support/base-test';
import { mockPersistedDesign } from '../../../e2e/support/persistence-mocks';
import { waitForQaInspector } from '../../../e2e/support/inspector';

const DESIGN_ID = 'e2e-persist-412';

test.describe('persistence — revision conflict', () => {
  test.beforeEach(async ({ page }) => {
    await blockOnboardingTour(page);
    await setupDesignApiFallback(page);
    await setupAuthMocks(page);
    await mockPersistedDesign(page, DESIGN_ID, MODULAR_KITCHEN_STATE);
    await login(page);
  });

  test('stale save attempt surfaces conflict (412)', async ({ page }) => {
    await page.goto(`/design/${DESIGN_ID}`);
    await waitForQaInspector(page, 60_000);

    const status = await page.evaluate(async (token) => {
      const r = await fetch(`/api/v1/designs/e2e-persist-412`, {
        method: 'PUT',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${token}`,
          'If-Match': 'W/"999"',
        },
        body: JSON.stringify({ state: { designName: 'x', rooms: [] } }),
      });
      return r.status;
    }, E2E_MOCK_TOKEN);
    expect(status).toBe(412);
  });
});
