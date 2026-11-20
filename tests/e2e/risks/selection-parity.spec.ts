/**
 * Selection parity — a selection made in one view must be reflected in the other.
 *  - 2D plan click → `selection().consistent`, the 3D W/H/D grip pads appear on that module only.
 *  - 3D canvas click → the plan node is drawn with the selection stroke; others are not.
 *
 * Oracles: `__lamnaQA.selection()`, `__lamnaQA.scene.objects('main')` (grip pads =
 * PlaneGeometry + MeshBasicMaterial on the module box) and `__lamnaQA.plan()` `renderedStroke`
 * (the stroke the Konva shape actually draws).
 */
import type { Page } from '@playwright/test';
import type { DesignState } from '@lamna/types';
import { baseModule, designFromRooms, rectRoom } from '../../../fixtures/helpers';
import { test, expect } from '../../../e2e/support/base-test';
import { clickModuleIn3d, clickPlanNode, mockFixtureDesign, openDesign } from '../../../e2e/support/design-session';
import { gizmoPadsNear, moduleUnionBox } from '../../../e2e/support/highlight';
import { qaObjects, qaPlan, qaSelection, waitForSceneStable } from '../../../e2e/support/inspector';

const DESIGN_ID = 'e2e-selection-parity';
const IDS = ['par-a', 'par-b', 'par-c'] as const;

function parityDesign(): DesignState {
  const modules = IDS.map((id, i) => baseModule(id, 100 + i * 700, 200, { name: id }));
  return designFromRooms('Selection parity', [
    rectRoom({ id: 'par', name: 'Parity room', originX: 0, originY: 0, width: 2400, depth: 2000, modules }),
  ]);
}

async function planStrokes(page: Page): Promise<Record<string, string>> {
  const nodes = (await qaPlan(page)).filter((n) => n.kind === 'module' && (IDS as readonly string[]).includes(n.id));
  return Object.fromEntries(
    nodes.map((n) => [n.id, n.renderedStroke ? `${n.renderedStroke.stroke}/${n.renderedStroke.strokeWidth}` : 'none'])
  );
}

async function gizmoPadCounts(page: Page): Promise<Record<string, number>> {
  const objs = await qaObjects(page, 'main', { visibleOnly: true });
  return Object.fromEntries(IDS.map((id) => [id, gizmoPadsNear(objs, moduleUnionBox(objs, id)!).length]));
}

test.describe('Selection parity 2D ↔ 3D', () => {
  test.beforeEach(async ({ page }) => {
    await mockFixtureDesign(page, DESIGN_ID, parityDesign());
    await openDesign(page, DESIGN_ID, IDS.length);
  });

  test('select in 2D → consistent selection and 3D highlight on that module only', async ({ page }) => {
    expect(await gizmoPadCounts(page), 'no 3D highlight before selection').toEqual({ 'par-a': 0, 'par-b': 0, 'par-c': 0 });

    await clickPlanNode(page, 'module', 'par-b');
    await expect
      .poll(async () => (await qaSelection(page)).designStoreIds as string[], { message: 'par-b selected in plan' })
      .toContain('par-b');
    const sel = await qaSelection(page);
    expect(sel.consistent, `workspace vs design store selection ${JSON.stringify(sel)}`).toBe(true);
    expect(sel.workspaceSelection).toMatchObject({ kind: 'module', id: 'par-b' });

    await waitForSceneStable(page, 'main');
    await expect
      .poll(() => gizmoPadCounts(page), { timeout: 10_000, message: '3D grip pads only on par-b' })
      .toEqual({ 'par-a': 0, 'par-b': 6, 'par-c': 0 });
  });

  test('select in 3D → plan draws the selection on that module only', async ({ page }) => {
    const before = await planStrokes(page);
    expect(Object.keys(before).sort(), 'all modules drawn in plan').toEqual([...IDS]);
    expect(new Set(Object.values(before)).size, 'unselected modules share one stroke').toBe(1);

    await clickModuleIn3d(page, 'par-c');
    await expect
      .poll(async () => (await qaSelection(page)).designStoreIds as string[], { message: 'par-c selected in 3D' })
      .toContain('par-c');
    const sel = await qaSelection(page);
    expect(sel.consistent, `workspace vs design store selection ${JSON.stringify(sel)}`).toBe(true);

    await expect
      .poll(async () => {
        const s = await planStrokes(page);
        return {
          aUnchanged: s['par-a'] === before['par-a'],
          bUnchanged: s['par-b'] === before['par-b'],
          cHighlighted: s['par-c'] !== before['par-c'],
        };
      }, { timeout: 10_000, message: 'plan stroke reflects 3D selection' })
      .toEqual({ aUnchanged: true, bUnchanged: true, cHighlighted: true });
    const nodes = await qaPlan(page);
    expect(nodes.filter((n) => n.kind === 'module' && n.selected).map((n) => n.id)).toEqual(['par-c']);
  });
});
