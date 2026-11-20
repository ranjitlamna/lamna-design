import type { Page } from '@playwright/test';
import {
  WALKTHROUGH_DESIGN_ID,
  walkthroughDesignPayload,
} from '../fixtures/walkthrough-design';

/** LamnaPlus-shaped user — adoptUserPayload maps super_admin → admin role. */
export const E2E_MOCK_USER = {
  id: 1,
  email: 'qa@lamna.com',
  phone: '9999999999',
  firstName: 'QA',
  lastName: 'Bot',
  userRoles: [{ role: { name: 'super_admin' } }],
};

export const E2E_MOCK_TOKEN =
  'eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9.' +
  btoa(JSON.stringify({ exp: Math.floor(Date.now() / 1000) + 3600 }));

const sessionJson = () =>
  JSON.stringify({ token: E2E_MOCK_TOKEN, user: E2E_MOCK_USER });

const profileJson = () => JSON.stringify({ user: E2E_MOCK_USER });

/**
 * Mock LamnaPlus auth + projects. Uses the Vite proxy path `/lamna-auth/**`
 * and legacy auth URL patterns so restoreSession survives full page reloads.
 */
export async function setupAuthMocks(page: Page) {
  await page.route('**/lamna-auth/**', async (route) => {
    const url = route.request().url();
    const method = route.request().method();

    if (url.includes('/auth/login') && method === 'POST') {
      await route.fulfill({
        status: 200,
        contentType: 'application/json',
        body: sessionJson(),
      });
      return;
    }
    if (url.includes('/auth/refresh')) {
      await route.fulfill({
        status: 200,
        contentType: 'application/json',
        body: sessionJson(),
      });
      return;
    }
    if (url.includes('/auth/profile') || url.includes('/auth/me')) {
      await route.fulfill({
        status: 200,
        contentType: 'application/json',
        body: profileJson(),
      });
      return;
    }
    if (url.includes('/auth/logout')) {
      await route.fulfill({ status: 200, body: '' });
      return;
    }
    if (url.includes('/projects')) {
      await route.fulfill({
        status: 200,
        contentType: 'application/json',
        body: JSON.stringify({
          projects: [{ id: 1, name: 'E2E Project', createdAt: new Date().toISOString() }],
          pagination: { page: 1, limit: 50, total: 1, pages: 1 },
        }),
      });
      return;
    }
    if (url.includes('/stock-modules')) {
      await route.fulfill({
        status: 200,
        contentType: 'application/json',
        body: JSON.stringify({ success: true, data: [] }),
      });
      return;
    }
    if (url.includes('/laminate-master')) {
      await route.fulfill({
        status: 200,
        contentType: 'application/json',
        body: JSON.stringify([]),
      });
      return;
    }
    await route.fulfill({
      status: 200,
      contentType: 'application/json',
      body: JSON.stringify({ ok: true }),
    });
  });

  // Legacy absolute patterns (CI / env without proxy prefix).
  for (const [pattern, body] of [
    ['**/auth/login', sessionJson()],
    ['**/auth/refresh', sessionJson()],
    ['**/auth/profile', profileJson()],
  ] as const) {
    await page.route(pattern, (route) => {
      if (route.request().method() === 'POST' && pattern.includes('login')) {
        route.fulfill({ status: 200, contentType: 'application/json', body });
      } else if (!pattern.includes('login')) {
        route.fulfill({ status: 200, contentType: 'application/json', body });
      } else {
        route.continue();
      }
    });
  }
  await page.route('**/auth/logout', (route) => route.fulfill({ status: 200 }));
}

/** Safe defaults for any design-server call that would otherwise 401 and wipe auth. */
export async function setupDesignApiFallback(page: Page) {
  await page.route('**/api/v1/**', async (route) => {
    const url = route.request().url();
    const method = route.request().method();

    if (url.includes('/designs/') && url.includes('/lock')) {
      await route.fulfill({
        status: 200,
        contentType: 'application/json',
        body: JSON.stringify({
          designId: WALKTHROUGH_DESIGN_ID,
          holderId: '1',
          holderName: 'QA Bot',
          isMine: true,
          expiresAt: new Date(Date.now() + 3600_000).toISOString(),
        }),
      });
      return;
    }
    if (url.includes('/notifications')) {
      await route.fulfill({
        status: 200,
        contentType: 'application/json',
        body: JSON.stringify({ items: [] }),
      });
      return;
    }
    if (url.includes('/branding')) {
      await route.fulfill({
        status: 200,
        contentType: 'application/json',
        body: JSON.stringify({
          branding: { displayName: 'Lamna E2E', logoUrl: null, tagline: null, expiryNotice: null },
        }),
      });
      return;
    }
    if (url.includes('/materials')) {
      await route.fulfill({
        status: 200,
        contentType: 'application/json',
        body: JSON.stringify({
          items: [{ id: 'mat-local-1', name: 'White Laminate' }],
        }),
      });
      return;
    }
    if (url.includes('/lamnaplus/designs/') && url.includes('/links')) {
      await route.fulfill({
        status: 200,
        contentType: 'application/json',
        body: JSON.stringify({ design: { lamnaPlusProjectId: null } }),
      });
      return;
    }
    if (url.includes('/render/worker-health')) {
      await route.fulfill({
        status: 200,
        contentType: 'application/json',
        body: JSON.stringify({
          mode: 'cpu-preview',
          blenderConfigured: false,
          blenderPath: null,
          redisConfigured: false,
          workerListening: false,
          photorealReady: false,
          message: 'CPU preview mode',
          setupSteps: [],
        }),
      });
      return;
    }
    if (url.includes('/render/credits')) {
      await route.fulfill({
        status: 200,
        contentType: 'application/json',
        body: JSON.stringify({
          balance: 100,
          pricing: {
            still: { eevee: 0, 'cycles-cpu': 1, 'cycles-gpu': 2 },
            pano: {
              '4k': { eevee: 1, 'cycles-cpu': 2, 'cycles-gpu': 3 },
              '6k': { eevee: 2, 'cycles-cpu': 3, 'cycles-gpu': 4 },
              '8k': { eevee: 3, 'cycles-cpu': 4, 'cycles-gpu': 5 },
            },
          },
        }),
      });
      return;
    }
    if (url.includes('/render')) {
      await route.fulfill({
        status: 200,
        contentType: 'application/json',
        body: JSON.stringify({ items: [] }),
      });
      return;
    }
    if (url.includes('/cnc/formats')) {
      await route.fulfill({
        status: 200,
        contentType: 'application/json',
        body: JSON.stringify({ enabled: [] }),
      });
      return;
    }
    if (url.includes('/work-orders')) {
      await route.fulfill({
        status: 200,
        contentType: 'application/json',
        body: JSON.stringify({ items: [] }),
      });
      return;
    }
    if (url.includes('/nesting')) {
      await route.continue();
      return;
    }
    if (method === 'GET' && /\/designs\/[^/]+$/.test(url)) {
      await route.continue();
      return;
    }
    if (method === 'PATCH' && url.includes('/designs/')) {
      await route.fulfill({
        status: 200,
        contentType: 'application/json',
        body: JSON.stringify(walkthroughDesignPayload()),
      });
      return;
    }

    await route.fulfill({
      status: 200,
      contentType: 'application/json',
      body: JSON.stringify({ items: [], ok: true }),
    });
  });
}

