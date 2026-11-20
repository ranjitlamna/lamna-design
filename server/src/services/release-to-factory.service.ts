import { randomUUID } from 'node:crypto';
import type { DesignState } from '@lamna/types';
import { prisma } from '../db.js';
import { BadRequest, NotFound } from '../errors.js';
import * as audit from './audit.service.js';
import { recordMesUsage } from './mes-usage.service.js';
import { mintDesignLabelBatch } from './lamnaplus-cutlist.service.js';
import {
  cutlistRowsToLabelPanels,
  pushFullJobTreeCutlist,
} from './push-cutlist.service.js';
import { buildProductionRowsFromState } from './production-cutlist.service.js';
import { orchestrateProjectLayoutRunSafe } from './lp-production-orchestration.service.js';
import {
  cutlistHasEdgeband,
  enqueueMachineQueueItems,
} from './machine-queue.service.js';
import { hashCutlistRows } from './cutlist-hash.js';
import { parseArtifactArray, readFactoryHandoffMeta, resolveActiveWorkscope, upsertFactoryHandoffMeta } from '@lamna/parametric';

export interface ReleaseToFactoryResult {
  workOrderId: string;
  /** Design-side correlation id for label scans / MES (not a Plus Jobwork). */
  factoryJobId: string;
  lamnaPlusProjectId: string;
  pinnedDesignRevision: number;
  idempotent: boolean;
  push: Awaited<ReturnType<typeof pushFullJobTreeCutlist>>;
  labelCount: number;
  cutlistHash: string;
  nestUtilizationPct: number | null;
  layoutRun?: { layoutRunId: number; algorithm: string; boardCount: number; machine: string };
}

function resolveLpProjectId(design: {
  lamnaPlusProjectId: string | null;
  project: { lamnaPlusProjectId?: string | null } | null;
}): string | null {
  return design.lamnaPlusProjectId ?? design.project?.lamnaPlusProjectId ?? null;
}

/**
 * One-click factory release (B2.2): WO + full cutlist push to the linked
 * LamnaPlus **Project** + label batch. Does not create Plus Jobworks — those
 * are a separate partner production channel with their own auto-generated codes.
 */
