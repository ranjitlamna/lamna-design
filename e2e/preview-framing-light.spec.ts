import { expect, test } from '@playwright/test';
import { blockOnboardingTour, login, openWalkthroughDesign, setupAuthMocks, setupDesignApiFallback, setupWalkthroughDesignMocks } from './helpers/mock-api';

for (const outcome of ['ready', 'failed', 'timeout'] as const) {
  test('still framing with a held HDR: ' + outcome, async ({ page }) => {
    await blockOnboardingTour(page);
    await setupAuthMocks(page);
    await setupDesignApiFallback(page);
    await setupWalkthroughDesignMocks(page);
    let release!: () => void;
    const held = new Promise<void>(resolve => { release = resolve; });
    await page.route('**/lighting/*.hdr', async route => {
      await held;
      if (outcome === 'failed') await route.fulfill({ status: 503, body: 'Lighting unavailable' });
      else await route.continue();
    });
    try {
      await login(page);
      await openWalkthroughDesign(page);
      await page.keyboard.press('Control+k');
      await page.getByPlaceholder('Type a command, tool, or jump…').fill('Render panel');
      await page.getByText('Toggle Render panel', { exact: true }).click();
      await page.getByLabel('Still camera').selectOption('photo');
      const image = page.getByRole('img', { name: 'Still camera framing preview' });
      const requested = page.waitForRequest('**/lighting/*.hdr');
      await page.getByRole('button', { name: 'Preview still framing' }).click();
      await requested;
      await expect(page.getByRole('button', { name: 'Preparing framing…' })).toBeDisabled();
      // The previous implementation returned a direct-light-only image while this request was pending.
      if (outcome === 'timeout') {
        await expect(page.getByText(/preview lighting is still loading/i)).toBeVisible({ timeout: 15_000 });
        await expect(image).not.toBeVisible();
        release();
        await page.getByRole('button', { name: 'Preview still framing' }).click();
      } else {
        await expect(image.waitFor({ state: 'visible', timeout: 1500 })).rejects.toThrow(/Timeout/);
        release();
      }
      if (outcome !== 'failed') {
        await expect(image).toBeVisible({ timeout: 20_000 });
        const first = await image.getAttribute('src');
        await page.getByRole('button', { name: 'Preview still framing' }).click();
        await expect(page.getByRole('button', { name: 'Preview still framing' })).toBeEnabled();
        await expect(image).toHaveAttribute('src', first!);
      } else {
        await expect(page.getByText(/preview lighting could not load/i)).toBeVisible({ timeout: 15_000 });
        await expect(image).not.toBeVisible();
      }
    } finally { release(); }
  });
}
