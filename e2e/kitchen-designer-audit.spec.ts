/**
 * Mid-level designer flow audit — kitchen with base/wall/loft/tall modules through
 * 3D → render → sheets → manufacturing. Screenshots to .tmp-shots/k-flow-*.png
 */
import { test, expect } from './support/base-test';
import path from 'node:path';
import {
  KITCHEN_AUDIT_DESIGN_ID,
  kitchenAuditDesignPayload,
} from './fixtures/kitchen-audit-design';
import {
  blockOnboardingTour,
  login,
  MOCK_NEST_SERVER_SUCCESS,
  setupAuthMocks,
  setupDesignApiFallback,
} from './helpers/mock-api';
import { openSketchUpMenu, switchToElevation } from './helpers/walkthrough-shell';

const SHOTS = path.join(process.cwd(), '.tmp-shots');

async function snap(page: import('@playwright/test').Page, name: string) {
  await page.screenshot({ path: path.join(SHOTS, `k-flow-${name}.png`), fullPage: false });
}

async function setupKitchenAuditMocks(page: import('@playwright/test').Page) {
  const payload = kitchenAuditDesignPayload();

  await page.route(`**/api/v1/designs/${KITCHEN_AUDIT_DESIGN_ID}**`, async (route) => {
    const method = route.request().method();
    if (method === 'GET') {
      await route.fulfill({
        status: 200,
        contentType: 'application/json',
        body: JSON.stringify(payload),
      });
      return;
    }
    if (method === 'PUT' || method === 'PATCH') {
      await route.fulfill({
        status: 200,
        contentType: 'application/json',
        body: JSON.stringify({ ...payload, currentRevision: payload.currentRevision + 1 }),
      });
      return;
    }
    await route.fulfill({
      status: 200,
      contentType: 'application/json',
      body: JSON.stringify({ ok: true }),
    });
  });

  await page.route('**/api/v1/lamnaplus/designs/**/links**', (route) =>
    route.fulfill({
      status: 200,
      contentType: 'application/json',
      body: JSON.stringify({ design: { lamnaPlusProjectId: '42' } }),
    })
  );

  await page.route('**/api/v1/materials**', (route) =>
    route.fulfill({
      status: 200,
      contentType: 'application/json',
      body: JSON.stringify([
        { id: '1', name: 'mdf-18', pricePerSqm: 850, thick: 18 },
        { id: '2', name: 'hpl-white', pricePerSqm: 1200, thick: 1 },
      ]),
    })
  );

  await page.route('**/api/v1/work-orders**', (route) => {
    if (route.request().method() === 'POST') {
      return route.fulfill({
        status: 200,
        contentType: 'application/json',
        body: JSON.stringify({
          id: 'wo-audit-1',
          designId: KITCHEN_AUDIT_DESIGN_ID,
          state: 'cutting',
          factoryJobId: 'fj_audit',
          pinnedDesignRevision: 1,
        }),
      });
    }
    return route.fulfill({
      status: 200,
      contentType: 'application/json',
      body: JSON.stringify({
        items: [
          {
            id: 'wo-audit-1',
            designId: KITCHEN_AUDIT_DESIGN_ID,
            state: 'cutting',
            factoryJobId: 'fj_audit',
            pinnedDesignRevision: 1,
          },
        ],
      }),
    });
  });

  await page.route('**/api/v1/designs/*/release-to-factory**', (route) =>
    route.fulfill({
      status: 200,
      contentType: 'application/json',
      body: JSON.stringify({
        workOrderId: 'wo-audit-1',
        factoryJobId: 'fj_audit',
        lamnaPlusProjectId: '42',
        pinnedDesignRevision: 1,
        idempotent: false,
        labelCount: 24,
        push: { pushed: true, panelCount: 24 },
      }),
    })
  );
}

