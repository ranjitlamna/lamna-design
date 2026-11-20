/**
 * Verifies QA E2E harness: monitor fixture + read-only scene/plan inspector.
 */
import { MODULAR_KITCHEN_STATE } from '../../fixtures/modular-kitchen';
import {
  setupAuthMocks,
  setupWalkthroughDesignMocks,
  setupDesignApiFallback,
  blockOnboardingTour,
  login,
} from '../../e2e/helpers/mock-api';
import { test, expect } from '../../e2e/support/base-test';
import { mockDesignState, QA_INFRA_DESIGN_ID } from '../../e2e/support/fixture-design';
import { qaDesignSummary, qaPlan, qaSelection, waitForQaInspector } from '../../e2e/support/inspector';
import { attachPageMonitor, assertMonitorClean } from '../../e2e/support/monitor';

const kitchenModules = MODULAR_KITCHEN_STATE.rooms[0]!.modules;

test.describe('QA infrastructure', () => {
  test.beforeEach(async ({ page }) => {
    await blockOnboardingTour(page);
    await setupDesignApiFallback(page);
    await setupWalkthroughDesignMocks(page);
    await setupAuthMocks(page);
    await mockDesignState(page, QA_INFRA_DESIGN_ID, MODULAR_KITCHEN_STATE);
    await login(page);
  });

  test('exposes __lamnaQA after design load', async ({ page }) => {
    await page.goto(`/design/${QA_INFRA_DESIGN_ID}`);
    const { version } = await waitForQaInspector(page, 60_000);
    expect(version).toBe(1);
    const summary = await qaDesignSummary(page);
    expect(summary.modules).toBe(kitchenModules.length);
    expect(await qaSelection(page)).toMatchObject({ consistent: expect.any(Boolean) });
  });

  test('inspector API is frozen at every level', async ({ page }) => {
    await page.goto(`/design/${QA_INFRA_DESIGN_ID}`);
    await waitForQaInspector(page, 60_000);
    const frozen = await page.evaluate(() => {
      const api = (window as unknown as { __lamnaQA: { scene: object; store: object } }).__lamnaQA;
      return [Object.isFrozen(api), Object.isFrozen(api.scene), Object.isFrozen(api.store)];
    });
    expect(frozen).toEqual([true, true, true]);
  });

  test('plan() reports 2D plan modules and walls from Konva', async ({ page }) => {
    await page.goto(`/design/${QA_INFRA_DESIGN_ID}`);
    await waitForQaInspector(page, 60_000);
    await expect
      .poll(async () => (await qaPlan(page)).filter((n) => n.kind === 'module').length, { timeout: 20_000 })
      .toBe(kitchenModules.length);

    const nodes = await qaPlan(page);
    const moduleIds = nodes.filter((n) => n.kind === 'module').map((n) => n.id).sort();
    expect(moduleIds).toEqual(kitchenModules.map((m) => m.id).sort());
    expect(nodes.filter((n) => n.kind === 'wall').length).toBe(MODULAR_KITCHEN_STATE.rooms[0]!.walls.length);

    const base = nodes.find((n) => n.id === 'k-base-1')!;
    const fixtureBase = kitchenModules.find((m) => m.id === 'k-base-1')!;
    expect(base.boundsMm.x).toBeCloseTo(fixtureBase.x, 0);
    expect(base.boundsMm.y).toBeCloseTo(fixtureBase.y, 0);
  });
});

test.describe('QA monitor self-test', () => {
  test('captures seeded console.error, pageerror and HTTP 500', async ({ browser, baseURL }) => {
    const page = await browser.newPage();
    const log = attachPageMonitor(page);
    await page.route('**/qa-monitor-selftest', (route) =>
      route.fulfill({ status: 500, contentType: 'text/html', body: '<html><body>fail</body></html>' })
    );
    await page.goto(`${baseURL}/qa-monitor-selftest`);
    await page.evaluate(() => {
      console.error('qa-seeded-console-error');
      setTimeout(() => {
        throw new Error('qa-seeded-page-error');
      }, 0);
    });
    await expect.poll(() => log.pageErrors.length).toBeGreaterThan(0);

    expect(log.consoleErrors.some((e) => e.includes('qa-seeded-console-error'))).toBe(true);
    expect(log.pageErrors.some((e) => e.includes('qa-seeded-page-error'))).toBe(true);
    expect(log.badResponses.some((r) => r.status === 500 && r.url.endsWith('/qa-monitor-selftest'))).toBe(true);
    expect(() => assertMonitorClean(log)).toThrow();
    await page.close();
  });
});
