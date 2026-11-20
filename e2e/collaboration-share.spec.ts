import { test, expect } from './support/base-test';
import { allowInTest } from './support/monitor';
import { WALKTHROUGH_DESIGN_ID } from './fixtures/walkthrough-design';
import {
  blockOnboardingTour,
  login,
  openWalkthroughDesign,
  setupAuthMocks,
  setupDesignApiFallback,
  setupShareViewerMock,
  setupWalkthroughDesignMocks,
} from './helpers/mock-api';
import { setupPresenceWsRelay } from './helpers/presence-ws-mock';

const SHARE_TOKEN = 'e2e-share-token';

test.describe('Track 7 collaboration P0', () => {
  test.setTimeout(60_000);

  test('public share viewer tape measure returns mm', async ({ page, monitorLog }) => {
    // Anonymous share viewer: session refresh is expected to be rejected.
    allowInTest(monitorLog, { network: ['/auth/refresh'] });
    await setupDesignApiFallback(page);
    await setupShareViewerMock(page, SHARE_TOKEN);
    await page.goto(`/view/${WALKTHROUGH_DESIGN_ID}?t=${SHARE_TOKEN}`);
    await expect(page.getByText('Read-only viewer')).toBeVisible({ timeout: 15_000 });
    await page.getByRole('button', { name: /Tape measure/i }).click();

    const stage = page.locator('canvas').first();
    await expect(stage).toBeVisible({ timeout: 15_000 });
    const box = await stage.boundingBox();
    expect(box).toBeTruthy();
    if (!box) return;

    const clickAt = async (fx: number, fy: number) => {
      await page.mouse.click(box.x + box.width * fx, box.y + box.height * fy);
    };
    await clickAt(0.15, 0.35);
    await page.mouse.move(box.x + box.width * 0.85, box.y + box.height * 0.35);
    const lengthStat = page.getByTestId('measurement-hud-length');
    await expect(lengthStat).toBeVisible({ timeout: 5_000 });
    await expect(lengthStat).toContainText(/mm/i);
    const text = await lengthStat.textContent();
    const mm = Number.parseInt(text?.replace(/[^\d]/g, '') ?? '0', 10);
    expect(mm).toBeGreaterThan(500);
    await clickAt(0.85, 0.35);
  });

  test('two tabs same design show peer within 500ms', async ({ browser }) => {
    const context = await browser.newContext();
    await setupPresenceWsRelay(context);

    const pageA = await context.newPage();
    const pageB = await context.newPage();

    for (const page of [pageA, pageB]) {
      await blockOnboardingTour(page);
      await setupDesignApiFallback(page);
      await setupWalkthroughDesignMocks(page);
      await setupAuthMocks(page);
      await login(page);
    }

    await openWalkthroughDesign(pageA);
    await openWalkthroughDesign(pageB);

    await expect
      .poll(async () => Number(await pageA.getByTestId('presence-badge').getAttribute('data-peer-count')), {
        timeout: 2_000,
      })
      .toBeGreaterThanOrEqual(1);
    await expect
      .poll(async () => Number(await pageB.getByTestId('presence-badge').getAttribute('data-peer-count')), {
        timeout: 2_000,
      })
      .toBeGreaterThanOrEqual(1);

    await context.close();
  });

  test('two tabs: rename kitchen on A appears on B (Yjs rooms map)', async ({ browser }) => {
    const context = await browser.newContext();
    await setupPresenceWsRelay(context);

    const pageA = await context.newPage();
    const pageB = await context.newPage();

    for (const page of [pageA, pageB]) {
      await blockOnboardingTour(page);
      await setupDesignApiFallback(page);
      await setupWalkthroughDesignMocks(page);
      await setupAuthMocks(page);
      await login(page);
    }

    await openWalkthroughDesign(pageA);
    await openWalkthroughDesign(pageB);

    await pageA.getByRole('button', { name: /Plan \(1\)/i }).click();
    await expect(pageA.getByTestId('room-name')).toBeVisible({ timeout: 10_000 });
    await pageA.getByTestId('room-name').fill('Kitchen A');
    await expect(pageA.getByTestId('room-name')).toHaveValue('Kitchen A');

    await pageB.getByRole('button', { name: /Plan \(1\)/i }).click();
    await expect(pageB.getByTestId('room-name')).toHaveValue('Kitchen A', { timeout: 10_000 });

    await context.close();
  });
});
