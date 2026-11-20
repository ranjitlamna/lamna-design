import { expect, test } from './support/base-test';
import {
  blockOnboardingTour,
  login,
  setupAuthMocks,
  setupDesignApiFallback,
} from './helpers/mock-api';

test.describe('P6 admin Project Hub live WIP', () => {
  test.setTimeout(60_000);

  test.beforeEach(async ({ page }) => {
    await blockOnboardingTour(page);
    await setupAuthMocks(page);
    await setupDesignApiFallback(page);
    await page.route('**/api/v1/admin/project-hub/wip**', async (route) => {
      await route.fulfill({
        status: 200,
        contentType: 'application/json',
        body: JSON.stringify({
          items: [
            {
              designId: 'd-wip-1',
              name: 'Kitchen WIP',
              pipelineStage: 'design',
              editCount: 4,
              lastEditedAt: new Date().toISOString(),
              activityHeatmap: [0, 1, 3],
              actorId: 'u1',
              actorName: 'QA Bot',
            },
          ],
        }),
      });
    });
    await page.route('**/api/v1/admin/project-hub**', async (route) => {
      if (route.request().url().includes('/wip')) {
        await route.fallback();
        return;
      }
      await route.fulfill({
        status: 200,
        contentType: 'application/json',
        body: JSON.stringify({
          items: [
            {
              id: 'p1',
              name: 'E2E Project',
              lamnaPlusProjectId: '42',
              designCount: 2,
              createdAt: new Date().toISOString(),
              updatedAt: new Date().toISOString(),
            },
          ],
        }),
      });
    });
  });

  test('admin sees designer WIP table', async ({ page }) => {
    await login(page);
    await page.goto('/admin/project-hub');
    await expect(page.getByTestId('admin-project-hub-wip')).toBeVisible({ timeout: 15_000 });
    await expect(page.getByText('Kitchen WIP')).toBeVisible();
    await expect(page.getByText('QA Bot')).toBeVisible();
    await expect(page.getByText('E2E Project')).toBeVisible();
  });
});
