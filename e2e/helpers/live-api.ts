/**
 * Live E2E helpers — real API + Postgres (no route mocks).
 * Used when E2E_LIVE=1.
 */
import type { APIResponse, Page } from '@playwright/test';

const E2E_KITCHEN_NAME = 'E2E Live Factory Kitchen';
const E2E_KITCHEN_STATE = {
  designName: E2E_KITCHEN_NAME,
  rooms: [
    {
      id: 'e2e-live-kitchen',
      name: 'Kitchen',
      walls: [],
      modules: [
        {
          id: 'e2e-base-600',
          type: 'base',
          x: 0,
          y: 0,
          width: 600,
          height: 720,
          depth: 580,
          thick: 18,
          shelves: 1,
          drawers: 0,
          material: 'BWR Ply',
        },
      ],
    },
  ],
};

let cachedDesignId: string | null = null;
let cachedPlusProjectId: number | null = null;

async function liveFetch(
  page: Page,
  method: 'get' | 'post' | 'put' | 'patch',
  url: string,
  data?: unknown
): Promise<APIResponse> {
  let last: APIResponse | undefined;
  for (let attempt = 0; attempt < 8; attempt++) {
    last =
      method === 'get'
        ? await page.request.get(url)
        : await page.request[method](url, data !== undefined ? { data } : undefined);
    if (last.status() !== 429) return last;
    await page.waitForTimeout(1500 * (attempt + 1));
  }
  throw new Error(`${method.toUpperCase()} ${url} 429 after retries: ${last ? await last.text() : ''}`);
}

export async function loginLive(page: Page) {
  await page.addInitScript(() => {
    localStorage.setItem('lamna.onboarding.v1.dismissed', '1');
  });
  await page.goto('/login');
  const identifier = page.locator('input[name="identifier"]');
  await identifier.waitFor({ state: 'visible', timeout: 15_000 });
  await identifier.fill(process.env.E2E_LOGIN_ID ?? '9999999999');
  await page.locator('input[name="password"]').fill(process.env.E2E_LOGIN_PASSWORD ?? '000000');
  await page.getByRole('button', { name: /Sign in/i }).click();
  await page.waitForURL(/\/projects/, { timeout: 30_000 });
}

async function listLiveDesigns(page: Page): Promise<Array<{ id: string; name?: string }>> {
  const res = await liveFetch(page, 'get', '/api/v1/designs?limit=50');
  if (!res.ok()) {
    throw new Error(`GET /designs failed: ${res.status()} ${await res.text()}`);
  }
  const body = (await res.json()) as { items?: { id: string; name?: string }[] };
  return (body.items ?? []).filter((d) => d.id);
}

async function designHasModules(page: Page, designId: string): Promise<boolean> {
  const res = await liveFetch(page, 'get', `/api/v1/designs/${designId}`);
  if (!res.ok()) return false;
  const body = (await res.json()) as {
    state?: { rooms?: Array<{ modules?: unknown[] }>; floors?: Array<{ rooms?: Array<{ modules?: unknown[] }> }> };
  };
  const rooms = [
    ...(body.state?.rooms ?? []),
    ...(body.state?.floors ?? []).flatMap((f) => f.rooms ?? []),
  ];
  return rooms.some((r) => (r.modules?.length ?? 0) > 0);
}

/** Design with at least one cabinet so release mint has panels. */
async function ensureLiveKitchenDesign(page: Page): Promise<string> {
  const fromEnv = process.env.E2E_DESIGN_ID?.trim();
  if (fromEnv) return fromEnv;

  const listed = await listLiveDesigns(page);
  const named = listed.find((d) => d.name === E2E_KITCHEN_NAME);
  if (named && (await designHasModules(page, named.id))) return named.id;

  const created = await liveFetch(page, 'post', '/api/v1/designs', {
    name: E2E_KITCHEN_NAME,
    state: E2E_KITCHEN_STATE,
  });
  if (!created.ok()) {
    throw new Error(`POST /designs kitchen ${created.status()}: ${await created.text()}`);
  }
  const id = ((await created.json()) as { id?: string }).id;
  if (!id) throw new Error('POST /designs kitchen returned no id');
  return id;
}

async function livePlusProjectId(page: Page, designId: string): Promise<number | null> {
  const res = await liveFetch(page, 'get', `/api/v1/lamnaplus/designs/${designId}/links`);
  if (!res.ok()) return null;
  const body = (await res.json()) as { design?: { lamnaPlusProjectId?: string | null } };
  const n = Number(body.design?.lamnaPlusProjectId);
  return Number.isFinite(n) && n >= 1 ? n : null;
}

