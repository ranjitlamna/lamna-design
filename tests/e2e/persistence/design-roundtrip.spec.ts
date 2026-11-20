/**
 * Save/load: design summary hash stable across reload after explicit save.
 */
import { MODULAR_KITCHEN_STATE } from '../../../fixtures/modular-kitchen';
import {
  blockOnboardingTour,
  login,
  setupAuthMocks,
  setupDesignApiFallback,
} from '../../../e2e/helpers/mock-api';
import { test, expect } from '../../../e2e/support/base-test';
import { mockPersistedDesign } from '../../../e2e/support/persistence-mocks';
import { qaDesignSummary, waitForQaInspector } from '../../../e2e/support/inspector';

const DESIGN_ID = 'e2e-persist-roundtrip';

test.describe('persistence — design round trip', () => {
  test.beforeEach(async ({ page }) => {
    await blockOnboardingTour(page);
    await setupDesignApiFallback(page);
    await setupAuthMocks(page);
    await mockPersistedDesign(page, DESIGN_ID, MODULAR_KITCHEN_STATE);
    await login(page);
  });

  test('reload preserves module count and state hash after Save', async ({ page }) => {
    await page.goto(`/design/${DESIGN_ID}`);
    await waitForQaInspector(page, 60_000);
    const before = await qaDesignSummary(page);
    await page.getByRole('button', { name: /^Save$/ }).click();
    await expect(page.getByRole('button', { name: /^Save$/ })).toBeEnabled({ timeout: 15_000 });

    await page.reload();
    await waitForQaInspector(page, 60_000);
    const after = await qaDesignSummary(page);
    expect(after.modules).toBe(before.modules);
    expect(after.stateHash).toBe(before.stateHash);
  });
});
