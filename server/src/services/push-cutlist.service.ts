import type { Module, CutlistRow, DesignState } from '@lamna/types';
import { prisma } from '../db.js';
import { BadRequest, NotFound } from '../errors.js';
import {
  createCutlist,
  type LpLabelBatchPanelInput,
  type LpPanelInput,
} from './lamnaplus-cutlist.service.js';
import * as audit from './audit.service.js';
import { ensureMaterialsForCutlist } from './lp-material-sync.service.js';
import { cutlistRowsToLpPanels } from './lp-panel-mapper.service.js';
import {
  buildModuleProductionRows,
  buildProductionRows,
  buildProductionRowsFromState,
} from './production-cutlist.service.js';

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
  opts: { dryRun?: boolean; autoEnsureMaterials?: boolean }
): Promise<{ panels: LpPanelInput[]; unmapped: string[]; materialsCreated: string[] }> {
  const unmapped = new Set<string>();
  const autoEnsure = opts.autoEnsureMaterials !== false;
  if (autoEnsure && !opts.dryRun) {
    const ensured = await ensureMaterialsForCutlist(token, lpProjectId, rows);
    const panels = cutlistRowsToLpPanels(rows, ensured.index, { missing: unmapped });
    return { panels, unmapped: [...unmapped, ...ensured.stillMissing], materialsCreated: ensured.created };
  }
  const { buildMaterialIndex } = await import('./lp-material-sync.service.js');
  const { listMaterialsForProject } = await import('./lamnaplus-cutlist.service.js');
  const existing = await listMaterialsForProject(token, lpProjectId);
  const index = buildMaterialIndex(existing);
  const panels = cutlistRowsToLpPanels(rows, index, { missing: unmapped });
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
  const rows = buildProductionRowsFromState(state);

  const { panels, unmapped, materialsCreated } = await resolvePanelsForRows(
    user.token,
    Number(lpProjectId),
    rows,
    { dryRun: opts.dryRun, autoEnsureMaterials: opts.autoEnsureMaterials }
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

  // 4. Push to LamnaPlus.
  const created = await createCutlist(user.token, {
    project_id: Number(lpProjectId),
    entity_type: 'project',
    space_id: spaceIdNum,
    ...(moduleIdNum ? { module_id: moduleIdNum } : {}),
    panels,
  });
  const ids = created.map((c) => String(c.id));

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

  const allRows = buildProductionRowsFromState(state);
  const ensured = await ensureMaterialsForCutlist(user.token, Number(lpProjectId), allRows, {
    dryRun: opts.dryRun,
  });
  const matIndex = ensured.index;

  const unmapped = new Set<string>(ensured.stillMissing);
  const allIds: string[] = [];
  let totalRows = 0;
  let totalPanels = 0;
  let modulePushCount = 0;

  const rowsToPanels = (rows: CutlistRow[]): LpPanelInput[] =>
    cutlistRowsToLpPanels(rows, matIndex, { missing: unmapped });

  const defaultSpaceId =
    opts.spaceId ??
    (design.lamnaPlusSpaceId ? Number(design.lamnaPlusSpaceId) : null);

  const unlinkedModules: Module[] = [];

  for (const { module } of placements) {
    const link = linkByModule.get(module.id);
    const modRows = buildModuleProductionRows(module, state);
    totalRows += modRows.length;
    if (!link) {
      unlinkedModules.push(module);
      continue;
    }
    const panels = rowsToPanels(modRows);
    totalPanels += panels.length;
    if (opts.dryRun || unmapped.size > 0 || panels.length === 0) continue;

    const created = await createCutlist(user.token, {
      project_id: Number(lpProjectId),
      entity_type: 'project',
      space_id: Number(link.lpSpaceId),
      module_id: Number(link.lpSpaceItemId),
      panels,
    });
    allIds.push(...created.map((c) => String(c.id)));
    modulePushCount += 1;
  }

  if (unlinkedModules.length > 0 && defaultSpaceId) {
    const rows = buildProductionRows(unlinkedModules, state, sweeps);
    totalRows += 0; // already counted per-module above for linked; unlinked batch uses aggregate rows
    const panels = rowsToPanels(rows);
    totalPanels += panels.length;
    if (!opts.dryRun && unmapped.size === 0 && panels.length > 0) {
      const created = await createCutlist(user.token, {
        project_id: Number(lpProjectId),
        entity_type: 'project',
        space_id: defaultSpaceId,
        panels,
      });
      allIds.push(...created.map((c) => String(c.id)));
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
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  await (prisma as any).design.update({
    where: { id: design.id },
    data: {
      lamnaPlusCutlistIds: JSON.stringify(allIds),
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
      cutlistRowIds: allIds,
    },
  });

  return {
    pushed: true,
    rowCount: totalRows,
    panelCount: totalPanels,
    unmappedMaterials: [],
    lamnaPlusCutlistIds: allIds,
    lamnaPlusSpaceId: defaultSpaceId ? String(defaultSpaceId) : null,
    lamnaPlusModuleId: null,
    lamnaPlusLastPushAt: now.toISOString(),
    modulePushCount,
  };
}

export function cutlistRowsToLabelPanels(rows: CutlistRow[]): LpLabelBatchPanelInput[] {
  const panels: LpLabelBatchPanelInput[] = [];
  let j = 0;
  for (const r of rows) {
    for (let c = 1; c <= r.copies; c++) {
      j += 1;
      panels.push({
        panel: r.panel,
        copyIndex: j,
        lengthMm: r.length,
        widthMm: r.width,
        thickMm: r.thick,
        material: r.material,
      });
    }
  }
  return panels;
}