function unwrapPlusId(raw: unknown): number | null {
  if (!raw || typeof raw !== 'object') return null;
  const r = raw as { id?: unknown; data?: { id?: unknown }; project?: { id?: unknown } };
  const n = Number(r.id ?? r.data?.id ?? r.project?.id);
  return Number.isFinite(n) && n >= 1 ? n : null;
}

/** New Plus project each Playwright process so remint identifiers stay unique. */
async function createFreshPlusProject(page: Page): Promise<number> {
  const created = await plusFetch(page, 'post', '/projects', {
    name: `E2E Live ${Date.now()}`,
  });
  if (!created.ok()) {
    throw new Error(
      `Plus POST /projects ${created.status()}: ${await created.text()} — grant projects.create or set E2E_PLUS_PROJECT_ID`
    );
  }
  const id = unwrapPlusId(await created.json());
  if (!id) throw new Error('Plus POST /projects returned no id');
  return id;
}

/** Link design → first Plus project + a space so release-to-factory can push. */
export async function ensureLivePlusLink(page: Page, designId: string): Promise<number> {
  const fromEnv = Number(process.env.E2E_PLUS_PROJECT_ID ?? '');
  let projectId =
    cachedPlusProjectId ?? (Number.isFinite(fromEnv) && fromEnv >= 1 ? fromEnv : null);
  if (projectId == null) {
    projectId = await createFreshPlusProject(page);
    cachedPlusProjectId = projectId;
  }
  const existing = await livePlusProjectId(page, designId);
  if (existing !== projectId) {
    const link = await liveFetch(page, 'put', `/api/v1/lamnaplus/designs/${designId}/project-link`, {
      lamnaPlusProjectId: projectId,
    });
    if (!link.ok()) {
      throw new Error(`project-link ${link.status()}: ${await link.text()}`);
    }
  }

  const spacesRes = await page.request.get(`/api/v1/lamnaplus/projects/${projectId}/spaces`);
  let spaceId: number | undefined;
  if (spacesRes.ok()) {
    const spaces = ((await spacesRes.json()) as { items?: { id: number }[] }).items ?? [];
    spaceId = spaces[0]?.id;
  }
  if (spaceId == null) {
    const created = await page.request.post('/api/v1/lamnaplus/spaces', {
      data: {
        designId,
        lamnaPlusProjectId: projectId,
        roomId: 'e2e-live',
        floorId: 'ground',
        name: 'E2E Live Kitchen',
      },
    });
    if (!created.ok()) {
      throw new Error(`space.create ${created.status()}: ${await created.text()}`);
    }
    const out = (await created.json()) as { succeeded?: boolean; resultIds?: string };
    if (out.resultIds) {
      try {
        const parsed = JSON.parse(out.resultIds) as { lpSpaceId?: number };
        spaceId = parsed.lpSpaceId;
      } catch {
        /* list below */
      }
    }
    if (spaceId == null) {
      const again = await page.request.get(`/api/v1/lamnaplus/projects/${projectId}/spaces`);
      spaceId = (((await again.json()) as { items?: { id: number }[] }).items ?? [])[0]?.id;
    }
  }
  if (spaceId != null) {
    const spaceLink = await page.request.put(`/api/v1/designs/${designId}/lamnaplus-link`, {
      data: { lamnaPlusSpaceId: spaceId },
    });
    if (!spaceLink.ok()) {
      throw new Error(`lamnaplus-link ${spaceLink.status()}: ${await spaceLink.text()}`);
    }
  }
  return projectId;
}

/** Resolve a design id for live smokes — kitchen with panels + Plus project/space. */
export async function resolveLiveDesignId(page: Page): Promise<string> {
  if (cachedDesignId) {
    await ensureLivePlusLink(page, cachedDesignId);
    return cachedDesignId;
  }
  const id = await ensureLiveKitchenDesign(page);
  await ensureLivePlusLink(page, id);
  cachedDesignId = id;
  return id;
}

/** Plus API through the Vite `/lamna-auth` proxy so login cookies travel. */
export function plusApiPath(path: string): string {
  const p = path.startsWith('/') ? path : `/${path}`;
  const withApi = p.startsWith('/api/') || p === '/api' ? p : `/api${p}`;
  return `/lamna-auth${withApi}`;
}

const PLUS_XHR = { 'X-Requested-With': 'XMLHttpRequest' };

async function plusFetch(
  page: Page,
  method: 'get' | 'post' | 'put' | 'patch',
  path: string,
  data?: unknown
): Promise<APIResponse> {
  const url = plusApiPath(path);
  return method === 'get'
    ? page.request.get(url, { headers: PLUS_XHR })
    : page.request[method](url, { headers: PLUS_XHR, ...(data !== undefined ? { data } : {}) });
}

