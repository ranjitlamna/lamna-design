import { test, expect } from './support/base-test';
import { allowInTest } from './support/monitor';
import { setupDesignApiFallback } from './helpers/mock-api';

/**
 * WS-P1-09 / X-33 — golden render gate.
 *
 * The full headless renderer test requires a running render worker + a
 * known-good design id. Both come from CI secrets:
 *   - `GOLDEN_RENDER_DESIGN_ID`  the design to enqueue
 *   - `GOLDEN_RENDER_AUTH`       a bearer token with `render` permission
 *
 * When the secrets are absent (default for local dev + public PRs) the
 * spec degrades to a much cheaper smoke that confirms the homepage loads
 * + the workspace can be reached. This keeps the gate honest in dev
 * without blocking PRs that don't have the secrets.
 */

const DESIGN_ID = process.env.GOLDEN_RENDER_DESIGN_ID;
const AUTH = process.env.GOLDEN_RENDER_AUTH;

test.describe('golden render', () => {
  test('homepage smoke (always runs)', async ({ page, monitorLog }) => {
    // Anonymous visitor: session refresh is expected to be rejected.
    allowInTest(monitorLog, { network: ['/auth/refresh'] });
    await setupDesignApiFallback(page);
    await page.goto('/');
    await expect(page).toHaveTitle(/Lamna/);
  });

  test('full render pipeline (CI secrets only)', async ({ request, page }) => {
    test.skip(
      !DESIGN_ID || !AUTH,
      'Set GOLDEN_RENDER_DESIGN_ID + GOLDEN_RENDER_AUTH to enable the full gate.'
    );
    const enqueue = await request.post(`/api/v1/render`, {
      headers: { Authorization: `Bearer ${AUTH!}` },
      data: { designId: DESIGN_ID, kind: 'still_4k', engine: 'eevee' },
    });
    expect(enqueue.status()).toBe(202);
    const { id: jobId } = (await enqueue.json()) as { id: string };
    expect(jobId).toBeTruthy();

    // Poll up to 90 s for the render worker to finish.
    let status = 'queued';
    for (let i = 0; i < 30; i++) {
      const r = await request.get(`/api/v1/render/${jobId}`, {
        headers: { Authorization: `Bearer ${AUTH!}` },
      });
      if (r.ok()) {
        const body = (await r.json()) as { status: string };
        status = body.status;
        if (status === 'done' || status === 'failed') break;
      }
      await page.waitForTimeout(3000);
    }
    expect(status).toBe('done');
  });
});
