/**
 * R-20 — one real UI gesture must equal exactly one undo step and one redo step.
 * Oracles: `__lamnaQA.store.designSummary().stateHash` before / after the gesture and
 * `__lamnaQA.store.history()` depth (zundo past/future entries).
 * Shortcuts: Ctrl+Z (undo), Ctrl+Y and Ctrl+Shift+Z (redo) — `web/src/hooks/useKeyboardShortcuts.ts`.
 *
 * Autosave PUTs are held open in the atomicity block so the 6 s autosave → hydrate cycle
 * cannot race the undo assertions; the last block exercises that cycle on purpose.
 */
import type { Page } from '@playwright/test';
import { MODULAR_KITCHEN_STATE } from '../../../fixtures/modular-kitchen';
import { test, expect } from '../../../e2e/support/base-test';
import {
  clickPlanNode,
  dragPlanNode,
  holdDesignSaves,
  mockFixtureDesign,
  openDesign,
  pressRedo,
  pressUndo,
  settledSummary,
} from '../../../e2e/support/design-session';
import { qaGeometry, qaHistory, qaSelection, qaSummary } from '../../../e2e/support/inspector';

const DESIGN_ID = 'e2e-r20-undo';
const KITCHEN_MODULES = MODULAR_KITCHEN_STATE.rooms[0]!.modules.length;

async function expectHash(page: Page, hash: string, label: string) {
  await expect.poll(async () => (await qaSummary(page)).stateHash, { timeout: 5_000, message: label }).toBe(hash);
}

/** Undo once must restore `pre`; both redo shortcuts must restore `post`. */
async function assertOneGestureOneStep(page: Page, pre: string, post: string, pastBefore: number): Promise<void> {
  expect((await qaHistory(page)).past, 'gesture adds exactly one history entry').toBe(pastBefore + 1);
  await pressUndo(page);
  await expectHash(page, pre, 'one Ctrl+Z restores pre-gesture state');
  await pressRedo(page, 'y');
  await expectHash(page, post, 'Ctrl+Y restores post-gesture state');
  await pressUndo(page);
  await expectHash(page, pre, 'second Ctrl+Z restores pre-gesture state');
  await pressRedo(page, 'shift-z');
  await expectHash(page, post, 'Ctrl+Shift+Z restores post-gesture state');
  expect((await qaHistory(page)).past).toBe(pastBefore + 1);
}

async function selectInPlan(page: Page, moduleId: string) {
  await clickPlanNode(page, 'module', moduleId);
  await expect
    .poll(async () => (await qaSelection(page)).designStoreIds as string[], { message: `${moduleId} selected` })
    .toContain(moduleId);
}

test.describe('R-20 undo atomicity', () => {
  test.beforeEach(async ({ page }) => {
    await mockFixtureDesign(page, DESIGN_ID, MODULAR_KITCHEN_STATE, { persisted: true });
    await holdDesignSaves(page, DESIGN_ID);
    await openDesign(page, DESIGN_ID, KITCHEN_MODULES);
  });

  test('plan drag of a module is one undo step', async ({ page }) => {
    const pre = await settledSummary(page);
    const { past } = await qaHistory(page);
    const before = (await qaGeometry(page)).rooms[0]!.modules.find((m) => m.id === 'k-base-2')!;

    await dragPlanNode(page, 'module', 'k-base-2', 0, 90);
    await expect
      .poll(async () => {
        const m = (await qaGeometry(page)).rooms[0]!.modules.find((x) => x.id === 'k-base-2')!;
        return m.x !== before.x || m.y !== before.y;
      }, { message: 'module moved after drag' })
      .toBe(true);
    const post = await settledSummary(page);
    expect(post.stateHash).not.toBe(pre.stateHash);

    await assertOneGestureOneStep(page, pre.stateHash, post.stateHash, past);
  });

  test('Delete key on a selected module is one undo step', async ({ page }) => {
    const pre = await settledSummary(page);
    await selectInPlan(page, 'k-base-2');
    const { past } = await qaHistory(page);
    await page.keyboard.press('Delete');
    await expect.poll(async () => (await qaSummary(page)).modules).toBe(KITCHEN_MODULES - 1);
    const post = await settledSummary(page);

    await assertOneGestureOneStep(page, pre.stateHash, post.stateHash, past);
    expect((await qaSummary(page)).modules).toBe(KITCHEN_MODULES - 1);
  });

  test('Add from catalog (Components tray) is one undo step', async ({ page }) => {
    const pre = await settledSummary(page);
    const { past } = await qaHistory(page);
    await page.getByTestId('sketchup-tray-components').click();
    const card = page.getByTitle('Add to room origin').filter({ hasText: 'Base 600 mm · 1-door' }).first();
    await expect(card).toBeEnabled({ timeout: 15_000 });
    await card.click();
    await expect.poll(async () => (await qaSummary(page)).modules).toBe(KITCHEN_MODULES + 1);
    const post = await settledSummary(page);

    await assertOneGestureOneStep(page, pre.stateHash, post.stateHash, past);
  });

  test('Pattern array (3 × 1) is one undo step', async ({ page }) => {
    const pre = await settledSummary(page);
    await selectInPlan(page, 'k-base-2');
    const { past } = await qaHistory(page);
    await page.getByRole('button', { name: 'More tools' }).click();
    await page.getByTestId('sketchup-pattern-array').click();
    const dialog = page.getByRole('dialog').filter({ hasText: 'Pattern array' });
    await expect(dialog).toBeVisible();
    await dialog.getByLabel('Columns (total)').fill('3');
    await dialog.getByLabel('Rows (total)').fill('1');
    await dialog.getByLabel('Spacing X (mm)').fill('950');
    await dialog.getByRole('button', { name: 'Apply' }).click();
    await expect(dialog).toBeHidden();
    await expect.poll(async () => (await qaSummary(page)).modules).toBe(KITCHEN_MODULES + 2);
    const post = await settledSummary(page);

    await assertOneGestureOneStep(page, pre.stateHash, post.stateHash, past);
  });
});

test.describe('R-20 undo after autosave', () => {
  test.beforeEach(async ({ page }) => {
    await mockFixtureDesign(page, DESIGN_ID, MODULAR_KITCHEN_STATE, { persisted: true });
    await openDesign(page, DESIGN_ID, KITCHEN_MODULES);
  });

  test('Ctrl+Z still undoes the last gesture once autosave has completed', async ({ page }) => {
    test.setTimeout(90_000);
    const pre = await settledSummary(page);
    await selectInPlan(page, 'k-base-2');
    const saves = { ok: 0 };
    page.on('response', (r) => {
      if (r.url().includes(`/api/v1/designs/${DESIGN_ID}`) && r.request().method() === 'PUT' && r.ok()) saves.ok += 1;
    });
    await page.keyboard.press('Delete');
    await expect.poll(async () => (await qaSummary(page)).modules).toBe(KITCHEN_MODULES - 1);
    const post = await settledSummary(page);
    await expect.poll(() => saves.ok, { timeout: 45_000, message: 'autosave PUT completed' }).toBeGreaterThan(0);
    await expect.poll(async () => (await qaSummary(page)).stateHash, { message: 'saved state kept' }).toBe(post.stateHash);

    expect((await qaHistory(page)).past, 'undo history survives autosave').toBeGreaterThan(0);
    await pressUndo(page);
    await expectHash(page, pre.stateHash, 'Ctrl+Z after autosave restores pre-gesture state');
  });
});
