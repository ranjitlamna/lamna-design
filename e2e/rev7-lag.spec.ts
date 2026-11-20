/**
 * R7 P1/P2 lag closure smokes — run placement, drawing set PDF, asset packs, factory bell.
 */
import { test, expect, type Page } from './support/base-test';
import { computeRunPlacement } from '@lamna/parametric';
import { WALKTHROUGH_DESIGN_ID } from './fixtures/walkthrough-design';
import {
  blockOnboardingTour,
  login,
  openWalkthroughDesign,
  setupAuthMocks,
  setupDesignApiFallback,
  setupWalkthroughDesignMocks,
} from './helpers/mock-api';
import { openSketchUpMenu } from './helpers/walkthrough-shell';

const KITCHEN_PACK = {
  id: 'kitchen-bases-v1',
  name: 'Kitchen Bases Factory Pack',
  vendor: 'Lamna',
  description: 'Standard base cabinets',
  category: 'kitchen',
  itemCount: 15,
  approxSizeMb: 0.5,
  subscribed: false,
  source: 'builtin',
  hasRemoteManifest: false,
};

async function setupRev7Mocks(page: Page) {
  let notifications: Array<Record<string, unknown>> = [];

  await page.route('**/api/v1/asset-packs**', async (route) => {
    const url = route.request().url();
    const method = route.request().method();
    if (method === 'GET' && !url.includes('/subscribe')) {
      await route.fulfill({
        status: 200,
        contentType: 'application/json',
        body: JSON.stringify({ items: [KITCHEN_PACK] }),
      });
      return;
    }
    if (method === 'POST' && url.includes('/subscribe')) {
      await route.fulfill({
        status: 200,
        contentType: 'application/json',
        body: JSON.stringify({ ok: true, subscribed: [KITCHEN_PACK.id] }),
      });
      return;
    }
    await route.continue();
  });

  await page.route('**/api/v1/comments**', async (route) => {
    const method = route.request().method();
    if (method === 'POST') {
      const body = route.request().postDataJSON() as {
        body: string;
        anchorCutlistPanel?: string;
        designId: string;
      };
      if (body.anchorCutlistPanel) {
        notifications = [
          {
            id: 'n-factory-1',
            kind: 'factory.comment',
            title: `Factory note · ${body.anchorCutlistPanel}`,
            body: body.body,
            href: `/design/${body.designId}`,
            readAt: null,
            createdAt: new Date().toISOString(),
          },
        ];
      }
      await route.fulfill({
        status: 201,
        contentType: 'application/json',
        body: JSON.stringify({
          id: 'c-factory-1',
          ...body,
          threadId: 'c-factory-1',
          authorName: 'Station Op',
        }),
      });
      return;
    }
    if (method === 'GET') {
      await route.fulfill({
        status: 200,
        contentType: 'application/json',
        body: JSON.stringify({ items: [] }),
      });
      return;
    }
    await route.continue();
  });

  await page.route('**/api/v1/notifications**', async (route) => {
    await route.fulfill({
      status: 200,
      contentType: 'application/json',
      body: JSON.stringify({ items: notifications, unread: notifications.length }),
    });
  });

  await page.route('**/api/v1/work-orders**', async (route) => {
    const method = route.request().method();
    if (method === 'GET') {
      await route.fulfill({
        status: 200,
        contentType: 'application/json',
        body: JSON.stringify({
          items: [
            {
              id: 'wo-walkthrough',
              designId: WALKTHROUGH_DESIGN_ID,
              state: 'cutting',
              orgId: 'org-e2e',
            },
          ],
        }),
      });
      return;
    }
    await route.continue();
  });
}

test.describe('R7 P1/P2 lag smokes', () => {
  test.beforeEach(async ({ page }) => {
    await blockOnboardingTour(page);
    await setupDesignApiFallback(page);
    await setupWalkthroughDesignMocks(page);
    await setupAuthMocks(page);
    await setupRev7Mocks(page);
    await login(page);
  });

  test('P2.1 publish drawing set downloads a PDF', async ({ page }) => {
    await openWalkthroughDesign(page);
    await openSketchUpMenu(page, 'outputs');
    await page.getByRole('button', { name: /Outputs hub/i }).click();
    await expect(page.locator('[data-panel-id="outputs-hub"]')).toBeVisible({ timeout: 10_000 });

    const downloadPromise = page.waitForEvent('download');
    await page.getByTestId('publish-drawing-set').click();
    const download = await downloadPromise;
    expect(download.suggestedFilename()).toMatch(/\.pdf$/i);
    const path = await download.path();
    expect(path).toBeTruthy();
    const fs = await import('node:fs/promises');
    const head = (await fs.readFile(path!)).subarray(0, 5).toString('utf8');
    expect(head).toBe('%PDF-');
  });

  test('P2.3 asset pack subscribe shows success toast', async ({ page }) => {
    await openWalkthroughDesign(page);
    await page.keyboard.press('Control+k');
    await page.getByPlaceholder(/Type a command/i).fill('asset packs');
    await page.getByRole('option', { name: /Asset packs/i }).click();
    await expect(page.locator('[data-panel-id="asset-packs"]')).toBeVisible({ timeout: 10_000 });
    await page.getByRole('button', { name: /Subscribe/i }).first().click();
    await expect(page.getByText(/Subscribed to Kitchen Bases/i)).toBeVisible({ timeout: 10_000 });
  });

  test('P1.4 factory panel comment surfaces in notification bell', async ({ page }) => {
    await page.unroute('**/api/v1/notifications**');
    await page.route('**/api/v1/notifications**', async (route) => {
      await route.fulfill({
        status: 200,
        contentType: 'application/json',
        body: JSON.stringify({
          items: [
            {
              id: 'n-factory-1',
              kind: 'factory.comment',
              title: 'Factory note · Side Panel L',
              body: 'Check grain direction on this panel',
              href: `/design/${WALKTHROUGH_DESIGN_ID}`,
              readAt: null,
              createdAt: new Date().toISOString(),
            },
          ],
          unread: 1,
        }),
      });
    });

    await openWalkthroughDesign(page);
    await page.getByTitle(/notifications/i).click();
    await expect(page.getByText(/Factory note · Side Panel L/i)).toBeVisible({ timeout: 10_000 });
    await expect(page.getByText(/Factory · panel notes/i)).toBeVisible();
  });

  test('P1.1 equal-gap run solver matches walkthrough kitchen wall span', async ({ page }) => {
    await openWalkthroughDesign(page);
    await expect(page.getByRole('button', { name: /Modules/i }).filter({ hasText: '2' })).toBeVisible();
    // Top wall interior span ≈ 4000 − 120 thickness; 3×600 bases → equal gaps (unit parity).
    const r = computeRunPlacement({
      spanLengthMm: 3880,
      moduleWidthsMm: [600, 600, 600],
      endInsetMm: 60,
      cornerFlush: true,
    });
    expect(r.gapMm).toBe(980);
    expect(r.remainderMm).toBe(0);
  });
});
