import { expect, test } from './support/base-test';
import { WALKTHROUGH_DESIGN_ID, walkthroughDesignPayload } from './fixtures/walkthrough-design';
import {
  blockOnboardingTour,
  login,
  openWalkthroughDesign,
  setupAuthMocks,
  setupDesignApiFallback,
  setupWalkthroughDesignMocks,
} from './helpers/mock-api';

test.describe('Infurnia P2 Design surfaces (D6/K2/K3/K5)', () => {
  test.setTimeout(90_000);

  test.beforeEach(async ({ page }) => {
    await blockOnboardingTour(page);
    await setupAuthMocks(page);
    await setupDesignApiFallback(page);
    await setupWalkthroughDesignMocks(page);
  });

  test('D6 false-ceiling toggle in room inspector', async ({ page }) => {
    await login(page);
    await openWalkthroughDesign(page);
    await page.getByRole('button', { name: /Plan \(1\)/i }).click();
    const toggle = page.getByTestId('false-ceiling-enabled');
    await expect(toggle).toBeVisible({ timeout: 10_000 });
    await toggle.click();
    await expect(page.getByTestId('false-ceiling-edit')).toBeVisible({ timeout: 5_000 });
    await page.getByTestId('false-ceiling-edit').click();
    const cove = page.getByTestId('false-ceiling-cove');
    await expect(cove).toBeVisible({ timeout: 5_000 });
    await cove.click();
    await expect(cove).toHaveAttribute('aria-checked', 'true');
  });

  test('K2 shutter system SKU + K3 wardrobe kind from Outliner', async ({ page }) => {
    const payload = walkthroughDesignPayload();
    payload.state = structuredClone(payload.state);
    payload.state.rooms[0]!.modules[0]!.catalogItemId = 'wh-sliding';
    await page.route(`**/api/v1/designs/${WALKTHROUGH_DESIGN_ID}**`, async (route) => {
      if (route.request().method() === 'GET' && !route.request().url().includes('/lock')) {
        await route.fulfill({
          status: 200,
          contentType: 'application/json',
          body: JSON.stringify(payload),
        });
        return;
      }
      await route.fallback();
    });
    await page.route('**/uploads/plan.png', (route) =>
      route.fulfill({
        status: 200,
        contentType: 'image/png',
        body: Buffer.from(
          'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mNkYAAAAAYAAjCB0C8AAAAASUVORK5CYII=',
          'base64'
        ),
      })
    );
    await login(page);
    await openWalkthroughDesign(page);
    await page.getByTestId('sketchup-tray-outliner').click();
    await page.getByTestId('outliner-module-mod-1').click();
    const sku = page.getByTestId('shutter-system-sku');
    await expect(sku).toBeVisible({ timeout: 10_000 });
    await sku.selectOption('SYS-SLIDING');
    await expect(sku).toHaveValue('SYS-SLIDING');

    await page.getByTestId('add-wardrobe-insert').click();
    const kind = page.getByTestId('wardrobe-kind');
    await expect(kind).toBeVisible();
    await kind.selectOption('shelf');
    await expect(kind).toHaveValue('shelf');
  });

  test('K5 materials albedo upload control', async ({ page }) => {
    await page.route('**/api/v1/materials**', async (route) => {
      const method = route.request().method();
      if (method === 'POST') {
        await route.fulfill({
          status: 200,
          contentType: 'application/json',
          body: JSON.stringify({
            id: 'mat-local-1',
            name: 'White Laminate',
            pbr: { albedo: '/uploads/materials/org/mat-local-1-albedo.jpg' },
          }),
        });
        return;
      }
      await route.fulfill({
        status: 200,
        contentType: 'application/json',
        body: JSON.stringify({
          items: [{ id: 'mat-local-1', name: 'White Laminate' }],
        }),
      });
    });
    await login(page);
    await openWalkthroughDesign(page);
    await page.getByTestId('sketchup-tray-materials').click();
    await expect(page.getByTestId('material-swatch-mat-local-1')).toBeVisible({ timeout: 10_000 });
    await page.getByTestId('material-swatch-mat-local-1').click();
    await expect(page.getByTestId('material-albedo-upload')).toBeVisible({ timeout: 10_000 });
  });
});
