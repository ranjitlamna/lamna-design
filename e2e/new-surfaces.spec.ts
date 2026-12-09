/**
 * Post-2026-04-20 surfaces: station MES, elevation facing, CNC formats,
 * day/night HUD, admin render-credits + LP sync.
 */
import { test, expect } from './support/base-test';
import {
  blockOnboardingTour,
  login,
  openWalkthroughDesign,
  setupAuthMocks,
  setupDesignApiFallback,
  setupWalkthroughDesignMocks,
} from './helpers/mock-api';
import { switchToElevation } from './helpers/walkthrough-shell';
import { openPanelViaPalette } from './support/design-session';

test.describe('post-04-20 surfaces', () => {
  test.beforeEach(async ({ page }) => {
    await page.setViewportSize({ width: 1440, height: 900 });
    await blockOnboardingTour(page);
    await setupDesignApiFallback(page);
    await setupWalkthroughDesignMocks(page);
    await setupAuthMocks(page);
  });

  test('station landing prompts for QR scan or manual entry', async ({ page }) => {
    await login(page);
    await page.goto('/station');
    await expect(page.getByText(/Shop-floor station/i)).toBeVisible({ timeout: 10_000 });
    await expect(page.getByPlaceholder(/work order/i)).toBeVisible();
    await expect(page.getByRole('button', { name: /^Open$/i })).toBeVisible();
  });

  test('station detail fetches and renders the work order id', async ({ page }) => {
    await page.route('**/api/v1/work-orders/wo-123**', async (route) => {
      if (route.request().url().includes('/coverage')) {
        await route.fulfill({
          status: 200,
          contentType: 'application/json',
          body: JSON.stringify({ enriched: [], pack: null, timeline: [], diff: null }),
        });
        return;
      }
      await route.fulfill({
        status: 200,
        contentType: 'application/json',
        body: JSON.stringify({
          id: 'wo-123',
          orgId: 'org-1',
          designId: 'd-1',
          state: 'cutting',
          createdAt: new Date().toISOString(),
          updatedAt: new Date().toISOString(),
          artifacts: '[]',
          design: { id: 'd-1', name: 'Demo Kitchen' },
        }),
      });
    });
    await login(page);
    await page.goto('/station/wo-123');
    await expect(page.getByText('wo-123').first()).toBeVisible({ timeout: 10_000 });
    await expect(page.getByText(/Demo Kitchen/i)).toBeVisible();
  });

  test('elevation view exposes Front/Back/Left/Right facing picker', async ({ page }) => {
    await login(page);
    await openWalkthroughDesign(page);
    await switchToElevation(page);
    for (const facing of ['front', 'back', 'left', 'right']) {
      await expect(page.getByRole('button', { name: new RegExp(`^${facing}$`, 'i') })).toBeVisible({
        timeout: 5_000,
      });
    }
  });

  test('cutlist opens and exposes CNC + vendor formats', async ({ page }) => {
    await page.route('**/api/v1/cnc/formats**', (route) =>
      route.fulfill({
        status: 200,
        contentType: 'application/json',
        body: JSON.stringify({ enabled: ['biesse', 'homag', 'scm', 'felder', 'gcode'] }),
      })
    );
    await login(page);
    await openWalkthroughDesign(page);
    await openPanelViaPalette(page, 'Cutlist panel');
    // Cutlist opens as a wide dialog (not the right-rail tray).
    await expect(page.getByText(/Manufacturing cutlist/i).first()).toBeVisible({ timeout: 15_000 });
    const cncTab = page.getByRole('button', { name: /^CNC$/i }).or(page.getByText(/^CNC$/)).first();
    await cncTab.click({ force: true });
    await expect
      .poll(async () => {
        const options = await page.locator('select option').allInnerTexts();
        return options.some((o) => /biesse/i.test(o)) && options.some((o) => /homag/i.test(o));
      }, { timeout: 15_000 })
      .toBe(true);
  });

  test('preview time is available only in Lighting', async ({ page }) => {
    await login(page);
    await openWalkthroughDesign(page);
    await page.getByRole('button', { name: '3D (2)', exact: true }).click();
    const slider = page.locator('input[type="range"][title="Time of day"]');
    await expect(slider).toBeHidden();
    await page.getByTestId('lighting-tray-tab').click();
    await page.getByText('3D preview & walkthrough', { exact: true }).click();
    await expect(slider).toBeVisible({ timeout: 10_000 });
    await slider.fill('20');
    await expect(page.getByText(/20:00|20:15/)).toBeVisible();
  });

  test('admin dashboard shows render-credits topup + LP sync inspector', async ({ page }) => {
    await page.route('**/api/v1/admin/overview**', (route) =>
      route.fulfill({
        status: 200,
        contentType: 'application/json',
        body: JSON.stringify({
          orgId: 'org-1',
          counts: { users: 1, projects: 1, designs: 1, customModules: 0, renderJobs: 0, workOrders: 0 },
          renderCredits: 25,
          panelsProcessed: 0,
          renderJobsByStatus: {},
          workOrdersByStatus: {},
        }),
      })
    );
    await page.route('**/api/v1/admin/users**', (route) =>
      route.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify({ items: [] }) })
    );
    await page.route('**/api/v1/admin/audit**', (route) =>
      route.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify({ items: [] }) })
    );
    await page.route('**/api/v1/admin/lamnaplus-sync**', (route) =>
      route.fulfill({
        status: 200,
        contentType: 'application/json',
        body: JSON.stringify({
          counts: { project: { done: 5 }, space: { failed: 1, done: 3 } },
          recentFailed: [
            {
              id: 'ob-1',
              kind: 'space',
              status: 'failed',
              attempts: 3,
              lastError: 'mock failure',
              createdAt: new Date().toISOString(),
              nextAttemptAt: new Date().toISOString(),
            },
          ],
        }),
      })
    );
    await login(page);
    await page.goto('/admin');
    await expect(page.getByText(/Render credits/i).first()).toBeVisible({ timeout: 10_000 });
    await expect(page.getByRole('button', { name: /Grant \d+ credits/i })).toBeVisible();
    await expect(page.getByText(/LamnaPlus sync inspector/i)).toBeVisible();
    await page.getByText(/Last \d+ failures/i).click();
    await expect(page.getByText('mock failure')).toBeVisible();
  });
});
