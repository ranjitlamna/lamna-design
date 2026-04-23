import { generateCutlist } from '@lamna/parametric';
import type { Module, CutlistRow, DesignState } from '@lamna/types';
import { prisma } from '../db.js';
import { BadRequest, NotFound } from '../errors.js';
import {
  createCutlist,
  type LpEdgeBandingSide,
  type LpPanelInput,
} from './lamnaplus-cutlist.service.js';
import * as audit from './audit.service.js';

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
}

function collectModules(state: DesignState): Module[] {
  const out: Module[] = [];
  // `state.rooms` always represents the active floor's rooms; `state.floors`
  // (when present) carries snapshots of every other floor. Push pulls from
  // every floor so the manufacturing handoff covers the whole project.
  for (const r of state.rooms ?? []) for (const m of r.modules ?? []) out.push(m);
  for (const f of state.floors ?? []) {
    for (const r of f.rooms ?? []) for (const m of r.modules ?? []) out.push(m);
  }
  return out;
}

/** Edge codes in our cutlist look like `C1*0.8*22` (master notation × thickness × width). */
function parseEdgeCode(code: string): { thickness?: number; width?: number } | null {
  if (!code || code === '0') return null;
  const parts = code.split('*');
  return {
    thickness: parts[1] ? Number(parts[1]) : undefined,
    width: parts[2] ? Number(parts[2]) : undefined,
  };
}

function rowToPanels(
  row: CutlistRow,
  lpMaterialId: number,
  lpEbMasterId: number | null
): LpPanelInput {
  const edge = (raw: string): LpEdgeBandingSide | undefined => {
    if (!lpEbMasterId) return undefined;
    const parsed = parseEdgeCode(raw);
    if (!parsed) return undefined;
    return {
      edge_banding_master_id: lpEbMasterId,
      thickness: parsed.thickness ?? 0.8,
      width: parsed.width ?? 22,
      uom: 'mm',
    };
  };
  return {
    panel_type: row.panel,
    num_copies: row.copies,
    description: row.info || undefined,
    panel: {
      material_id: lpMaterialId,
      length: row.length,
      width: row.width,
      thickness: row.thick,
      uom: 'mm',
    },
    top_edge_banding: edge(row.f),
    bottom_edge_banding: edge(row.b),
    left_edge_banding: edge(row.l),
    right_edge_banding: edge(row.r),
  };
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
  if (!design.project) throw BadRequest('Design has no project; link one before pushing.');
  // Cast for Prisma type lag (lamnaPlusProjectId added via prisma db push).
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  const lpProjectId = (design.project as any).lamnaPlusProjectId as string | null;
  if (!lpProjectId) {
    throw BadRequest(
      'Project is not linked to a LamnaPlus project. Set Project.lamnaPlusProjectId first.'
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
  const modules = collectModules(state);
  const rows = generateCutlist(modules);

  // 3. Resolve materials via the saved LamnaPlusMaterialMap rows.
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  const mapRows = (await (prisma as any).lamnaPlusMaterialMap.findMany({
    where: { orgId: user.orgId, lamnaPlusProjectId: lpProjectId },
  })) as Array<{
    lamnaMaterialName: string;
    lpMaterialId: string;
    lpEdgeBandingMasterId: string | null;
  }>;
  const matMap = new Map(mapRows.map((m) => [m.lamnaMaterialName, m]));

  const unmapped = new Set<string>();
  const panels: LpPanelInput[] = [];
  for (const row of rows) {
    const m = matMap.get(row.material);
    if (!m) {
      unmapped.add(row.material);
      continue;
    }
    panels.push(
      rowToPanels(
        row,
        Number(m.lpMaterialId),
        m.lpEdgeBandingMasterId ? Number(m.lpEdgeBandingMasterId) : null
      )
    );
  }

  if (opts.dryRun || unmapped.size > 0 || panels.length === 0) {
    return {
      pushed: false,
      rowCount: rows.length,
      panelCount: panels.length,
      unmappedMaterials: [...unmapped],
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