export async function fetchPlusLabelScanTargets(
  page: Page,
  projectId: number
): Promise<Array<{ panelUuid?: string; panelIdentifier?: string }>> {
  const res = await plusFetch(page, 'get', `/cutlists/labels/records/${projectId}?type=project`);
  if (!res.ok()) {
    throw new Error(`Plus label records ${res.status()}: ${await res.text()}`);
  }
  const body = (await res.json()) as {
    panelData?: Array<{
      panelUuid?: string;
      panelIdentifier?: string;
      source?: string;
      designId?: string | null;
    }>;
  };
  const rows = Array.isArray(body.panelData) ? body.panelData : [];
  const fromDesign = rows.filter((r) => r.source === 'lamna-design' || r.designId);
  const pick = fromDesign.length ? fromDesign : rows;
  const unique = new Map<string, { panelUuid?: string; panelIdentifier?: string }>();
  for (const r of pick) {
    const panelUuid = r.panelUuid?.trim() || undefined;
    const panelIdentifier = r.panelIdentifier?.trim() || undefined;
    const key = panelIdentifier || panelUuid;
    if (!key) continue;
    unique.set(key, { panelUuid, panelIdentifier });
  }
  return [...unique.values()];
}

export async function scanPlusLabel(
  page: Page,
  args: {
    projectId: number;
    panelUuid?: string;
    panelIdentifier?: string;
    scanType: 'production' | 'drilling' | 'qc' | 'packing';
  }
): Promise<{ ok: boolean; status: number; body: string }> {
  const res = await plusFetch(page, 'post', '/cutlists/labels/scan', {
    type: 'project',
    projectId: args.projectId,
    scanType: args.scanType,
    ...(args.panelUuid ? { panelUuid: args.panelUuid } : {}),
    ...(args.panelIdentifier ? { panelIdentifier: args.panelIdentifier } : {}),
  });
  return { ok: res.ok(), status: res.status(), body: await res.text() };
}

export async function waitForWorkOrderState(
  page: Page,
  workOrderId: string,
  expected: string,
  timeoutMs = 30_000
): Promise<string> {
  const deadline = Date.now() + timeoutMs;
  let last = '';
  while (Date.now() < deadline) {
    const res = await liveFetch(page, 'get', `/api/v1/work-orders/${workOrderId}`);
    if (res.ok()) {
      const body = (await res.json()) as { state?: string };
      last = body.state ?? '';
      if (last === expected) return last;
    } else {
      last = `${res.status()}`;
    }
    await page.waitForTimeout(800);
  }
  throw new Error(`WO ${workOrderId} still ${last || 'unknown'}, wanted ${expected}`);
}

const WO_BACK: Record<string, string> = {
  dispatch: 'qc',
  qc: 'assembly',
  assembly: 'drilling',
  drilling: 'edging',
  edging: 'cutting',
};

/** Walk WO backward so a re-run can start at cutting. */
export async function rewindWorkOrderToCutting(page: Page, workOrderId: string) {
  for (let i = 0; i < 8; i++) {
    const res = await liveFetch(page, 'get', `/api/v1/work-orders/${workOrderId}`);
    if (!res.ok()) throw new Error(`GET WO ${res.status()}: ${await res.text()}`);
    const state = ((await res.json()) as { state?: string }).state ?? '';
    if (state === 'cutting' || state === 'draft') return state;
    const prev = WO_BACK[state];
    if (!prev) throw new Error(`Cannot rewind WO from ${state}`);
    await transitionWorkOrder(page, workOrderId, prev);
  }
  throw new Error(`WO ${workOrderId} did not reach cutting`);
}

export async function releaseLiveToFactory(page: Page, designId: string) {
  const res = await liveFetch(page, 'post', `/api/v1/designs/${designId}/release-to-factory`, {});
  return res;
}

export async function transitionWorkOrder(page: Page, workOrderId: string, state: string) {
  const res = await liveFetch(page, 'patch', `/api/v1/work-orders/${workOrderId}/transition`, {
    state,
  });
  if (!res.ok()) {
    throw new Error(`WO transition ${state} ${res.status()}: ${await res.text()}`);
  }
}

export async function mintShareToken(
  page: Page,
  designId: string,
  scope: 'preview' | 'ar' | 'tour' = 'preview'
) {
  const res = await page.request.post(`/api/v1/designs/${designId}/share-links`, {
    data: { scope, ttlSeconds: 3600 },
  });
  if (!res.ok()) {
    throw new Error(`share-links failed: ${res.status()} ${await res.text()}`);
  }
  const body = (await res.json()) as { token: string };
  return body.token;
}
