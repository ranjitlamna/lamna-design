/**
 * @nightly R-07 / R-08 — create/delete + material cycling must return
 * renderer geometry/texture counts near baseline (±10%).
 */
import type { DesignState } from '@lamna/types';
import { baseModule, designFromRooms, rectRoom } from '../../fixtures/helpers';
import { test, expect } from '../../e2e/support/base-test';
import { mockFixtureDesign, openDesign } from '../../e2e/support/design-session';
import { qaRendererStats, waitForSceneStable } from '../../e2e/support/inspector';

const DESIGN_ID = 'e2e-leak-cycles';
const MATERIALS = Array.from({ length: 40 }, (_, i) => `mat-leak-${i}`);

function designWith(n: number, material = 'mdf-18'): DesignState {
  const modules = Array.from({ length: n }, (_, i) =>
    baseModule(`leak-${i}`, 200 + (i % 8) * 700, 200 + Math.floor(i / 8) * 700, { material })
  );
  return designFromRooms('Leak', [
    rectRoom({ id: 'hall', name: 'Hall', originX: 0, originY: 0, width: 8000, depth: 6000, modules }),
  ]);
}

async function reloadState(page: import('@playwright/test').Page, state: DesignState) {
  const { mockDesignState } = await import('../../e2e/support/fixture-design');
  await mockDesignState(page, DESIGN_ID, state);
  await page.goto(`/design/${DESIGN_ID}`);
  // Title stays "3D (2)". The visible label is the accessible name once that
  // view is active, and view mode is persisted, so a role name of "3D (2)"
  // misses the button on the next load.
  await page.locator('[data-tour="view-mode"]').getByTitle('3D (2)').click();
  await waitForSceneStable(page, 'main', { timeoutMs: 60_000, quietMs: 800 });
}

test.describe('@nightly leak cycles', () => {
  test('geometry/texture counts return near baseline after create/delete cycles', async ({ page }) => {
    test.setTimeout(480_000);
    await mockFixtureDesign(page, DESIGN_ID, designWith(8));
    await openDesign(page, DESIGN_ID, 8);
    await page.locator('[data-tour="view-mode"]').getByTitle('3D (2)').click();
    await waitForSceneStable(page, 'main');

    const baseline = await qaRendererStats(page, 'main');
    for (let i = 0; i < 6; i++) {
      await reloadState(page, designWith(40));
      await reloadState(page, designWith(0));
    }
    await reloadState(page, designWith(8));
    const after = await qaRendererStats(page, 'main');
    expect(after.geometries).toBeLessThanOrEqual(baseline.geometries * 1.1 + 2);
    expect(after.textures).toBeLessThanOrEqual(baseline.textures * 1.1 + 2);
  });

  test('material cycling returns texture count near baseline', async ({ page }) => {
    test.setTimeout(480_000);
    await mockFixtureDesign(page, DESIGN_ID, designWith(4, MATERIALS[0]));
    await openDesign(page, DESIGN_ID, 4);
    await page.locator('[data-tour="view-mode"]').getByTitle('3D (2)').click();
    await waitForSceneStable(page, 'main');
    const baseline = await qaRendererStats(page, 'main');

    for (const mat of MATERIALS) {
      await reloadState(page, designWith(4, mat));
    }
    await reloadState(page, designWith(0));
    await reloadState(page, designWith(4, MATERIALS[0]));
    const after = await qaRendererStats(page, 'main');
    expect(after.textures).toBeLessThanOrEqual(baseline.textures * 1.1 + 2);
    expect(after.geometries).toBeLessThanOrEqual(baseline.geometries * 1.1 + 2);
  });
});
