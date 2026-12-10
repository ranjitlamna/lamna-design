import { createHash } from 'node:crypto';
import { z } from 'zod';
import { HardwareSheetRefSchema } from '@lamna/types';
import { BadRequest, HttpError } from '../errors.js';
import { readIssueEnvelope,parseArtifactArray,parseLabelQrInput } from '@lamna/parametric';
import { env } from '../config/env.js';
import { logger } from '../logger.js';
import { parseLpCutlistIds, planCutlistReplace } from './cutlist-replace-plan.js';
import { extractHardwarePickList, type HardwarePickInput } from './hardware-boq-plan.js';
import { ensureLpPanelMachining } from './lp-panel-mapper.service.js';
import { pickLpArray } from './lamnaplus-list.util.js';
import { withFactoryReleaseLock } from './factory-release-lock.js';

/**
 * Thin server-to-server REST client for LamnaPlus's Cutlist module.
 *
 * Lamna Design owns the parametric design surface and produces `CutlistRow[]`.
 * LamnaPlus is the system of record for projects, spaces, materials, and the
 * actual `Cutlist` / `Panel` rows that drive procurement and the shop floor.
 * This service is the bridge: every call forwards the caller's JWT cookie so
 * LamnaPlus can apply its own RLS / org scoping.
 *
 * Errors here are intentionally noisy (`LamnaPlusError` thrown with status +
 * upstream body) so route handlers can surface actionable messages back to
 * the user — most failures are "material not mapped" or "project not found",
 * both of which are user-fixable.
 */

export class LamnaPlusError extends HttpError {
  status: number;
  body: unknown;
  constructor(status: number, message: string, body: unknown) {
    super(status,'LAMNAPLUS_ERROR',message);
    this.name = 'LamnaPlusError';
    this.status = status;
    this.body = body;
  }
}

function baseUrl(): string {
  return env.LAMNAPLUS_API_URL.replace(/\/$/, '');
}

async function request<T = unknown>(
  token: string,
  method: 'GET' | 'POST' | 'PUT' | 'DELETE',
  path: string,
  body?: unknown,
  retryRateLimit = true,
): Promise<T> {
  const url = `${baseUrl()}${path.startsWith('/') ? path : '/' + path}`;
  const headers: Record<string, string> = {
    Cookie: `auth_token=${token}`,
    Authorization: `Bearer ${token}`,
    'X-Requested-With': 'XMLHttpRequest',
    Accept: 'application/json',
  };
  if (body !== undefined && !(body instanceof FormData)) headers['Content-Type'] = 'application/json';

  let res: Response;
  try {
    res = await fetch(url, {
      method,
      headers,
      body: body instanceof FormData ? body : body !== undefined ? JSON.stringify(body) : undefined,
    });
  } catch (err) {
    logger.warn({ err, url, method }, 'lamnaplus request failed (network)');
    throw new LamnaPlusError(502, 'LamnaPlus is unreachable', null);
  }

  if (res.status === 429 && retryRateLimit) {
    const retryAfter = res.headers.get('retry-after');
    const seconds = retryAfter && /^\d+$/.test(retryAfter)
      ? Number(retryAfter)
      : retryAfter ? (Date.parse(retryAfter) - Date.now()) / 1000 : NaN;
    if (Number.isFinite(seconds) && seconds <= 60) {
      await res.body?.cancel();
      await new Promise(resolve => setTimeout(resolve, Math.max(0, seconds) * 1000));
      return request<T>(token, method, path, body, false);
    }
  }
  const text = await res.text();
  let parsed: unknown = null;
  if (text) {
    try {
      parsed = JSON.parse(text);
    } catch {
      parsed = text;
    }
  }
  if (!res.ok) {
    const message =
      (parsed as { error?: string })?.error ??
      (parsed as { message?: string })?.message ??
      `LamnaPlus ${method} ${path} -> ${res.status}`;
    throw new LamnaPlusError(res.status, message, parsed);
  }
  return parsed as T;
}

// --- Projects & spaces -----------------------------------------------------

/** Project Documents accepts archives and stores the original revision-specific filename. */
export async function deliverWorktopArchive(token: string, projectId: string, file: { name: string; bytes: Uint8Array; description: string }) {
  const path = '/projects/documents';
  type Document = { id: number; projectId: number; originalName: string; fileSize: number };
  const matches = (doc: Document) => doc.projectId === Number(projectId) && doc.originalName === file.name
    && doc.fileSize === file.bytes.length && Number.isInteger(doc.id) && doc.id > 0;
  const docs = await request<Document[]>(token, 'GET', path + '?projectId=' + encodeURIComponent(projectId));
  const existing = docs.find(matches);
  if (existing) return existing.id;
  const form = new FormData();
  form.set('projectId', projectId);
  form.set('comments', file.description);
  form.set('file', new Blob([new Uint8Array(file.bytes)], { type: 'application/zip' }), file.name);
  const doc = await request<Document>(token, 'POST', path, form);
  if (!matches(doc)) throw new LamnaPlusError(502, 'LamnaPlus did not confirm the issued worktop archive.', null);
  return doc.id;
}

export interface LpProject {
  id: number;
  name: string;
  organizationId?: number;
  createdAt?: string;
}

const LaminateCataloguePage = z.object({
  data: z.array(z.object({
    id: z.number().int().positive(),
    name: z.string(),
    brand: z.string().nullable().default(null),
    code: z.string().nullable().default(null),
    subcode: z.string().nullable().default(null),
    purpose: z.enum(['internal', 'external']).nullable().default(null),
    thickness: z.number().nullable().default(null),
    imageUrl: z.string().nullable().default(null),
    inStock: z.number().int().nullable().default(null),
  })),
  page: z.number().int().positive(),
  pageSize: z.number().int().positive(),
  total: z.number().int().nonnegative(),
  totalPages: z.number().int().positive(),
});

export async function listLaminateCatalogue(token: string, query: {
  page: number;
  pageSize: number;
  search?: string;
  purpose?: 'internal' | 'external';
  id?: number;
}) {
  const params = new URLSearchParams({
    page: String(query.page), pageSize: String(query.pageSize),
    listing: 'listed', laminateStatus: 'active', sortBy: 'brand',
  });
  if (query.search) params.set('search', query.search);
  if (query.purpose) params.set('purpose', query.purpose);
  if (query.id != null) params.set('id', String(query.id));
  const raw = await request(token, 'GET', '/material-catalogue/laminates?' + params);
  const result = LaminateCataloguePage.safeParse(raw);
  if (!result.success) throw new LamnaPlusError(502, 'LamnaPlus returned an invalid laminate catalogue page', null);
  return result.data;
}

export async function readLaminateSwatch(token: string, id: number, rendition: 'catalogue' | 'render' = 'catalogue'): Promise<{ bytes: Buffer; type: string }> {
  const raw = await request(token, 'GET', '/material-catalogue/laminates/' + id + (rendition === 'render' ? '?rendition=render' : ''));
  const finish = z.object({ imageUrl: z.string().nullish(), catalogueListed: z.boolean(), laminateStatus: z.string() }).safeParse(raw);
  const image = finish.success && finish.data.catalogueListed && finish.data.laminateStatus === 'active' && finish.data.imageUrl;
  if (!image || !/^\/uploads\/(?:\d+|shared)\/laminates\/[a-zA-Z0-9_-]+\.(?:png|jpe?g|webp)$/i.test(image)) {
    throw new LamnaPlusError(404, 'Laminate swatch unavailable', null);
  }
  const response = await fetch(new URL(image, baseUrl()), {
    headers: { Authorization: 'Bearer ' + token, Cookie: 'auth_token=' + token },
    redirect: 'error',
  });
  if (rendition === 'render' && image.endsWith('-render.webp') && [404, 410].includes(response.status)) {
    await response.body?.cancel();
    return readLaminateSwatch(token, id, 'catalogue');
  }
  const type = response.headers.get('content-type')?.split(';')[0] ?? '';
  if (!response.ok || !['image/png', 'image/jpeg', 'image/webp'].includes(type)) {
    throw new LamnaPlusError(404, 'Laminate swatch unavailable', null);
  }
  return { type, bytes: Buffer.from(await response.arrayBuffer()) };
}

