/**
 * E2E coverage for the post-2026-04-20 surfaces:
 *
 *   1. /station/:id?               - shop-floor MES landing + detail
 *   2. Elevation view              - ortho R3F facing picker
 *   3. CNC vendor export dropdown  - registered postprocessors visible
 *   4. Live-sync status pill       - five visual states wired in TopRibbon
 *   5. Day/night HUD               - slider + lights toggle in 3D pane
 *
 * These tests stub LamnaPlus + design-server REST endpoints with the mocked
 * auth helper from `app.spec.ts` style so they run without a backend.
 */
import { test, expect, type Page } from '@playwright/test';

const mockUser = {
  id: 1,
  email: 'qa@lamna.com',
  phone: '9000000001',
  firstName: 'QA',
  lastName: 'Bot',
  roles: ['user', 'admin'],
  permissions: [],
};
const mockToken =
  'eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9.' +
  btoa(JSON.stringify({ exp: Math.floor(Date.now() / 1000) + 3600 }));

async function setupCommonMocks(page: Page) {
  await page.route('**/auth/login', (route) =>
    route.fulfill({
      status: 200,
      contentType: 'application/json',
      body: JSON.stringify({ token: mockToken, user: mockUser }),
    })
  );
  await page.route('**/auth/profile', (route) =>
    route.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify({ user: mockUser }) })
  );
  await page.route('**/auth/refresh', (route) =>
    route.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify({ token: mockToken }) })
  );
  await page.route('**/projects', (route) =>
    route.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify({ data: [] }) })
  );
  await page.route('**/stock-modules/**', (route) =>
    route.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify({ success: true, data: [] }) })
  );
  await page.route('**/laminate-master', (route) =>
    route.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify([]) })
  );
}

async function login(page: Page) {
  await page.goto('/login');
  await page.locator('input[name="identifier"]').fill('9000000001');
  await page.locator('input[name="password"]').fill('000000');
  await page.getByRole('button', { name: /Sign in/i }).click();
  await page.waitForURL(/.*projects/, { timeout: 15_000 });
}

async function openDesign(page: Page) {
  await page.getByRole('button', { name: 'New Design', exact: true }).click();
  await page.waitForURL(/.*design/, { timeout: 15_000 });
}

test.describe('post-04-20 surfaces', () => {
  test.beforeEach(async ({ page }) => {
    await setupCommonMocks(page);
  });

  test('station landing prompts for QR scan or manual entry', async ({ page }) => {
    await login(page);
    await page.goto('/station');
    await expect(page.getByText(/scan|work order/i).first()).toBeVisible({ timeout: 10_000 });
    // manual entry input must be reachable as a fallback when BarcodeDetector
    // is unavailable in headless Chromium.
    const manualInput = page.locator('input[placeholder*="work order"], input[name*="workOrder"]');
    await expect(manualInput.first()).toBeVisible();
  });

  test('station detail fetches and renders the work order id', async ({ page }) => {
    await page.route('**/v1/work-orders/wo-123', (route) =>
      route.fulfill({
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
      })
    );
    await login(page);
    await page.goto('/station/wo-123');
    await expect(page.getByText('wo-123')).toBeVisible({ timeout: 10_000 });
    await expect(page.getByText(/Demo Kitchen/i)).toBeVisible();
  });

  test('elevation view exposes Front/Back/Left/Right facing picker', async ({ page }) => {
    await login(page);
    await openDesign(page);
    // switch view mode to elevation; allow either a labelled button or shortcut
    const elevBtn = page.getByLabel(/elevation view/i);
    if (await elevBtn.count()) {
      await elevBtn.first().click();
    } else {
      await page.keyboard.press('5'); // default ViewModeSwitcher elevation hotkey
    }
    for (const facing of ['front', 'back', 'left', 'right']) {
      await expect(page.getByRole('button', { name: new RegExp(`^${facing}$`, 'i') })).toBeVisible({
        timeout: 5_000,
      });
    }
  });

  test('cutlist panel exposes the multi-vendor CNC export dropdown', async ({ page }) => {
    await login(page);
    await openDesign(page);
    // The dropdown lives in the cutlist panel; opening it should list every
    // registered postprocessor (Biesse / Homag / SCM / Felder / G-code).
    const select = page.locator('select[title*="CNC bundle"]');
    await expect(select).toBeVisible({ timeout: 10_000 });
    const options = await select.locator('option').allInnerTexts();
    for (const expected of ['Biesse', 'Homag', 'SCM', 'Felder', 'G-code']) {
      expect(options.some((o) => o.toLowerCase().includes(expected.toLowerCase()))).toBe(true);
    }
  });

  test('day/night HUD slider is mounted in the 3D pane', async ({ page }) => {
    await login(page);
    await openDesign(page);
    const threeBtn = page.getByLabel(/3d view/i);
    if (await threeBtn.count()) await threeBtn.first().click();
    else await page.keyboard.press('2');
    const slider = page.locator('input[type="range"][title="Time of day"]');
    await expect(slider).toBeVisible({ timeout: 10_000 });
    await slider.fill('20');
    await expect(page.locator('text=/20:00|20:15/')).toBeVisible();
  });

  test('admin dashboard shows render-credits topup + LP sync inspector', async ({ page }) => {
    await page.route('**/v1/admin/overview', (route) =>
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
    await page.route('**/v1/admin/users', (route) =>
      route.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify({ items: [] }) })
    );
    await page.route('**/v1/admin/audit*', (route) =>
      route.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify({ items: [] }) })
    );
    await page.route('**/v1/admin/lamnaplus-sync', (route) =>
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
    await expect(page.getByText(/Render credits/i).first()).toBeVisible();
    await expect(page.getByRole('button', { name: /Grant \d+ credits/i })).toBeVisible();
    await expect(page.getByText(/LamnaPlus sync inspector/i)).toBeVisible();
    await expect(page.getByText('mock failure')).toBeVisible();
  });
});
