import type { Module, CutlistRow, DesignState, HardwarePickListItem } from '@lamna/types';
import { issuedStockName } from '@lamna/parametric';
import { resolveLegacyHardware } from './catalog-production-hardware.js';
import { prisma } from '../db.js';
import { BadRequest, NotFound } from '../errors.js';
import {
  replaceCutlistPreservingOverrides,
  listCutlistRowsForSpace,
  listSpaceItemsForSpace,
  listEdgeBandingMasters,
  parseLpCutlistIds,
  type LpLabelBatchPanelInput,
  type LpPanelInput,
} from './lamnaplus-cutlist.service.js';
import * as audit from './audit.service.js';
import { dispatchOrEnqueue } from './lamnaplus-outbox.service.js';
import { ensureMaterialsForCutlist } from './lp-material-sync.service.js';
import { cutlistRowsToLpPanels, type LpPanelProvenance } from './lp-panel-mapper.service.js';
import { buildProductionPackageFromState } from './production-cutlist.service.js';
import {
  factoryCopies,
  modulesInWorkscope,
  firstDrawingGeometryIssue,
  resolveWorkscopeRooms,
  resolveActiveWorkscope,
  collectFloorRollouts,
} from '@lamna/parametric';

/**
 * Result envelope. We always return the full picture so the UI can reconcile
 * (and warn the user about unmapped materials before any LamnaPlus write
 * happens — the upstream call is gated on `unmappedMaterials.length === 0`).
 */
export interface PushCutlistResult {
  pushed: boolean;
  rowCount: number;
  panelCount: number;
  unmappedMaterials: string[];
  lamnaPlusCutlistIds: string[];
  lamnaPlusSpaceId: string | null;
  lamnaPlusModuleId: string | null;
  lamnaPlusLastPushAt: string | null;
}

interface PushOptions {
  /** Optional override; falls back to the design's saved `lamnaPlusSpaceId`. */
  spaceId?: number;
  /** Optional module/space-item override; falls back to the design's saved id. */
  moduleId?: number | null;
  /** When true, only computes the dry-run (mapping + counts). Useful for the UI
   * to preview what *would* be pushed before the user confirms. */
  dryRun?: boolean;
  /** When true (default), create missing laminates/materials in Plus before push. */
  autoEnsureMaterials?: boolean;
  /** Immutable design snapshot. When set, a save during release cannot change the push. */
  pinnedState?: DesignState;
  pinnedRevision?: number;
}

async function resolveLpProjectId(design: {
  lamnaPlusProjectId: string | null;
  project: { lamnaPlusProjectId?: string | null } | null;
}): Promise<string | null> {
  return design.lamnaPlusProjectId ?? design.project?.lamnaPlusProjectId ?? null;
}

async function tapeIndex(token: string, projectId: number, rows: CutlistRow[]) {
  const needsMaster = rows.some(row => [row.f, row.b, row.l, row.r].some(code => code && /[a-z]/i.test(code) && !/^(none|bare)$/i.test(code)));
  const index = new Map<string, number>();
  if (needsMaster) {
    const projectCodes = new Set(rows.flatMap(row =>
      (row.edgeBandCodes ?? (row.panelMaterials?.edgeBandCode ? [row.panelMaterials.edgeBandCode] : []))
        .map(code => code.toLowerCase())));
    const legacy = await listEdgeBandingMasters(token, projectId);
    const scoped = projectCodes.size ? await listEdgeBandingMasters(token, projectId, true) : [];
    for (const master of [...legacy.filter(item => !projectCodes.has(item.notation?.trim().toLowerCase() ?? '')),
      ...scoped.filter(item => projectCodes.has(item.notation?.trim().toLowerCase() ?? ''))]) {
      const key = master.notation?.trim().toLowerCase();
      if (key) index.set(key, index.has(key) ? 0 : master.id);
    }
  }
  return index;
}

