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

/** Pin the WebGL canvas box so a 1px resize loop cannot block the shot. */
export async function freezeCanvasForShot(page: Page): Promise<void> {
  await page.locator('canvas[data-engine]').first().evaluate((el) => {
    const canvas = el as HTMLCanvasElement;
    const box = canvas.getBoundingClientRect();
    const w = Math.round(box.width);
    const h = Math.round(box.height);
    canvas.style.setProperty('width', `${w}px`, 'important');
    canvas.style.setProperty('height', `${h}px`, 'important');
    canvas.style.setProperty('max-width', `${w}px`, 'important');
    canvas.style.setProperty('max-height', `${h}px`, 'important');
    canvas.style.setProperty('flex', '0 0 auto', 'important');
    document.documentElement.style.setProperty('overflow', 'hidden', 'important');
  });
}
