import type { Page } from '@playwright/test';
import type { DesignState } from '@lamna/types';
import { designApiPayload } from './fixture-design';

export type PersistedDesign = {
  revision: number;
  state: DesignState;
  name: string;
};

/** Stateful mock for save/load persistence specs (register after auth + fallback). */
export async function mockPersistedDesign(page: Page, designId: string, initial: DesignState, projectId?: string): Promise<PersistedDesign> {
  const store: PersistedDesign = {
    revision: 1,
    state: structuredClone(initial),
    name: initial.designName ?? designId,
  };

  await page.route(`**/api/v1/designs/${designId}**`, async (route) => {
    const url = route.request().url();
    if (url.includes('/lock') || url.includes('/versions')) {
      await route.fallback();
      return;
    }
    const method = route.request().method();
    if (method === 'GET' && /\/designs\/[^/]+$/.test(url)) {
      await route.fulfill({
        status: 200,
        contentType: 'application/json',
        body: JSON.stringify({ ...designApiPayload(designId, store.state, store.revision), projectId }),
      });
      return;
    }
    if (method === 'PUT' || method === 'PATCH') {
      const headers = route.request().headers();
      const ifMatch = headers['if-match'] ?? headers['If-Match'];
      const expected = ifMatch?.match(/"(\d+)"/)?.[1];
      if (expected != null && Number(expected) !== store.revision) {
        await route.fulfill({
          status: 412,
          contentType: 'application/json',
          body: JSON.stringify({ error: 'Revision conflict', currentRevision: store.revision }),
        });
        return;
      }
      const body = route.request().postDataJSON() as { state?: DesignState; name?: string };
      if (body.state) store.state = body.state;
      if (body.name) store.name = body.name;
      store.revision += 1;
      await route.fulfill({
        status: 200,
        contentType: 'application/json',
        body: JSON.stringify({ ...designApiPayload(designId, store.state, store.revision), projectId }),
      });
      return;
    }
    await route.fallback();
  });

  return store;
}
