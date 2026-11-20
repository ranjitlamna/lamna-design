import type { Page } from '@playwright/test';

/** Disable CSS animations/transitions for deterministic screenshots. */
export async function stabilizeVisualPage(page: Page): Promise<void> {
  await page.addStyleTag({
    content: `
      *, *::before, *::after {
        animation-duration: 0s !important;
        animation-delay: 0s !important;
        transition-duration: 0s !important;
        transition-delay: 0s !important;
      }
    `,
  });
}

export const VISUAL_SCREENSHOT_OPTS = {
  maxDiffPixelRatio: 0.02,
  animations: 'disabled' as const,
};
