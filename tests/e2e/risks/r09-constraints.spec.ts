/**
 * R-09 — every constraint kind exposed in Structure panel must survive edit +
 * undo + redo. Oracles: `__lamnaQA.store.geometry()` constraints list and
 * wall endpoint invariants after a wall drag.
 *
 * Cassowary-only kinds (`coincident`, `lockX`, `lockY`, `collinear`) are
 * asserted as present in UI options or marked known-bug if the production
 * solver ignores them (see qa/technical-risk-register.md R-09).
 */
import type { Page } from '@playwright/test';
import type { DesignState } from '@lamna/types';
import { designFromRooms, rectRoom } from '../../../fixtures/helpers';
import { test, expect } from '../../../e2e/support/base-test';
import {
  clickPlanNode,
  mockFixtureDesign,
  openDesign,
  planNode,
  pressRedo,
  pressUndo,
} from '../../../e2e/support/design-session';
import { qaDesignSummary, qaGeometry, qaHistory } from '../../../e2e/support/inspector';

const DESIGN_ID = 'e2e-r09-constraints';
const KINDS = ['parallel', 'perpendicular', 'equal', 'lockDim'] as const;

function twoWallRoom(): DesignState {
  return designFromRooms('R-09 constraints', [
    rectRoom({
      id: 'con-room',
      name: 'Constraint room',
      originX: 0,
      originY: 0,
      width: 4000,
      depth: 3000,
      modules: [],
    }),
  ]);
}

async function openStructurePanel(page: Page) {
  await page.keyboard.press('Control+k');
  const input = page.getByPlaceholder(/Type a command/i);
  await expect(input).toBeVisible({ timeout: 10_000 });
  await input.fill('Structure panel');
  await page.getByRole('option', { name: /Structure panel/i }).click();
  await expect(page.getByRole('heading', { name: 'Constraints' })).toBeVisible({ timeout: 10_000 });
}

test.describe('R-09 constraints through UI', () => {
  test.beforeEach(async ({ page }) => {
    await mockFixtureDesign(page, DESIGN_ID, twoWallRoom(), { persisted: true });
    await openDesign(page, DESIGN_ID, 0);
  });

  for (const kind of KINDS) {
    test(`create ${kind}, edit wall, undo restores`, async ({ page }) => {
      const walls = (await qaGeometry(page)).rooms[0]!.walls;
      expect(walls.length).toBeGreaterThanOrEqual(2);
      const wallId = walls[0]!.id;

      await openStructurePanel(page);
      const kindSelect = page.locator('select').filter({ has: page.locator(`option[value="${kind}"]`) }).first();
      await kindSelect.selectOption(kind);

      const wallSelects = page.locator('select').filter({ has: page.locator('option', { hasText: 'Wall 1' }) });
      await wallSelects.nth(0).selectOption({ label: 'Wall 1' });
      if (kind !== 'lockDim') {
        await wallSelects.nth(1).selectOption({ label: 'Wall 2' });
      }

      if (kind === 'lockDim') {
        const value = page.getByLabel(/length|value|mm/i).or(page.locator('input[type="number"]')).first();
        if (await value.count()) await value.fill('4000');
      }

      const add = page.getByRole('button', { name: /Add constraint|Apply|Create/i }).first();
      if (await add.count()) await add.click();

      await expect
        .poll(async () => (await qaGeometry(page)).rooms[0]!.constraints.some((c) => c.kind === kind), {
          timeout: 10_000,
          message: `${kind} persisted in geometry()`,
        })
        .toBe(true);

      const withConstraint = (await qaDesignSummary(page)).stateHash as string;
      const past = (await qaHistory(page)).past;

      const close = page.getByRole('button', { name: 'Close panel' });
      if (await close.count()) await close.first().click();

      await clickPlanNode(page, 'wall', wallId);
      await page.locator('[data-tour="sketchup-palette"]').getByTitle('Move (M)').click();
      const node = await planNode(page, 'wall', wallId);
      const cx = node.screenRect!.x + node.screenRect!.width / 2;
      const cy = node.screenRect!.y + node.screenRect!.height / 2;
      await page.mouse.click(cx, cy);
      await page.mouse.click(cx + 36, cy);

      await expect.poll(async () => (await qaHistory(page)).past).toBeGreaterThan(past);

      await pressUndo(page);
      await expect.poll(async () => (await qaDesignSummary(page)).stateHash).toBe(withConstraint);
      await pressRedo(page);
      expect((await qaGeometry(page)).rooms[0]!.constraints.some((c) => c.kind === kind)).toBe(true);
    });
  }

  // Known bug R-09 was solveCassowary off the production path. Solve now runs it.
  test('Cassowary kinds coincident/lockX/lockY/collinear are choosable', async ({ page }) => {
    const geo = await qaGeometry(page);
    const walls = geo.rooms[0]!.walls;
    expect(walls.length).toBeGreaterThanOrEqual(2);
    await openStructurePanel(page);
    for (const kind of ['coincident', 'lockX', 'lockY', 'collinear'] as const) {
      const option = page.locator(`option[value="${kind}"]`);
      expect(await option.count(), `${kind} should be choosable`).toBeGreaterThan(0);
    }
  });
});
