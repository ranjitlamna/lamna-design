/**
 * One-shot exploratory charter run (QA-EXP-RUN). Tagged @nightly so the
 * default regression gate does not pick it up. Findings are appended to
 * qa/reports/exploratory/2026-11-10-run.jsonl.
 */
import fs from 'node:fs';
import path from 'node:path';
import { expect, test, type Page } from '../../e2e/support/base-test';
import { blockOnboardingTour, login, setupAuthMocks, setupDesignApiFallback } from '../../e2e/helpers/mock-api';
import { baseModule, designFromRooms, rectRoom } from '../../fixtures/helpers';
import { MODULAR_KITCHEN_STATE } from '../../fixtures/modular-kitchen';
import {
  blurInputs,
  clickPlanNode,
  holdDesignSaves,
  mockFixtureDesign,
  openDesign,
  pressUndo,
  settledSummary,
} from '../../e2e/support/design-session';
import { qaPlan, qaRendererStats, qaSummary } from '../../e2e/support/inspector';
import { designApiPayload } from '../../e2e/support/fixture-design';
import type { DesignState } from '@lamna/types';

const LOG = path.resolve('qa/reports/exploratory/2026-11-10-run.jsonl');

function record(entry: Record<string, unknown>) {
  fs.mkdirSync(path.dirname(LOG), { recursive: true });
  fs.appendFileSync(LOG, `${JSON.stringify({ at: new Date().toISOString(), ...entry })}\n`);
}

async function openCommand(page: Page, query: string, item: string) {
  await page.keyboard.press('Control+k');
  const dialog = page.getByRole('dialog');
  await dialog.getByPlaceholder('Type a command, tool, or jump…').fill(query);
  await dialog.getByText(item, { exact: true }).click();
}

