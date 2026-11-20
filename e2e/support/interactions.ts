import type { Page } from '@playwright/test';
import { blockOnboardingTour, login, setupAuthMocks } from '../helpers/mock-api';
import { qaScreenPoint, waitForQaInspector } from './inspector';

export async function openDesignWorkspace(
  page: Page,
  designId: string,
  opts?: { setupMocks?: boolean }
): Promise<void> {
  if (opts?.setupMocks !== false) await setupAuthMocks(page);
  await login(page);
  await blockOnboardingTour(page);
  await page.goto(`/design/${designId}`);
  await page.locator('canvas').first().waitFor({ state: 'visible', timeout: 30_000 });
}

/** Real UI click at the module centre projected from the 3D inspector (main canvas). */
export async function clickModuleOnCanvas(page: Page, moduleId: string): Promise<void> {
  await waitForQaInspector(page);
  const pt = await qaScreenPoint(page, 'main', moduleId);
  if (!pt) throw new Error(`qaScreenPoint returned null for module ${moduleId}`);
  const three = page.getByTestId('three').locator('canvas');
  const box = await three.boundingBox();
  if (!box) throw new Error('main 3D canvas has no bounding box');
  await page.mouse.click(box.x + pt.x, box.y + pt.y);
}
