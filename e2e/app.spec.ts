import { test, expect } from './support/base-test';
import {
  blockOnboardingTour,
  login,
  openWalkthroughDesign,
  setupAuthMocks,
  setupDesignApiFallback,
  setupWalkthroughDesignMocks,
} from './helpers/mock-api';
import { qaCanvases, waitForQaInspector } from './support/inspector';

test.describe('Lamna Design shell', () => {
  test.beforeEach(async ({ page }) => {
    await page.setViewportSize({ width: 1440, height: 900 });
    await blockOnboardingTour(page);
    await setupDesignApiFallback(page);
    await setupWalkthroughDesignMocks(page);
    await setupAuthMocks(page);
  });

  test('signs in and lists LamnaPlus projects', async ({ page }) => {
    await page.goto('/');
    await login(page);
    await expect(page.getByRole('heading', { name: 'Projects' }).first()).toBeVisible();
    await expect(page.getByText('E2E Project')).toBeVisible();
  });

  test('New design is enabled only after a project is selected', async ({ page }) => {
    await login(page);
    const newDesign = page.getByRole('button', { name: /New design/i });
    await expect(newDesign).toBeDisabled();
    await page.getByText('E2E Project').click();
    await expect(newDesign).toBeEnabled();
  });

  test('workspace shows Save, menus and view modes', async ({ page }) => {
    await login(page);
    await openWalkthroughDesign(page);
    await expect(page.getByRole('button', { name: 'Save', exact: true })).toBeVisible();
    for (const menu of ['Edit', 'Build', 'Outputs']) {
      await expect(page.getByRole('button', { name: menu, exact: true }).first()).toBeVisible();
    }
    for (const view of ['Plan (1)', '3D (2)', 'More view modes']) {
      await expect(page.getByRole('button', { name: view, exact: true })).toBeVisible();
    }
  });

  test('draw tools are present', async ({ page }) => {
    await login(page);
    await openWalkthroughDesign(page);
    for (const tool of ['Line (wall) (L)', 'Arc wall (3-pt)', 'Door (D)', 'Window (N)', 'Tape measure (T)']) {
      await expect(page.getByRole('button', { name: tool, exact: true }).first()).toBeVisible();
    }
  });

  test('switching to 3D mounts the main canvas', async ({ page }) => {
    await login(page);
    await openWalkthroughDesign(page);
    await waitForQaInspector(page, 60_000);
    await page.getByRole('button', { name: '3D (2)', exact: true }).click();
    await expect.poll(() => qaCanvases(page), { timeout: 30_000 }).toContain('main');
  });

  test('entity info shows room contents and edits the name', async ({ page }) => {
    await login(page);
    await openWalkthroughDesign(page);
    await expect(page.getByRole('button', { name: 'Walls 4' })).toBeVisible();
    await expect(page.getByRole('button', { name: 'Modules 2' })).toBeVisible();
    const name = page.getByRole('textbox', { name: 'Name', exact: true });
    await name.fill('Kitchen QA');
    await expect(name).toHaveValue('Kitchen QA');
    await expect(page.getByRole('heading', { name: 'Kitchen QA' })).toBeVisible();
  });

  test('keymap profile can switch to Lamna keys', async ({ page }) => {
    await login(page);
    await openWalkthroughDesign(page);
    const keymap = page.getByRole('combobox', { name: 'Keymap profile' });
    await keymap.selectOption({ label: 'Lamna keys' });
    await expect(keymap).toHaveValue(/lamna/i);
  });

  test('zoom extents runs without errors', async ({ page }) => {
    await login(page);
    await openWalkthroughDesign(page);
    await page.getByRole('button', { name: /^Zoom extents/ }).first().click();
    await expect(page.getByRole('main')).toBeVisible();
  });
});
