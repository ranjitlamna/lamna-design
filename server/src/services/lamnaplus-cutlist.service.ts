import { env } from '../config/env.js';
import { logger } from '../logger.js';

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

export class LamnaPlusError extends Error {
  status: number;
  body: unknown;
  constructor(status: number, message: string, body: unknown) {
    super(message);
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
  body?: unknown
): Promise<T> {
  const url = `${baseUrl()}${path.startsWith('/') ? path : '/' + path}`;
  const headers: Record<string, string> = {
    Cookie: `auth_token=${token}`,
    Authorization: `Bearer ${token}`,
    'X-Requested-With': 'XMLHttpRequest',
    Accept: 'application/json',
  };
  if (body !== undefined) headers['Content-Type'] = 'application/json';

  let res: Response;
  try {
    res = await fetch(url, {
      method,
      headers,
      body: body !== undefined ? JSON.stringify(body) : undefined,
    });
  } catch (err) {
    logger.warn({ err, url, method }, 'lamnaplus request failed (network)');
    throw new LamnaPlusError(502, 'LamnaPlus is unreachable', null);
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

export interface LpProject {
  id: number;
  name: string;
  organizationId?: number;
}

export async function listProjects(token: string): Promise<LpProject[]> {
  // LamnaPlus paginates differently in different endpoints; the dashboard list
  // is `/projects?limit=…`. We deliberately request a generous page size — the
  // user only ever picks one project for a design, so this stays cheap.
  const raw = await request<unknown>(token, 'GET', '/projects?limit=200');
  const list = pickArray(raw);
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
  const list = pickArray(raw);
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
  name: string;
  thickness?: number | null;
  /** Default edgebanding master id when the material has one. */
  edgeBandingMasterId?: number | null;
  pricePerSqm?: number | null;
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
  const list = pickArray(raw);
  return list
    .filter((m): m is Record<string, unknown> => !!m && typeof (m as { id?: unknown }).id === 'number')
    .map((m) => ({
      id: Number(m.id),
      name: String(
        m.name ??
          (m as { laminate?: { name?: string } }).laminate?.name ??
          `Material #${m.id}`
      ),
      thickness:
        typeof m.thickness === 'number'
          ? (m.thickness as number)
          : m.thickness != null
            ? Number(m.thickness)
            : null,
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
}

export interface LpCreateCutlistRequest {
  project_id: number;
  entity_type?: 'project';
  space_id: number;
  module_id?: number;
  panels: LpPanelInput[];
}

export interface LpCutlistRow {
  id: number;
  panel_type?: string | null;
  num_of_copies?: number | null;
}

export async function createCutlist(
  token: string,
  body: LpCreateCutlistRequest
): Promise<LpCutlistRow[]> {
  const raw = await request<unknown>(token, 'POST', '/cutlists', body);
  return pickArray(raw)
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

export async function createSpaceItem(
  token: string,
  body: LpCreateSpaceItemRequest
): Promise<LpSpaceItem> {
  const raw = await request<unknown>(token, 'POST', '/space-item', body);
  const obj = unwrapObject(raw);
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
  spaceId: number,
  spaceItemId: number
): Promise<{ id: number }[]> {
  // LamnaPlus's listing for cutlists lives at `/cutlists?space_id=X&module_id=Y`.
  const raw = await request<unknown>(
    token,
    'GET',
    `/cutlists?space_id=${spaceId}&module_id=${spaceItemId}`
  );
  return pickArray(raw)
    .filter((r): r is { id: number } => !!r && typeof (r as { id?: unknown }).id === 'number')
    .map((r) => ({ id: Number(r.id) }));
}

export async function deleteCutlistRow(token: string, rowId: number): Promise<void> {
  await request(token, 'DELETE', `/cutlists/${rowId}`);
}

// --- Materials (read + create) --------------------------------------------

export interface LpCreateMaterialRequest {
  project_id: number;
  /** Plus-native: outer laminate display name (creates LaminateMaster if missing). */
  laminate_name: string;
  wood_type: string;
  laminate_thickness?: number;
  hasGrain?: 'yes' | 'no';
  edge_banding_master_id?: number;
  side_layering?: 'OSL' | 'BSL';
  inner_laminate_id?: number;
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
  if (body.inner_laminate_id != null) payload.inner_laminate_id = body.inner_laminate_id;
  if (body.laminate_thickness != null) payload.laminate_thickness = body.laminate_thickness;
  if (body.edge_banding_master_id != null) payload.edge_banding_master_id = body.edge_banding_master_id;
  if (body.side_layering) payload.side_layering = body.side_layering;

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
  return {
    id: first.id as number,
    name: displayName,
    thickness:
      typeof first.thickness === 'number'
        ? (first.thickness as number)
        : body.laminate_thickness ?? null,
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
  const raw = await request<{ panels?: LpMintedLabel[] }>(token, 'POST', '/cutlists/labels/design-batch', {
    type: 'project',
    projectId: args.lamnaPlusProjectId,
    projectName: args.projectName,
    designId: args.designId,
    clientRevision: args.clientRevision,
    versionId: args.versionId,
    panels: args.panels,
  });
  return Array.isArray(raw?.panels) ? raw.panels : [];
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
  const sections = pickArray(raw);
  return sections
    .filter((s): s is Record<string, unknown> => !!s && typeof s === 'object')
    .map((s) => ({
      id: (s.id as number | string) ?? s.key ?? s.name,
      name: String(s.name ?? 'Section'),
      key: String(s.key ?? s.name ?? 'section'),
      totalValue: Number(s.totalValue ?? 0),
      isCustom: s.isCustom === true,
      items: pickArray(s.items)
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
  projectId: number
): Promise<LpEdgeBandingMaster[]> {
  // LamnaPlus exposes `/edge-banding-master?project_id=...`. Some installs use
  // a path-based variant; mirror the materials fallback.
  let raw: unknown;
  try {
    raw = await request<unknown>(token, 'GET', `/edge-banding-master?project_id=${projectId}`);
  } catch (err) {
    if (err instanceof LamnaPlusError && err.status === 404) {
      raw = await request<unknown>(token, 'GET', `/edge-banding-master/project/${projectId}`);
    } else {
      throw err;
    }
  }
  return pickArray(raw)
    .filter((m): m is Record<string, unknown> => !!m && typeof (m as { id?: unknown }).id === 'number')
    .map((m) => ({
      id: Number(m.id),
      name: String(m.name ?? `Edge #${m.id}`),
      notation: (m.notation as string | null | undefined) ?? null,
    }));
}

// --- Hardware -------------------------------------------------------------

export interface LpHardware {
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
  return pickArray(raw)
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
      vendor: (h.vendor as string | null | undefined) ?? null,
    }));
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
  id: string;
  panel: string;
  x: number;
  y: number;
  width: number;
  length: number;
  rotated?: boolean;
}

export interface LpNestBoardLayout {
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
}

export async function runOptimizerNest(
  token: string,
  args: {
    rows: import('@lamna/types').CutlistRow[];
    boards: Array<{ material: string; thick: number; width: number; length: number; kerf?: number }>;
    machine?: 'beam-saw' | 'panel-saw' | 'cnc-router';
  }
): Promise<LpNestResult> {
  const machine = args.machine ?? 'beam-saw';
  const raw = await request<LpNestResult>(token, 'POST', `/optimizer/nest?machine=${encodeURIComponent(machine)}`, {
    rows: args.rows,
    boards: args.boards,
    machine,
  });
  return raw;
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

function pickArray(raw: unknown): unknown[] {
  if (Array.isArray(raw)) return raw;
  if (raw && typeof raw === 'object') {
    const r = raw as { data?: unknown; items?: unknown };
    if (Array.isArray(r.data)) return r.data;
    if (Array.isArray(r.items)) return r.items;
  }
  return [];
}
