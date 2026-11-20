/**
 * R-10 — the same geometry stored as top-level `rooms` and as `floors[].rooms`
 * (`asFloorsLayout`) must render identically. Hydrate copies a floors-only
 * file onto `state.rooms` so the viewport has a room. Plan and 3D show the
 * active room (the first room on load), so the oracle is that room, not
 * every room in a multi-room file.
 *
 * Oracles: `__lamnaQA.plan()` and `__lamnaQA.scene.counts('main').byModuleId`.
 */
import type { Page } from '@playwright/test';
import type { DesignState } from '@lamna/types';
import { FIXTURE_CATALOG, asFloorsLayout } from '../../../fixtures';
import { test, expect } from '../../../e2e/support/base-test';
import { mockFixtureDesign, openDesign } from '../../../e2e/support/design-session';
import { mockDesignState } from '../../../e2e/support/fixture-design';
import { qaCounts, qaPlan, waitForSceneStable } from '../../../e2e/support/inspector';

type ParitySnapshot = {
  planKinds: Record<string, number>;
  planIds: Record<string, string[]>;
  moduleIds3d: string[];
};

async function snapshot(page: Page): Promise<ParitySnapshot> {
  const nodes = (await qaPlan(page)).filter((n) => n.visible);
  const planKinds: Record<string, number> = {};
  const planIds: Record<string, string[]> = {};
  for (const n of nodes) {
    planKinds[n.kind] = (planKinds[n.kind] ?? 0) + 1;
    (planIds[n.kind] ??= []).push(n.id);
  }
  for (const k of Object.keys(planIds)) planIds[k]!.sort();
  const moduleIds3d = Object.keys((await qaCounts(page, 'main')).byModuleId).sort();
  return { planKinds, planIds, moduleIds3d };
}

function viewportModuleCount(state: DesignState): number {
  // Plan and 3D show the active room. On load that is the first top-level room.
  const room = state.rooms?.[0];
  return room ? room.modules.filter((m) => !m.hidden).length : 0;
}

const CASES = ['modular-kitchen', 'apartment-2bhk', 'wardrobe'] as const;

test.describe('R-10 twin fixture parity (rooms vs floors[].rooms)', () => {
  test.describe.configure({ timeout: 180_000 });
  for (const name of CASES) {
    test(`${name}: plan + 3D identical for both layouts`, async ({ page }) => {
      const state = FIXTURE_CATALOG[name]!;
      const roomsId = `e2e-r10-${name}-rooms`;
      const floorsId = `e2e-r10-${name}-floors`;
      await mockFixtureDesign(page, roomsId, state);
      await mockDesignState(page, floorsId, asFloorsLayout(state));

      await openDesign(page, roomsId, viewportModuleCount(state));
      await expect
        .poll(async () => (await snapshot(page)).planKinds.module ?? 0, { message: 'rooms layout plan modules' })
        .toBeGreaterThan(0);
      const reference = await snapshot(page);
      expect(reference.moduleIds3d.length, 'rooms layout renders the active room in 3D').toBe(
        viewportModuleCount(state)
      );

      await openDesign(page, floorsId);
      await waitForSceneStable(page, 'main');
      await expect
        .poll(() => snapshot(page), { timeout: 20_000, message: 'floors layout matches rooms layout' })
        .toEqual(reference);
    });
  }
});
