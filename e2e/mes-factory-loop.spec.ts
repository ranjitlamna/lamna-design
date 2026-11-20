/**
 * MES factory loop smoke — station + notification bell + outputs hub handoff.
 */
import { test, expect } from './support/base-test';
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

test.describe('MES factory loop (mocked)', () => {
  test.beforeEach(async ({ page }) => {
    await page.setViewportSize({ width: 1440, height: 900 });
    await blockOnboardingTour(page);
    await setupDesignApiFallback(page);
    await setupWalkthroughDesignMocks(page);
    await setupAuthMocks(page);
    await login(page);
  });

  test('station landing and factory notification bell', async ({ page }) => {
    await page.goto('/station');
    await expect(page.getByText(/Shop-floor station/i)).toBeVisible();

    await page.route('**/api/v1/notifications**', async (route) => {
      if (route.request().method() === 'GET') {
        await route.fulfill({
          status: 200,
          contentType: 'application/json',
          body: JSON.stringify({
            items: [
              {
                id: 'n-mes-1',
                kind: 'factory.comment',
                title: 'Factory note · edgeband',
                body: 'Smoke blocker',
                href: `/design/${WALKTHROUGH_DESIGN_ID}`,
                readAt: null,
                createdAt: new Date().toISOString(),
              },
            ],
            unread: 1,
          }),
        });
        return;
      }
      await route.fallback();
    });

    await openWalkthroughDesign(page);
    await page.getByTestId('notification-bell').click();
    await expect(page.getByText(/Factory note/i)).toBeVisible();
  });

  test('raise factory blocker from outputs hub notifies designers', async ({ page }) => {
    let blockerRaised = false;

    await page.route(`**/api/v1/designs/${WALKTHROUGH_DESIGN_ID}/factory-blocker`, async (route) => {
      if (route.request().method() === 'POST') {
        blockerRaised = true;
        const body = route.request().postDataJSON() as { station?: string; message?: string };
        await route.fulfill({
          status: 201,
          contentType: 'application/json',
          body: JSON.stringify({ ok: true, notified: 1, station: body.station }),
        });
        return;
      }
      await route.fallback();
    });

    await page.route('**/api/v1/notifications**', async (route) => {
      if (route.request().method() === 'GET') {
        await route.fulfill({
          status: 200,
          contentType: 'application/json',
          body: JSON.stringify({
            items: blockerRaised
              ? [
                  {
                    id: 'n-blocker-1',
                    kind: 'factory.comment',
                    title: 'Factory blocker · edge-banding',
                    body: 'Grain mismatch — re-export PGMX',
                    href: `/design/${WALKTHROUGH_DESIGN_ID}?panel=outputs-hub`,
                    readAt: null,
                    createdAt: new Date().toISOString(),
                  },
                ]
              : [],
            unread: blockerRaised ? 1 : 0,
          }),
        });
        return;
      }
      await route.fallback();
    });

    await page.route('**/api/v1/production-designs**', async (route) => {
      await route.fulfill({
        status: 200,
        contentType: 'application/json',
        body: JSON.stringify({ items: [{ id: 'pd-e2e', designId: WALKTHROUGH_DESIGN_ID, pinnedRevision: 1 }] }),
      });
    });

    await openWalkthroughDesign(page);
    await openSketchUpMenu(page, 'outputs');
    await page.getByRole('button', { name: /Outputs hub/i }).click();
    await expect(page.locator('[data-panel-id="outputs-hub"]')).toBeVisible({ timeout: 15_000 });

    const blocker = page.getByTestId('raise-factory-blocker');
    await blocker.getByPlaceholder('Station').fill('edge-banding');
    await blocker.getByPlaceholder('Panel ID').fill('K1-S3-L');
    await blocker.getByPlaceholder('What needs designer action?').fill('Grain mismatch — re-export PGMX');
    await blocker.getByRole('button', { name: /Notify designers/i }).click();

    await expect(page.getByText(/Blocker sent/i)).toBeVisible({ timeout: 10_000 });
    expect(blockerRaised).toBe(true);

    // Client does not invalidate the notifications query after raise; reload forces a GET.
    await page.reload();
    await page.getByRole('button', { name: /^Save$/ }).waitFor({ state: 'visible', timeout: 20_000 });
    await page.getByTestId('notification-bell').click();
    await expect(page.getByText(/Factory blocker/i)).toBeVisible({ timeout: 10_000 });
  });

  test('outputs hub shows pin + cutlist hash + nest util', async ({ page }) => {
    await page.route('**/api/v1/work-orders**', async (route) => {
      await route.fulfill({
        status: 200,
        contentType: 'application/json',
        body: JSON.stringify({
          items: [
            {
              id: 'wo-pin',
              orgId: 'org',
              designId: WALKTHROUGH_DESIGN_ID,
              state: 'cutting',
              notes: null,
              pinnedDesignRevision: 3,
              artifacts: JSON.stringify([
                {
                  kind: 'factory_handoff',
                  cutlistHash: 'sha256:aaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaa',
                  pinnedRevision: 3,
                  nestUtilizationPct: 72.4,
                  createdAt: new Date().toISOString(),
                },
              ]),
              createdAt: new Date().toISOString(),
              updatedAt: new Date().toISOString(),
            },
          ],
        }),
      });
    });

    await openWalkthroughDesign(page);
    await openSketchUpMenu(page, 'outputs');
    await page.getByRole('button', { name: /Outputs hub/i }).click();
    await expect(page.getByTestId('factory-handoff-status')).toBeVisible({ timeout: 15_000 });
    await expect(page.getByTestId('factory-pin')).toContainText(/Pinned r3/);
    await expect(page.getByTestId('factory-pin')).toContainText(/nest 72\.4%/);
  });
});