async function resolvePanelsForRows(
  token: string,
  lpProjectId: number,
  rows: CutlistRow[],
  opts: {
    dryRun?: boolean;
    autoEnsureMaterials?: boolean;
    provenance?: LpPanelProvenance;
    orgId?: string;
  }
): Promise<{ panels: LpPanelInput[]; unmapped: string[]; materialsCreated: string[] }> {
  const unmapped = new Set<string>();
  const autoEnsure = opts.autoEnsureMaterials !== false;
  const mapOpts = { projectId: lpProjectId, missing: unmapped, provenance: opts.provenance, edgeNotationToMasterId: await tapeIndex(token, lpProjectId, rows) };
  if (autoEnsure && !opts.dryRun) {
    const ensured = await ensureMaterialsForCutlist(token, lpProjectId, rows, { orgId: opts.orgId });
    const panels = cutlistRowsToLpPanels(rows, ensured.index, mapOpts);
    return { panels, unmapped: [...unmapped, ...ensured.stillMissing], materialsCreated: ensured.created };
  }
  const { buildMaterialIndex } = await import('./lp-material-sync.service.js');
  const { listMaterialsForProject } = await import('./lamnaplus-cutlist.service.js');
  const existing = await listMaterialsForProject(token, lpProjectId);
  const index = buildMaterialIndex(existing);
  const panels = cutlistRowsToLpPanels(rows, index, mapOpts);
  return { panels, unmapped: [...unmapped], materialsCreated: [] };
}

async function issuedRevisions(orgId: string, designId: string): Promise<number[]> {
  const orders = await prisma.workOrder.findMany({
    where: { orgId, designId, factoryJobId: { not: null } }, select: { pinnedDesignRevision: true },
  });
  return [...new Set(orders.flatMap(order => order.pinnedDesignRevision == null ? [] : [order.pinnedDesignRevision]))];
}

