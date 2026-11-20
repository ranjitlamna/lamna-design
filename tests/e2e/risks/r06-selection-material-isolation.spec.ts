/**
 * R-06 — selecting one module must highlight only that module; a cached / shared
 * material instance must never be mutated to show a highlight; clearing the selection
 * must leave no stale emissive behind.
 *
 * Oracle: `__lamnaQA.scene.objects('main')` material snapshots (uuid + emissive) for
 * meshes tagged `userData.lamnaModuleId`. All modules use the same material so the
 * Preview3D `mat()` cache hands every module the same MeshStandardMaterial instance.
 */
import type { Page } from '@playwright/test';
import type { DesignState, Module } from '@lamna/types';
import { baseModule, designFromRooms, rectRoom } from '../../../fixtures/helpers';
import { test, expect } from '../../../e2e/support/base-test';
import { clickModuleIn3d, mockFixtureDesign, openDesign } from '../../../e2e/support/design-session';
import {
  gizmoPadsNear,
  litModuleIds,
  moduleUnionBox,
  sharedMutatedMaterials,
} from '../../../e2e/support/highlight';
import { qaObjects, qaSelection, waitForSceneStable } from '../../../e2e/support/inspector';

const IDS = ['iso-a', 'iso-b', 'iso-c'] as const;
const SELECTED = 'iso-b';

/** Closed box mesh (metres, centred) — 8 verts / 12 tris, the minimal `importMeshGeometry`. */
function boxImportMesh(wMm: number, hMm: number, dMm: number): NonNullable<Module['importMeshGeometry']> {
  const [x, y, z] = [wMm / 2000, hMm / 2000, dMm / 2000];
  const positions = [
    -x, -y, -z, x, -y, -z, x, y, -z, -x, y, -z,
    -x, -y, z, x, -y, z, x, y, z, -x, y, z,
  ];
  const index = [
    0, 2, 1, 0, 3, 2, // back (-Z)
    4, 5, 6, 4, 6, 7, // front (+Z)
    0, 4, 7, 0, 7, 3, // left (-X)
    1, 2, 6, 1, 6, 5, // right (+X)
    3, 7, 6, 3, 6, 2, // top (+Y)
    0, 1, 5, 0, 5, 4, // bottom (-Y)
  ];
  return { positions, index };
}

function isolationDesign(kind: 'panels' | 'importMesh'): DesignState {
  const modules = IDS.map((id, i) =>
    baseModule(id, 400 + i * 1000, 300, {
      name: id,
      material: 'mdf-18',
      ...(kind === 'importMesh' ? { importMeshGeometry: boxImportMesh(600, 720, 580) } : {}),
    })
  );
  return designFromRooms(`R-06 ${kind}`, [
    rectRoom({ id: 'iso', name: 'Isolation room', originX: 0, originY: 0, width: 3600, depth: 2400, modules }),
  ]);
}

async function mainObjects(page: Page) {
  return qaObjects(page, 'main', { visibleOnly: true });
}

async function selectIn3d(page: Page, id: string) {
  await clickModuleIn3d(page, id);
  await expect
    .poll(async () => (await qaSelection(page)).designStoreIds as string[], { message: `${id} selected from 3D` })
    .toContain(id);
  await waitForSceneStable(page, 'main');
}

async function clearSelection(page: Page) {
  const canvas = await page.getByTestId('three').locator('canvas').boundingBox();
  if (canvas) await page.mouse.move(canvas.x + 8, canvas.y + 8);
  await page.keyboard.press('Escape');
  await expect
    .poll(async () => {
      const s = await qaSelection(page);
      return (s.designStoreIds as string[]).filter((id) => (IDS as readonly string[]).includes(id)).length === 0 &&
        (s.workspaceSelection as { kind: string }).kind === 'none';
    }, { message: 'selection cleared' })
    .toBe(true);
  await waitForSceneStable(page, 'main');
}

test.describe('R-06 selection material isolation — panelsOf modules', () => {
  test.beforeEach(async ({ page }) => {
    await mockFixtureDesign(page, 'e2e-r06-panels', isolationDesign('panels'));
    await openDesign(page, 'e2e-r06-panels', IDS.length);
  });

  test('only the selected module is highlighted and no shared material is mutated', async ({ page }) => {
    const baseline = await mainObjects(page);
    expect(litModuleIds(baseline), 'no module highlighted before selection').toEqual([]);

    await selectIn3d(page, SELECTED);
    const objs = await mainObjects(page);

    expect(litModuleIds(objs).filter((id) => id !== SELECTED), 'non-selected modules lit').toEqual([]);
    expect(sharedMutatedMaterials(objs, SELECTED), 'shared material uuids mutated').toEqual([]);
    for (const id of IDS) {
      const box = moduleUnionBox(objs, id);
      expect(box, `${id} has tagged meshes`).not.toBeNull();
      const pads = gizmoPadsNear(objs, box!);
      if (id === SELECTED) expect(pads.length, 'selected module shows its W/H/D grip pads').toBe(6);
      else expect(pads.length, `${id} shows no grip pads`).toBe(0);
    }

    await clearSelection(page);
    const after = await mainObjects(page);
    expect(litModuleIds(after), 'no stale emissive after clearing selection').toEqual([]);
    expect(gizmoPadsNear(after, moduleUnionBox(after, SELECTED)!).length, 'grip pads removed').toBe(0);
  });
});

test.describe('R-06 selection material isolation — carcass (importMesh) modules', () => {
  test.beforeEach(async ({ page }) => {
    await mockFixtureDesign(page, 'e2e-r06-carcass', isolationDesign('importMesh'));
    await openDesign(page, 'e2e-r06-carcass', IDS.length);
  });

  test('face pick on one carcass highlights only that carcass', async ({ page }) => {
    expect(litModuleIds(await mainObjects(page)), 'no module highlighted before selection').toEqual([]);

    await selectIn3d(page, SELECTED);
    const kind = ((await qaSelection(page)).workspaceSelection as { kind: string }).kind;
    expect(['module-face', 'module-door-leaf'], 'carcass click picks a face or door leaf').toContain(kind);
    const objs = await mainObjects(page);
    expect(litModuleIds(objs), 'selected carcass shows a face highlight').toContain(SELECTED);
    test.info().annotations.push({
      type: 'evidence',
      description: JSON.stringify({ selection: kind, lit: litModuleIds(objs), shared: sharedMutatedMaterials(objs, SELECTED) }),
    });

    expect(litModuleIds(objs), 'only the selected carcass is lit').toEqual([SELECTED]);
    expect(sharedMutatedMaterials(objs, SELECTED), 'shared material uuids mutated').toEqual([]);
  });

  test('clearing the selection leaves no stale emissive on carcasses', async ({ page }) => {
    const docOrigin = () => page.evaluate(() => performance.timeOrigin);
    const origin = await docOrigin();
    await selectIn3d(page, SELECTED);
    const picked = (await qaSelection(page)).workspaceSelection;
    const litSelected = litModuleIds(await mainObjects(page));
    expect(litSelected, 'selected carcass shows a face highlight').toContain(SELECTED);
    await clearSelection(page);
    expect(await docOrigin(), 'no page reload between pick and clear (would reset the material cache)').toBe(origin);
    test.info().annotations.push({
      type: 'evidence',
      description: JSON.stringify({ picked, litSelected, litAfterClear: litModuleIds(await mainObjects(page)) }),
    });

    await expect
      .poll(async () => litModuleIds(await mainObjects(page)), { timeout: 5_000, message: 'no stale emissive' })
      .toEqual([]);
  });
});
