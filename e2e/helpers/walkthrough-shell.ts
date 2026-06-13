import { expect, type Page } from '@playwright/test';

declare global {
  interface Window {
    __topRibbonMenusOpened?: boolean;
  }
}

/** Fail the test if TopRibbon Edit/Build menu buttons are clicked during the flow. */
export async function guardTopRibbonMenus(page: Page) {
  await page.addInitScript(() => {
    window.__topRibbonMenusOpened = false;
    document.addEventListener(
      'click',
      (event) => {
        const target = (event.target as Element | null)?.closest(
          '[data-testid="top-ribbon-edit"], [data-testid="top-ribbon-build"]'
        );
        if (target) window.__topRibbonMenusOpened = true;
      },
      true
    );
  });
}

export async function expectTopRibbonMenusUnused(page: Page) {
  const used = await page.evaluate(() => window.__topRibbonMenusOpened === true);
  expect(used).toBe(false);
}

export async function switchToElevation(page: Page) {
  await page.getByRole('button', { name: /More view modes/i }).click();
  await page.getByRole('button', { name: /^Elevation/i }).click();
  await expect(page.getByRole('button', { name: /^front$/i })).toBeVisible({ timeout: 10_000 });
}

export async function openSketchUpMenu(page: Page, menu: 'edit' | 'build' | 'outputs') {
  await page.getByTestId(`sketchup-toolbar-${menu}`).click();
}