export async function readLpProject(token: string, id: number): Promise<LpProject> {
  const raw = await request<unknown>(token, 'GET', '/projects/' + id);
  const parsed = z.object({ id: z.literal(id), name: z.string().min(1), createdAt: z.string().datetime() }).safeParse(raw);
  if (!parsed.success) throw new LamnaPlusError(502, 'LamnaPlus returned an invalid project', null);
  return parsed.data;
}

export async function listProjects(token: string): Promise<LpProject[]> {
  // LamnaPlus paginates differently in different endpoints; the dashboard list
  // is `/projects?limit=…`. We deliberately request a generous page size — the
  // user only ever picks one project for a design, so this stays cheap.
  const raw = await request<unknown>(token, 'GET', '/projects?limit=200');
  const list = pickLpArray(raw);
  return list
    .filter((p): p is { id: number; name?: string } => !!p && typeof (p as { id?: unknown }).id === 'number')
    .map((p) => ({ id: p.id, name: String(p.name ?? `Project #${p.id}`) }));
}

export interface LpSpace {
  id: number;
  name: string;
  spaceMasterId?: number | null;
}

export async function listSpacesForProject(token: string, projectId: number): Promise<LpSpace[]> {
  const raw = await request<unknown>(token, 'GET', `/space_mapping/project/${projectId}`);
  const list = pickLpArray(raw);
  return list
    .filter((s): s is Record<string, unknown> => !!s && typeof (s as { id?: unknown }).id === 'number')
    .map((s) => ({
      id: Number(s.id),
      name: String(
        s.name ??
          (s as { space_master?: { name?: string } }).space_master?.name ??
          (s as { SpaceMaster?: { name?: string } }).SpaceMaster?.name ??
          `Space #${s.id}`
      ),
      spaceMasterId: typeof s.space_master_id === 'number' ? (s.space_master_id as number) : null,
    }));
}

export interface LpMaterial {
  id: number;
  innerLaminateMasterId?: number | null;
  laminateMasterId?: number;
  outerFinishName?: string;
  woodType?: string | null;
  finishName?: string | null;
  finishBrand?: string | null;
  finishCode?: string | null;
  name: string;
  thickness?: number | null;
  /** Plus sheet token such as `1220X2440`. Null means the row has no sheet. */
  boardSize?: string | null;
  hasGrain?: boolean;
  /** Default edgebanding master id when the material has one. */
  edgeBandingMasterId?: number | null;
  pricePerSqm?: number | null;
}

/** Preserve both specified faces when a designer paints a cabinet with stocked board. */
function stockFinish(row: Record<string, unknown>): string | null {
  const outer = (row.laminate as { name?: string } | undefined)?.name?.trim();
  const inner = (row.innerLaminate as { name?: string } | undefined)?.name?.trim() ||
    (typeof row.inner_laminate_name === 'string' ? row.inner_laminate_name.trim() : '');
  return outer ? (inner ? `${outer} / ${inner}` : outer) : null;
}

function stockFinishIdentity(row: Record<string, unknown>): Pick<LpMaterial, 'finishBrand' | 'finishCode' | 'laminateMasterId' | 'outerFinishName'> {
  const laminate = row.laminate as { id?: number; name?: string; brand?: string; code?: string; subcode?: string } | undefined;
  const code = laminate?.code?.trim();
  const subcode = laminate?.subcode?.trim();
  const qualified = code && subcode && subcode !== '-' && !code.toLowerCase().endsWith(' ' + subcode.toLowerCase())
    ? code + ' ' + subcode
    : code;
  const id = row.laminate_id ?? laminate?.id;
  return { finishBrand: laminate?.brand, finishCode: qualified, outerFinishName: laminate?.name?.trim(),
    ...(typeof id === 'number' && { laminateMasterId: id }) };
}

export async function listMaterialsForProject(
  token: string,
  projectId: number
): Promise<LpMaterial[]> {
  // LamnaPlus exposes per-project materials at `GET /materials?project_id=…`.
  // Some installs use `/materials/project/:id`; we try the query first and fall
  // back if the upstream returns 404.
  let raw: unknown;
  try {
    raw = await request<unknown>(token, 'GET', `/materials?project_id=${projectId}`);
  } catch (err) {
    if (err instanceof LamnaPlusError && err.status === 404) {
      raw = await request<unknown>(token, 'GET', `/materials/project/${projectId}`);
    } else {
      throw err;
    }
  }
  const list = pickLpArray(raw);
  return list
    .filter((m): m is Record<string, unknown> => !!m && typeof (m as { id?: unknown }).id === 'number')
    .map((m) => ({
      id: Number(m.id),
      name: String(
        m.name ??
          (m as { laminate?: { name?: string } }).laminate?.name ??
          `Material #${m.id}`
      ),
      finishName: stockFinish(m),
      innerLaminateMasterId: typeof m.inner_laminate_id === 'number' ? m.inner_laminate_id :
        (m.innerLaminate as { id?: number } | undefined)?.id ?? null,
      ...stockFinishIdentity(m),
      woodType: typeof m.wood_type === 'string' ? m.wood_type.trim().toUpperCase() : null,
      thickness: m.coreThicknessMm != null ? Number(m.coreThicknessMm) :
        m.thickness != null ? Number(m.thickness) : null,
      hasGrain: typeof m.hasGrain === 'boolean' ? m.hasGrain :
        m.hasGrain === 'yes' ? true : m.hasGrain === 'no' ? false : undefined,
      ...('boardSize' in m
        ? {
            boardSize:
              typeof m.boardSize === 'string' && m.boardSize.trim().length > 0 ? m.boardSize.trim() : null,
          }
        : {}),
      edgeBandingMasterId:
        typeof m.edge_banding_master_id === 'number'
          ? (m.edge_banding_master_id as number)
          : null,
      pricePerSqm:
        typeof m.price_per_sqm === 'number'
          ? (m.price_per_sqm as number)
          : typeof m.rate === 'number'
            ? (m.rate as number)
            : m.price_per_sqm != null
              ? Number(m.price_per_sqm)
              : m.pricePerSqm != null
                ? Number(m.pricePerSqm)
                : null,
    }));
}

// --- Cutlist write ---------------------------------------------------------

export interface LpEdgeBandingSide {
  edge_banding_master_id: number;
  thickness?: number;
  width?: number;
  uom?: 'mm';
}

export interface LpStructuredMachining {
  panel: string;
  width: number;
  length: number;
  thickness: number;
  ops: Array<Record<string, unknown>>;
}

export interface LpPanelInput {
  panel_type: string;
  num_copies: number;
  description?: string;
  panel: {
    material_id: number;
    length: number;
    width: number;
    thickness: number;
    uom?: 'mm';
  };
  top_edge_banding?: LpEdgeBandingSide;
  right_edge_banding?: LpEdgeBandingSide;
  bottom_edge_banding?: LpEdgeBandingSide;
  left_edge_banding?: LpEdgeBandingSide;
  machining?: LpStructuredMachining;
  machining_status?: string;
  importGroupId?: string;
  importIntent?: Record<string, unknown>;
}

export interface LpCreateCutlistRequest {
  project_id: number;
  entity_type?: 'project';
  space_id: number;
  module_id?: number;
  panels: LpPanelInput[];
  hardwarePickList?: HardwarePickInput[];
}

