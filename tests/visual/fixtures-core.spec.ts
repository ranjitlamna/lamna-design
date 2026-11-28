/**
 * Visual core (Phase 2): plan, 3D and front elevation for three fixtures.
 *
 * Every view has an inspector oracle (runs everywhere) and a screenshot
 * (Linux only; baselines come from the pinned Playwright container):
 *   npm run test:visual:update
 */
import type { Page } from '@playwright/test';
import type { DesignState } from '@lamna/types';
import { LIVING_ROOM_COMPLEX_STATE, MODULAR_KITCHEN_STATE, WARDROBE_ROOM_STATE } from '../../fixtures';
import { blockOnboardingTour, login, setupAuthMocks, setupDesignApiFallback } from '../../e2e/helpers/mock-api';
import { test, expect } from '../../e2e/support/base-test';
import { mockDesignState } from '../../e2e/support/fixture-design';
import { qaCanvases, qaCounts, qaPlan, waitForQaInspector, waitForSceneStable } from '../../e2e/support/inspector';
import { freezeCanvasForShot, stabilizeVisualPage, VISUAL_SCREENSHOT_OPTS } from '../../e2e/support/visual';

const FIXTURES: { slug: string; state: DesignState }[] = [
  { slug: 'kitchen', state: MODULAR_KITCHEN_STATE },
  { slug: 'wardrobe', state: WARDROBE_ROOM_STATE },
  { slug: 'living', state: LIVING_ROOM_COMPLEX_STATE },
];

const onLinux = process.platform === 'linux';

function moduleCount(state: DesignState): number {
  const rooms = [...(state.rooms ?? []), ...(state.floors ?? []).flatMap((f) => f.rooms ?? [])];
  return rooms.reduce((n, r) => n + (r.modules?.length ?? 0), 0);
}

async function openFixture(page: Page, id: string) {
  await page.setViewportSize({ width: 1440, height: 900 });
  await page.goto(`/design/${id}`);
  await page.getByRole('button', { name: /^Save$/ }).waitFor({ state: 'visible', timeout: 30_000 });
  await waitForQaInspector(page, 60_000);
  await stabilizeVisualPage(page);
}

async function selectView(page: Page, view: 'plan' | '3d' | 'elevation') {
  if (view === 'plan') await page.getByTitle('Plan (1)').click();
  if (view === '3d') await page.getByTitle('3D (2)').click();
  if (view === 'elevation') {
    await page.getByRole('button', { name: /More view modes/i }).click();
    await page.getByRole('button', { name: /^Elevation/i }).click();
    await page.getByRole('button', { name: /^front$/i }).click();
  }
}

test.describe('visual core fixtures', () => {
  test.setTimeout(120_000);

  for (const fx of FIXTURES) {
    const id = `e2e-visual-${fx.slug}`;

    test.describe(fx.slug, () => {
      test.beforeEach(async ({ page }) => {
        await blockOnboardingTour(page);
        await setupDesignApiFallback(page);
        await setupAuthMocks(page);
        await mockDesignState(page, id, fx.state);
        await login(page);
        await openFixture(page, id);
      });

      test(`${fx.slug} plan @visual`, async ({ page }) => {
        await selectView(page, 'plan');
        await expect
          .poll(async () => (await qaPlan(page)).filter((n) => n.kind === 'module').length, { timeout: 20_000 })
          .toBe(moduleCount(fx.state));
        if (!onLinux) return;
        await expect(page.locator('.konvajs-content canvas').first()).toHaveScreenshot(
          `${fx.slug}-plan.png`,
          VISUAL_SCREENSHOT_OPTS
        );
      });

      test(`${fx.slug} 3d @visual`, async ({ page }) => {
        await selectView(page, '3d');
        // Med quality's SSAO pass washes a single tall face into the sky. Low draws the panels.
        await page.getByRole('button', { name: /^low$/i }).click();
        await expect.poll(() => qaCanvases(page), { timeout: 30_000 }).toContain('main');
        const wantTags = fx.slug === 'living' ? 2 : moduleCount(fx.state);
        await expect
          .poll(async () => Object.keys((await qaCounts(page, 'main')).byModuleId).length, { timeout: 90_000 })
          .toBeGreaterThanOrEqual(wantTags);
        await waitForSceneStable(page, 'main', { timeoutMs: 45_000, quietMs: 800 });
        const counts = await qaCounts(page, 'main');
        const tagged = Object.keys(counts.byModuleId).length;
        // Living fixture includes `massing` + non-schema `tall` modules that may omit lamnaModuleId.
        if (fx.slug === 'living') expect(tagged).toBeGreaterThanOrEqual(2);
        else expect(tagged).toBe(moduleCount(fx.state));
        const moduleId = fx.state.rooms?.[0]?.modules?.[0]?.id;
        if (moduleId && fx.slug !== 'living') {
          const point = await page.evaluate((id) => {
            const qa = (window as unknown as {
              __lamnaQA?: { scene: { screenPoint: (canvasId: string, id: string) => { x: number; y: number } | null } };
            }).__lamnaQA;
            return qa?.scene.screenPoint('main', id) ?? null;
          }, moduleId);
          expect(point).not.toBeNull();
          const box = await page.locator('canvas[data-engine="main"], canvas[data-engine]').first().boundingBox();
          expect(point!.x).toBeGreaterThan(8);
          expect(point!.y).toBeGreaterThan(8);
          expect(point!.x).toBeLessThan((box?.width ?? 0) - 8);
          expect(point!.y).toBeLessThan((box?.height ?? 0) - 8);
        }
        if (!onLinux) return;
        await freezeCanvasForShot(page);
        await expect(page.locator('canvas[data-engine]').first()).toHaveScreenshot(`${fx.slug}-3d.png`, {
          ...VISUAL_SCREENSHOT_OPTS,
          timeout: 20_000,
        });
      });

      test(`${fx.slug} front elevation @visual`, async ({ page }) => {
        await selectView(page, 'elevation');
        await expect.poll(() => qaCanvases(page), { timeout: 30_000 }).toContain('elevation');
        await waitForSceneStable(page, 'elevation', { timeoutMs: 45_000, quietMs: 800 });
        await expect(page.getByText(/\d+\s*mm/).first()).toBeVisible({ timeout: 10_000 });
        if (!onLinux) return;
        await expect(page.locator('canvas[data-engine]').first()).toHaveScreenshot(
          `${fx.slug}-elevation-front.png`,
          VISUAL_SCREENSHOT_OPTS
        );
      });
    });
  }
});
