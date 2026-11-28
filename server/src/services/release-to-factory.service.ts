import { withFactoryReleaseLock } from './factory-release-lock.js';
import { createHash, randomUUID } from 'node:crypto';
import type { DesignState } from '@lamna/types';
import { prisma } from '../db.js';
import { BadRequest, Conflict, NotFound } from '../errors.js';
import * as audit from './audit.service.js';
import { recordMesUsage } from './mes-usage.service.js';
import { sendFactoryRelease, deliverWorktopArchive, mintDesignLabelBatch, readLayoutPieceBoards } from './lamnaplus-cutlist.service.js';
import { buildWorktopArchive } from './worktop-archive.js';
import {
  cutlistRowsToLabelPanels,
  pushFullJobTreeCutlist,
} from './push-cutlist.service.js';
import { resolveLegacyHardware } from './catalog-production-hardware.js';
import { buildProductionPackageFromState, buildProductionRowsFromState } from './production-cutlist.service.js';
import { orchestrateProjectLayoutRunSafe } from './lp-production-orchestration.service.js';
import {
  cutlistHasEdgeband,
  enqueueMachineQueueItems,
} from './machine-queue.service.js';
import { hashCutlistRows } from './cutlist-hash.js';
import { currentReleaseIdentity, buildReleaseManifest, productionEngineProblem } from './release-manifest.js';
import { hardwareSheetByteProblems } from './hardware-sheet-bytes.js';
import { env } from '../config/env.js';
import {
  buildIssueEnvelope, labelRoomLocations,
  factoryDrawingArchiveKey, factoryDrawingIssueId,
  parseArtifactArray,
  pendingReleaseSteps,
  readFactoryHandoffMeta,
  readIssueEnvelope,
  resolveActiveWorkscope,
  resolveWorkscopeRooms,
  roomIssueConflicts,
  firstDrawingGeometryIssue,
  partReconciliation,
  factoryFailure,
  manufacturingReapprovals,
  partTraceFailure,
  stampIssueEnvelope,
  upsertFactoryHandoffMeta,
  type IssueReceipt,
} from '@lamna/parametric';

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
  issue: ReturnType<typeof buildIssueEnvelope>;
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
async function supersedeEarlierIssues(orgId: string, designId: string, revision: number, currentId: string, scopeId: string) {
  const priors = await prisma.workOrder.findMany({
    where: { orgId, designId, id: { not: currentId }, pinnedDesignRevision: { not: null, lt: revision } },
    select: { id: true, artifacts: true },
  });
  for (const row of priors) {
    const arts = parseArtifactArray(row.artifacts);
    const envelope = readIssueEnvelope(arts);
    if (envelope?.receipt !== 'accepted' || (scopeId!=='all' && envelope.scopeId !== scopeId)) continue;
    await prisma.$transaction([prisma.workOrder.update({
      where: { id: row.id },
      data: { artifacts: JSON.stringify(stampIssueEnvelope(arts, { ...envelope, receipt: 'superseded' })) },
    }),prisma.machineQueue.updateMany({where:{orgId,workOrderId:row.id,status:{in:['queued','claimed','in_progress']}},
      data:{status:'superseded',version:{increment:1}}})]);
  }
}

async function priorManufacturingReapproval(orgId: string, designId: string, revision: number, live: DesignState): Promise<string[]> {
  const priors = await prisma.workOrder.findMany({
    where: { orgId, designId, pinnedDesignRevision: { not: null, lt: revision } },
    orderBy: { pinnedDesignRevision: 'desc' },
    select: { pinnedDesignRevision: true, artifacts: true, factoryJobId: true },
  });
  const accepted = priors.find((row) => {
    const arts = parseArtifactArray(row.artifacts);
    const envelope = readIssueEnvelope(arts);
    const meta = readFactoryHandoffMeta(row.artifacts);
    if ((envelope?.scopeId ?? meta?.scopeId ?? 'all') !== (live.activeWorkscopeId ?? 'all')) return false;
    if (envelope) return envelope.receipt === 'accepted' || envelope.receipt === 'superseded';
    if (!row.factoryJobId) return false;
    return Boolean(meta && pendingReleaseSteps(meta, meta.cutlistHash).complete);
  });
  if (!accepted?.pinnedDesignRevision) return [];
  const version = await prisma.designVersion.findUnique({
    where: { designId_revision: { designId, revision: accepted.pinnedDesignRevision } },
    select: { state: true },
  });
  if (!version?.state) return [];
  let issued: DesignState;
  try {
    issued = JSON.parse(version.state) as DesignState;
  } catch {
    return [];
  }
  const scoped = { ...issued, activeWorkscopeId: live.activeWorkscopeId };
  const issuedMods = resolveWorkscopeRooms(scoped).flatMap((room) => room.modules);
  const liveMods = resolveWorkscopeRooms(live).flatMap((room) => room.modules);
  return manufacturingReapprovals(issuedMods, liveMods);
}