export interface LpCutlistRow {
  id: number;
  panel_type?: string | null;
  num_of_copies?: number | null;
  importIntent?: unknown;
  importGroupId?: string | null;
}

export async function createCutlist(
  token: string,
  body: LpCreateCutlistRequest,
  replaceIds?: number[],
): Promise<LpCutlistRow[]> {
  const raw = replaceIds?.length
    ? await request<unknown>(token, 'POST', '/cutlists/design-replacement', { ...body, replace_ids: replaceIds })
    : await request<unknown>(token, 'POST', '/cutlists', body);
  return pickLpArray(raw)
    .filter((r): r is { id: number } => !!r && typeof (r as { id?: unknown }).id === 'number')
    .map((r) => r as LpCutlistRow);
}

// --- Spaces (live sync) ----------------------------------------------------

export interface LpCreateSpaceRequest {
  project_id: number;
  /** Plain space name. We compose floor+room outside this client. */
  name: string;
  /** Optional `space_master_id`. When omitted LamnaPlus creates a "temporary" space. */
  space_master_id?: number | null;
}

export async function createSpace(
  token: string,
  body: LpCreateSpaceRequest
): Promise<LpSpace> {
  // LamnaPlus exposes two endpoints depending on whether a SpaceMaster exists:
  //  - `POST /space_mapping/temporary` for ad-hoc named spaces
  //  - `POST /space_mapping`           for SpaceMaster-anchored spaces
  // We pick the temporary path when no master id is supplied.
  const isTemp = !body.space_master_id;
  const path = isTemp ? '/space_mapping/temporary' : '/space_mapping';
  const payload = isTemp
    ? { project_id: body.project_id, name: body.name }
    : {
        project_id: body.project_id,
        name: body.name,
        space_master_id: body.space_master_id,
      };
  const raw = await request<unknown>(token, 'POST', path, payload);
  const obj = unwrapObject(raw);
  if (!obj || typeof obj.id !== 'number') {
    throw new LamnaPlusError(502, 'LamnaPlus did not return a space id', raw);
  }
  return {
    id: obj.id,
    name: String(obj.name ?? body.name),
    spaceMasterId:
      typeof obj.space_master_id === 'number' ? (obj.space_master_id as number) : null,
  };
}

export async function renameSpace(
  token: string,
  spaceId: number,
  name: string
): Promise<void> {
  await request(token, 'PUT', `/space_mapping/${spaceId}`, { name });
}

export async function deleteSpace(token: string, spaceId: number): Promise<void> {
  await request(token, 'DELETE', `/space_mapping/${spaceId}`);
}

// --- Space items (modules in LP terminology) -------------------------------

export interface LpSpaceItem {
  id: number;
  name: string;
  space_id: number;
  description?: string | null;
}

export interface LpCreateSpaceItemRequest {
  space_id: number;
  name: string;
  description?: string;
  /** Optional pointer to a stock module from the LP catalog. */
  stock_module_id?: number;
}

/** Plus POST /space-item wants `space_items[]`, not a flat name/description. */
export function toPlusSpaceItemCreateBody(body: LpCreateSpaceItemRequest): {
  space_id: number;
  space_items: Array<{ name: string; description: string }>;
} {
  return {
    space_id: body.space_id,
    space_items: [{ name: body.name, description: body.description ?? '' }],
  };
}

/** Plus returns a created-row array; prefer the named item, else the last row. */
export function pickCreatedSpaceItem(raw: unknown, name: string): Record<string, unknown> | null {
  if (Array.isArray(raw)) {
    const objs = raw.filter(
      (x): x is Record<string, unknown> => !!x && typeof x === 'object' && !Array.isArray(x)
    );
    const byName = [...objs].reverse().find((x) => String(x.name) === name);
    return byName ?? objs.at(-1) ?? null;
  }
  return unwrapObject(raw);
}

/** Items whose description starts with this design module id. List is oldest-first. */
export function spaceItemsForModule<T extends { description?: string | null }>(
  items: T[],
  moduleId: string,
): T[] {
  const id = moduleId.trim();
  if (!id) return [];
  return items.filter((item) => {
    const desc = (item.description ?? '').trim();
    return desc === id || desc.startsWith(`${id} `);
  });
}

export async function listSpaceItemsForSpace(token: string, spaceId: number): Promise<LpSpaceItem[]> {
  const raw = await request<unknown>(token, 'GET', `/space-item?space_id=${spaceId}&limit=1000`);
  return pickLpArray(raw)
    .filter((row): row is Record<string, unknown> => !!row && typeof (row as { id?: unknown }).id === 'number')
    .map((row) => ({
      id: Number(row.id),
      name: String(row.name ?? ''),
      space_id: Number(row.space_id ?? spaceId),
      description: row.description != null ? String(row.description) : null,
    }));
}

/** GET /space-item/space/:id is oldest-first — last name match is the row just created. */
export function pickNewestNamedSpaceItem(raw: unknown, name: string): Record<string, unknown> | null {
  if (!Array.isArray(raw)) return null;
  const matches = raw.filter(
    (x): x is Record<string, unknown> =>
      !!x && typeof x === 'object' && !Array.isArray(x) && String(x.name) === name
  );
  return matches.at(-1) ?? null;
}

export async function createSpaceItem(
  token: string,
  body: LpCreateSpaceItemRequest
): Promise<LpSpaceItem> {
  const raw = await request<unknown>(token, 'POST', '/space-item', toPlusSpaceItemCreateBody(body));
  // Do not GET-by-name: identical cabinet labels (four wall 600s) collapse onto one Plus id.
  const obj = pickCreatedSpaceItem(raw, body.name);
  if (!obj || typeof obj.id !== 'number') {
    throw new LamnaPlusError(502, 'LamnaPlus did not return a space-item id', raw);
  }
  return {
    id: obj.id,
    name: String(obj.name ?? body.name),
    space_id: Number(obj.space_id ?? body.space_id),
    description: (obj.description as string | undefined) ?? null,
  };
}

export async function updateSpaceItem(
  token: string,
  itemId: number,
  patch: { name?: string; description?: string }
): Promise<void> {
  await request(token, 'PUT', `/space-item/${itemId}`, patch);
}

export async function deleteSpaceItem(token: string, itemId: number): Promise<void> {
  await request(token, 'DELETE', `/space-item/${itemId}`);
}

// --- Cutlist replace-by-space-item ----------------------------------------

/**
 * Atomic-ish replace: deletes existing cutlist rows for this space-item then
 * inserts the new ones. LamnaPlus has no transactional bulk endpoint, so the
 * caller is responsible for surfacing partial failures via the outbox queue.
 */
export async function listCutlistRowsForSpaceItem(
  token: string,
  projectId: number,
  spaceId: number,
  spaceItemId: number
): Promise<LpCutlistRow[]> {
  const raw = await request<unknown>(
    token,
    'GET',
    `/cutlists?project_id=${projectId}&space_id=${spaceId}&module_id=${spaceItemId}`
  );
  return pickLpArray(raw)
    .filter((r): r is Record<string, unknown> => !!r && typeof (r as { id?: unknown }).id === 'number')
    .map((r) => ({
      id: Number(r.id),
      panel_type: typeof r.panel_type === 'string' ? r.panel_type : null,
      importIntent: r.importIntent ?? r.import_intent ?? null,
      importGroupId: typeof r.importGroupId === 'string' ? r.importGroupId : null,
    }));
}

export async function deleteCutlistRow(token: string, rowId: number): Promise<void> {
  await request(token, 'DELETE', `/cutlists/${rowId}`);
}

