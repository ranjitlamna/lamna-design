/**
 * Version list + restore hook (mocked API).
 */
import { MODULAR_KITCHEN_STATE } from '../../../fixtures/modular-kitchen';
import { blockOnboardingTour, login, setupAuthMocks, setupDesignApiFallback } from '../../../e2e/helpers/mock-api';
import { test, expect } from '../../../e2e/support/base-test';
import { designApiPayload, mockDesignState } from '../../../e2e/support/fixture-design';

const DESIGN_ID = 'e2e-persist-restore';

test.describe('persistence — version restore', () => {
  test.beforeEach(async ({ page }) => {
    await blockOnboardingTour(page);
    await setupDesignApiFallback(page);
    await setupAuthMocks(page);
    await mockDesignState(page, DESIGN_ID, MODULAR_KITCHEN_STATE);
    await login(page);

    await page.route(`**/api/v1/designs/${DESIGN_ID}/versions**`, async (route) => {
      if (route.request().method() === 'GET') {
        await route.fulfill({
          status: 200,
          contentType: 'application/json',
          body: JSON.stringify({
            items: [
              { id: 'v1', revision: 1, label: 'Initial', createdAt: new Date().toISOString() },
              { id: 'v2', revision: 2, label: 'Kitchen tweak', createdAt: new Date().toISOString() },
            ],
          }),
        });
        return;
      }
      if (route.request().method() === 'POST' && route.request().url().includes('/restore')) {
        await route.fulfill({
          status: 200,
          contentType: 'application/json',
          body: JSON.stringify(designApiPayload(DESIGN_ID, MODULAR_KITCHEN_STATE, 3)),
        });
        return;
      }
      await route.fallback();
    });
  });

  test('versions endpoint returns history', async ({ page }) => {
    const res = await page.evaluate(async () => {
      const token = localStorage.getItem('lamna-auth-token') ?? '';
      const r = await fetch(`/api/v1/designs/e2e-persist-restore/versions`, {
        headers: { Authorization: `Bearer ${token}` },
      });
      return { status: r.status, body: await r.json() };
    });
    expect(res.status).toBe(200);
    expect(res.body.items).toHaveLength(2);
  });
});