export async function releaseDesignToFactory(
  user: { id: string; orgId: string; token?: string },
  designId: string,
  opts: { dryRun?: boolean; notes?: string; workscopeId?: string } = {}
): Promise<ReleaseToFactoryResult> {
  if (!user.token) throw BadRequest('No auth token to forward to LamnaPlus');

  const design = await prisma.design.findFirst({
    where: { id: designId, orgId: user.orgId },
    include: { currentVersion: true, project: true },
  });
  if (!design) throw NotFound('Design not found');
  if (!design.currentVersion) throw BadRequest('Design has no published version.');

  const revision = design.currentVersion.revision;
  const lpProjectId = resolveLpProjectId(design);
  if (!lpProjectId) {
    throw BadRequest(
      'Design is not linked to a LamnaPlus project. Link the design to a Plus project before releasing.'
    );
  }

  const pinnedState = {
    ...(JSON.parse(design.currentVersion.state) as DesignState),
    ...(opts.workscopeId ? { activeWorkscopeId: opts.workscopeId } : {}),
  };
  const scope = resolveActiveWorkscope(pinnedState);
  const existingCandidates = await prisma.workOrder.findMany({
    where: { orgId: user.orgId, designId, pinnedDesignRevision: revision },
  });
  const existing =
    existingCandidates.find((wo) => (readFactoryHandoffMeta(wo.artifacts)?.scopeId ?? undefined) === scope?.id) ??
    null;

  const productionRows = buildProductionRowsFromState(pinnedState);
  const cutlistHash = hashCutlistRows(productionRows);
  const handedOff = existing ? readFactoryHandoffMeta(existing.artifacts) : null;
  if (existing?.factoryJobId && handedOff?.cutlistHash === cutlistHash && handedOff.pinnedRevision === revision) {
    return {
      workOrderId: existing.id,
      factoryJobId: existing.factoryJobId,
      lamnaPlusProjectId: lpProjectId,
      pinnedDesignRevision: revision,
      idempotent: true,
      push: {
        pushed: true,
        rowCount: productionRows.length,
        panelCount: productionRows.length,
        unmappedMaterials: [],
        lamnaPlusCutlistIds: [],
        lamnaPlusSpaceId: design.lamnaPlusSpaceId,
        lamnaPlusModuleId: null,
        lamnaPlusLastPushAt: null,
        modulePushCount: 0,
      },
      labelCount: 0,
      cutlistHash,
      nestUtilizationPct: handedOff.nestUtilizationPct,
    };
  }

  if (opts.dryRun) {
    const push = await pushFullJobTreeCutlist(user, designId, { dryRun: true });
    return {
      workOrderId: existing?.id ?? '(dry-run)',
      factoryJobId: existing?.factoryJobId ?? `fj_dry_${revision}`,
      lamnaPlusProjectId: lpProjectId,
      pinnedDesignRevision: revision,
      idempotent: !!existing?.factoryJobId,
      push,
      labelCount: 0,
      cutlistHash,
      nestUtilizationPct: null,
    };
  }

  const factoryJobId = existing?.factoryJobId ?? `fj_${randomUUID()}`;
  let workOrderId = existing?.id ?? null;

  if (!workOrderId) {
    const wo = await prisma.workOrder.create({
      data: {
        orgId: user.orgId,
        designId,
        notes: opts.notes ?? null,
        pinnedDesignRevision: revision,
        factoryJobId,
        state: 'cutting',
      },
    });
    workOrderId = wo.id;
    await recordMesUsage({
      orgId: user.orgId,
      kind: 'wo.created',
      subjectId: wo.id,
      meta: { designId, factoryJobId, lamnaPlusProjectId: lpProjectId, source: 'release-to-factory' },
    });
  } else if (existing && !existing.factoryJobId) {
    await prisma.workOrder.update({
      where: { id: existing.id },
      data: { factoryJobId, state: existing.state === 'draft' ? 'cutting' : existing.state },
    });
  }

  try {
    const push = await pushFullJobTreeCutlist(user, designId);
    if (!push.pushed) {
      if (!existing) {
        await prisma.workOrder.deleteMany({ where: { id: workOrderId } });
      }
      throw BadRequest(
        push.unmappedMaterials.length
          ? `Unmapped materials: ${push.unmappedMaterials.join(', ')}`
          : 'Cutlist push produced no panels.'
      );
    }

    const rows = productionRows;
    const labelPanels = cutlistRowsToLabelPanels(rows);

    if (labelPanels.length > 0) {
      await mintDesignLabelBatch(user.token, {
        lamnaPlusProjectId: Number(lpProjectId),
        projectName: design.name,
        designId,
        clientRevision: revision,
        versionId: design.currentVersion.id,
        panels: labelPanels,
      });
    }

    const layoutRun = await orchestrateProjectLayoutRunSafe(
      user.token,
      Number(lpProjectId),
      rows,
      'beam-saw'
    );

    await enqueueMachineQueueItems({
      orgId: user.orgId,
      workOrderId,
      factoryJobId,
      designName: design.name ?? undefined,
      designId,
      layoutRun: layoutRun ?? undefined,
      hasEdgeband: cutlistHasEdgeband(rows),
    });

    const nestUtilizationPct =
      layoutRun && typeof layoutRun.efficiencyPercentage === 'number'
        ? layoutRun.efficiencyPercentage
        : null;
    const existingArts = parseArtifactArray(existing?.artifacts);
    await prisma.workOrder.update({
      where: { id: workOrderId },
      data: {
        artifacts: JSON.stringify(
          upsertFactoryHandoffMeta(existingArts, {
            cutlistHash,
            pinnedRevision: revision,
            nestUtilizationPct,
            createdAt: new Date().toISOString(),
            ...(scope?.id ? { scopeId: scope.id, scopeName: scope.name } : {}),
          })
        ),
      },
    });

    await audit.record({
      orgId: user.orgId,
      actorId: user.id,
      action: 'design.releaseToFactory',
      subjectType: 'WorkOrder',
      subjectId: workOrderId,
      meta: {
        designId,
        factoryJobId,
        lamnaPlusProjectId: lpProjectId,
        revision,
        modulePushCount: push.modulePushCount,
        labelCount: labelPanels.length,
        layoutRunId: layoutRun?.layoutRunId,
        idempotent: !!existing,
      },
    });

    return {
      workOrderId,
      factoryJobId,
      lamnaPlusProjectId: lpProjectId,
      pinnedDesignRevision: revision,
      idempotent: !!existing,
      push,
      labelCount: labelPanels.length,
      cutlistHash,
      nestUtilizationPct,
      layoutRun: layoutRun ?? undefined,
    };
  } catch (err) {
    if (!existing) {
      await prisma.workOrder.deleteMany({ where: { id: workOrderId } });
    }
    throw err;
  }
}