export async function pushDesignCutlist(
  user: { id: string; orgId: string; token?: string },
  designId: string,
  opts: PushOptions = {}
): Promise<PushCutlistResult> {
  if (!user.token) throw BadRequest('No auth token to forward to LamnaPlus');

  // 1. Load design + project so we know which LamnaPlus project we're targeting.
  const design = await prisma.design.findFirst({
    where: { id: designId, orgId: user.orgId },
    include: { currentVersion: true, project: true },
  });
  if (!design) throw NotFound('Design not found');
  const lpProjectId = await resolveLpProjectId(design);
  if (!lpProjectId) {
    throw BadRequest(
      'Design is not linked to a LamnaPlus project. Link the design to a Plus project before pushing.'
    );
  }

  // Use the same module ownership as live sync for an untargeted manual push.
  // A room-wide copy beside the linked modules duplicates their shop panels.
  if (opts.spaceId == null && opts.moduleId == null) {
    // Preflight counts every cabinet even while its Plus link is still syncing.
    if (opts.dryRun && design.lamnaPlusSpaceId) {
      return pushFullJobTreeCutlist(user, designId, opts, true);
    }
    const linked = await prisma.lamnaPlusModuleLink.findFirst({
      where: { designId, orgId: user.orgId },
      select: { id: true },
    });
    if (linked) return pushFullJobTreeCutlist(user, designId, opts, true);
  }

  const spaceId =
    opts.spaceId ??
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    (((design as any).lamnaPlusSpaceId as string | null) ?? null) ;
  const spaceIdNum =
    typeof spaceId === 'number' ? spaceId : spaceId ? Number(spaceId) : null;
  if (!spaceIdNum) {
    throw BadRequest('No LamnaPlus space selected for this design.');
  }

  const moduleId =
    opts.moduleId ??
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    (((design as any).lamnaPlusModuleId as string | null) ?? null);
  const moduleIdNum =
    typeof moduleId === 'number'
      ? moduleId
      : moduleId
        ? Number(moduleId)
        : null;

  // 2. Compute cutlist from the design's current state.
  if (!design.currentVersion) {
    return {
      pushed: false,
      rowCount: 0,
      panelCount: 0,
      unmappedMaterials: [],
      lamnaPlusCutlistIds: [],
      lamnaPlusSpaceId: spaceId ? String(spaceId) : null,
      lamnaPlusModuleId: moduleId ? String(moduleId) : null,
      lamnaPlusLastPushAt: null,
    };
  }
  const state = opts.pinnedState ?? (JSON.parse(design.currentVersion.state) as DesignState);
  const geometryIssue = firstDrawingGeometryIssue(resolveWorkscopeRooms(state));
  if (geometryIssue) throw BadRequest(geometryIssue);
  await resolveLegacyHardware(state, user.orgId);
  const pkg = buildProductionPackageFromState(state);
  const rows = pkg.rows;
  const provenance: LpPanelProvenance = {
    designId,
    moduleId: moduleIdNum ? String(moduleIdNum) : undefined,
    revision: opts.pinnedRevision ?? design.currentVersion.revision,
    importGroupId: `lamna-design:${designId}`,
    hardware: plusHardware(pkg.hardwarePickList),
  };

  const { panels, unmapped, materialsCreated } = await resolvePanelsForRows(
    user.token,
    Number(lpProjectId),
    rows,
    {
      dryRun: opts.dryRun,
      autoEnsureMaterials: opts.autoEnsureMaterials,
      provenance,
      orgId: user.orgId,
    }
  );

  if (opts.dryRun || unmapped.length > 0 || panels.length === 0) {
    return {
      pushed: false,
      rowCount: rows.length,
      panelCount: panels.length,
      unmappedMaterials: unmapped,
      lamnaPlusCutlistIds: [],
      lamnaPlusSpaceId: spaceId ? String(spaceId) : null,
      lamnaPlusModuleId: moduleId ? String(moduleId) : null,
      lamnaPlusLastPushAt: null,
    };
  }

  // 4. Push to LamnaPlus (replace Design-origin rows; keep Plus overrides).
  const priorIds = parseLpCutlistIds(design.lamnaPlusCutlistIds);
  const replacedIds = await replaceCutlistPreservingOverrides(user.token, {
    projectId: Number(lpProjectId),
    spaceId: spaceIdNum,
    moduleId: moduleIdNum,
    panels,
    priorIds,
    preserveRevisions: await issuedRevisions(user.orgId, designId),
    hardwarePickList: plusHardware(pkg.hardwarePickList),
  });
  const ids = await trackLamnaDesignCutlistIds(user.token, Number(lpProjectId), spaceIdNum, designId, provenance.revision!, replacedIds.map(String));

  // 5. Persist link metadata back on the design.
  const now = new Date();
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  await (prisma as any).design.update({
    where: { id: design.id },
    data: {
      lamnaPlusSpaceId: String(spaceIdNum),
      lamnaPlusModuleId: moduleIdNum ? String(moduleIdNum) : null,
      lamnaPlusCutlistIds: JSON.stringify(ids),
      lamnaPlusLastPushAt: now,
    },
  });

  await audit.record({
    orgId: user.orgId,
    actorId: user.id,
    action: 'design.pushCutlist',
    subjectType: 'Design',
    subjectId: design.id,
    meta: {
      lamnaPlusProjectId: lpProjectId,
      spaceId: spaceIdNum,
      moduleId: moduleIdNum,
      panelCount: panels.length,
      cutlistRowIds: ids,
      materialsCreated,
    },
  });

  return {
    pushed: true,
    rowCount: rows.length,
    panelCount: panels.length,
    unmappedMaterials: [],
    lamnaPlusCutlistIds: ids,
    lamnaPlusSpaceId: String(spaceIdNum),
    lamnaPlusModuleId: moduleIdNum ? String(moduleIdNum) : null,
    lamnaPlusLastPushAt: now.toISOString(),
  };
}

