import { expect, test } from './support/base-test';
import {
  blockOnboardingTour,
  login,
  openWalkthroughDesign,
  setupAuthMocks,
  setupDesignApiFallback,
  setupWalkthroughDesignMocks,
} from './helpers/mock-api';

test.describe('B1 parametric pull + C2 AI default render', () => {
  test.setTimeout(120_000);

  test.beforeEach(async ({ page }) => {
    await blockOnboardingTour(page);
    await setupAuthMocks(page);
    await setupDesignApiFallback(page);
    await setupWalkthroughDesignMocks(page);
    await page.route('**/api/v1/render/credits**', async (route) => {
      await route.fulfill({
        status: 200,
        contentType: 'application/json',
        body: JSON.stringify({
          balance: 50,
          pricing: {
            still: { eevee: 1, 'cycles-cpu': 2, 'cycles-gpu': 2 },
            pano: {
              '4k': { eevee: 4, 'cycles-cpu': 8, 'cycles-gpu': 8 },
              '6k': { eevee: 6, 'cycles-cpu': 12, 'cycles-gpu': 12 },
              '8k': { eevee: 8, 'cycles-cpu': 16, 'cycles-gpu': 16 },
            },
            aiViewport: 2,
            stillHd: 0,
            stillFhd: 1,
          },
        }),
      });
    });
    await page.route('**/api/v1/render/worker-health**', async (route) => {
      await route.fulfill({
        status: 200,
        contentType: 'application/json',
        body: JSON.stringify({
          mode: 'cpu-preview',
          blenderConfigured: false,
          blenderPath: null,
          redisConfigured: false,
          workerListening: false,
          photorealReady: false,
          message: 'CPU preview',
          setupSteps: [],
          docsPath: 'docs/render-worker.md',
        }),
      });
    });
    await page.route('**/api/v1/render/ai-viewport**', async (route) => {
      await route.fulfill({
        status: 200,
        contentType: 'application/json',
        body: JSON.stringify({
          id: 'job-ai-e2e',
          designId: 'e2e-walkthrough-design',
          kind: 'ai_viewport',
          status: 'queued',
          creditCost: 2,
          createdAt: new Date().toISOString(),
        }),
      });
    });
    await page.route('**/api/v1/render?**', async (route) => {
      if (route.request().method() === 'GET') {
        await route.fulfill({
          status: 200,
          contentType: 'application/json',
          body: JSON.stringify({ items: [] }),
        });
        return;
      }
      await route.continue();
    });
  });

  test('default presentation CTA is AI; massing 3D stays on parametric cabinet', async ({ page }) => {
    await login(page);
    await openWalkthroughDesign(page);

    await page.getByRole('button', { name: 'Push/Pull (P)' }).first().click();
    const planCab = page.getByText('base 600×580').first();
    if (await planCab.isVisible({ timeout: 5_000 }).catch(() => false)) {
      await planCab.click();
    } else {
      await page.getByText('Outliner', { exact: true }).click();
      await page.getByTestId('outliner-module-mod-1').click();
    }
    await expect(page.getByLabel('Width')).toHaveValue('600', { timeout: 10_000 });
    await page.getByTitle('Push right face outward').click();
    await expect(page.getByLabel('Width')).toHaveValue('610');

    await page.getByRole('button', { name: '3D (2)' }).click();
    await expect(page.locator('canvas').first()).toBeVisible({ timeout: 15_000 });

    await page.keyboard.press('Control+k');
    await page.getByPlaceholder('Type a command, tool, or jump…').fill('Render panel');
    await page.getByText('Toggle Render panel', { exact: true }).click();
    const cta = page.getByTestId('render-client-presentation-cta');
    await expect(cta).toBeVisible({ timeout: 15_000 });
    await expect(cta).toContainText(/Preview|Interior still/i);
    await expect(page.getByTestId('render-ai-viewport-btn')).toBeVisible();

    await page.getByTestId('render-ai-viewport-btn').click();
    await expect(page.getByText(/Preview queued|Preview ready|Preview started/i).first()).toBeVisible({
      timeout: 25_000,
    });
  });

  test('sketch-3d toolbar names shutter groove path', async ({ page }) => {
    await login(page);
    await openWalkthroughDesign(page);
    await page.getByRole('button', { name: '3D (2)' }).click();
    await expect(page.locator('canvas').first()).toBeVisible({ timeout: 15_000 });
    await page.getByRole('button', { name: 'More tools' }).click();
    await page.getByTestId('sketchup-freeform-sketch-3d').click();
    await expect(page.getByTestId('sketch-3d-toolbar-hint')).toContainText(/shutter\/door/i);
    await expect(page.getByTestId('sketch-3d-toolbar-hint')).toContainText(/split/i);
    await expect(page.getByTestId('sketch-3d-toolbar-hint')).toContainText(/groove/i);
  });
});