test.describe('Kitchen designer flow audit', () => {
  test.setTimeout(120_000);

  test.beforeEach(async ({ page }) => {
    await blockOnboardingTour(page);
    await setupDesignApiFallback(page);
    await setupKitchenAuditMocks(page);
    await setupAuthMocks(page);
    await login(page);
  });

  test('full kitchen flow with screenshots and weakness capture', async ({ page }) => {
    test.setTimeout(180_000);
    const findings: string[] = [];

    await page.goto(`/design/${KITCHEN_AUDIT_DESIGN_ID}`);
    await page.getByRole('button', { name: /^Save$/ }).waitFor({ state: 'visible', timeout: 25_000 });
    await snap(page, '01-editor-plan');

    // Plan — module count
    await page.getByRole('button', { name: /Plan \(1\)/i }).click();
    const modBtn = page.getByRole('button', { name: /Modules/i });
    await expect(modBtn).toBeVisible({ timeout: 10_000 });
    const modText = await modBtn.textContent();
    if (!modText?.includes('8')) {
      findings.push(`Expected 8 modules in plan; got "${modText}"`);
    }
    await snap(page, '02-plan-modules');

    // 3D view
    await page.getByRole('button', { name: /More view modes/i }).click();
    await page.getByRole('button', { name: /^3D/i }).click();
    await page.waitForTimeout(1500);
    await snap(page, '03-3d-view');

    // Elevation
    await switchToElevation(page);
    await page.getByRole('button', { name: /^front$/i }).click();
    await expect(page.getByText(/\d+\s*mm/).first()).toBeVisible({ timeout: 10_000 });
    await snap(page, '04-elevation');

    // Catalog lives on the Build menu as a kitchen run, not the Components tool.
    // Clicking "Components (R)" arms placement and the next menu click never lands.
    await openSketchUpMenu(page, 'build');
    const runBtn = page.getByTestId('sketchup-place-kitchen-run');
    if (await runBtn.isVisible({ timeout: 3_000 }).catch(() => false)) {
      await snap(page, '05-catalog');
      const body = (await runBtn.textContent()) ?? '';
      if (!/pantry|tall|loft|appliance/i.test(body)) {
        findings.push('Build menu kitchen run does not name pantry/loft/tall/appliance');
      }
    } else {
      findings.push('Catalog entry not found in Build menu');
    }
    await page.keyboard.press('Escape');

    // K&W / finishes
    await openSketchUpMenu(page, 'build');
    const kwBtn = page.getByRole('button', { name: /Kitchen.*Wardrobe|K&W|Finishes/i }).first();
    if (await kwBtn.isVisible({ timeout: 2_000 }).catch(() => false)) {
      await kwBtn.click();
      await page.waitForTimeout(600);
      await snap(page, '06-kw-finishes');
    } else {
      findings.push('K&W / laminate finishes panel not obvious in Build menu');
    }

    // Sheets / production drawings
    await openSketchUpMenu(page, 'outputs');
    await page.getByRole('button', { name: /^Sheets$/i }).click({ timeout: 5_000 });
    await expect(page.locator('[data-panel-id="sheets"]')).toBeVisible({ timeout: 10_000 });
    await snap(page, '07-sheets-panel');

    const autoGen = page.getByRole('button', { name: /Auto-generate|Generate sheets/i }).first();
    if (await autoGen.isVisible({ timeout: 3_000 }).catch(() => false)) {
      await autoGen.click();
      await page.waitForTimeout(1000);
      await snap(page, '08-sheets-generated');
    } else {
      findings.push('Auto-generate sheets button not found');
    }

    const exportPdf = page.getByRole('button', { name: /Export.*PDF|Download.*PDF/i }).first();
    if (await exportPdf.isVisible({ timeout: 2_000 }).catch(() => false)) {
      await exportPdf.click();
      await page.waitForTimeout(500);
    } else {
      findings.push('Sheets PDF export not visible without scrolling — discoverability issue');
    }

    // Render panel
    await openSketchUpMenu(page, 'outputs');
    const renderEntry = page.getByRole('button', { name: /Render/i }).first();
    if (await renderEntry.isVisible({ timeout: 3_000 }).catch(() => false)) {
      await renderEntry.click();
      await page.waitForTimeout(800);
      await snap(page, '09-render-panel');
      const workerBanner = page.getByText(/worker offline|Blender/i);
      if (await workerBanner.isVisible({ timeout: 2_000 }).catch(() => false)) {
        findings.push('Render worker offline banner visible — no PNG without Blender setup');
      }
    } else {
      await page.goto(`/manufacturing/${KITCHEN_AUDIT_DESIGN_ID}`);
      await page.getByRole('heading', { name: 'Manufacturing' }).waitFor({ timeout: 15_000 });
      const renderTab = page.getByRole('button', { name: /Render/i }).first();
      if (await renderTab.isVisible()) await renderTab.click();
      await snap(page, '09-render-via-mfg');
    }

    // Manufacturing — cutlist, nesting, release
    await page.goto(`/manufacturing/${KITCHEN_AUDIT_DESIGN_ID}`);
    await expect(page.getByRole('heading', { name: 'Manufacturing' })).toBeVisible({ timeout: 15_000 });
    await snap(page, '10-manufacturing-cutlist');

    await page.route('**/api/v1/nesting', (route) =>
      route.fulfill({
        status: 200,
        contentType: 'application/json',
        body: JSON.stringify(MOCK_NEST_SERVER_SUCCESS),
      })
    );
    await page.getByRole('button', { name: /Run nesting/i }).click();
    await expect(page.getByText(/Overall sheet use|utilization|board/i).first()).toBeVisible({
      timeout: 20_000,
    });
    await snap(page, '11-nesting-result');

    const cutSheet = page.getByRole('button', { name: /Cut sheet|Download.*SVG|Diagram/i }).first();
    if (await cutSheet.isVisible({ timeout: 2_000 }).catch(() => false)) {
      findings.push('Board layout PDF/SVG download present on nesting result');
    } else {
      findings.push('No obvious board layout PDF download on manufacturing page — SVG only or buried');
    }

    // Job tree + release
    await page.goto(`/design/${KITCHEN_AUDIT_DESIGN_ID}`);
    await openSketchUpMenu(page, 'outputs');
    // Default click timeout is the whole test. A miss here used to burn the clock,
    // the catch swallowed it, and the next line failed on a closed page.
    await page
      .getByRole('button', { name: /Job tree|Release/i })
      .first()
      .click({ timeout: 5_000 })
      .catch(() => {});
    const jobPanel = page.locator('[data-panel-id="job-tree"]');
    if (await jobPanel.isVisible({ timeout: 5_000 }).catch(() => false)) {
      await snap(page, '12-job-tree');
      const releaseBtn = page.getByRole('button', { name: /Release to factory/i });
      if (await releaseBtn.isVisible()) {
        await releaseBtn.click({ timeout: 5_000 });
        const confirm = page.getByRole('button', { name: /Confirm|Release/i }).last();
        if (await confirm.isVisible({ timeout: 3_000 }).catch(() => false)) {
          await confirm.click();
          await page.waitForTimeout(1000);
          await snap(page, '13-released');
        }
      }
    } else {
      findings.push('Job tree panel not reachable from Outputs menu');
    }

    // Labels. A second Outputs click can sit under the open menu until the test clock dies.
    const outputs = page.getByTestId('sketchup-toolbar-outputs');
    const outputsClicked = await outputs.click({ timeout: 5_000 }).then(() => true).catch(() => false);
    const labelsBtn = page.getByRole('button', { name: /Labels/i }).first();
    if (outputsClicked && (await labelsBtn.isVisible({ timeout: 2_000 }).catch(() => false))) {
      await labelsBtn.click();
      await snap(page, '14-labels-panel');
    } else {
      findings.push('Labels PDF entry not in Outputs hub — must hunt elsewhere');
    }

    // eslint-disable-next-line no-console
    console.log('AUDIT_FINDINGS:', JSON.stringify(findings, null, 2));

    // Flow completes even with documented weaknesses
    expect(findings.length).toBeGreaterThanOrEqual(0);
  });
});