/** Include rows a lost response already wrote so a retry does not leave them untracked. */
async function trackLamnaDesignCutlistIds(
  token: string,
  projectId: number,
  spaceId: number,
  designId: string,
  revision: number,
  known: string[]
): Promise<string[]> {
  try {
    const rows = await listCutlistRowsForSpace(token, projectId, spaceId);
    const ours = rows
      .filter((r) => {
        const intent = r.importIntent as { designId?: string; revision?: number } | null;
        if (intent?.revision !== revision) return false;
        const group = `lamna-design:${designId}`;
        return intent.designId === designId
          || r.importGroupId === group || r.importGroupId?.startsWith(group + ':');
      })
      .map((r) => String(r.id));
    return [...new Set([...known, ...ours])];
  } catch {
    return known;
  }
}

interface ModulePlacement {
  roomId: string;
  floorId: string;
  module: Module;
}

function plusHardware(list: HardwarePickListItem[], moduleIds?: ReadonlySet<string>) {
  const chosen = moduleIds
    ? list.filter((item) => item.moduleId != null && moduleIds.has(item.moduleId))
    : list;
  return chosen.map((item) => ({
    sku: item.sku,
    qty: item.qty,
    ...(item.panel ? { panel: item.panel } : {}),
    ...(item.category ? { category: item.category } : {}),
    ...(item.methodId ? { methodId: item.methodId } : {}),
    ...(item.methodVersion ? { methodVersion: item.methodVersion } : {}),
  }));
}

function collectModulePlacements(state: DesignState): ModulePlacement[] {
  const allowed = new Set(modulesInWorkscope(state, resolveActiveWorkscope(state)).map((m) => m.id));
  const out: ModulePlacement[] = [];
  const seen = new Set<string>();
  for (const floor of collectFloorRollouts(state)) for (const room of floor.rooms) {
    for (const module of room.modules ?? []) {
      if (module.type === 'massing' || !allowed.has(module.id) || seen.has(module.id)) continue;
      seen.add(module.id);
      out.push({ roomId: room.id, floorId: floor.floorId ?? 'ground', module });
    }
  }
  return out;
}

export interface FullJobTreePushResult extends PushCutlistResult {
  modulePushCount: number;
}

/**
 * Push cutlists for every linked module (per-space-item). Modules without a
 * LamnaPlusModuleLink roll up into one push against the design's default space.
 */