export async function listCutlistRowsForSpace(
  token: string,
  projectId: number,
  spaceId: number
): Promise<LpCutlistRow[]> {
  const raw = await request<unknown>(
    token,
    'GET',
    `/cutlists?project_id=${projectId}&space_id=${spaceId}`
  );
  return pickLpArray(raw)
    .filter((r): r is Record<string, unknown> => !!r && typeof (r as { id?: unknown }).id === 'number')
    .map((r) => ({
      id: Number(r.id),
      panel_type: typeof r.panel_type === 'string' ? r.panel_type : null,
      importIntent: r.importIntent ?? r.import_intent ?? null,
      importGroupId: typeof r.importGroupId === 'string' ? r.importGroupId : null,
    }));
}

export async function syncDesignHardwareBoq(
  token: string,
  args: {
    projectId: number;
    hardwarePickList?: HardwarePickInput[];
    panels?: LpPanelInput[];
  }
): Promise<{ wrote?: number; unmatched?: unknown[] }> {
  return request(token, 'POST', '/cutlists/design-hardware-boq', {
    project_id: args.projectId,
    hardwarePickList: extractHardwarePickList({
      hardwarePickList: args.hardwarePickList,
      panels: args.panels,
    }),
    panels: args.panels,
  });
}

/**
 * Replace Design-origin rows. Plus-overridden and extra manual rows stay.
 */
type ReplaceCutlistOptions = {
    projectId: number;
    spaceId: number;
    moduleId?: number | null;
    panels: LpPanelInput[];
    priorIds: number[];
    hardwarePickList?: HardwarePickInput[];
    preserveRevisions?: number[];
};

export function replaceCutlistPreservingOverrides(token: string, args: ReplaceCutlistOptions): Promise<number[]> {
  // A space-wide read overlaps cabinet reads. Serialize both writers across server processes.
  return withFactoryReleaseLock(`plus-cutlist:${args.projectId}:${args.spaceId}`,
    () => applyCutlistReplacement(token, args));
}

async function applyCutlistReplacement(token: string, args: ReplaceCutlistOptions): Promise<number[]> {
  const existing = args.moduleId
    ? await listCutlistRowsForSpaceItem(token, args.projectId, args.spaceId, args.moduleId)
    : await listCutlistRowsForSpace(token, args.projectId, args.spaceId);
  const panels = args.panels.map(ensureLpPanelMachining).map(panel => {
    if (panel.importIntent?.source !== 'lamna-design') return panel;
    const intent = { ...panel.importIntent };
    delete intent.panelContentHash;
    const serialized = JSON.stringify({ ...panel, importIntent: intent }, (_key, value) =>
      value && typeof value === 'object' && !Array.isArray(value)
        ? Object.fromEntries(Object.keys(value).sort().map(key => [key, value[key]]))
        : value);
    const panelContentHash = createHash('sha256').update(serialized).digest('hex');
    return { ...panel, importIntent: { ...intent, panelContentHash } };
  });
  const plan = planCutlistReplace({
    priorIds: args.priorIds,
    existing,
    panels,
    preserveRevisions: args.preserveRevisions,
  });
  const groups = new Set(plan.panelsToCreate.map(panel => panel.importGroupId));
  const atomicReplace = plan.idsToDelete.length > 0 && plan.panelsToCreate.length > 0 &&
    plan.panelsToCreate.every(panel => panel.importIntent?.source === 'lamna-design') &&
    plan.idsToDelete.every(id => {
      const group = existing.find(row => row.id === id)?.importGroupId;
      return group?.startsWith('lamna-design:') && groups.has(group);
    });
  for (const id of atomicReplace ? [] : plan.idsToDelete) {
    try {
      await deleteCutlistRow(token, id);
    } catch (err) {
      if (!(err instanceof LamnaPlusError && err.status === 404)) throw err;
    }
  }
  const hardwarePickList = extractHardwarePickList({
    hardwarePickList: args.hardwarePickList,
    panels,
  });
  let createdIds: number[] = [];
  if (plan.panelsToCreate.length) {
    const created = await createCutlist(token, {
      project_id: args.projectId,
      entity_type: 'project',
      space_id: args.spaceId,
      ...(args.moduleId ? { module_id: args.moduleId } : {}),
      panels: plan.panelsToCreate,
      ...(hardwarePickList.length ? { hardwarePickList } : {}),
    }, atomicReplace ? plan.idsToDelete : undefined);
    createdIds = created.map((r) => r.id);
    if (new Set(createdIds).size !== plan.panelsToCreate.length) {
      throw new LamnaPlusError(502, 'LamnaPlus did not confirm one cutlist row for each submitted panel. Retry to reconcile the release.', null);
    }
  } else if (hardwarePickList.length || panels.some((p) => p.importIntent?.source === 'lamna-design')) {
    await syncDesignHardwareBoq(token, { projectId: args.projectId, hardwarePickList, panels });
  }
  return [...createdIds, ...plan.nextTrackedIds];
}

export { parseLpCutlistIds };

// --- Materials (read + create) --------------------------------------------

export interface LpCreateMaterialRequest {
  catalogue_laminate_id?: number;
  require_unique_spec?: boolean;
  project_id: number;
  /** Plus-native: outer laminate display name (creates LaminateMaster if missing). */
  laminate_name: string;
  wood_type: string;
  laminate_thickness?: number;
  coreThicknessMm?: number;
  hasGrain?: 'yes' | 'no';
  /** Plus sheet token, for example `1220X2440`. */
  boardSize?: string;
  edge_banding_master_id?: number;
  side_layering?: 'OSL' | 'BSL';
  inner_laminate_id?: number;
  inner_laminate_name?: string;
}

async function ensureInnerLaminate(token: string, name: string): Promise<number> {
  async function lookup() {
    const raw = await request<unknown>(token, 'GET', `/laminate-master?name=${encodeURIComponent(name)}`);
    const matches = pickLpArray(raw).filter((row): row is { id: number; name: string } =>
      !!row && typeof row === 'object' && 'id' in row && typeof row.id === 'number' &&
      'name' in row && typeof row.name === 'string' && row.name.trim().toLowerCase() === name.toLowerCase());
    if (matches.length > 1) throw new LamnaPlusError(409, `Multiple inside laminates match "${name}". Resolve the duplicate in LamnaPlus.`, null);
    return matches[0]?.id;
  }
  const registered = await lookup();
  if (registered != null) return registered;
  try {
    await request(token, 'POST', '/laminate-master', { name });
  } catch (err) {
    if (!(err instanceof LamnaPlusError && err.status === 409)) throw err;
  }
  const id = await lookup();
  if (id == null) throw new LamnaPlusError(502, `LamnaPlus did not confirm inside laminate "${name}".`, null);
  return id;
}