test.describe('@nightly exploratory charters 2026-11-10', () => {
  test('kitchen-l-cutlist', async ({ page }) => {
    test.setTimeout(120_000);
    await mockFixtureDesign(page, 'e2e-exp-kitchen', MODULAR_KITCHEN_STATE);
    await openDesign(page, 'e2e-exp-kitchen', 5);
    const summary = await qaSummary(page);
    await openCommand(page, 'Cutlist', 'Toggle Cutlist panel');
    const panel = page.getByTestId('cutlist-panel');
    await expect(panel).toBeVisible({ timeout: 15_000 });
    const rows = await panel.locator('tbody tr').count();
    await page.getByTestId('cutlist-tab-nesting').click();
    await expect(page.getByTestId('nest-stock-sizes')).toBeVisible();
    record({
      charter: 'kitchen-l-cutlist',
      modules: summary.modules,
      cutlistRows: rows,
      rowsAtLeastModules: rows >= summary.modules,
    });
    expect(rows, 'cutlist rows cover the modules').toBeGreaterThanOrEqual(summary.modules);
  });

  test('undo-stress', async ({ page }) => {
    test.setTimeout(120_000);
    await mockFixtureDesign(page, 'e2e-exp-undo', MODULAR_KITCHEN_STATE);
    await holdDesignSaves(page, 'e2e-exp-undo');
    await openDesign(page, 'e2e-exp-undo', 5);
    const restored: boolean[] = [];
    for (let i = 0; i < 5; i++) {
      const before = await settledSummary(page);
      await clickPlanNode(page, 'module', 'k-base-2');
      await page.keyboard.press('Delete');
      await expect.poll(async () => (await qaSummary(page)).modules).toBe(before.modules - 1);
      await pressUndo(page);
      await expect.poll(async () => (await qaSummary(page)).stateHash).toBe(before.stateHash);
      restored.push((await qaSummary(page)).stateHash === before.stateHash);
    }
    record({ charter: 'undo-stress', cycles: restored.length, allRestored: restored.every(Boolean) });
  });

  test('curved-walls-openings', async ({ page }) => {
    test.setTimeout(120_000);
    const state = designFromRooms('Arc charter', [
      rectRoom({
        id: 'arc-room',
        name: 'Arc room',
        originX: 0,
        originY: 0,
        width: 4000,
        depth: 3000,
        modules: [baseModule('arc-mod', 400, 400)],
      }),
    ]);
    await mockFixtureDesign(page, 'e2e-exp-arc', state);
    await openDesign(page, 'e2e-exp-arc', 1);
    const before = (await qaPlan(page)).filter((n) => n.kind === 'wall').length;
    await openCommand(page, 'Arc wall', 'Arc wall');
    const canvas = page.getByTestId('plan').locator('canvas').first();
    const pane = await canvas.boundingBox();
    expect(pane).toBeTruthy();
    await page.mouse.click(pane!.x + 36, pane!.y + 36);
    await page.mouse.click(pane!.x + pane!.width * 0.72, pane!.y + 48);
    const vcb = page.getByLabel('Measurements input');
    await vcb.fill('1500');
    await vcb.press('Enter');
    await page.waitForTimeout(300);
    const afterArc = (await qaPlan(page)).filter((n) => n.kind === 'wall').length;

    await blurInputs(page);
    await openCommand(page, 'Door', 'Door');
    await page.mouse.click(pane!.x + pane!.width * 0.5, pane!.y + pane!.height * 0.22);
    await blurInputs(page);
    await openCommand(page, 'Window', 'Window');
    await page.mouse.click(pane!.x + pane!.width * 0.5, pane!.y + pane!.height * 0.78);
    await page.waitForTimeout(300);
    const plan = await qaPlan(page);
    const doors = plan.filter((n) => n.kind === 'door').length;
    const windows = plan.filter((n) => n.kind === 'window').length;
    record({
      charter: 'curved-walls-openings',
      wallsBefore: before,
      wallsAfterArc: afterArc,
      arcAdded: afterArc > before,
      doors,
      windows,
    });
    expect(afterArc, 'arc tool commits a wall').toBeGreaterThan(before);
    expect(doors, 'door tool places a door').toBeGreaterThan(0);
    expect(windows, 'window tool places a window').toBeGreaterThan(0);
  });

  test('material-heavy-room', async ({ page }) => {
    test.setTimeout(180_000);
    const modules = Array.from({ length: 20 }, (_, i) =>
      baseModule(`mat-${i}`, 200 + (i % 5) * 700, 200 + Math.floor(i / 5) * 700)
    );
    const state = designFromRooms('Materials', [
      rectRoom({
        id: 'hall',
        name: 'Hall',
        originX: 0,
        originY: 0,
        width: 5000,
        depth: 4000,
        modules,
      }),
    ]);
    await mockFixtureDesign(page, 'e2e-exp-mat', state);
    await openDesign(page, 'e2e-exp-mat', 20);
    await page.getByRole('button', { name: '3D (2)', exact: true }).click();
    await page.getByRole('button', { name: 'Outliner', exact: true }).click();
    const before = await qaRendererStats(page, 'main');
    for (let i = 0; i < 20; i++) {
      await page.getByTestId(`outliner-module-mat-${i}`).click();
      const field = page.getByRole('textbox', { name: 'Material', exact: true });
      await field.fill(`charter-mat-${i}`);
      await field.press('Tab');
    }
    const mid = await qaRendererStats(page, 'main');
    for (let i = 0; i < 20; i++) {
      await page.getByTestId(`outliner-module-mat-${i}`).click();
      const field = page.getByRole('textbox', { name: 'Material', exact: true });
      await field.fill('mdf-18');
      await field.press('Tab');
    }
    const after = await qaRendererStats(page, 'main');
    record({
      charter: 'material-heavy-room',
      texturesBefore: before.textures,
      texturesMid: mid.textures,
      texturesAfter: after.textures,
      geometriesBefore: before.geometries,
      geometriesAfter: after.geometries,
    });
    // 2026-11-10 charter: textures stayed flat (16) while geometries grew 260 → 266
    // after a 20-material round-trip. Lock the leak bound from tests/perf/leak-cycles.spec.ts.
    expect(after.textures, 'solid-color round-trip does not allocate textures').toBe(before.textures);
    expect(after.geometries, 'geometry stays near baseline after material round-trip').toBeLessThanOrEqual(
      before.geometries * 1.1 + 2
    );
  });

  test('collab-reload', async ({ page }) => {
    test.setTimeout(150_000);
    const designId = 'e2e-exp-collab';
    const store: { revision: number; state: DesignState } = {
      revision: 1,
      state: structuredClone(MODULAR_KITCHEN_STATE),
    };
    const mockDesign = async (p: Page) => {
      await p.route(`**/api/v1/designs/${designId}**`, async (route) => {
        const url = route.request().url();
        if (url.includes('/lock') || url.includes('/versions')) {
          await route.fallback();
          return;
        }
        const method = route.request().method();
        if (method === 'GET') {
          await route.fulfill({
            status: 200,
            contentType: 'application/json',
            body: JSON.stringify(designApiPayload(designId, store.state, store.revision)),
          });
          return;
        }
        if (method === 'PUT' || method === 'PATCH') {
          const body = route.request().postDataJSON() as { state?: DesignState };
          if (body.state) store.state = body.state;
          store.revision += 1;
          await route.fulfill({
            status: 200,
            contentType: 'application/json',
            body: JSON.stringify(designApiPayload(designId, store.state, store.revision)),
          });
          return;
        }
        await route.fallback();
      });
    };

    const boot = async (p: Page) => {
      await blockOnboardingTour(p);
      await setupDesignApiFallback(p);
      await setupAuthMocks(p);
      await mockDesign(p);
      await login(p);
      await openDesign(p, designId, 5);
    };
    await boot(page);
    const pageB = await page.context().newPage();
    await boot(pageB);

    const before = await qaSummary(page);
    await clickPlanNode(page, 'module', 'k-base-2');
    await page.keyboard.press('Delete');
    await expect.poll(async () => (await qaSummary(page)).modules).toBe(before.modules - 1);
    const edited = await qaSummary(page);
    await expect.poll(async () => store.revision, { timeout: 20_000 }).toBeGreaterThan(1);

    await page.reload();
    await pageB.reload();
    await openDesign(page, designId, 4);
    await openDesign(pageB, designId, 4);
    const hashA = (await qaSummary(page)).stateHash;
    const hashB = (await qaSummary(pageB)).stateHash;
    record({
      charter: 'collab-reload',
      editedHash: edited.stateHash,
      hashA,
      hashB,
      bothMatchEdit: hashA === edited.stateHash && hashB === edited.stateHash,
      note: 'Shared mocked REST design. No API process restart (R-03 Y.Doc persistence stays intentional).',
    });
    expect(hashA).toBe(edited.stateHash);
    expect(hashB).toBe(hashA);
    await pageB.close();
  });
});
