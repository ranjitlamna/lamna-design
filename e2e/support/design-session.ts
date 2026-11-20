import { expect, type Page } from '@playwright/test';
import type { DesignState } from '@lamna/types';
import { blockOnboardingTour, login, setupAuthMocks, setupDesignApiFallback } from '../helpers/mock-api';
import { mockDesignState } from './fixture-design';
import { mockPersistedDesign, type PersistedDesign } from './persistence-mocks';
import {
  qaDesignSummary,
  qaPlan,
  qaScreenPoint,
  waitForQaInspector,
  waitForSceneStable,
  type QaPlanNode,
} from './inspector';
import { clickModuleOnCanvas } from './interactions';

/** Register mocks for a fixture design (call before `openDesign`). */
export async function mockFixtureDesign(
  page: Page,
  designId: string,
  state: DesignState,
  opts: { persisted?: boolean } = {}
): Promise<PersistedDesign | null> {
  await blockOnboardingTour(page);
  await setupDesignApiFallback(page);
  await setupAuthMocks(page);
  let store: PersistedDesign | null = null;
  if (opts.persisted) store = await mockPersistedDesign(page, designId, state);
  else await mockDesignState(page, designId, state);
  await login(page);
  return store;
}

/**
 * Hold design PUT/PATCH requests open (never answered) so autosave cannot complete.
 * Returns a counter of held requests. Register after `mockFixtureDesign` so it wins.
 */
export async function holdDesignSaves(page: Page, designId: string): Promise<{ held: number }> {
  const stats = { held: 0 };
  await page.route(`**/api/v1/designs/${designId}`, async (route) => {
    const method = route.request().method();
    if (method === 'PUT' || method === 'PATCH') {
      stats.held += 1;
      return;
    }
    await route.fallback();
  });
  return stats;
}

/** Navigate to the design, wait for inspector + plan + 3D scene to settle. */
export async function openDesign(
  page: Page,
  designId: string,
  expect3dModules?: number
): Promise<void> {
  await page.goto(`/design/${designId}`);
  await waitForQaInspector(page, 60_000);
  await page.getByTestId('three').locator('canvas').waitFor({ state: 'visible', timeout: 60_000 });
  await expect.poll(async () => (await page.evaluate(() => {
    const api = (window as unknown as { __lamnaQA?: { canvases(): string[] } }).__lamnaQA;
    return api?.canvases() ?? [];
  })).includes('main'), { timeout: 30_000 }).toBe(true);
  if (expect3dModules != null) {
    await expect
      .poll(
        () =>
          page.evaluate(() => {
            const api = (window as unknown as {
              __lamnaQA?: { scene: { counts(c: string): { byModuleId: Record<string, number> } } };
            }).__lamnaQA;
            return Object.keys(api?.scene.counts('main').byModuleId ?? {}).length;
          }),
        { timeout: 60_000 }
      )
      .toBe(expect3dModules);
  }
  await waitForSceneStable(page, 'main');
}

export async function planNode(page: Page, kind: QaPlanNode['kind'], id: string): Promise<QaPlanNode> {
  let found: QaPlanNode | undefined;
  await expect
    .poll(async () => {
      found = (await qaPlan(page)).find((n) => n.kind === kind && n.id === id && n.visible);
      return Boolean(found?.screenRect);
    }, { timeout: 20_000, message: `plan node ${kind}:${id} with screenRect` })
    .toBe(true);
  return found!;
}

function rectCenter(r: { x: number; y: number; width: number; height: number }) {
  return { x: r.x + r.width / 2, y: r.y + r.height / 2 };
}

/** Fail fast when a plan point is clipped by the split layout (the click would land on another pane). */
async function assertInsidePlanPane(page: Page, pt: { x: number; y: number }, what: string): Promise<void> {
  const pane = await page.getByTestId('plan').boundingBox();
  if (!pane) throw new Error('plan pane not visible');
  const inside = pt.x > pane.x && pt.x < pane.x + pane.width && pt.y > pane.y && pt.y < pane.y + pane.height;
  if (!inside) {
    throw new Error(`${what} at (${Math.round(pt.x)}, ${Math.round(pt.y)}) is outside the plan pane ${JSON.stringify(pane)}`);
  }
}

/** Real mouse click at the centre of a plan node's on-screen rect. */
export async function clickPlanNode(
  page: Page,
  kind: QaPlanNode['kind'],
  id: string,
  opts: { shift?: boolean; offset?: { x: number; y: number } } = {}
): Promise<void> {
  const node = await planNode(page, kind, id);
  const c = rectCenter(node.screenRect!);
  const x = c.x + (opts.offset?.x ?? 0);
  const y = c.y + (opts.offset?.y ?? 0);
  await assertInsidePlanPane(page, { x, y }, `${kind}:${id}`);
  if (opts.shift) await page.keyboard.down('Shift');
  await page.mouse.click(x, y);
  if (opts.shift) await page.keyboard.up('Shift');
}

/** Real mouse drag of a plan node by a screen-pixel delta. */
export async function dragPlanNode(
  page: Page,
  kind: QaPlanNode['kind'],
  id: string,
  dxPx: number,
  dyPx: number
): Promise<void> {
  const node = await planNode(page, kind, id);
  const c = rectCenter(node.screenRect!);
  await assertInsidePlanPane(page, c, `${kind}:${id}`);
  await assertInsidePlanPane(page, { x: c.x + dxPx, y: c.y + dyPx }, `${kind}:${id} drop point`);
  await page.mouse.move(c.x, c.y);
  await page.mouse.down();
  const steps = 12;
  for (let i = 1; i <= steps; i++) {
    await page.mouse.move(c.x + (dxPx * i) / steps, c.y + (dyPx * i) / steps);
  }
  await page.mouse.up();
}

/** Wait until the 3D inspector can project a module, then click it in the main canvas. */
export async function clickModuleIn3d(page: Page, moduleId: string): Promise<void> {
  await expect
    .poll(async () => (await qaScreenPoint(page, 'main', moduleId)) != null, {
      timeout: 20_000,
      message: `screenPoint for ${moduleId}`,
    })
    .toBe(true);
  await clickModuleOnCanvas(page, moduleId);
}

/** Wait until the design store revision stops changing and return the summary. */
export async function settledSummary(page: Page) {
  await waitForSceneStable(page, 'main');
  return qaDesignSummary(page) as Promise<{ stateHash: string; modules: number; revision: number; walls: number }>;
}

/** Move keyboard focus off any input so global shortcuts (Ctrl+Z, Delete) reach the window handler. */
export async function blurInputs(page: Page): Promise<void> {
  await page.evaluate(() => (document.activeElement as HTMLElement | null)?.blur?.());
}

export async function pressUndo(page: Page): Promise<void> {
  await blurInputs(page);
  await page.keyboard.press('Control+z');
}

export async function pressRedo(page: Page, variant: 'y' | 'shift-z' = 'y'): Promise<void> {
  await blurInputs(page);
  await page.keyboard.press(variant === 'y' ? 'Control+y' : 'Control+Shift+z');
}

/** Open a dock panel through the command palette (Ctrl+K), the same path a keyboard user takes. */
export async function openPanelViaPalette(page: Page, label: string): Promise<void> {
  await blurInputs(page);
  await page.keyboard.press('Control+k');
  const input = page.getByPlaceholder(/Type a command|command, tool, or jump/i);
  await input.waitFor({ state: 'visible', timeout: 10_000 });
  await input.fill(label);
  await page.keyboard.press('Enter');
  await expect(input).toBeHidden({ timeout: 10_000 });
}