export async function createMaterial(
  token: string,
  body: LpCreateMaterialRequest
): Promise<LpMaterial> {
  const payload: Record<string, unknown> = {
    project_id: body.project_id,
    laminate_name: body.laminate_name,
    wood_type: body.wood_type,
    hasGrain: body.hasGrain ?? 'yes',
  };
  if (body.catalogue_laminate_id != null) payload.catalogue_laminate_id = body.catalogue_laminate_id;
  if (body.require_unique_spec) payload.require_unique_spec = true;
  const innerName = body.inner_laminate_name?.trim();
  const innerId = innerName ? await ensureInnerLaminate(token, innerName) : body.inner_laminate_id;
  if (innerId != null) payload.inner_laminate_id = innerId;
  if (body.laminate_thickness != null) payload.laminate_thickness = body.laminate_thickness;
  if (body.edge_banding_master_id != null) payload.edge_banding_master_id = body.edge_banding_master_id;
  if (body.side_layering) payload.side_layering = body.side_layering;
  if (body.boardSize) payload.boardSize = body.boardSize;
  if (body.coreThicknessMm != null) payload.coreThicknessMm = body.coreThicknessMm;

  const raw = await request<unknown>(token, 'POST', '/materials', payload);
  const root = raw && typeof raw === 'object' ? (raw as Record<string, unknown>) : null;
  const materials = root?.materials;
  const first =
    Array.isArray(materials) && materials.length > 0
      ? (materials[0] as Record<string, unknown>)
      : unwrapObject(raw);
  if (!first || typeof first.id !== 'number') {
    throw new LamnaPlusError(502, 'LamnaPlus did not return a material id', raw);
  }
  const displayName = String(first.name ?? body.laminate_name);
  if (body.catalogue_laminate_id != null && (first.laminate_id !== body.catalogue_laminate_id ||
      (first.inner_laminate_id ?? null) !== (innerId ?? null))) {
    throw new LamnaPlusError(502, 'LamnaPlus did not confirm the requested laminate pair', null);
  }
  if (innerName && (first.inner_laminate_id !== innerId ||
      String(first.inner_laminate_name ?? (first.innerLaminate as {name?: string} | undefined)?.name ?? '').trim().toLowerCase() !== innerName.toLowerCase())) {
    throw new LamnaPlusError(502, `LamnaPlus did not confirm "${innerName}" on the created board.`, null);
  }
  return {
    id: first.id as number,
    name: displayName,
    finishName: stockFinish(first),
    innerLaminateMasterId: typeof first.inner_laminate_id === 'number' ? first.inner_laminate_id : null,
    hasGrain: first.hasGrain === 'yes' || first.hasGrain === true,
    ...stockFinishIdentity(first),
    woodType: typeof first.wood_type === 'string' ? first.wood_type.trim().toUpperCase() : null,
    thickness: first.coreThicknessMm != null ? Number(first.coreThicknessMm) :
      first.thickness != null ? Number(first.thickness) : null,
    boardSize: typeof first.boardSize === 'string' ? first.boardSize : null,
    edgeBandingMasterId:
      typeof first.edge_banding_master_id === 'number'
        ? (first.edge_banding_master_id as number)
        : body.edge_banding_master_id ?? null,
  };
}

// --- Labels (ADR-0001 / Phase 0.5 — LamnaPlus is the single label/QR system) --

export interface LpLabelBatchPanelInput {
  panel: string;
  copyIndex: number;
  lengthMm: number;
  widthMm: number;
  thickMm: number;
  material: string;
  partNumber?: string;
  space?: string;
  module?: string;
  info?: string;
  boardId?: string;
}

export interface LpMintedLabel {
  panelUuid: string;
  qrPayload: string;
  panelIdentifier: string;
}

/**
 * Mint a label batch in LamnaPlus: LP assigns a globally-unique `panelUuid`
 * per physical panel, persists the `LabelRecord` (so factory scans resolve),
 * and returns unified v1 QR payloads for the Design label PDF renderer.
 */
export async function listDesignLabels(
  token: string,
  designId: string,
  clientRevision: number
): Promise<LpMintedLabel[]> {
  const raw = await request<{ panels?: LpMintedLabel[] }>(
    token,
    'GET',
    `/cutlists/labels?designId=${encodeURIComponent(designId)}&clientRevision=${clientRevision}`
  );
  return Array.isArray(raw?.panels) ? raw.panels : [];
}

/** Stable receiver key: module, part name, and physical copy. */
export function designLabelKey(
  panel: { panel: string; copyIndex?: number; module?: string },
  index: number,
): string {
  const copy = Number.isInteger(panel.copyIndex) && (panel.copyIndex ?? 0) > 0 ? (panel.copyIndex as number) : index + 1;
  const base = `${panel.panel}#${copy}`;
  const moduleId = panel.module?.trim();
  return moduleId ? `${moduleId}|${base}` : base;
}

export async function mintDesignLabelBatch(
  token: string,
  args: {
    lamnaPlusProjectId: number;
    projectName?: string;
    designId?: string;
    clientRevision?: number;
    versionId?: string;
    panels: LpLabelBatchPanelInput[];
  }
): Promise<LpMintedLabel[]> {
  const keys = args.panels.map(designLabelKey);
  if (new Set(keys).size !== keys.length) {
    throw BadRequest('Two requested parts have the same label identifier.');
  }
  const requested = new Map(keys.map((key, index) => [key, args.panels[index]!]));
  function matchReceipt(receipt: LpMintedLabel[]): LpMintedLabel[] | undefined {
    const byKey = new Map<string, LpMintedLabel>();
    const uuids = new Set<string>(), payloads = new Set<string>();
    for (const label of receipt) {
      const part = label && requested.get(label.panelIdentifier);
      if (!part) continue;
      if (typeof label.panelUuid !== 'string' || !label.panelUuid.trim() ||
          typeof label.qrPayload !== 'string' || !label.qrPayload.trim() || byKey.has(label.panelIdentifier) ||
          uuids.has(label.panelUuid) || payloads.has(label.qrPayload)) {
        throw new HttpError(502, 'INVALID_LABEL_RECEIPT', 'LamnaPlus returned ambiguous panel labels. Check the saved label batch.');
      }
      const qr = parseLabelQrInput(label.qrPayload).payload;
      if (!qr && args.designId && args.clientRevision != null) {
        throw new HttpError(409, 'INVALID_LABEL_RECEIPT',
          'This label cannot identify its pinned design revision at the station. Verify the registered QR in LamnaPlus before issuing it.');
      }
      if (qr && (qr.u !== label.panelUuid || qr.n !== part.panel || qr.i !== part.copyIndex ||
          qr.d !== `${part.lengthMm}x${part.widthMm}x${part.thickMm}` || qr.m !== part.material ||
          (args.designId && qr.did !== args.designId) || (args.clientRevision != null && qr.cr !== args.clientRevision) ||
          (part.boardId && qr.bid !== part.boardId))) {
        throw new HttpError(409, 'INVALID_LABEL_RECEIPT',
          'The saved QR differs from the requested panel or board. Review the pinned layout before issuing labels.');
      }
      byKey.set(label.panelIdentifier, label);
      uuids.add(label.panelUuid);
      payloads.add(label.qrPayload);
    }
    return byKey.size === keys.length ? keys.map(key => byKey.get(key)!) : undefined;
  }
  if (args.designId && args.clientRevision != null && args.panels.length > 0) {
    try {
      const existing = await listDesignLabels(token, args.designId, args.clientRevision);
      const covered = matchReceipt(existing);
      if (covered) return covered;
      // Earlier browser prints numbered the entire batch and omitted the cabinet.
      // Minting owned replacements against that revision would create a second QR.
      const ownedNames = new Set(args.panels.filter(panel => panel.module).map(panel => panel.panel));
      if (existing.some(label => {
        const key = /^(.*)#\d+$/.exec(label.panelIdentifier);
        return key && ownedNames.has(key[1]!);
      })) {
        throw new HttpError(409, 'INVALID_LABEL_RECEIPT',
          'This revision already has labels without cabinet assignments. Issue a new design revision before printing replacement labels.');
      }
    } catch (err) {
      // A 404 or 500 used to mint a second QR. The collection route exists;
      // a failed lookup must not create another panel identity.
      if (err instanceof LamnaPlusError && (err.status === 404 || err.status === 500)) {
        throw new LamnaPlusError(
          err.status,
          `Label lookup failed (${err.status}). No new QR was minted.`,
          err.body,
        );
      }
      throw err;
    }
  }
  const raw = await request<{ panels?: LpMintedLabel[] }>(token, 'POST', '/cutlists/labels/design-batch', {
    type: 'project',
    projectId: args.lamnaPlusProjectId,
    projectName: args.projectName,
    designId: args.designId,
    clientRevision: args.clientRevision,
    versionId: args.versionId,
    panels: args.panels,
  });
  const receipt = matchReceipt(Array.isArray(raw?.panels) ? raw.panels : []);
  if (!receipt) throw new HttpError(502, 'INVALID_LABEL_RECEIPT', 'LamnaPlus did not acknowledge every requested panel label.');
  return receipt;
}