/** Walkthrough fixture design — register AFTER setupDesignApiFallback so this handler wins. */
export async function setupWalkthroughDesignMocks(page: Page) {
  const payload = walkthroughDesignPayload();

  await page.route(`**/api/v1/designs/${WALKTHROUGH_DESIGN_ID}**`, async (route) => {
    if (route.request().url().includes('/lock')) {
      await route.fallback();
      return;
    }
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
    if (method === 'DELETE') {
      await route.fulfill({ status: 204, body: '' });
      return;
    }
    await route.fulfill({
      status: 200,
      contentType: 'application/json',
      body: JSON.stringify({ ok: true }),
    });
  });
}

/** Public share viewer GET /api/v1/share/designs/:id?t=… (no auth). */
export async function setupShareViewerMock(page: Page, token = 'e2e-share-token') {
  const payload = walkthroughDesignPayload();
  await page.route(`**/api/v1/share/designs/${WALKTHROUGH_DESIGN_ID}**`, async (route) => {
    const url = route.request().url();
    if (!url.includes(`t=${encodeURIComponent(token)}`) && !url.includes(`t=${token}`)) {
      await route.fulfill({ status: 403, contentType: 'application/json', body: JSON.stringify({ error: 'bad token' }) });
      return;
    }
    await route.fulfill({
      status: 200,
      contentType: 'application/json',
      body: JSON.stringify({
        id: payload.id,
        name: payload.name,
        currentRevision: payload.currentRevision,
        state: payload.state,
        scope: 'preview',
        expiresAt: new Date(Date.now() + 86_400_000).toISOString(),
      }),
    });
  });
}

/** Navigate via login route; restoreSession mocks usually skip the form and land on /projects. */
export async function login(page: Page) {
  await page.goto('/login');
  const identifier = page.locator('input[name="identifier"]');
  if (await identifier.isVisible({ timeout: 2_000 }).catch(() => false)) {
    await identifier.fill('9999999999');
    await page.locator('input[name="password"]').fill('000000');
    await page.getByRole('button', { name: /Sign in/i }).click();
  }
  await page.waitForURL(/\/projects/, { timeout: 15_000 });
}

/** Prevent onboarding overlay from blocking view-mode clicks (tour starts after 800ms). */
export async function blockOnboardingTour(page: Page) {
  await page.addInitScript(() => {
    localStorage.setItem('lamna.onboarding.v1.dismissed', '1');
  });
}

export async function dismissOnboardingTour(page: Page) {
  const skip = page.getByRole('button', { name: /Skip tour/i });
  if (await skip.isVisible({ timeout: 2_000 }).catch(() => false)) {
    await skip.click();
  }
}

export async function openWalkthroughDesign(page: Page) {
  await page.goto(`/design/${WALKTHROUGH_DESIGN_ID}`);
  await page.getByRole('button', { name: /^Save$/ }).waitFor({ state: 'visible', timeout: 20_000 });
  await dismissOnboardingTour(page);
}

/** Server nesting payload shape expected by manufacturing/CutlistPanel (board nested under .board). */
export const MOCK_NEST_SERVER_SUCCESS = {
  algorithm: 'maxrects-bssf@1',
  boards: [
    {
      board: { material: 'mdf-18', thick: 18, width: 1220, length: 2440, kerf: 4 },
      placed: [{ panel: 'Side L', x: 0, y: 0, width: 560, length: 720, rotated: false }],
      utilization: 0.42,
      remnants: [{ w: 660, h: 2440, areaMm2: 660 * 2440 }],
    },
  ],
  summary: {
    placedRectCount: 1,
    sheetCount: 1,
    overallUtilization: 0.42,
    totalBoardAreaMm2: 1220 * 2440,
    totalPlacedAreaMm2: 560 * 720,
    unplacedPanelCount: 0,
  },
  unplaced: [],
};
