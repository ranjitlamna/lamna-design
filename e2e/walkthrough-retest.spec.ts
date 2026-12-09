/**
 * 12 Jun designer walkthrough retest smokes (13 Jun 2026).
 */
import { test, expect, type Page } from './support/base-test';
import { WALKTHROUGH_DESIGN_ID } from './fixtures/walkthrough-design';
import { assertDesignModulesInsideRooms } from './helpers/placement-bounds';
import {
  blockOnboardingTour,
  login,
  MOCK_NEST_SERVER_SUCCESS,
  openWalkthroughDesign,
  setupAuthMocks,
  setupDesignApiFallback,
  setupWalkthroughDesignMocks,
} from './helpers/mock-api';
import {
  expectTopRibbonMenusUnused,
  guardTopRibbonMenus,
  openSketchUpMenu,
  switchToElevation,
} from './helpers/walkthrough-shell';

test.describe('12 Jun walkthrough retest smokes', () => {
  test.setTimeout(60_000);

  test.beforeEach(async ({ page }) => {
    await blockOnboardingTour(page);
    await setupDesignApiFallback(page);
    await setupWalkthroughDesignMocks(page);
    await setupAuthMocks(page);
    await login(page);
  });

  test('elevation view shows dimension overlay (not blank gray)', async ({ page }) => {
    await openWalkthroughDesign(page);
    await switchToElevation(page);
    await page.getByRole('button', { name: /^front$/i }).click();
    await expect(page.getByText(/\d+\s*mm/).first()).toBeVisible({ timeout: 10_000 });
    await expect(page.getByRole('button', { name: /^front$/i })).toBeVisible();
  });

  test('plan view lists modules inside Kitchen room', async ({ page }) => {
    await openWalkthroughDesign(page);
    await page.getByRole('button', { name: /Plan \(1\)/i }).click();
    await expect(page.getByRole('heading', { name: 'Kitchen' })).toBeVisible({ timeout: 10_000 });
    await expect(page.getByRole('button', { name: /Modules/i }).filter({ hasText: '2' })).toBeVisible();
    await expect(page.getByRole('button', { name: /Walls/i }).filter({ hasText: '4' })).toBeVisible();
  });

  test('nesting shows offline preview when Plus returns 403', async ({ page }) => {
    await page.route('**/api/v1/nesting', (route) =>
      route.fulfill({
        status: 403,
        contentType: 'application/json',
        body: JSON.stringify({ error: 'X-Requested-With header required' }),
      })
    );

    await openWalkthroughDesign(page);
    await page.goto(`/manufacturing/${WALKTHROUGH_DESIGN_ID}`);
    await expect(page.getByRole('heading', { name: 'Manufacturing' })).toBeVisible({ timeout: 15_000 });
    await page.getByRole('button', { name: /Run nesting/i }).click();
    await expect(page.getByText(/Offline preview/i)).toBeVisible({ timeout: 20_000 });
    await expect(page.getByText(/board\(s\)/i)).toBeVisible();
  });

  test('nesting uses server result when Plus accepts the request', async ({ page }) => {
    await page.route('**/api/v1/nesting', (route) =>
      route.fulfill({
        status: 200,
        contentType: 'application/json',
        body: JSON.stringify(MOCK_NEST_SERVER_SUCCESS),
      })
    );

    await openWalkthroughDesign(page);
    await page.goto(`/manufacturing/${WALKTHROUGH_DESIGN_ID}`);
    await page.getByRole('button', { name: /Run nesting/i }).click();
    await expect(page.getByText(/Overall sheet use/i)).toBeVisible({ timeout: 20_000 });
    await expect(page.getByText(/Offline preview/i)).not.toBeVisible();
  });

  test('SketchUp toolbar exposes Pattern Array without TopRibbon Edit menu', async ({ page }) => {
    await openWalkthroughDesign(page);
    await page.getByRole('button', { name: 'More tools' }).click();
    await expect(page.getByTestId('sketchup-pattern-array')).toBeVisible({ timeout: 10_000 });
    await page.getByTestId('sketchup-pattern-array').click();
    await expect(page.getByRole('heading', { name: /Pattern array/i })).toBeVisible({ timeout: 5_000 });
  });

  test('SketchUp toolbar exposes Jaali wizard entry', async ({ page }) => {
    await openWalkthroughDesign(page);
    await page.getByRole('button', { name: 'More tools' }).click();
    await expect(page.getByTestId('sketchup-jaali')).toBeVisible({ timeout: 10_000 });
    await page.getByTestId('sketchup-jaali').click();
    await expect(page.getByRole('heading', { name: /Jaali wizard/i })).toBeVisible({ timeout: 5_000 });
  });

  test('command palette finds pattern array, subtract, sheets, manufacturing', async ({ page }) => {
    await openWalkthroughDesign(page);
    await page.keyboard.press('Control+k');
    const input = page.getByPlaceholder(/Type a command/i);
    await expect(input).toBeVisible({ timeout: 5_000 });

    for (const term of ['pattern array', 'subtract', 'sheets', 'manufacturing']) {
      await input.fill(term);
      await expect(page.getByRole('option').first()).toBeVisible({ timeout: 5_000 });
    }
  });

  test('command palette finds jaali wizard', async ({ page }) => {
    await openWalkthroughDesign(page);
    await page.keyboard.press('Control+k');
    const input = page.getByPlaceholder(/Type a command/i);
    await input.fill('jaali');
    await expect(page.getByRole('option').first()).toBeVisible({ timeout: 5_000 });
  });

  test('jaali wizard applies 12 holes visible on plan and elevation', async ({ page }) => {
    await openWalkthroughDesign(page);
    await page.getByRole('button', { name: 'More tools' }).click();
    await page.getByTestId('sketchup-jaali').click();
    await expect(page.getByRole('heading', { name: /Jaali wizard/i })).toBeVisible({ timeout: 5_000 });

    for (let step = 0; step < 4; step++) {
      await page.getByRole('button', { name: 'Next' }).click();
    }
    await page.getByRole('button', { name: 'Apply jaali' }).click();

    await expect(page.getByTestId('jaali-hole-count')).toHaveAttribute('data-count', '12', {
      timeout: 10_000,
    });
    await expect(page.getByText(/12 jaali holes/i)).toBeVisible();

    await switchToElevation(page);
    await expect(page.getByTestId('jaali-hole-count-elev')).toHaveAttribute('data-count', '12');
    await expect(page.getByText(/12 jaali holes/i)).toBeVisible();
  });

  test('walkthrough fixture modules stay inside room polygons', () => {
    assertDesignModulesInsideRooms();
  });

  test('full 12 Jun walkthrough without TopRibbon Edit/Build menus', async ({ page }) => {
    test.setTimeout(90_000);
    await guardTopRibbonMenus(page);
    await page.route('**/api/v1/nesting', (route) =>
      route.fulfill({
        status: 403,
        contentType: 'application/json',
        body: JSON.stringify({ error: 'X-Requested-With header required' }),
      })
    );

    await openWalkthroughDesign(page);

    // 1 — Plan view + Kitchen modules (ViewModeSwitcher)
    await page.getByRole('button', { name: /Plan \(1\)/i }).click();
    await expect(page.getByRole('heading', { name: 'Kitchen' })).toBeVisible({ timeout: 10_000 });
    await expect(page.getByRole('button', { name: /Modules/i }).filter({ hasText: '2' })).toBeVisible();

    // 2 — Elevation dimensions (ViewModeSwitcher → More → Elevation)
    await switchToElevation(page);
    await page.getByRole('button', { name: /^front$/i }).click();
    await expect(page.getByText(/\d+\s*mm/).first()).toBeVisible({ timeout: 10_000 });

    // 3 — Pattern array (toolbar button, not TopRibbon Edit)
    await page.getByRole('button', { name: 'More tools' }).click();
    await page.getByTestId('sketchup-pattern-array').click();
    await expect(page.getByRole('heading', { name: /Pattern array/i })).toBeVisible({ timeout: 5_000 });
    await page.getByRole('button', { name: 'Close' }).click();

    // 4 — Boolean subtract entry (SketchUp Edit flyout)
    await openSketchUpMenu(page, 'edit');
    await expect(
      page
        .getByRole('button', { name: 'Boolean subtract' })
        .and(page.locator('button:not([data-testid="sketchup-freeform-subtract"])'))
    ).toBeVisible();
    await page.keyboard.press('Escape');

    // 5 — Construction methods (SketchUp Build flyout)
    await openSketchUpMenu(page, 'build');
    await page.getByRole('button', { name: /Construction methods/i }).click();
    await expect(page.locator('[data-panel-id="construction-methods"]')).toBeVisible({
      timeout: 10_000,
    });

    // 6 — Outputs hub (SketchUp Outputs flyout)
    await openSketchUpMenu(page, 'outputs');
    await page.getByRole('button', { name: /Outputs hub/i }).click();
    await expect(page.locator('[data-panel-id="outputs-hub"]')).toBeVisible({ timeout: 10_000 });
    await expect(page.getByTestId('publish-to-factory')).toBeVisible({ timeout: 10_000 });
    await expect(page.getByTestId('publish-drawing-set')).toBeVisible({ timeout: 10_000 });

    // 6b — Publish to factory flyout shortcut opens same panel
    await openSketchUpMenu(page, 'outputs');
    await page.getByTestId('sketchup-publish-factory').click();
    await expect(page.locator('[data-panel-id="outputs-hub"]')).toBeVisible({ timeout: 10_000 });

    // 7 — Sheets panel (SketchUp Outputs flyout)
    await openSketchUpMenu(page, 'outputs');
    await page.getByRole('button', { name: /^Sheets$/i }).click();
    await expect(page.locator('[data-panel-id="sheets"]')).toBeVisible({ timeout: 10_000 });

    // 8 — Manufacturing + nesting (SketchUp Outputs flyout navigates to route)
    await openSketchUpMenu(page, 'outputs');
    await page.getByTestId('sketchup-manufacturing').click();
    await page.waitForURL(new RegExp(`/manufacturing/${WALKTHROUGH_DESIGN_ID}`), { timeout: 15_000 });
    await expect(page.getByRole('heading', { name: 'Manufacturing' })).toBeVisible({ timeout: 15_000 });
    await page.getByRole('button', { name: /Run nesting/i }).click();
    await expect(page.getByText(/Offline preview/i)).toBeVisible({ timeout: 20_000 });

    // 9 — Jaali wizard (toolbar)
    await page.goto(`/design/${WALKTHROUGH_DESIGN_ID}`);
    await page.getByRole('button', { name: 'More tools' }).click();
    await page.getByTestId('sketchup-jaali').click();
    await expect(page.getByRole('heading', { name: /Jaali wizard/i })).toBeVisible({ timeout: 5_000 });
    await page.getByRole('button', { name: 'Close' }).click();

    // 10 — Command palette (Ctrl+K, not TopRibbon Edit → Command palette)
    await page.keyboard.press('Control+k');
    const input = page.getByPlaceholder(/Type a command/i);
    await expect(input).toBeVisible({ timeout: 5_000 });
    for (const term of ['pattern array', 'subtract', 'sheets', 'manufacturing', 'jaali']) {
      await input.fill(term);
      await expect(page.getByRole('option').first()).toBeVisible({ timeout: 5_000 });
    }
    await page.keyboard.press('Escape');

    await expectTopRibbonMenusUnused(page);
  });
});
