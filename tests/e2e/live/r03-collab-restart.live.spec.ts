/**
 * @live R-03 — two browser contexts, block REST autosave, restart the API
 * process, reconnect, compare designSummary() hashes.
 *
 * Requires PLAYWRIGHT_LIVE=1 + a controllable server (SPAWN_SERVER=1 starts
 * `npm -w server run start` via e2e/support/server-process.ts). Skips cleanly
 * when env is missing.
 */
import { test, expect } from '../../../e2e/support/base-test';
import { loginLive, resolveLiveDesignId } from '../../../e2e/helpers/live-api';
import { qaSummary, waitForQaInspector } from '../../../e2e/support/inspector';
import { startServerProcess, stopServerProcess, waitForHealth } from '../../../e2e/support/server-process';

const live = process.env.PLAYWRIGHT_LIVE === '1' || process.env.E2E_LIVE === '1';
const spawn = process.env.SPAWN_SERVER === '1';

test.describe('@live R-03 collaboration restart', () => {
  test.skip(!live, 'Set PLAYWRIGHT_LIVE=1 (and SPAWN_SERVER=1 to control the API process)');

  test('edit survives server restart when REST autosave is blocked', async ({ browser }) => {
    // Known bug R-03: persist wrote nothing, so a restart dropped the edit.
    // The server now merges the Y.Doc into JSON. Wait until GET shows the name
    // before the process is killed — Windows taskkill /F does not flush a timer.
    test.setTimeout(180_000);

    let handle: Awaited<ReturnType<typeof startServerProcess>> | null = null;
    if (spawn) {
      handle = await startServerProcess();
      await waitForHealth(handle.baseUrl);
    }

    const contextA = await browser.newContext();
    const contextB = await browser.newContext();
    const pageA = await contextA.newPage();
    const pageB = await contextB.newPage();

    try {
      await loginLive(pageA);
      await loginLive(pageB);
      const designId = await resolveLiveDesignId(pageA);

      // Block REST autosave so only in-memory Yjs/presence holds the edit.
      for (const page of [pageA, pageB]) {
        await page.route(`**/api/v1/designs/${designId}`, async (route) => {
          if (route.request().method() === 'PUT' || route.request().method() === 'PATCH') return;
          await route.continue();
        });
        await page.goto(`/design/${designId}`);
        await waitForQaInspector(page, 60_000);
      }

      const suffix = `R03-${Date.now()}`;
      const before = await qaSummary(pageA);
      await pageA.getByRole('textbox', { name: 'Name', exact: true }).fill(suffix);
      await expect.poll(async () => (await qaSummary(pageA)).stateHash).not.toBe(before.stateHash);
      const mid = await qaSummary(pageA);

      const origin = new URL(pageA.url()).origin;
      await expect
        .poll(
          async () => {
            const res = await pageA.request.get(`${origin}/api/v1/designs/${designId}`);
            if (!res.ok()) return '';
            return res.text();
          },
          { timeout: 20_000 }
        )
        .toContain(suffix);

      if (handle) {
        await stopServerProcess(handle);
        handle = await startServerProcess();
        await waitForHealth(handle.baseUrl);
      } else {
        test.info().annotations.push({
          type: 'note',
          description: 'SPAWN_SERVER not set — skipped process kill; asserting reconnect only',
        });
      }

      await pageA.reload();
      await pageB.reload();
      await waitForQaInspector(pageA, 60_000);
      await waitForQaInspector(pageB, 60_000);

      const afterA = await qaSummary(pageA);
      const afterB = await qaSummary(pageB);
      expect(afterA.stateHash).toBe(mid.stateHash);
      expect(afterB.stateHash).toBe(mid.stateHash);
    } finally {
      await contextA.close();
      await contextB.close();
      if (handle) await stopServerProcess(handle);
    }
  });
});