// --- BOQ (production system of record in LamnaPlus) -------------------------

export interface LpBoqSectionItem {
  id: number;
  name: string;
  category: string;
  value: number;
  quantity: number;
  unit: string | null;
}

export interface LpBoqSection {
  id: number | string;
  name: string;
  key: string;
  totalValue: number;
  items: LpBoqSectionItem[];
  isCustom?: boolean;
}

export async function listBoqSectionsForProject(
  token: string,
  projectId: number
): Promise<LpBoqSection[]> {
  const raw = await request<unknown>(token, 'GET', `/boq-sections/project/${projectId}`);
  const sections = pickLpArray(raw);
  return sections
    .filter((s): s is Record<string, unknown> => !!s && typeof s === 'object')
    .map((s) => ({
      id: (s.id as number | string) ?? s.key ?? s.name,
      name: String(s.name ?? 'Section'),
      key: String(s.key ?? s.name ?? 'section'),
      totalValue: Number(s.totalValue ?? 0),
      isCustom: s.isCustom === true,
      items: pickLpArray(s.items)
        .filter((it): it is Record<string, unknown> => !!it && typeof it === 'object')
        .map((it) => ({
          id: Number(it.id),
          name: String(it.name ?? ''),
          category: String(it.category ?? ''),
          value: Number(it.value ?? 0),
          quantity: Number(it.quantity ?? 1),
          unit: it.unit != null ? String(it.unit) : null,
        })),
    }));
}

// --- Edge banding masters -------------------------------------------------

export interface LpEdgeBandingMaster {
  id: number;
  name: string;
  notation?: string | null;
}

export async function listEdgeBandingMasters(
  token: string,
  projectId: number,
  projectScoped = false,
): Promise<LpEdgeBandingMaster[]> {
  // LamnaPlus exposes `/edge-banding-master?project_id=...`. Some installs use
  // a path-based variant; mirror the materials fallback.
  let raw: unknown;
  try {
    raw = await request<unknown>(token, 'GET', '/edge-banding-master?project_id=' + projectId + (projectScoped ? '&project_scoped=true' : ''));
  } catch (err) {
    if (err instanceof LamnaPlusError && err.status === 404) {
      if (projectScoped) throw err;
      raw = await request<unknown>(token, 'GET', '/edge-banding-master/project/' + projectId);
    } else {
      throw err;
    }
  }
  return pickLpArray(raw)
    .filter((m): m is Record<string, unknown> => !!m && typeof (m as { id?: unknown }).id === 'number')
    .map((m) => ({
      id: Number(m.id),
      name: String(m.name ?? `Edge #${m.id}`),
      notation: (m.notation as string | null | undefined) ?? null,
    }));
}

export async function setLpProjectEdgeBand(token: string, projectId: number, code: string, masterId: number) {
  return request<LpEdgeBandingMaster>(token, 'PUT', '/edge-banding-master/project/' + projectId + '/code/' + encodeURIComponent(code), { masterId });
}

// --- Hardware -------------------------------------------------------------

export interface LpHardware {
  sizes?: Array<{ id: number; label: string; sku: string | null; nominalSizeMm?: number; requiresMinSpaceMm?: number }>;
  specFiles?: import('@lamna/types').HardwareSheetRef[];
  id: number;
  name: string;
  category?: string | null;
  unit?: string | null;
  unitPrice?: number | null;
  vendor?: string | null;
}

/**
 * Fetch the hardware catalog for a LamnaPlus project. LamnaPlus exposes hinges,
 * runners, handles, fasteners, and assembly fittings under `/hardware`. The
 * project_id scoping mirrors the materials/EBM endpoints.
 */
export async function listHardwareForProject(
  token: string,
  projectId: number
): Promise<LpHardware[]> {
  let raw: unknown;
  try {
    raw = await request<unknown>(token, 'GET', `/hardware?project_id=${projectId}`);
  } catch (err) {
    if (err instanceof LamnaPlusError && err.status === 404) {
      raw = await request<unknown>(token, 'GET', `/hardware/project/${projectId}`);
    } else {
      throw err;
    }
  }
  return pickLpArray(raw)
    .filter((h): h is Record<string, unknown> => !!h && typeof (h as { id?: unknown }).id === 'number')
    .map((h) => ({
      id: Number(h.id),
      name: String(h.name ?? `Hardware #${h.id}`),
      category: (h.category as string | null | undefined) ?? null,
      unit: (h.unit as string | null | undefined) ?? null,
      unitPrice:
        typeof h.unit_price === 'number'
          ? (h.unit_price as number)
          : h.unit_price != null
            ? Number(h.unit_price)
            : null,
      vendor: typeof h.brand === 'string' ? h.brand : (h.vendor as string | null | undefined) ?? null,
      sizes: (Array.isArray(h.sizes) ? h.sizes : []).filter(s => s && s.isActive !== false && Number.isInteger(s.id)).map(s => ({
        id: s.id,
        nominalSizeMm: Number.isFinite(Number(s.size)) && Number(s.size) > 0 ? Number(s.size) : undefined,
        requiresMinSpaceMm: Number.isFinite(Number(s.requiresMinSpace)) && Number(s.requiresMinSpace) > 0 ? Number(s.requiresMinSpace) : undefined,
        label: String(s.label || (s.size + ' mm')).slice(0,120),
        sku: typeof s.itemCode === 'string' && s.itemCode.trim() && s.itemCode.trim().length <= 120 ? s.itemCode.trim() : null,
      })),
      specFiles: (Array.isArray(h.specFiles) ? h.specFiles : []).flatMap(s => {
        const ref = HardwareSheetRefSchema.safeParse(s);
        return ref.success ? [ref.data] : [];
      }).slice(0,12),
    }));
}

export async function readHardwareSheet(token: string, sheetPath: string) {
  const checked = HardwareSheetRefSchema.shape.url.safeParse(sheetPath);
  if (!checked.success) throw new LamnaPlusError(400, 'Invalid hardware sheet reference', null);
  const res = await fetch(new URL(checked.data, baseUrl()), {
    headers: { Authorization: 'Bearer ' + token, Cookie: 'auth_token=' + token }, redirect: 'error',
  });
  if (!res.ok) throw new LamnaPlusError(res.status, 'Hardware sheet unavailable in LamnaPlus', null);
  return Buffer.from(await res.arrayBuffer());
}

// --- Stock modules --------------------------------------------------------

export interface LpStockModule {
  id: number;
  name: string;
  width: number;
  height: number;
  depth: number;
  category?: string | null;
}

export interface LpCreateStockModuleRequest {
  project_id: number;
  name: string;
  width: number;
  height: number;
  depth: number;
  thumbnail_url?: string;
  model_url?: string;
  category?: string;
  description?: string;
}

/**
 * Promote a Lamna Design `CatalogItem` into LamnaPlus's `StockModule` table so
 * it becomes available org-wide. Mirrors `POST /materials` shape: returns the
 * created object, unwrapped.
 */
export async function createStockModule(
  token: string,
  body: LpCreateStockModuleRequest
): Promise<LpStockModule> {
  const raw = await request<unknown>(token, 'POST', '/stock-modules', body);
  const obj = unwrapObject(raw);
  if (!obj || typeof obj.id !== 'number') {
    throw new LamnaPlusError(502, 'LamnaPlus did not return a stock-module id', raw);
  }
  return {
    id: obj.id,
    name: String(obj.name ?? body.name),
    width: Number(obj.width ?? body.width),
    height: Number(obj.height ?? body.height),
    depth: Number(obj.depth ?? body.depth),
    category: (obj.category as string | null | undefined) ?? null,
  };
}