export async function releaseDesignToFactory(
  user: { id: string; orgId: string; token?: string },
  designId: string,
  opts: { dryRun?: boolean; notes?: string; workscopeId?: string; productionDesignId?: string; designRevision?: number; drawingIssueId?: string; reapproveManufacturing?: boolean } = {}
): Promise<ReleaseToFactoryResult> {
  const token = user.token;
  if (!token) throw BadRequest('No auth token to forward to LamnaPlus');

  const design = await prisma.design.findFirst({
    where: { id: designId, orgId: user.orgId },
    include: { currentVersion: true, project: true },
  });
  if (!design) throw NotFound('Design not found');
  if ((opts.productionDesignId === undefined) !== (opts.designRevision === undefined)) {
    throw BadRequest('Supply the production handoff and its saved revision together.');
  }
  const savedVersion = opts.designRevision === undefined ? design.currentVersion :
    await prisma.designVersion.findUnique({ where: { designId_revision: { designId, revision: opts.designRevision } } });
  if (!savedVersion) throw BadRequest('Design has no published version.');

  const revision = savedVersion.revision;
  if (opts.drawingIssueId && !await prisma.drawingIssue.findFirst({
    where: { id: opts.drawingIssueId, versionId: savedVersion.id }, select: { id: true },
  })) throw Conflict('The drawing archive does not belong to the factory revision.');
  const lpProjectId = resolveLpProjectId(design);
  if (!lpProjectId) {
    throw BadRequest(
      'Design is not linked to a LamnaPlus project. Link the design to a Plus project before releasing.'
    );
  }

  const pinnedState = {
    ...(JSON.parse(savedVersion.state) as DesignState),
    ...(opts.workscopeId ? { activeWorkscopeId: opts.workscopeId } : {}),
  };
  const scope = resolveActiveWorkscope(pinnedState);
  if (opts.drawingIssueId && opts.drawingIssueId !== factoryDrawingIssueId(createHash('sha256')
    .update(factoryDrawingArchiveKey(designId, revision, scope?.id ?? 'all')).digest())) {
    throw Conflict('The archived drawings do not match the selected production scope.');
  }
  if (pinnedState.activeWorkscopeId && !scope) {
    throw BadRequest('The selected workscope is missing from the saved design revision.');
  }
  const rooms = resolveWorkscopeRooms(pinnedState);
  const geometryIssue = firstDrawingGeometryIssue(rooms);
  if (geometryIssue) throw BadRequest(geometryIssue);
  const conflicts = rooms.flatMap(room => roomIssueConflicts(room).map(msg => room.name + ': ' + msg));
  if (conflicts.length) {
    const first = conflicts[0] ?? '';
    const roomName = first.split(':')[0] || 'project';
    const unit = first.split(':')[1]?.trim().split(' ')[0] || 'unit';
    throw BadRequest(
      'Resolve design conflicts before factory release: ' + conflicts.slice(0, 8).join('; ') + ' ' +
      factoryFailure({
        stage: 'Factory release',
        room: roomName,
        unit,
        part: 'issue',
        supplier: 'catalogue',
        revision,
        action: 'Fix the named conflict and publish again.',
      })
    );
  }
  const sheetProblems = hardwareSheetByteProblems({ rooms }, env.UPLOAD_DIR);
  if (sheetProblems.length) {
    throw BadRequest('Resolve design conflicts before factory release: ' + sheetProblems.slice(0, 8).join('; '));
  }
  const engineProblem = productionEngineProblem(process.env.NODE_ENV ?? '', buildReleaseManifest());
  if (engineProblem) throw BadRequest(engineProblem);
  await resolveLegacyHardware(pinnedState, user.orgId);
  const releaseKey = `${user.orgId}:${designId}:${revision}:${scope?.id ?? 'all'}`;
  return withFactoryReleaseLock(user.orgId + ':' + designId, async () => {
    const existingKey = await prisma.workOrder.findFirst({ where: { releaseKey }, select: { artifacts: true } });
    const existingReceipt = readIssueEnvelope(parseArtifactArray(existingKey?.artifacts))?.receipt;
    if (existingReceipt === 'superseded') throw Conflict('This issue has been superseded. Open the current factory order.');
    if (existingReceipt !== 'accepted' && !opts.reapproveManufacturing) {
      const lines = await priorManufacturingReapproval(user.orgId, designId, revision, pinnedState);
      if (lines.length) {
        throw BadRequest(
          'Reapproval required: ' + lines.join(' ') + ' ' +
          factoryFailure({
            stage: 'Factory release',
            room: rooms[0]?.name ?? 'project',
            unit: lines[0]?.split(' ')[0] ?? 'unit',
            part: 'size',
            supplier: 'issued revision',
            revision,
            action: 'Confirm the new manufacturing size and publish again.',
          })
        );
      }
    }
    if (opts.productionDesignId) {
      const handoff = await prisma.productionDesign.findFirst({
        where: { id: opts.productionDesignId, orgId: user.orgId, designId, designVersionId: savedVersion.id },
        select: { id: true },
      });
      if (!handoff) throw Conflict('The production handoff changed. Review the pending revision before publishing again.');
    }
    const physical = buildProductionPackageFromState(pinnedState, undefined, true);
    const physicalRows = physical.rows;
    for (const row of physicalRows) {
      const trace = partReconciliation(row);
      const failure = partTraceFailure(row, trace);
      if (failure) throw BadRequest(failure);
      if (row.publishBlockReasons?.length) throw BadRequest(row.panel + ': ' + row.publishBlockReasons.join(', '));
    }
    const noParts = 'No fabrication panels in the selected scope. Model the board construction before issuing a factory job.';
    const reserved = await prisma.$transaction(async (tx) => {
      await tx.$executeRaw`SELECT pg_advisory_xact_lock(hashtext(${releaseKey}))`;
      const byKey = await tx.workOrder.findFirst({ where: { releaseKey } });
      if (byKey) return { wo: byKey, created: false as const };
      const existingCandidates = await tx.workOrder.findMany({
        where: { orgId: user.orgId, designId, pinnedDesignRevision: revision },
      });
      const found =
        existingCandidates.find((wo) => (readFactoryHandoffMeta(wo.artifacts)?.scopeId ?? undefined) === scope?.id) ??
        null;
      if (found) {
        if (!opts.dryRun && !found.releaseKey) {
          await tx.workOrder.update({ where: { id: found.id }, data: { releaseKey } });
          found.releaseKey = releaseKey;
        }
        return { wo: found, created: false as const };
      }
      if (!physicalRows.length) throw BadRequest(noParts);
      if (opts.dryRun) return { wo: null, created: false as const };
      try {
        const wo = await tx.workOrder.create({
          data: {
            orgId: user.orgId,
            designId,
            notes: opts.notes ?? null,
            pinnedDesignRevision: revision,
            factoryJobId: `fj_${randomUUID()}`,
            releaseKey,
            state: 'draft',
          },
        });
        return { wo, created: true as const };
      } catch (err) {
        if (!err || typeof err !== 'object' || (err as { code?: string }).code !== 'P2002') throw err;
        const again = await tx.workOrder.findFirst({ where: { releaseKey } });
        if (!again) throw err;
        return { wo: again, created: false as const };
      }
    });
    const existing = reserved.wo;

    const productionRows = buildProductionRowsFromState(pinnedState);
    const cutlistHash = hashCutlistRows(productionRows);
    // Fingerprint the exact saved drawing source; panel sizes alone omit walls, notes and sheet layouts.
    const drawingHash = 'drawing-source:sha256:' + createHash('sha256').update(savedVersion.state).digest('hex');
    const previousIssue = readIssueEnvelope(parseArtifactArray(existing?.artifacts));
    const drawingIssueId = previousIssue?.drawingIssueId ?? opts.drawingIssueId;
    const issueFor = (receipt: IssueReceipt) => ({
      ...buildIssueEnvelope({
        tenantId: user.orgId,
        projectId: lpProjectId,
        designId,
        revision,
        scopeId: scope?.id ?? 'all',
        releaseKey,
        contentHash: cutlistHash,
        drawingHash,
        rows: physicalRows,
        hardwareSkus: [...new Set(physical.hardwarePickList.map(item => item.sku))],
        receipt,
        releaseIdentity: currentReleaseIdentity(),
      }), ...(drawingIssueId ? { drawingIssueId } : {}),
    });
    // Verification can pin a work order before any upstream delivery has taken place.
    const handedOff = existing?.factoryJobId ? readFactoryHandoffMeta(existing.artifacts) : null;
    if (handedOff && handedOff.cutlistHash !== cutlistHash && pendingReleaseSteps(handedOff, handedOff.cutlistHash).complete) {
      throw Conflict('The accepted factory issue differs from the current parts. Review the original issue and publish a new design revision.');
    }
    if (!physicalRows.length) throw BadRequest(noParts);
    const pending = pendingReleaseSteps(handedOff, cutlistHash);
    const deliverSlabs = async (orderId: string) => {
      const archive = buildWorktopArchive(pinnedState, designId, revision, orderId);
      return archive ? await deliverWorktopArchive(token, lpProjectId, archive) : undefined;
    };
    const manifest = {releaseKey, designId, revision, scope: scope?.id ?? 'all'};
    const acceptInPlus = () => sendFactoryRelease(token, Number(lpProjectId), 'accept', {...manifest, contentHash:cutlistHash});
    const storedIssue = readIssueEnvelope(parseArtifactArray(existing?.artifacts));
    if (!reserved.created && existing?.factoryJobId && pending.complete && storedIssue?.receipt !== 'failed') {
      if (!opts.dryRun) {
        await acceptInPlus();
        await deliverSlabs(existing.id);
        await supersedeEarlierIssues(user.orgId, designId, revision, existing.id, scope?.id ?? 'all');
      }
      const issue = storedIssue ?? issueFor('accepted');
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
        labelCount: issue.pieceCount ?? issueFor('accepted').pieceCount,
        cutlistHash,
        nestUtilizationPct: handedOff?.nestUtilizationPct ?? null,
        layoutRun: handedOff?.layoutRun,
        issue,
      };
    }

    if (opts.dryRun) {
      const push = await pushFullJobTreeCutlist(user, designId, {
        dryRun: true,
        pinnedState,
        pinnedRevision: revision,
      });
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
        issue: issueFor('draft'),
      };
    }

    const factoryJobId = existing?.factoryJobId ?? `fj_${randomUUID()}`;
    let workOrderId = existing?.id ?? null;

    if (reserved.created && existing) {
      await recordMesUsage({
        orgId: user.orgId,
        kind: 'wo.created',
        subjectId: existing.id,
        meta: { designId, factoryJobId: existing.factoryJobId, lamnaPlusProjectId: lpProjectId, source: 'release-to-factory' },
      });
    } else if (existing && !existing.factoryJobId) {
      await prisma.workOrder.update({
        where: { id: existing.id },
        data: { factoryJobId, artifacts: JSON.stringify(upsertFactoryHandoffMeta(parseArtifactArray(existing.artifacts), {
          cutlistHash, pinnedRevision: revision, releaseKey, createdAt: new Date().toISOString(),
          ...(scope && { scopeId: scope.id, scopeName: scope.name }),
          steps: { cutlist: false, labels: false, layout: false },
        })) },
      });
    }
    if (!workOrderId) throw BadRequest('Factory order was not reserved.');

    let cutlistAcknowledged = pending.cutlist === false;
    let receiptLayout = handedOff?.layoutRun;
    const saveSteps = async (
      steps: { cutlist: boolean; labels: boolean; layout: boolean },
      nestUtilizationPct: number | null,
      receipt?: IssueReceipt,
    ) => {
      const current = await prisma.workOrder.findUnique({ where: { id: workOrderId } });
      const arts = parseArtifactArray(current?.artifacts ?? existing?.artifacts);
      await prisma.workOrder.update({
        where: { id: workOrderId },
        data: {
          artifacts: JSON.stringify(
            stampIssueEnvelope(
              upsertFactoryHandoffMeta(arts, {
                cutlistHash,
                pinnedRevision: revision,
                nestUtilizationPct,
                createdAt: handedOff?.createdAt || new Date().toISOString(),
                ...(scope?.id ? { scopeId: scope.id, scopeName: scope.name } : {}),
                releaseKey,
                layoutRun: receiptLayout,
                steps,
              }),
              issueFor(receipt ?? (steps.cutlist && steps.labels && steps.layout ? 'accepted' : 'draft')),
            )
          ),
        },
      });
    };

    try {
      let push: Awaited<ReturnType<typeof pushFullJobTreeCutlist>>;
      if (pending.cutlist) {
        push = await pushFullJobTreeCutlist(user, designId, {
          pinnedState,
          pinnedRevision: revision,
        });
        if (!push.pushed) {
          if (reserved.created) {
            await prisma.workOrder.deleteMany({ where: { id: workOrderId } });
          }
          throw BadRequest(
            push.unmappedMaterials.length
              ? `Unmapped materials: ${push.unmappedMaterials.join(', ')}`
              : 'Cutlist push produced no panels.'
          );
        }
        await sendFactoryRelease(token, Number(lpProjectId), 'stage', {...manifest, ids: push.lamnaPlusCutlistIds.map(Number), count: push.panelCount, contentHash: cutlistHash});
        cutlistAcknowledged = true;
        await saveSteps({ cutlist: true, labels: false, layout: false }, null);
      } else {
        push = {
          pushed: true,
          rowCount: productionRows.length,
          panelCount: productionRows.length,
          unmappedMaterials: [],
          lamnaPlusCutlistIds: [],
          lamnaPlusSpaceId: design.lamnaPlusSpaceId,
          lamnaPlusModuleId: null,
          lamnaPlusLastPushAt: null,
          modulePushCount: 0,
        };
      }

      const rows = physicalRows;
      await deliverSlabs(workOrderId);
      let layoutRun: Awaited<ReturnType<typeof orchestrateProjectLayoutRunSafe>> = null;
      let nestUtilizationPct = handedOff?.nestUtilizationPct ?? null;
      if (pending.layout || pending.labels) {
        layoutRun = await orchestrateProjectLayoutRunSafe(
          token,
          Number(lpProjectId),
          rows,
          'beam-saw',
          releaseKey + ':' + cutlistHash
        );
        if (!layoutRun?.layoutRunId) {
          throw BadRequest('Factory layout did not return a run. The order stays pending.');
        }
      }
      const issuedBoards = layoutRun && pending.labels ? await readLayoutPieceBoards(token, layoutRun.layoutRunId) : undefined;
      const labelPanels = cutlistRowsToLabelPanels(rows, issuedBoards, labelRoomLocations(pinnedState));

      if (pending.labels) {
        if (labelPanels.length > 0) {
          await mintDesignLabelBatch(token, {
            lamnaPlusProjectId: Number(lpProjectId),
            projectName: design.name,
            designId,
            clientRevision: revision,
            versionId: savedVersion.id,
            panels: labelPanels,
          });
        }
      }

      if (layoutRun) {
        receiptLayout = layoutRun;
        await acceptInPlus();
        await enqueueMachineQueueItems({
          orgId: user.orgId,
          workOrderId,
          factoryJobId,
          designName: design.name ?? undefined,
          designId,
          layoutRun: layoutRun ?? undefined,
          hasEdgeband: cutlistHasEdgeband(rows),
        });

        nestUtilizationPct =
          layoutRun && typeof layoutRun.efficiencyPercentage === 'number'
            ? layoutRun.efficiencyPercentage
            : null;
        await saveSteps({ cutlist: true, labels: true, layout: true }, nestUtilizationPct);
        // Layout receipt is not shop cutting. `jobwork.status` cutting / shop_start
        // moves draft → cutting once this layout step is true.
      }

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
          idempotent: !reserved.created,
        },
      });

      await supersedeEarlierIssues(user.orgId, designId, revision, workOrderId, scope?.id ?? 'all');
      return {
        workOrderId,
        factoryJobId,
        lamnaPlusProjectId: lpProjectId,
        pinnedDesignRevision: revision,
        idempotent: !reserved.created,
        push,
        labelCount: labelPanels.length,
        cutlistHash,
        nestUtilizationPct,
        layoutRun: layoutRun ?? undefined,
        issue: issueFor('accepted'),
      };
    } catch (err) {
      if (reserved.created && !cutlistAcknowledged) {
        await prisma.workOrder.deleteMany({ where: { id: workOrderId } });
      } else if (workOrderId && cutlistAcknowledged) {
        const current = await prisma.workOrder.findUnique({ where: { id: workOrderId } });
        const meta = readFactoryHandoffMeta(current?.artifacts);
        const steps = meta?.steps ?? { cutlist: true, labels: false, layout: false };
        if (!steps.cutlist || !steps.layout || !steps.labels) {
          await saveSteps(steps, meta?.nestUtilizationPct ?? null, 'failed');
        }
      }
      throw err;
    }
  });
}
