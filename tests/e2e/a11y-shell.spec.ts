/**
 * @nightly Accessibility smoke on login shell.
 */
import AxeBuilder from '@axe-core/playwright';
import { test, expect } from '../../e2e/support/base-test';

test.describe('@nightly a11y shell', () => {
  test('login page has no serious axe violations', async ({ page }) => {
    await page.goto('/login');
    const results = await new AxeBuilder({ page }).withTags(['wcag2a', 'wcag2aa']).analyze();
    const serious = results.violations.filter((v) => v.impact === 'serious' || v.impact === 'critical');
    expect(serious, JSON.stringify(serious, null, 2)).toEqual([]);
  });
});
