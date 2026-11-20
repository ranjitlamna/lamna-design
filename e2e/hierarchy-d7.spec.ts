import { expect, test } from './support/base-test';
import {
  blockOnboardingTour,
  login,
  openWalkthroughDesign,
  setupAuthMocks,
  setupDesignApiFallback,
  setupWalkthroughDesignMocks,
} from './helpers/mock-api';

test.describe('D7 hierarchy settings', () => {
  test.setTimeout(60_000);

  test.beforeEach(async ({ page }) => {
    await blockOnboardingTour(page);
    await setupAuthMocks(page);
    await setupDesignApiFallback(page);
    await setupWalkthroughDesignMocks(page);
  });

  test('floor slab fields write from Window → Floors', async ({ page }) => {
    await login(page);
    await openWalkthroughDesign(page);
    await page.getByTestId('sketchup-toolbar-window').click();
    await page.getByTestId('sketchup-floors-panel').click();
    const thickness = page.getByTestId('floor-slab-thickness');
    await expect(thickness).toBeVisible({ timeout: 10_000 });
    await thickness.fill('220');
    await expect(thickness).toHaveValue('220');
    await page.getByTestId('floor-slab-material').fill('rcc');
    await expect(page.getByTestId('floor-slab-material')).toHaveValue('rcc');
    await page.getByTestId('floor-elevation').fill('1500');
    await expect(page.getByTestId('floor-elevation')).toHaveValue('1500');
  });

  test('clone building from Window → Buildings', async ({ page }) => {
    await login(page);
    await openWalkthroughDesign(page);
    await page.getByTestId('sketchup-toolbar-window').click();
    await page.getByTestId('sketchup-buildings-panel').click();
    await page.getByRole('button', { name: /Add building/i }).click();
    await expect(page.getByTestId('building-clone')).toBeVisible({ timeout: 10_000 });
    await page.getByTestId('building-origin-x').fill('4000');
    await expect(page.getByTestId('building-origin-x')).toHaveValue('4000');
    await page.getByTestId('building-clone').click();
    await expect(page.getByText(/copy$/).first()).toBeVisible({ timeout: 5_000 });
  });

  test('room inspector has category + wall paint', async ({ page }) => {
    await login(page);
    await openWalkthroughDesign(page);
    await page.getByRole('button', { name: /Plan \(1\)/i }).click();
    await expect(page.getByTestId('room-category')).toBeVisible({ timeout: 10_000 });
    await page.getByTestId('room-category').selectOption('dining');
    await expect(page.getByTestId('room-category')).toHaveValue('dining');
    await expect(page.getByTestId('room-sheet-dims')).toBeVisible();
    await page.getByTestId('room-floor-finish').fill('mat-oak');
    await expect(page.getByTestId('room-floor-finish')).toHaveValue('mat-oak');
  });
});
