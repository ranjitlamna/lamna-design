/**
 * Orbit FPS hook smoke — rev 15 gap (mocked API).
 */
import { test, expect } from './support/base-test';
import { WALKTHROUGH_DESIGN_ID } from './fixtures/walkthrough-design';
import {
  blockOnboardingTour,
  login,
  setupAuthMocks,
  setupDesignApiFallback,
  setupWalkthroughDesignMocks,
} from './helpers/mock-api';

test.describe('Orbit FPS benchmark hook', () => {
  test.beforeEach(async ({ page }) => {
    await blockOnboardingTour(page);
    await setupDesignApiFallback(page);
    await setupWalkthroughDesignMocks(page);
    await setupAuthMocks(page);
    await login(page);
  });

  test('publishes orbit FPS snapshot after middle-drag orbit', async ({ page }) => {
    await page.goto(`/design/${WALKTHROUGH_DESIGN_ID}`);
    const canvas = page.getByTestId('three').locator('canvas');
    await expect(canvas).toBeVisible({ timeout: 20_000 });

    const box = await canvas.boundingBox();
    if (box) {
      const cx = box.x + box.width / 2;
      const cy = box.y + box.height / 2;
      await page.mouse.move(cx, cy);
      await page.mouse.down({ button: 'middle' });
      for (let i = 0; i < 24; i++) {
        await page.mouse.move(cx + i * 6, cy + i * 3, { steps: 1 });
        await page.waitForTimeout(16);
      }
      await page.mouse.up({ button: 'middle' });
    }

    await expect
      .poll(() => page.evaluate(() => Boolean(window.__lamnaOrbitFps)), { timeout: 10_000 })
      .toBe(true);
    const finalSnap = await page.evaluate(() => window.__lamnaOrbitFps);
    expect(finalSnap).toBeTruthy();
    expect(finalSnap!.fps).toBeGreaterThan(0);
    // Headless software WebGL is not a perf oracle; FPS is trended, not gated (qa/test-strategy.md).
    test.info().annotations.push({ type: 'orbit-fps', description: `${finalSnap!.fps} fps (${finalSnap!.tier})` });
    const hud = page.getByTestId('viewport-orbit-fps');
    if (await hud.isVisible().catch(() => false)) {
      await expect(hud).toContainText('FPS');
    }
  });
});
