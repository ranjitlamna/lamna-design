import type { Page } from '@playwright/test';
import type { LamnaQA } from './inspector';

export async function waitForSceneStable(
  page: Page,
  canvasId: string,
  opts: { timeoutMs?: number; quietMs?: number } = {}
): Promise<void> {
  const timeoutMs = opts.timeoutMs ?? 20_000;
  const quietMs = opts.quietMs ?? 400;
  const deadline = Date.now() + timeoutMs;
  let lastKey = '';
  let stableSince = 0;

  while (Date.now() < deadline) {
    const key = await page.evaluate(
      ({ cid }) => {
        const api = (window as unknown as { __lamnaQA?: LamnaQA }).__lamnaQA;
        if (!api) return null;
        const counts = api.scene.counts(cid) as { byType?: Record<string, number> };
        const summary = api.store.designSummary();
        const mesh = counts.byType?.Mesh ?? 0;
        return `${mesh}:${summary.revision ?? ''}:${summary.stateHash ?? ''}`;
      },
      { cid: canvasId }
    );
    if (key == null) {
      await page.waitForTimeout(100);
      continue;
    }
    if (key === lastKey) {
      if (!stableSince) stableSince = Date.now();
      if (Date.now() - stableSince >= quietMs) return;
    } else {
      lastKey = key;
      stableSince = 0;
    }
    await page.waitForTimeout(80);
  }
  throw new Error(`scene did not stabilize for canvas "${canvasId}" within ${timeoutMs}ms`);
}
