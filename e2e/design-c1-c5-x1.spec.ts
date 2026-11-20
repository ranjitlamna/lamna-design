import { expect, test } from './support/base-test';
import {
  blockOnboardingTour,
  login,
  openWalkthroughDesign,
  setupAuthMocks,
  setupDesignApiFallback,
  setupWalkthroughDesignMocks,
} from './helpers/mock-api';
import { openSketchUpMenu } from './helpers/walkthrough-shell';
import { WALKTHROUGH_DESIGN_ID, walkthroughDesignPayload } from './fixtures/walkthrough-design';

const PIXEL_PNG = Buffer.from(
  'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mNkYAAAAAYAAjCB0C8AAAAASUVORK5CYII=',
  'base64'
);

test.describe('C1 C5 X1 Design leftovers', () => {
  test.setTimeout(90_000);

  test.beforeEach(async ({ page }) => {
    await blockOnboardingTour(page);
    for (const pattern of ['https://example.com/logo.png', '**/uploads/plan.png']) {
      await page.route(pattern, (route) => {
        const origin = route.request().headers().origin ?? '*';
        return route.fulfill({
          status: 200,
          contentType: 'image/png',
          headers: {
            'Access-Control-Allow-Origin': origin,
            'Access-Control-Allow-Credentials': 'true',
          },
          body: PIXEL_PNG,
        });
      });
    }
    await setupAuthMocks(page);
    await setupDesignApiFallback(page);
    await setupWalkthroughDesignMocks(page);
    await page.route('**/api/v1/branding**', async (route) => {
      await route.fulfill({
        status: 200,
        contentType: 'application/json',
        body: JSON.stringify({
          branding: { displayName: 'QA Studio', tagline: 'E2E footer', logoUrl: 'https://example.com/logo.png' },
        }),
      });
    });
    await page.route('**/api/v1/admin/api-keys**', async (route) => {
      const method = route.request().method();
      if (method === 'POST' && !route.request().url().includes('/revoke')) {
        await route.fulfill({
          status: 201,
          contentType: 'application/json',
          body: JSON.stringify({
            id: 'ak1',
            name: 'Integrator',
            prefix: 'lmk_abcd',
            scopes: ['*'],
            lastUsedAt: null,
            revokedAt: null,
            createdAt: new Date().toISOString(),
            createdById: 'u1',
            key: 'lmk_e2e_secret_once',
          }),
        });
        return;
      }
      await route.fulfill({
        status: 200,
        contentType: 'application/json',
        body: JSON.stringify({ items: [] }),
      });
    });
  });

  test('C5 sales funnel strip appears in sales mode', async ({ page }) => {
    await login(page);
    await openWalkthroughDesign(page);
    await page.getByTestId('sales-mode-toggle').click();
    await expect(page.getByTestId('sales-funnel')).toBeVisible({ timeout: 10_000 });
    await expect(page.getByTestId('sales-funnel-import-pdf')).toBeVisible();
  });

  test('C1 sign-off pack stamps issue id and apply-org-template exists', async ({ page }) => {
    await login(page);
    await openWalkthroughDesign(page);
    await openSketchUpMenu(page, 'outputs');
    await page.getByRole('button', { name: /Outputs hub/i }).click();
    await expect(page.getByTestId('publish-sign-off-pack')).toBeVisible({ timeout: 15_000 });
    await page.getByTestId('publish-sign-off-pack').click();
    await expect(page.getByTestId('sign-off-issue-id')).toBeVisible({ timeout: 15_000 });
    await expect(page.getByTestId('apply-org-sign-off-template')).toBeVisible();
  });

  test('X1 admin API keys page', async ({ page }) => {
    await login(page);
    await page.goto('/admin/api-keys');
    await expect(page.getByTestId('admin-api-keys')).toBeVisible({ timeout: 15_000 });
    await page.getByTestId('admin-api-key-create').click();
    await expect(page.getByTestId('admin-api-key-secret')).toContainText('lmk_e2e_secret_once');
  });

  test('E5 unissued pack re-samples after cabinet move', async ({ page }) => {
    await login(page);
    await openWalkthroughDesign(page);
    await openSketchUpMenu(page, 'outputs');
    await page.getByRole('button', { name: /Outputs hub/i }).click();
    await page.getByTestId('hub-open-sheets').click();
    await page.getByTestId('generate-sheet-set').click();
    await page.getByTestId('load-sheet-set-into-project').click();
    await page.getByTestId('sketchup-tray-outliner').click();
    await page.getByTestId('outliner-module-mod-1').click();
    const width = page.getByLabel('Width');
    await expect(width).toBeVisible({ timeout: 10_000 });
    await width.fill('850');
    await width.blur();
    await openSketchUpMenu(page, 'outputs');
    await page.getByRole('button', { name: /Outputs hub/i }).click();
    await page.getByTestId('hub-open-sheets').click();
    await expect(page.getByTestId('sheets-updated-from-model')).toBeVisible({ timeout: 10_000 });
  });

  test('E10 sales first-estimate after PDF background', async ({ page }) => {
    const payload = walkthroughDesignPayload();
    const kitchen = payload.state.rooms[0]!;
    kitchen.background = {
      id: 'bg-e10',
      src: '/uploads/plan.png',
      x: 0,
      y: 0,
      widthMm: 4000,
      heightMm: 3000,
      opacity: 0.5,
      locked: false,
    };
    await page.route(`**/api/v1/designs/${WALKTHROUGH_DESIGN_ID}**`, async (route) => {
      if (route.request().url().includes('/lock')) {
        await route.fallback();
        return;
      }
      if (route.request().url().includes('/quote/save') && route.request().method() === 'POST') {
        await route.fulfill({
          status: 201,
          contentType: 'application/json',
          body: JSON.stringify({
            id: 'qrev-1',
            revision: 1,
            label: 'First estimate',
            createdAt: new Date().toISOString(),
            total: 184500,
            currency: 'INR',
          }),
        });
        return;
      }
      if (route.request().method() === 'GET' && !route.request().url().includes('/quote')) {
        await route.fulfill({
          status: 200,
          contentType: 'application/json',
          body: JSON.stringify(payload),
        });
        return;
      }
      await route.fallback();
    });
    await login(page);
    await openWalkthroughDesign(page);
    await page.getByTestId('sales-mode-toggle').click();
    await expect(page.getByTestId('sales-funnel-first-estimate')).toBeVisible({ timeout: 10_000 });
    await page.getByTestId('sales-funnel-first-estimate').click();
    await expect(page.getByTestId('sales-funnel-estimate-total')).toBeVisible({ timeout: 15_000 });
    await expect(page.getByTestId('sales-funnel-quote-pdf')).toBeVisible();
  });
});
