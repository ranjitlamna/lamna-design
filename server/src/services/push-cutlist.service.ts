import type { Module, CutlistRow, DesignState } from '@lamna/types';
import { prisma } from '../db.js';
import { BadRequest, NotFound } from '../errors.js';
import {
  replaceCutlistPreservingOverrides,
  listCutlistRowsForSpace,
  parseLpCutlistIds,
  type LpLabelBatchPanelInput,
  type LpPanelInput,
} from './lamnaplus-cutlist.service.js';
import * as audit from './audit.service.js';
import { ensureMaterialsForCutlist } from './lp-material-sync.service.js';
import { cutlistRowsToLpPanels, type LpPanelProvenance } from './lp-panel-mapper.service.js';
import {
  buildModuleProductionRows,
  buildProductionPackage,
  buildProductionPackageFromState,
} from './production-cutlist.service.js';
import {
  boardIdsForCutlistRows,
  boardSpecsFromCatalog,
  nestPanels,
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
}

async function resolveLpProjectId(design: {
  lamnaPlusProjectId: string | null;
  project: { lamnaPlusProjectId?: string | null } | null;
}): Promise<string | null> {
  return design.lamnaPlusProjectId ?? design.project?.lamnaPlusProjectId ?? null;
}

async function resolvePanelsForRows(
  token: string,
  lpProjectId: number,
  rows: CutlistRow[],
  opts: {
    dryRun?: boolean;
    autoEnsureMaterials?: boolean;
    provenance?: LpPanelProvenance;
  }
): Promise<{ panels: LpPanelInput[]; unmapped: string[]; materialsCreated: string[] }> {
  const unmapped = new Set<string>();
  const autoEnsure = opts.autoEnsureMaterials !== false;
  const mapOpts = { missing: unmapped, provenance: opts.provenance };
  if (autoEnsure && !opts.dryRun) {
    const ensured = await ensureMaterialsForCutlist(token, lpProjectId, rows);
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
  const state = JSON.parse(design.currentVersion.state) as DesignState;
  const pkg = buildProductionPackageFromState(state);
  const rows = pkg.rows;
  const provenance: LpPanelProvenance = {
    designId,
    moduleId: moduleIdNum ? String(moduleIdNum) : undefined,
    revision: design.currentVersion.revision,
    importGroupId: `lamna-design:${designId}`,
    hardware: pkg.hardwarePickList.map((h) => ({
      sku: h.sku,
      qty: h.qty,
      panel: h.panel,
      ...(h.category ? { category: h.category } : {}),
    })),
  };

  const { panels, unmapped, materialsCreated } = await resolvePanelsForRows(
    user.token,
    Number(lpProjectId),
    rows,
    { dryRun: opts.dryRun, autoEnsureMaterials: opts.autoEnsureMaterials, provenance }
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
    hardwarePickList: pkg.hardwarePickList,
  });
  const ids = await trackLamnaDesignCutlistIds(user.token, Number(lpProjectId), spaceIdNum, replacedIds.map(String));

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
  known: string[]
): Promise<string[]> {
  try {
    const rows = await listCutlistRowsForSpace(token, projectId, spaceId);
    const ours = rows
      .filter((r) => {
        const intent = r.importIntent;
        const source =
          intent && typeof intent === 'object' ? (intent as { source?: unknown }).source : undefined;
        return source === 'lamna-design' || (r.importGroupId ?? '').startsWith('lamna-design:');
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

function collectModulePlacements(state: DesignState): ModulePlacement[] {
  const out: ModulePlacement[] = [];
  for (const r of state.rooms ?? []) {
    for (const m of r.modules ?? []) out.push({ roomId: r.id, floorId: 'ground', module: m });
  }
  for (const f of state.floors ?? []) {
    for (const r of f.rooms ?? []) {
      for (const m of r.modules ?? []) out.push({ roomId: r.id, floorId: f.id, module: m });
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
  opts: PushOptions = {}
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

  const state = JSON.parse(design.currentVersion.state) as DesignState;
  const placements = collectModulePlacements(state);
  const sweeps = state.rooms.flatMap((r) => r.sweepSolids ?? []);

  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  const moduleLinks = (await (prisma as any).lamnaPlusModuleLink.findMany({
    where: { designId: design.id, orgId: user.orgId },
  })) as Array<{ moduleId: string; lpSpaceId: string; lpSpaceItemId: string }>;

  const linkByModule = new Map(moduleLinks.map((l) => [l.moduleId, l]));

  const allRowsPkg = buildProductionPackageFromState(state);
  const allRows = allRowsPkg.rows;
  const ensured = await ensureMaterialsForCutlist(user.token, Number(lpProjectId), allRows, {
    dryRun: opts.dryRun,
  });
  const matIndex = ensured.index;

  const unmapped = new Set<string>(ensured.stillMissing);
  const allIds: string[] = [];
  let totalRows = 0;
  let totalPanels = 0;
  let modulePushCount = 0;
  const revision = design.currentVersion.revision;

  const rowsToPanels = (rows: CutlistRow[], moduleId?: string): LpPanelInput[] =>
    cutlistRowsToLpPanels(rows, matIndex, {
      missing: unmapped,
      provenance: {
        designId,
        moduleId,
        revision,
        importGroupId: `lamna-design:${designId}${moduleId ? `:${moduleId}` : ''}`,
        hardware: allRowsPkg.hardwarePickList.map((h) => ({
          sku: h.sku,
          qty: h.qty,
          panel: h.panel,
          ...(h.category ? { category: h.category } : {}),
        })),
      },
    });

  const defaultSpaceId =
    opts.spaceId ??
    (design.lamnaPlusSpaceId ? Number(design.lamnaPlusSpaceId) : null);

  const unlinkedModules: Module[] = [];

  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  const cutlistLinks = (await (prisma as any).lamnaPlusCutlistLink.findMany({
    where: { designId: design.id, orgId: user.orgId },
    select: { moduleId: true, lpCutlistIds: true },
  })) as Array<{ moduleId: string; lpCutlistIds: string | null }>;
  const cutlistIdsByModule = new Map(cutlistLinks.map((l) => [l.moduleId, parseLpCutlistIds(l.lpCutlistIds)]));

  for (const { module } of placements) {
    const link = linkByModule.get(module.id);
    const modRows = buildModuleProductionRows(module, state);
    totalRows += modRows.length;
    if (!link) {
      unlinkedModules.push(module);
      continue;
    }
    const panels = rowsToPanels(modRows, module.id);
    totalPanels += panels.length;
    if (opts.dryRun || unmapped.size > 0 || panels.length === 0) continue;

    const nextIds = await replaceCutlistPreservingOverrides(user.token, {
      projectId: Number(lpProjectId),
      spaceId: Number(link.lpSpaceId),
      moduleId: Number(link.lpSpaceItemId),
      panels,
      priorIds: cutlistIdsByModule.get(module.id) ?? [],
      hardwarePickList: allRowsPkg.hardwarePickList,
    });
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

  if (unlinkedModules.length > 0 && defaultSpaceId) {
    const pkg = buildProductionPackage(unlinkedModules, state, sweeps);
    const panels = rowsToPanels(pkg.rows);
    totalPanels += panels.length;
    if (!opts.dryRun && unmapped.size === 0 && panels.length > 0) {
      const nextIds = await replaceCutlistPreservingOverrides(user.token, {
        projectId: Number(lpProjectId),
        spaceId: defaultSpaceId,
        panels,
        priorIds: parseLpCutlistIds(design.lamnaPlusCutlistIds),
        hardwarePickList: allRowsPkg.hardwarePickList,
      });
      allIds.push(...nextIds.map(String));
      modulePushCount += 1;
    }
  } else if (moduleLinks.length === 0 && defaultSpaceId) {
    return {
      ...(await pushDesignCutlist(user, designId, opts)),
      modulePushCount: 1,
    };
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

  const now = new Date();
  const trackedIds = defaultSpaceId
    ? await trackLamnaDesignCutlistIds(user.token!, Number(lpProjectId), defaultSpaceId, allIds)
    : allIds;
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
    lamnaPlusSpaceId: defaultSpaceId ? String(defaultSpaceId) : null,
    lamnaPlusModuleId: null,
    lamnaPlusLastPushAt: now.toISOString(),
    modulePushCount,
  };
}

export function cutlistRowsToLabelPanels(rows: CutlistRow[]): LpLabelBatchPanelInput[] {
  const expanded = rows.map((r) => ({
    ...r,
    copies: r.copies * (r.qty ?? 1),
    qty: 1,
  }));
  let nestIds: Array<string | undefined> = [];
  try {
    const specs = boardSpecsFromCatalog(expanded);
    if (specs.length > 0 && expanded.length > 0) {
      nestIds = boardIdsForCutlistRows(expanded, nestPanels(expanded, specs).boards);
    }
  } catch {
    nestIds = [];
  }
  const panels: LpLabelBatchPanelInput[] = [];
  let j = 0;
  for (const r of rows) {
    const copies = r.copies * (r.qty ?? 1);
    for (let c = 1; c <= copies; c++) {
      j += 1;
      const boardId = nestIds[j - 1];
      panels.push({
        panel: r.panel,
        copyIndex: j,
        lengthMm: r.length,
        widthMm: r.width,
        thickMm: r.thick,
        material: r.material,
        info: r.cncRotation != null ? `cncRotation=${r.cncRotation}` : r.info || undefined,
        ...(boardId ? { boardId } : {}),
      });
    }
  }
  return panels;
}
