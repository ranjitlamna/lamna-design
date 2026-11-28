import { expect, test } from '../../e2e/support/base-test';
import { allowInTest } from '../../e2e/support/monitor';
import { designFromRooms, rectRoom } from '../../fixtures/helpers';
import {
  blockOnboardingTour,
  login,
  setupAuthMocks,
  setupDesignApiFallback,
} from '../../e2e/helpers/mock-api';
import { mockDesignState } from '../../e2e/support/fixture-design';

const offlineId = 'e2e-offline-apartment';
const conflictId = 'e2e-conflict-tab';

function apartment(name: string) {
  return designFromRooms(name, [
    rectRoom({ id: 'kitchen', name: 'Kitchen', originX: 0, originY: 0, width: 3600, depth: 3000 }),
    rectRoom({ id: 'bed', name: 'Bedroom', originX: 4000, originY: 0, width: 3000, depth: 3000 }),
  ]);
}

test.describe('draft recovery', () => {
  test('offline open shows the saved apartment', async ({ page, monitorLog }) => {
    allowInTest(monitorLog, { network: [`/designs/${offlineId}`] });
    const state = apartment('Offline apartment');
    await blockOnboardingTour(page);
    await page.addInitScript(
      ({ id, draft }) => {
        localStorage.setItem(`lamna.designDraft.v1:${id}`, JSON.stringify(draft));
      },
      {
        id: offlineId,
        draft: {
          designId: offlineId,
          serverRevision: 3,
          clientRevision: 4,
          state,
          savedAt: '2026-11-21T15:00:00.000Z',
        },
      },
    );
    await setupAuthMocks(page);
    await setupDesignApiFallback(page);
    await page.route(`**/api/v1/designs/${offlineId}**`, async (route) => {
      if (route.request().url().includes('/lock')) {
        await route.fallback();
        return;
      }
      await route.fulfill({
        status: 500,
        contentType: 'application/json',
        body: JSON.stringify({ error: 'offline' }),
      });
    });
    await login(page);
    await page.goto(`/design/${offlineId}`);
    await expect(page.getByText('Offline. This computer is showing the unsaved copy.')).toBeVisible({
      timeout: 20_000,
    });
    await expect(page.getByText('Offline apartment')).toBeVisible();
    const rooms = await page.evaluate(() => {
      const api = (window as unknown as { __lamnaQA?: { store: { designSummary: () => { rooms: number } } } })
        .__lamnaQA;
      return api?.store.designSummary().rooms ?? 0;
    });
    expect(rooms).toBe(2);
  });

  test('a second tab stays clean while this tab keeps the unsaved copy', async ({ page }) => {
    const state = apartment('Issued kitchen');
    await blockOnboardingTour(page);
    await setupAuthMocks(page);
    await setupDesignApiFallback(page);
    await mockDesignState(page, conflictId, state);

    const page2 = await page.context().newPage();
    await blockOnboardingTour(page2);
    await setupAuthMocks(page2);
    await setupDesignApiFallback(page2);
    await mockDesignState(page2, conflictId, state);

    await login(page);
    await page.goto(`/design/${conflictId}`);
    await page.getByRole('button', { name: /^Save$/ }).waitFor({ state: 'visible', timeout: 20_000 });
    await page.waitForFunction(() => {
      const api = (window as unknown as { __lamnaQA?: { deliverServerCopy?: unknown } }).__lamnaQA;
      return typeof api?.deliverServerCopy === 'function';
    });

    await page2.goto(`/design/${conflictId}`);
    await page2.getByRole('button', { name: /^Save$/ }).waitFor({ state: 'visible', timeout: 20_000 });

    const server = apartment('Server kitchen');
    const pending = await page.evaluate((next) => {
      const api = (window as unknown as {
        __lamnaQA?: { deliverServerCopy: (state: unknown, revision: number) => number | null };
      }).__lamnaQA;
      if (!api?.deliverServerCopy) throw new Error('QA inspector missing');
      return api.deliverServerCopy(next, 4);
    }, server);
    expect(pending).toBe(4);
    await expect(page.getByRole('button', { name: 'Load server copy' })).toBeVisible();
    await expect(page2.getByRole('button', { name: 'Load server copy' })).toHaveCount(0);
    await expect(page2.getByText('Issued kitchen')).toBeVisible();

    await page.getByRole('button', { name: 'Load server copy' }).click();
    await expect(page.getByText('Server kitchen')).toBeVisible();
    await expect(page.getByRole('button', { name: 'Load server copy' })).toHaveCount(0);
  });
});

test('factory can keep the issued size beside the live draft', async ({ page }) => {
  await blockOnboardingTour(page);
  await setupAuthMocks(page);
  await setupDesignApiFallback(page);
  const wo = {
    id: 'wo-ld05',
    orgId: 'org-e2e',
    designId: 'design-ld05',
    state: 'draft',
    notes: null,
    pinnedDesignRevision: 1,
    createdAt: '2026-11-21T15:00:00.000Z',
    updatedAt: '2026-11-21T15:00:00.000Z',
    design: { id: 'design-ld05', name: 'Smoke kitchen', currentVersion: { revision: 2 } },
  };
  const coverage = {
    pinnedRevision: 1,
    liveRevision: 2,
    drift: true,
    rowCount: 1,
    coverage: {},
    flagged: [],
    enriched: [{ panel: 'Top', copies: 1, width: 560, length: 614, thick: 18, material: 'mdf-18' }],
    rowDiff: {
      added: [{ panel: 'Top', copies: 1, width: 560, length: 624, thick: 18, material: 'mdf-18' }],
      removed: [{ panel: 'Top', copies: 1, width: 560, length: 614, thick: 18, material: 'mdf-18' }],
      changed: [],
    },
  };
  let posted: { disposition?: string } | null = null;
  await page.route('**/api/v1/work-orders**', async (route) => {
    const url = route.request().url();
    const method = route.request().method();
    if (method === 'POST' && url.includes('/resync')) {
      posted = route.request().postDataJSON() as { disposition?: string };
      await route.fulfill({
        status: 200,
        contentType: 'application/json',
        body: JSON.stringify({ ...wo, notes: 'kept' }),
      });
      return;
    }
    if (url.includes('/coverage')) {
      await route.fulfill({
        status: 200,
        contentType: 'application/json',
        body: JSON.stringify(coverage),
      });
      return;
    }
    if (method === 'GET' && /\/work-orders\/?(\?|$)/.test(url)) {
      await route.fulfill({
        status: 200,
        contentType: 'application/json',
        body: JSON.stringify({ items: [wo] }),
      });
      return;
    }
    await route.fulfill({
      status: 200,
      contentType: 'application/json',
      body: JSON.stringify(wo),
    });
  });
  await login(page);
  await page.goto('/production');
  await page.getByTestId('pd-wo-wo-ld05').click();
  await expect(page.getByTestId('pd-size-shift')).toContainText('issued 614 mm stays');
  await expect(page.getByTestId('pd-size-shift')).toContainText('624 mm');
  await page.getByTestId('pd-keep-issued').click();
  await expect.poll(() => posted?.disposition).toBe('keep-issued');
});