// --- Optimizer + layout runs (B2.4 orchestration) ---------------------------

export interface LpNestPlacedRect {
  panelId: string;
  panel: string;
  x: number;
  y: number;
  cutLengthMm?: number;
  cutWidthMm?: number;
  /** UI / persisted size. Absent on raw `@lamna/cutlist-engine` boards. */
  width?: number;
  length?: number;
  /** Engine size: `w` along board length, `h` along board width. */
  w?: number;
  h?: number;
  rotated?: boolean;
}

export interface LpNestBoardLayout {
  /** Native optimizer nests sheet properties under board. Older adapters flatten them. */
  board?: { material: string; thick: number; width: number; length: number; kerf?: number };
  material: string;
  thick: number;
  width: number;
  length: number;
  kerf?: number;
  placed: LpNestPlacedRect[];
  cuts?: unknown[];
  utilization?: number;
}

export interface LpNestResult {
  algorithm: string;
  machine?: string;
  boards: LpNestBoardLayout[];
  summary: { placedRectCount: number; sheetCount: number; overallUtilization: number };
  unplaced: unknown[];
  offcutsUsed?: string[];
}

export interface LpOffcutNestBoard {
  material: string;
  materialId?: number;
  laminateMasterId?: number;
  grainDirection?: string;
  thick: number;
  width: number;
  length: number;
  kerf?: number;
  isOffcut: true;
  offcutId?: string;
  barcode?: string;
  /** Absent means the caller already listed available stock. Any other status is refused. */
  status?: string;
}

/** Map Plus offcut inventory (`materialName`/`widthMm`) onto nest `offcutBoards[]`. */
export function offcutsToNestBoards(raw: unknown): LpOffcutNestBoard[] {
  const out: LpOffcutNestBoard[] = [];
  for (const item of pickLpArray(raw)) {
    if (!item || typeof item !== 'object') continue;
    const r = item as Record<string, unknown>;
    const material =
      typeof r.materialName === 'string'
        ? r.materialName
        : typeof r.material === 'string'
          ? r.material
          : '';
    const thick = Number(r.thickness ?? r.thick);
    const width = Number(r.widthMm ?? r.width);
    const length = Number(r.lengthMm ?? r.length);
    if (!material.trim()) continue;
    if (![thick, width, length].every((n) => Number.isFinite(n) && n > 0)) continue;
    const id = r.offcutId != null ? String(r.offcutId) : r.id != null ? String(r.id) : undefined;
    const barcode = typeof r.barcode === 'string' ? r.barcode : undefined;
    const status = typeof r.status === 'string' ? r.status : undefined;
    const provenance = r.metadataJson as { registeredFrom?: unknown; materialId?: unknown; laminateMasterId?: unknown } | null | undefined;
    const materialId = provenance?.registeredFrom === 'layout-run' ? provenance.materialId : undefined;
    const laminateMasterId = provenance?.registeredFrom === 'layout-run' ? provenance.laminateMasterId : undefined;
    out.push({
      material: material.trim(),
      ...(typeof materialId === 'number' && Number.isSafeInteger(materialId) && materialId > 0 ? { materialId } : {}),
      ...(typeof laminateMasterId === 'number' && Number.isSafeInteger(laminateMasterId) && laminateMasterId > 0 ? { laminateMasterId } : {}),
      ...(typeof r.grainDirection === 'string' && { grainDirection: r.grainDirection }),
      thick,
      width,
      length,
      isOffcut: true,
      ...(id ? { offcutId: id } : {}),
      ...(barcode ? { barcode } : {}),
      ...(status ? { status } : {}),
    });
  }
  return out;
}

export async function listNestOffcuts(
  token: string,
  query?: { material?: string; thickness?: number }
): Promise<LpOffcutNestBoard[]> {
  const qs = new URLSearchParams();
  if (query?.material) qs.set('material', query.material);
  if (query?.thickness != null && Number.isFinite(query.thickness)) {
    qs.set('thickness', String(query.thickness));
  }
  const suffix = qs.toString() ? `?${qs.toString()}` : '';
  const raw = await request<unknown>(token, 'GET', `/cutlists/offcuts/nest${suffix}`);
  return offcutsToNestBoards(raw);
}

function idList(value: unknown): string[] {
  return Array.isArray(value) ? value.map(item => String(item)) : [];
}

/** One row moves from available to reserved for this issue token. A lost race returns the id in unavailable. */
export async function reserveNestOffcuts(
  token: string,
  offcutIds: string[],
  reservationToken: string,
): Promise<{ reserved: string[]; unavailable: string[] }> {
  const raw = await request<{ reserved?: unknown; unavailable?: unknown }>(token, 'POST', '/cutlists/offcuts/reserve', {
    offcutIds,
    reservationToken,
    issueKey: reservationToken,
  });
  return { reserved: idList(raw?.reserved), unavailable: idList(raw?.unavailable) };
}

export async function releaseNestOffcutReservations(token: string, offcutIds: string[], reservationToken: string): Promise<void> {
  await request(token, 'POST', '/cutlists/offcuts/release', { offcutIds, reservationToken });
}

export async function commitReservedOffcuts(
  token: string,
  offcutIds: string[],
  runId: number,
  reservationToken: string,
): Promise<{ used: string[]; mismatched: string[] }> {
  try {
    const raw = await request<{ used?: unknown; mismatched?: unknown }>(token, 'POST', '/cutlists/offcuts/commit', {
      offcutIds,
      runId,
      reservationToken,
    });
    return { used: idList(raw?.used), mismatched: idList(raw?.mismatched) };
  } catch (err) {
    if (err instanceof LamnaPlusError && err.status === 409) {
      const body = err.body as { used?: unknown; mismatched?: unknown } | null;
      return { used: idList(body?.used), mismatched: idList(body?.mismatched) };
    }
    throw err;
  }
}

/** Remnants still reserved by this issue. A crash before the layout is saved leaves them here. */
export async function listReservedOffcutIds(token: string, reservationToken: string): Promise<string[]> {
  const raw = await request<unknown>(token, 'GET', '/cutlists/offcuts?status=reserved');
  const rows = Array.isArray(raw) ? raw : [];
  return rows.flatMap(row => {
    if (!row || typeof row !== 'object') return [];
    const record = row as { id?: unknown; metadataJson?: { reservation?: { token?: unknown } } };
    if (record.metadataJson?.reservation?.token !== reservationToken || record.id == null) return [];
    return [String(record.id)];
  });
}

export async function deleteProjectLayoutRun(token: string, runId: number): Promise<void> {
  await request(token, 'DELETE', `/cutlists/layout-runs/${runId}`);
}

export async function runOptimizerNest(
  token: string,
  args: {
    rows: import('@lamna/types').CutlistRow[];
    stockTrim?: number;
    boards: Array<{ material: string; thick: number; width: number; length: number; kerf?: number }>;
    machine?: 'beam-saw' | 'panel-saw' | 'cnc-router';
    offcutBoards?: LpOffcutNestBoard[];
  }
): Promise<LpNestResult> {
  const machine = args.machine ?? 'beam-saw';
  const raw = await request<LpNestResult>(token, 'POST', `/optimizer/nest?machine=${encodeURIComponent(machine)}`, {
    rows: args.rows,
    stockTrim: args.stockTrim,
    boards: args.boards,
    machine,
    ...(args.offcutBoards?.length ? { offcutBoards: args.offcutBoards } : {}),
  });
  return raw;
}

