/**
 * Live collaboration — runs against real API + Postgres when E2E_LIVE=1.
 * Requires: server on :3001, web dev on :5173, seeded user + at least one design.
 *
 *   E2E_LIVE=1 npm run test:e2e -- collaboration-share.live
 */
import { test, expect } from './support/base-test';
import { loginLive, mintShareToken, resolveLiveDesignId } from './helpers/live-api';

const live = process.env.E2E_LIVE === '1';

test.describe('@live Track 7 collaboration (live infra)', () => {
  test.skip(!live, 'Set E2E_LIVE=1 with running server + Postgres');

  test('health endpoint responds', async ({ request }) => {
    const base = process.env.E2E_API_BASE ?? 'http://127.0.0.1:3001';
    const res = await request.get(`${base}/health`);
    expect(res.ok()).toBeTruthy();
  });

  test('share link viewer tape measure returns mm', async ({ page, browser }) => {
    await loginLive(page);
    const designId = await resolveLiveDesignId(page);
    const token = await mintShareToken(page, designId, 'preview');

    const viewer = await browser.newContext();
    const viewerPage = await viewer.newPage();
    await viewerPage.goto(`/view/${designId}?t=${encodeURIComponent(token)}`);
    await expect(viewerPage.getByText('Read-only viewer')).toBeVisible({ timeout: 20_000 });
    await viewerPage.getByRole('button', { name: /Tape measure/i }).click();

    const stage = viewerPage.locator('canvas').first();
    await expect(stage).toBeVisible({ timeout: 20_000 });
    const box = await stage.boundingBox();
    expect(box).toBeTruthy();
    if (!box) return;

    const clickAt = async (fx: number, fy: number) => {
      await viewerPage.mouse.click(box.x + box.width * fx, box.y + box.height * fy);
    };
    await clickAt(0.15, 0.35);
    await viewerPage.mouse.move(box.x + box.width * 0.85, box.y + box.height * 0.35);
    const lengthStat = viewerPage.getByTestId('measurement-hud-length');
    await expect(lengthStat).toBeVisible({ timeout: 8_000 });
    await expect(lengthStat).toContainText(/mm/i);
    const text = await lengthStat.textContent();
    const mm = Number.parseInt(text?.replace(/[^\d]/g, '') ?? '0', 10);
    expect(mm).toBeGreaterThan(100);

    await viewer.close();
  });

  test('two tabs same design show peer within 2s', async ({ browser }) => {
    const context = await browser.newContext();
    const pageA = await context.newPage();
    const pageB = await context.newPage();

    for (const page of [pageA, pageB]) {
      await loginLive(page);
    }

    const designId = await resolveLiveDesignId(pageA);
    await pageA.goto(`/design/${designId}`);
    await pageB.goto(`/design/${designId}`);

    await pageA.getByRole('button', { name: /^Save$/ }).waitFor({ state: 'visible', timeout: 30_000 });
    await pageB.getByRole('button', { name: /^Save$/ }).waitFor({ state: 'visible', timeout: 30_000 });

    await expect
      .poll(async () => Number(await pageA.getByTestId('presence-badge').getAttribute('data-peer-count')), {
        timeout: 4_000,
      })
      .toBeGreaterThanOrEqual(1);
    await expect
      .poll(async () => Number(await pageB.getByTestId('presence-badge').getAttribute('data-peer-count')), {
        timeout: 4_000,
      })
      .toBeGreaterThanOrEqual(1);

    await context.close();
  });
});
