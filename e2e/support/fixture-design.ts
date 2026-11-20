import type { Page } from '@playwright/test';
import type { DesignState } from '@lamna/types';
import { WALKTHROUGH_DESIGN_ID } from '../fixtures/walkthrough-design';

export function designApiPayload(id: string, state: DesignState, currentRevision = 1) {
  return {
    id,
    name: state.designName ?? id,
    state,
    currentRevision,
    orgId: 'org-e2e',
    createdAt: new Date().toISOString(),
    updatedAt: new Date().toISOString(),
  };
}

/** Mock GET/PATCH for a single design id with the given fixture state. */
export async function mockDesignState(page: Page, designId: string, state: DesignState): Promise<void> {
  const payload = designApiPayload(designId, state);
  await page.route(`**/api/v1/designs/${designId}**`, async (route) => {
    const method = route.request().method();
    if (method === 'GET') {
      await route.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify(payload) });
      return;
    }
    if (method === 'PATCH' || method === 'PUT') {
      await route.fulfill({
        status: 200,
        contentType: 'application/json',
        body: JSON.stringify({ ...payload, currentRevision: 2 }),
      });
      return;
    }
    await route.fallback();
  });
}

export const QA_INFRA_DESIGN_ID = WALKTHROUGH_DESIGN_ID;
