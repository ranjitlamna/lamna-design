/**
 * @nightly Perf/stress — 50 / 200 / 500 modules. Trend only (writes
 * qa/reports/perf/stress-<n>.json); asserts module count via inspector.
 */
import { mkdirSync, writeFileSync } from 'node:fs';
import path from 'node:path';
import { designFromRooms, baseModule, rectRoom } from '../../fixtures/helpers';
import {
  blockOnboardingTour,
  login,
  setupAuthMocks,
  setupDesignApiFallback,
} from '../../e2e/helpers/mock-api';
import { test, expect } from '../../e2e/support/base-test';
import { mockDesignState } from '../../e2e/support/fixture-design';
import { qaCounts, qaPerf, qaRendererStats, qaSummary, waitForQaInspector, waitForSceneStable } from '../../e2e/support/inspector';

const COUNTS = [50, 200, 500] as const;

function stressState(n: number) {
  const cols = Math.ceil(Math.sqrt(n));
  const modules = Array.from({ length: n }, (_, i) =>
    baseModule(`stress-${i}`, 200 + (i % cols) * 700, 200 + Math.floor(i / cols) * 700)
  );
  return designFromRooms(`Stress ${n}`, [
    rectRoom({
      id: 'hall',
      name: 'Hall',
      originX: 0,
      originY: 0,
      width: Math.max(6000, cols * 700 + 400),
      depth: Math.max(5000, Math.ceil(n / cols) * 700 + 400),
      modules,
    }),
  ]);
}

test.describe('@nightly stress modules', () => {
  for (const n of COUNTS) {
    test(`loads ${n} modules`, async ({ page }) => {
      test.setTimeout(n >= 200 ? 240_000 : 120_000);
      const id = `e2e-stress-${n}`;
      await blockOnboardingTour(page);
      await setupDesignApiFallback(page);
      await setupAuthMocks(page);
      // This fixture supplies a synthetic session and measures single-user rendering.
      await page.routeWebSocket('**/ws/design/**', () => {});
      await mockDesignState(page, id, stressState(n));
      await login(page);

      await page.goto(`/design/${id}`);
      await page.getByRole('button', { name: '3D (2)', exact: true }).click();
      await waitForQaInspector(page, 90_000);
      // A quiet empty scene is not "loaded". Wait until the mesh count clears the module count.
      await expect.poll(async () => (await qaCounts(page, 'main')).byType.Mesh ?? 0, { timeout: 90_000 }).toBeGreaterThan(n);
      await waitForSceneStable(page, 'main', { timeoutMs: 90_000, quietMs: 1_000 });

      const summary = await qaSummary(page);
      expect(summary.modules).toBe(n);
      const counts = await qaCounts(page, 'main');
      expect(counts.byType.Mesh ?? 0).toBeGreaterThan(n);

      let cdp: Record<string, number> = {};
      try {
        const session = await page.context().newCDPSession(page);
        await session.send('Performance.enable');
        const metrics = await session.send('Performance.getMetrics');
        cdp = Object.fromEntries(metrics.metrics.map((m) => [m.name, m.value]));
      } catch {
        /* CDP optional on some runners */
      }

      const renderer = await qaRendererStats(page, 'main');
      expect(renderer.sceneTriangles ?? 0).toBeGreaterThan(n);
      const perf = await qaPerf(page);
      const out = {
        modules: n,
        generatedAt: new Date().toISOString(),
        summary,
        renderer,
        perf,
        cdp: {
          JSHeapUsedSize: cdp.JSHeapUsedSize ?? null,
          JSHeapTotalSize: cdp.JSHeapTotalSize ?? null,
          LayoutCount: cdp.LayoutCount ?? null,
        },
      };
      const dir = path.join(process.cwd(), 'qa/reports/perf');
      mkdirSync(dir, { recursive: true });
      writeFileSync(path.join(dir, `stress-${n}.json`), JSON.stringify(out, null, 2));
      test.info().annotations.push({
        type: 'perf',
        description: `n=${n} frameMsP95=${perf.frameMsP95} geom=${renderer.geometries} tex=${renderer.textures}`,
      });
    });
  }
});
