/**
 * MES factory loop — live Plus pair (A4-LIVE).
 * Run: E2E_LIVE=1 npx playwright test e2e/mes-factory-loop.live.spec.ts
 *
 * Needs Design :3000 + web :5173 + Plus :5000 with LAMNADESIGN_API_URL
 * + matching webhook secrets. Scans go through Plus (`/lamna-auth/cutlists/labels/scan`);
 * Design WO advances via Plus→Design `label.scan` emit — not a Design webhook inject.
 */
import { test, expect } from './support/base-test';
import {
  fetchPlusLabelScanTargets,
  loginLive,
  releaseLiveToFactory,
  resolveLiveDesignId,
  rewindWorkOrderToCutting,
  scanPlusLabel,
  transitionWorkOrder,
  waitForWorkOrderState,
} from './helpers/live-api';

const live = process.env.E2E_LIVE === '1';

test.describe('@live MES factory loop (live staging)', () => {
  test.skip(!live, 'Set E2E_LIVE=1 with running API + seeded design');

  test.beforeEach(async ({ page }) => {
    await loginLive(page);
  });

  test('station page + factory notification bell on real design', async ({ page }) => {
    const designId = await resolveLiveDesignId(page);

    await page.goto('/station');
    await expect(page.getByRole('heading', { name: /station/i })).toBeVisible({ timeout: 20_000 });

    await page.goto(`/design/${designId}`);
    await expect(page.getByTestId('notification-bell')).toBeVisible({ timeout: 20_000 });
    await page.getByTestId('notification-bell').click();
    await expect(page.getByRole('dialog').or(page.locator('[data-testid="notification-panel"]'))).toBeVisible();
  });

  test('outputs hub publish path visible (MES handoff smoke)', async ({ page }) => {
    const designId = await resolveLiveDesignId(page);
    await page.goto(`/design/${designId}`);
    await page.getByTestId('sketchup-toolbar-outputs').click();
    await expect(page.getByTestId('outputs-hub-panel').or(page.getByText(/Publish to factory/i))).toBeVisible({
      timeout: 15_000,
    });
  });

  test('Plus label.scan walk cutting → edging → drilling → assembly → qc → dispatch', async ({
    page,
  }) => {
    test.setTimeout(180_000);
    const designId = await resolveLiveDesignId(page);
    const rel = await releaseLiveToFactory(page, designId);
    if (!rel.ok()) {
      throw new Error(`release-to-factory ${rel.status()}: ${await rel.text()}`);
    }
    const released = (await rel.json()) as {
      workOrderId: string;
      cutlistHash?: string;
      pinnedDesignRevision: number;
      lamnaPlusProjectId: string;
      labelCount?: number;
    };
    expect(released.cutlistHash ?? '').toMatch(/^sha256:[a-f0-9]{64}$/);
    expect(released.pinnedDesignRevision).toBeGreaterThanOrEqual(1);
    await rewindWorkOrderToCutting(page, released.workOrderId);

    const lpProjectId = Number(released.lamnaPlusProjectId);
    if (!Number.isFinite(lpProjectId) || lpProjectId < 1) {
      throw new Error(`release had no numeric lamnaPlusProjectId: ${released.lamnaPlusProjectId}`);
    }

    const targets = await fetchPlusLabelScanTargets(page, lpProjectId);
    if (targets.length === 0) {
      throw new Error('Plus LabelRecord empty — mint did not persist panels');
    }
    const scanTargets = targets;

    const scanAll = async (scanType: 'production' | 'drilling' | 'qc') => {
      for (const t of scanTargets) {
        const scan = await scanPlusLabel(page, {
          projectId: lpProjectId,
          panelUuid: t.panelUuid,
          panelIdentifier: t.panelIdentifier,
          scanType,
        });
        expect(scan.ok, `${scanType} ${t.panelIdentifier ?? t.panelUuid} → ${scan.status} ${scan.body}`).toBeTruthy();
      }
    };

    await scanAll('production');
    await waitForWorkOrderState(page, released.workOrderId, 'edging');

    await transitionWorkOrder(page, released.workOrderId, 'drilling');
    await scanAll('drilling');
    await waitForWorkOrderState(page, released.workOrderId, 'assembly');

    await transitionWorkOrder(page, released.workOrderId, 'qc');
    await scanAll('qc');
    await waitForWorkOrderState(page, released.workOrderId, 'dispatch');
  });

  test('raise factory blocker on live API (scan→blocker→bell)', async ({ page }) => {
    const designId = await resolveLiveDesignId(page);
    await page.goto(`/design/${designId}`);
    await page.getByTestId('sketchup-toolbar-outputs').click();
    await expect(page.getByTestId('outputs-hub-panel').or(page.getByText(/Publish to factory/i))).toBeVisible({
      timeout: 15_000,
    });
    const blocker = page.getByTestId('raise-factory-blocker');
    if ((await blocker.count()) === 0) {
      test.skip(true, 'raise-factory-blocker hidden — user needs production-rank role in Plus profile');
    }
    await blocker.scrollIntoViewIfNeeded();
    await expect(blocker).toBeVisible({ timeout: 15_000 });
    await blocker.getByPlaceholder('Station').fill('edge-banding');
    await blocker.getByPlaceholder('Panel ID').fill('K1-S3-L');
    await blocker.getByPlaceholder('What needs designer action?').fill('Live E2E grain check');
    await blocker.getByRole('button', { name: /Notify designers/i }).click();
    await expect(page.getByText(/Blocker sent|notified/i)).toBeVisible({ timeout: 15_000 });
    await page.getByTestId('notification-bell').click();
    await expect(page.getByText(/Factory blocker|Factory note/i)).toBeVisible({ timeout: 15_000 });
  });
});