export async function pushFullJobTreeCutlist(
  user: { id: string; orgId: string; token?: string },
  designId: string,
  opts: PushOptions = {},
  requireCabinetLinks = false
): Promise<FullJobTreePushResult> {
  if (!user.token) throw BadRequest('No auth token to forward to LamnaPlus');

  const design = await prisma.design.findFirst({
    where: { id: designId, orgId: user.orgId },
    include: { currentVersion: true, project: true },
  });
  if (!design) throw NotFound('Design not found');

  const lpProjectId = await resolveLpProjectId(design);
  if (!lpProjectId) {
    throw BadRequest('Design is not linked to a LamnaPlus project.');
  }

  if (!design.currentVersion) {
    return {
      pushed: false,
      rowCount: 0,
      panelCount: 0,
      unmappedMaterials: [],
      lamnaPlusCutlistIds: [],
      lamnaPlusSpaceId: null,
      lamnaPlusModuleId: null,
      lamnaPlusLastPushAt: null,
      modulePushCount: 0,
    };
  }

  const state = opts.pinnedState ?? (JSON.parse(design.currentVersion.state) as DesignState);
  if (opts.dryRun) {
    const geometryIssue = firstDrawingGeometryIssue(resolveWorkscopeRooms(state));
    if (geometryIssue) throw BadRequest(geometryIssue);
  }
  await resolveLegacyHardware(state, user.orgId);
  const placements = collectModulePlacements(state);

  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  const moduleLinks = (await (prisma as any).lamnaPlusModuleLink.findMany({
    where: { designId: design.id, orgId: user.orgId },
  })) as Array<{ moduleId: string; lpSpaceId: string; lpSpaceItemId: string }>;

  const linkByModule = new Map(moduleLinks.map((l) => [l.moduleId, l]));

  const allRowsPkg = buildProductionPackageFromState(state, undefined, true);
  const allRows = allRowsPkg.rows;
  if (requireCabinetLinks && !opts.dryRun) {
    const missingCabinetIds = new Set(allRows.flatMap(row =>
      row.moduleId && !linkByModule.has(row.moduleId) ? [row.moduleId] : []
    ));
    if (missingCabinetIds.size) {
      throw BadRequest('Wait for LamnaPlus cabinet links before pushing: ' + [...missingCabinetIds].join(', '));
    }
  }
  const ensured = await ensureMaterialsForCutlist(user.token, Number(lpProjectId), allRows, {
    dryRun: opts.dryRun,
    orgId: user.orgId,
  });
  const matIndex = ensured.index;
  const edgeNotationToMasterId = await tapeIndex(user.token, Number(lpProjectId), allRows);

  const unmapped = new Set<string>(ensured.stillMissing);
  const allIds: string[] = [];
  let totalRows = 0;
  let totalPanels = 0;
  let modulePushCount = 0;
  const revision = opts.pinnedRevision ?? design.currentVersion.revision;

  const rowsToPanels = (rows: CutlistRow[], moduleId?: string): LpPanelInput[] =>
    cutlistRowsToLpPanels(rows, matIndex, {
      projectId: Number(lpProjectId),
      edgeNotationToMasterId,
      missing: unmapped,
      provenance: {
        designId,
        moduleId,
        revision,
        importGroupId: `lamna-design:${designId}${moduleId ? `:${moduleId}` : ''}`,
        hardware: plusHardware(
          allRowsPkg.hardwarePickList,
          moduleId ? new Set([moduleId]) : undefined
        ),
      },
    });

  // Validate every module before the first replacement writes to Plus.
  rowsToPanels(allRows);

  const defaultSpaceId =
    opts.spaceId ??
    (design.lamnaPlusSpaceId ? Number(design.lamnaPlusSpaceId) : null);

  // A factory issue must preserve the cabinet owning each panel in Plus.
  // Interactive drafts may still use the historical room-level preview.
  if (opts.pinnedState && !opts.dryRun && unmapped.size === 0) {
    const rooms = await prisma.lamnaPlusSpaceLink.findMany({ where: { orgId: user.orgId, designId, lamnaPlusProjectId: String(lpProjectId) } });
    const roomIds = new Set(placements.map(p => p.roomId));
    const members = new Map<number, Set<number>>();
    for (const { roomId, floorId, module } of placements) {
      const link = linkByModule.get(module.id);
      const room = rooms.find(r => r.roomId === roomId && r.floorId === floorId);
      const lpSpaceId = Number(room?.lpSpaceId ?? (roomIds.size === 1 ? defaultSpaceId : null) ?? link?.lpSpaceId);
      if (!lpSpaceId) throw BadRequest(`Sync room ${roomId} to its Plus space before factory release.`);
      if (link && Number(link.lpSpaceId) === lpSpaceId) {
        if (!members.has(lpSpaceId)) {
          const items = await listSpaceItemsForSpace(user.token, lpSpaceId);
          members.set(lpSpaceId, new Set(items.filter(item => item.space_id === lpSpaceId).map(item => item.id)));
        }
        if (members.get(lpSpaceId)!.has(Number(link.lpSpaceItemId))) continue;
      }
      const result = await dispatchOrEnqueue({
        orgId: user.orgId, designId, token: user.token, kind: 'spaceItem.create',
        payload: { designId, roomId, moduleId: module.id, lpSpaceId,
          name: module.catalogItemId ?? module.type,
          description: `${module.id} ${module.type} ${module.width}×${module.height}×${module.depth}mm`,
        },
      });
      if (!result.succeeded) throw BadRequest(`Plus is syncing cabinet ${module.id}. Retry the release after sync completes.`);
      const repaired = await prisma.lamnaPlusModuleLink.findUniqueOrThrow({ where: { designId_moduleId: { designId, moduleId: module.id } } });
      linkByModule.set(module.id, repaired);
    }
  }
  const rowsByModule = new Map<string, CutlistRow[]>();
  const rowsBySpace = new Map<number, CutlistRow[]>();
  const roomLinks = allRows.some(row => !row.moduleId || !linkByModule.has(row.moduleId))
    ? await prisma.lamnaPlusSpaceLink.findMany({ where: { orgId: user.orgId, designId, lamnaPlusProjectId: String(lpProjectId) } }) : [];
  const representedRooms = new Set(allRows.map(row => row.roomId));
  for (const row of allRows) {
    if (row.moduleId && linkByModule.has(row.moduleId)) {
      const group = rowsByModule.get(row.moduleId) ?? [];
      group.push(row);
      rowsByModule.set(row.moduleId, group);
    } else {
      const linkedSpace = roomLinks.find(link => link.roomId === row.roomId)?.lpSpaceId;
      const target = linkedSpace ? Number(linkedSpace) : (!opts.pinnedState || representedRooms.size === 1 ? defaultSpaceId : null);
      if (!target && !opts.dryRun) throw BadRequest(`Link room ${row.roomId ?? ''} to a Plus space before sending ${row.panel}.`);
      const group = rowsBySpace.get(target ?? 0) ?? [];
      group.push(row);
      rowsBySpace.set(target ?? 0, group);
    }
  }

  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  const cutlistLinks = (await (prisma as any).lamnaPlusCutlistLink.findMany({
    where: { designId: design.id, orgId: user.orgId },
    select: { moduleId: true, lpCutlistIds: true },
  })) as Array<{ moduleId: string; lpCutlistIds: string | null }>;
  const cutlistIdsByModule = new Map(cutlistLinks.map((l) => [l.moduleId, parseLpCutlistIds(l.lpCutlistIds)]));

  const preserveRevisions = opts.dryRun ? [] : await issuedRevisions(user.orgId, designId);
  const placedIds = new Set(placements.map(p => p.module.id));
  if ([...rowsByModule.keys()].some(id => !placedIds.has(id))) {
    throw BadRequest('A cutlist panel belongs to a cabinet outside the release scope. Check room links and retry.');
  }
  const pushedSpaceIds = new Set<number>();

  for (const { module } of placements) {
    const link = linkByModule.get(module.id);
    if (!link) continue;
    const modRows = rowsByModule.get(module.id) ?? [];
    totalRows += modRows.length;
    const panels = rowsToPanels(modRows, module.id);
    totalPanels += panels.length;
    if (opts.dryRun || unmapped.size > 0 || panels.length === 0) continue;

    const nextIds = await replaceCutlistPreservingOverrides(user.token, {
      projectId: Number(lpProjectId),
      spaceId: Number(link.lpSpaceId),
      moduleId: Number(link.lpSpaceItemId),
      panels,
      priorIds: cutlistIdsByModule.get(module.id) ?? [],
      preserveRevisions,
      hardwarePickList: plusHardware(allRowsPkg.hardwarePickList, new Set([module.id])),
    });
    pushedSpaceIds.add(Number(link.lpSpaceId));
    allIds.push(...nextIds.map(String));
    modulePushCount += 1;
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    await (prisma as any).lamnaPlusCutlistLink.upsert({
      where: { designId_moduleId: { designId: design.id, moduleId: module.id } },
        update: {
          lpSpaceItemId: String(link.lpSpaceItemId),
          contentHash: 'factory-push',
          lpCutlistIds: JSON.stringify(nextIds),
          syncedAt: new Date(),
        },
        create: {
          orgId: user.orgId,
          designId: design.id,
          moduleId: module.id,
          lpSpaceItemId: String(link.lpSpaceItemId),
          contentHash: 'factory-push',
          lpCutlistIds: JSON.stringify(nextIds),
        },
    });
  }

  for (const [spaceId, rows] of rowsBySpace) {
    const ownerIds = new Set(rows.flatMap(row => row.moduleId ? [row.moduleId] : []));
    const panels = rowsToPanels(rows);
    totalRows += rows.length;
    totalPanels += panels.length;
    if (!opts.dryRun && unmapped.size === 0 && panels.length) {
      const existing = await listCutlistRowsForSpace(user.token, Number(lpProjectId), spaceId);
      const group = `lamna-design:${designId}`;
      const priorIds = existing.filter(row => row.importGroupId === group).map(row => row.id);
      const nextIds = await replaceCutlistPreservingOverrides(user.token, {
        projectId: Number(lpProjectId), spaceId, panels, priorIds, preserveRevisions,
        hardwarePickList: plusHardware(allRowsPkg.hardwarePickList, ownerIds),
      });
      pushedSpaceIds.add(spaceId);
      allIds.push(...nextIds.map(String));
      modulePushCount++;
    }
  }

  if (opts.dryRun || unmapped.size > 0 || totalPanels === 0) {
    return {
      pushed: false,
      rowCount: totalRows,
      panelCount: totalPanels,
      unmappedMaterials: [...unmapped],
      lamnaPlusCutlistIds: [],
      lamnaPlusSpaceId: defaultSpaceId ? String(defaultSpaceId) : null,
      lamnaPlusModuleId: null,
      lamnaPlusLastPushAt: null,
      modulePushCount: 0,
    };
  }

  if (totalRows !== allRows.length || totalPanels !== allRows.length) {
    throw BadRequest('Factory release incomplete. The number of panels sent differs from the pinned cutlist.');
  }
  const now = new Date();
  // Each replacement already adopts surviving rows under the destination lock.
  // A space-wide read can include rows superseded by concurrent live sync.
  const trackedIds = [...new Set(allIds)];
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  await (prisma as any).design.update({
    where: { id: design.id },
    data: {
      lamnaPlusCutlistIds: JSON.stringify(trackedIds),
      lamnaPlusLastPushAt: now,
    },
  });

  await audit.record({
    orgId: user.orgId,
    actorId: user.id,
    action: 'design.pushFullJobTreeCutlist',
    subjectType: 'Design',
    subjectId: design.id,
    meta: {
      lamnaPlusProjectId: lpProjectId,
      modulePushCount,
      panelCount: totalPanels,
      cutlistRowIds: trackedIds,
    },
  });

  return {
    pushed: true,
    rowCount: totalRows,
    panelCount: totalPanels,
    unmappedMaterials: [],
    lamnaPlusCutlistIds: trackedIds,
    lamnaPlusSpaceId: pushedSpaceIds.size === 1 ? String([...pushedSpaceIds][0]) : null,
    lamnaPlusModuleId: null,
    lamnaPlusLastPushAt: now.toISOString(),
    modulePushCount,
  };
}

export function cutlistRowsToLabelPanels(rows: CutlistRow[], boardByPiece?: ReadonlyMap<string, string>, roomLocations?: Record<string, string>): LpLabelBatchPanelInput[] {
  return Array.from(factoryCopies(rows), ({ row, copyId, copyIndex }) => {
    const boardId = boardByPiece?.get(copyId);
    if (boardByPiece && !boardId) throw BadRequest('No saved board placement for ' + copyId);
    return {
      panel: row.panel, copyIndex, module: row.moduleId,
      space: row.roomId ? roomLocations?.[row.roomId] ?? row.roomId : undefined,
      lengthMm: row.length, widthMm: row.width, thickMm: row.thick,
      material: issuedStockName(row),
      info: row.cncRotation != null ? 'cncRotation=' + row.cncRotation : row.info || undefined,
      ...(boardId ? { boardId } : {}),
    };
  });
}
