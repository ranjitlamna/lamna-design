/**
 * @nightly R-21 rerender trend: counts React renders per component during
 * common editing gestures, via a test-injected DevTools global hook (the app
 * is not modified). Trend only; writes qa/reports/perf/rerenders.json.
 */
import { mkdirSync, writeFileSync } from 'node:fs';
import path from 'node:path';
import { MODULAR_KITCHEN_STATE } from '../../fixtures';
import { blockOnboardingTour, login, setupAuthMocks, setupDesignApiFallback } from '../../e2e/helpers/mock-api';
import { test, expect } from '../../e2e/support/base-test';
import { mockDesignState } from '../../e2e/support/fixture-design';
import { qaPlan, waitForQaInspector } from '../../e2e/support/inspector';

const DESIGN_ID = 'e2e-rerender-trend';

type RenderStats = { commits: number; byComponent: Record<string, number> };

test.describe('@nightly R-21 rerender trend', () => {
  test.beforeEach(async ({ page }) => {
    await page.addInitScript(() => {
      const stats = { commits: 0, byComponent: {} as Record<string, number> };
      (window as unknown as { __qaRenderStats: typeof stats }).__qaRenderStats = stats;
      // Function, class, forwardRef, memo, simple-memo component fiber tags.
      const COMPONENT_TAGS = new Set([0, 1, 11, 14, 15]);
      const PERFORMED_WORK = 1;
      type Fiber = {
        tag: number;
        type: unknown;
        flags?: number;
        alternate: Fiber | null;
        child: Fiber | null;
        sibling: Fiber | null;
      };
      const nameOf = (t: unknown): string | null => {
        if (!t) return null;
        if (typeof t === 'function') {
          const f = t as { displayName?: string; name?: string };
          return f.displayName || f.name || null;
        }
        if (typeof t === 'object') {
          const o = t as { displayName?: string; render?: unknown; type?: unknown };
          return o.displayName || nameOf(o.render) || nameOf(o.type);
        }
        return null;
      };
      const walk = (root: Fiber | null) => {
        const stack: Fiber[] = root ? [root] : [];
        while (stack.length) {
          const f = stack.pop()!;
          if (COMPONENT_TAGS.has(f.tag)) {
            const rendered = f.alternate === null || ((f.flags ?? 0) & PERFORMED_WORK) !== 0;
            const name = rendered ? nameOf(f.type) : null;
            if (name) stats.byComponent[name] = (stats.byComponent[name] ?? 0) + 1;
          }
          if (f.sibling) stack.push(f.sibling);
          if (f.child) stack.push(f.child);
        }
      };
      const hook = {
        supportsFiber: true,
        isDisabled: false,
        renderers: new Map<number, unknown>(),
        inject(renderer: unknown) {
          const id = hook.renderers.size + 1;
          hook.renderers.set(id, renderer);
          return id;
        },
        onCommitFiberRoot(_id: number, root: { current: Fiber }) {
          stats.commits += 1;
          walk(root.current);
        },
        onCommitFiberUnmount() {},
        onPostCommitFiberRoot() {},
        checkDCE() {},
      };
      (window as unknown as { __REACT_DEVTOOLS_GLOBAL_HOOK__: typeof hook }).__REACT_DEVTOOLS_GLOBAL_HOOK__ = hook;
    });
    await blockOnboardingTour(page);
    await setupDesignApiFallback(page);
    await setupAuthMocks(page);
    await mockDesignState(page, DESIGN_ID, MODULAR_KITCHEN_STATE);
    await login(page);
  });

  test('records renders per component across common gestures', async ({ page }) => {
    test.setTimeout(120_000);
    await page.goto(`/design/${DESIGN_ID}`);
    await page.getByRole('button', { name: /^Save$/ }).waitFor({ state: 'visible', timeout: 30_000 });
    await waitForQaInspector(page, 60_000);

    const read = () => page.evaluate(() => (window as unknown as { __qaRenderStats: RenderStats }).__qaRenderStats);
    const reset = () =>
      page.evaluate(() => {
        const s = (window as unknown as { __qaRenderStats: RenderStats }).__qaRenderStats;
        s.commits = 0;
        s.byComponent = {};
      });

    const load = await read();
    expect(load.commits).toBeGreaterThan(0);
    await reset();

    const gestures: Record<string, RenderStats> = {};
    const record = async (name: string, fn: () => Promise<void>) => {
      await reset();
      await fn();
      await page.waitForTimeout(500);
      gestures[name] = structuredClone(await read());
    };

    await record('switch-to-3d', async () => {
      await page.getByTitle('3D (2)').click();
    });
    await record('switch-to-plan', async () => {
      await page.getByTitle('Plan (1)').click();
    });
    await record('select-module-in-plan', async () => {
      const node = (await qaPlan(page)).find((n) => n.kind === 'module' && n.screenRect);
      if (!node?.screenRect) return;
      const r = node.screenRect;
      await page.mouse.click(r.x + r.width / 2, r.y + r.height / 2);
    });
    await record('clear-selection', async () => {
      await page.keyboard.press('Escape');
    });

    const top = (s: RenderStats) =>
      Object.fromEntries(
        Object.entries(s.byComponent)
          .sort((a, b) => b[1] - a[1])
          .slice(0, 25)
      );
    const out = {
      generatedAt: new Date().toISOString(),
      fixture: 'modular-kitchen',
      load: { commits: load.commits, top: top(load) },
      gestures: Object.fromEntries(
        Object.entries(gestures).map(([k, v]) => [k, { commits: v.commits, top: top(v) }])
      ),
    };
    const dir = path.join(process.cwd(), 'qa/reports/perf');
    mkdirSync(dir, { recursive: true });
    writeFileSync(path.join(dir, 'rerenders.json'), JSON.stringify(out, null, 2));
    test.info().annotations.push({
      type: 'rerenders',
      description: Object.entries(out.gestures)
        .map(([k, v]) => `${k}: ${v.commits} commits`)
        .join(', '),
    });
  });
});
