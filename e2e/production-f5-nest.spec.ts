import { expect, test } from './support/base-test';
import {
  blockOnboardingTour,
  login,
  setupAuthMocks,
  setupDesignApiFallback,
} from './helpers/mock-api';

const WO_ID = 'wo-f5-nest';
const PINNED_PANEL = 'Side L pinned';

test.describe('F5 production nest tab', () => {
  test.setTimeout(60_000);

  test.beforeEach(async ({ page }) => {
    await blockOnboardingTour(page);
    await setupAuthMocks(page);
    await setupDesignApiFallback(page);

    const wo = {
      id: WO_ID,
      orgId: 'org',
      designId: 'd-f5',
      state: 'cutting',
      notes: null,
      pinnedDesignRevision: 3,
      artifacts: null,
      createdAt: new Date().toISOString(),
      updatedAt: new Date().toISOString(),
      design: { id: 'd-f5', name: 'Pinned kitchen', currentVersion: { revision: 3 } },
    };

    await page.route('**/api/v1/work-orders**', async (route) => {
      const url = route.request().url();
      if (url.includes('/coverage')) {
        await route.fulfill({
          status: 200,
          contentType: 'application/json',
          body: JSON.stringify({
            pinnedRevision: 3,
            liveRevision: 3,
            drift: false,
            rowCount: 1,
            coverage: {},
            flagged: [],
            enriched: [
              {
                panelId: 'p-side-l',
                panel: PINNED_PANEL,
                copies: 1,
                width: 560,
                length: 720,
                thick: 18,
                material: 'mdf-18',
                info: 'carcass',
              },
            ],
          }),
        });
        return;
      }
      if (url.includes(WO_ID) && !url.endsWith('/work-orders') && !url.includes('/work-orders?')) {
        await route.fulfill({
          status: 200,
          contentType: 'application/json',
          body: JSON.stringify(wo),
        });
        return;
      }
      await route.fulfill({
        status: 200,
        contentType: 'application/json',
        body: JSON.stringify({ items: [wo] }),
      });
    });
  });

  test('Nest tab shows read-only CutlistPanel from pinned coverage', async ({ page }) => {
    await login(page);
    await page.goto('/production');
    await expect(page.getByRole('heading', { name: 'Production', exact: true })).toBeVisible({
      timeout: 15_000,
    });
    await page.getByTestId(`pd-wo-${WO_ID}`).click();
    await expect(page.getByTestId('pd-tab-nest')).toBeVisible({ timeout: 10_000 });
    await page.getByTestId('pd-tab-nest').click();
    await expect(page.getByTestId('pd-nest-cutlist')).toBeVisible();
    await expect(page.getByTestId('cutlist-panel')).toBeVisible();
    await expect(page.getByTestId('cutlist-tab-nesting')).toHaveAttribute('aria-selected', 'true');
    await expect(page.getByTestId('cutlist-tab-cnc')).toHaveCount(0);
    await expect(page.getByRole('button', { name: /Run nesting/i })).toBeVisible();
    await page.getByTestId('cutlist-tab-lines').click();
    await expect(page.getByText(PINNED_PANEL)).toBeVisible();
    await expect(page.getByRole('button', { name: /^CSV$/ })).toHaveCount(0);
  });
});