export async function listProjectLayoutRuns(
  token: string,
  projectId: number
): Promise<Array<{ id: number; source: string | null; issueKey?: string; reservedOffcutIds?: string[]; sawReplayVersion?: number; machine?: string; totalBoards: number; efficiencyPercentage?: number }>> {
  const raw = await request<unknown>(token, 'GET', `/cutlists/layout-runs/entity/project/${projectId}`);
  const root = raw && typeof raw === 'object' ? (raw as Record<string, unknown>) : null;
  const list = Array.isArray(raw) ? raw : Array.isArray(root?.data) ? root.data : [];
  return list
    .filter((r): r is Record<string, unknown> => !!r && typeof r === 'object' && typeof (r as { id?: unknown }).id === 'number')
    .map((r) => {
      const cfg = r.configJson as { issueKey?: string; reservedOffcutIds?: unknown; sawReplayVersion?: number; machine?: string } | null;
      return { id: Number(r.id), source: typeof r.source === 'string' ? r.source : null,
        issueKey: cfg?.issueKey,
        reservedOffcutIds: Array.isArray(cfg?.reservedOffcutIds) ? cfg.reservedOffcutIds.map(String) : [],
        sawReplayVersion: cfg?.sawReplayVersion, machine: cfg?.machine, totalBoards: Number(r.totalBoards) || 0,
        efficiencyPercentage: r.efficiencyPercentage == null ? undefined : Number(r.efficiencyPercentage) };
    });
}

export async function readLayoutPieceBoards(token: string, runId: number): Promise<Map<string, string>> {
  const raw = await request<{ data?: { boards?: Array<{ boardCode: string; placements: Array<{ metadataJson?: { issuePiece?: string } }> }> } }>(
    token, 'GET', '/cutlists/layout-runs/' + runId
  );
  const out = new Map<string, string>();
  for (const board of raw.data?.boards ?? []) {
    for (const placement of board.placements) {
      const id = placement.metadataJson?.issuePiece;
      if (!id || !board.boardCode || out.has(id)) throw new Error('Layout has missing or duplicate piece identity');
      out.set(id, board.boardCode);
    }
  }
  return out;
}

export async function createProjectLayoutRun(
  token: string,
  payload: Record<string, unknown>
): Promise<{ id: number }> {
  const raw = await request<unknown>(token, 'POST', '/cutlists/layout-runs', payload);
  const root = raw && typeof raw === 'object' ? (raw as Record<string, unknown>) : null;
  const data = root?.data && typeof root.data === 'object' ? (root.data as Record<string, unknown>) : root;
  const id = data && typeof data.id === 'number' ? data.id : null;
  if (id == null) {
    throw new LamnaPlusError(502, 'LamnaPlus did not return a layout run id', raw);
  }
  return { id };
}

// --- Cutlist artifacts ----------------------------------------------------

export interface LpCutlistArtifact {
  kind: string;
  url: string;
  filename?: string;
}

/**
 * Attach optimizer / label PDFs / vendor CNC bundles to an LP cutlist row so
 * they live alongside the panel data and can be downloaded by the shop floor.
 * LamnaPlus accepts either a top-level array body or an `{ items: [...] }`
 * envelope; we send the latter for forward-compat.
 */
export async function attachCutlistArtifacts(
  token: string,
  cutlistId: number,
  artifacts: LpCutlistArtifact[]
): Promise<void> {
  await request<unknown>(token, 'PUT', `/cutlists/${cutlistId}/artifacts`, {
    items: artifacts,
  });
}

export interface EstimatorTemplateRow {
  roomType: string;
  lines: unknown[];
}

export function estimatorTemplateRows(raw: unknown): EstimatorTemplateRow[] {
  const root = raw && typeof raw === 'object' ? (raw as { items?: unknown }) : null;
  const items = Array.isArray(root?.items) ? root.items : [];
  return items.flatMap((item) => {
    if (!item || typeof item !== 'object') return [];
    const row = item as { roomType?: unknown; lines?: unknown };
    if (typeof row.roomType !== 'string' || !row.roomType.trim()) return [];
    return [{ roomType: row.roomType, lines: Array.isArray(row.lines) ? row.lines : [] }];
  });
}

export async function listEstimatorTemplates(token: string): Promise<EstimatorTemplateRow[]> {
  const raw = await request<unknown>(token, 'GET', '/estimator/templates');
  return estimatorTemplateRows(raw);
}

export function factoryFormats(token:string){
  return request<{machining:string[];edgeband:string[]}>(token,'GET','/cutlists/factory-formats');
}

export async function verifyShopRelease(token:string | undefined, order:{releaseKey?:string|null;artifacts?:string|null}) {
  if (!order.releaseKey) return;
  const issue=readIssueEnvelope(parseArtifactArray(order.artifacts));
  if(!issue || issue.receipt!=='accepted' || !token) throw new HttpError(409,'RELEASE_PENDING','This work order has no active factory release.');
  const response=await request<{revision:number}>(token,'GET','/cutlists/factory-releases/project/'+Number(issue.projectId)+'/status?releaseKey='+encodeURIComponent(order.releaseKey));
  if(response.revision!==issue.revision) throw new HttpError(409,'RELEASE_CHANGED','The factory revision has changed.');
}

export function sendFactoryRelease(token: string, projectId: number, action: 'stage'|'accept', manifest: {
  releaseKey: string; designId: string; scope: string; revision: number; ids?: number[]; count?: number; contentHash?: string;
}) {
  return request<{id:number}>(token,'POST', '/cutlists/factory-releases/project/' + projectId + '/' + action, manifest);
}

export type OemMachiningFormat = 'ban' | 'tcn' | 'xxl';

/** Plus already writes KDT `.ban`, Felder `.tcn`, and SCM `.xxl`. Design downloads that zip. */
export async function fetchOemMachiningZip(
  token: string,
  projectId: number,
  format: OemMachiningFormat,
): Promise<{ filename: string; bytes: Buffer }> {
  return fetchFactoryZip(token,projectId,'machining',format);
}

export async function fetchFactoryZip(token:string, projectId:number, kind:'machining'|'edgeband', format:string, releaseKey?:string) {
  const query = new URLSearchParams({format});
  if (releaseKey) query.set('releaseKey',releaseKey);
  const path = '/cutlists/'+kind+'/export-zip/project/'+projectId+'?'+query;
  const url = `${baseUrl()}${path}`;
  let res: Response;
  try {
    res = await fetch(url, {
      method: 'GET',
      headers: {
        Cookie: `auth_token=${token}`,
        Authorization: `Bearer ${token}`,
        'X-Requested-With': 'XMLHttpRequest',
        Accept: 'application/zip, application/octet-stream',
      },
    });
  } catch (err) {
    logger.warn({ err, url }, 'lamnaplus machining zip failed (network)');
    throw new LamnaPlusError(502, 'LamnaPlus is unreachable', null);
  }
  if (!res.ok) {
    const text = await res.text();
    throw new LamnaPlusError(res.status, `Machining zip failed (${res.status}).`, text);
  }
  const bytes = Buffer.from(await res.arrayBuffer());
  const disposition = res.headers.get('content-disposition') ?? '';
  const named = disposition.match(/filename="?([^";]+)"?/i)?.[1];
  return { filename: named || `project-${projectId}-${format}.zip`, bytes };
}

// --- helpers ---------------------------------------------------------------

function unwrapObject(raw: unknown): Record<string, unknown> | null {
  if (raw && typeof raw === 'object' && !Array.isArray(raw)) {
    const r = raw as { data?: unknown; item?: unknown; id?: unknown };
    if (typeof r.id !== 'undefined') return r as Record<string, unknown>;
    if (r.data && typeof r.data === 'object') return r.data as Record<string, unknown>;
    if (r.item && typeof r.item === 'object') return r.item as Record<string, unknown>;
  }
  return null;
}
