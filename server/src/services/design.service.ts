import { captureProductionMethods } from './production-method-snapshot.js';
import { lockDesignVersionHead } from './design-version-head.js';
import {
  DesignStateSchema,
  ProjectSettingsSchema,
  type DesignState,
  type PipelineStage,
  Point2DSchema,
} from '@lamna/types';
import { compareDesignStates, recordDrawingReferences } from '@lamna/parametric';
import { assertCatalogPlacementsAllowed } from './catalog-placement.js';
import { z } from 'zod';
import { ensureProjectForSettings } from './project.service.js';
import { prisma } from '../db.js';
import { BadRequest, Conflict, NotFound, PreconditionFailed } from '../errors.js';
import * as audit from './audit.service.js';
import { logOpsEvent } from './observability.service.js';
import { scheduleWebhookDeliveries } from './webhook-delivery.service.js';
import * as notifications from './notifications.service.js';
import { parsePlusProjectId } from '../lib/lp-project-id.js';
import { assertDesignContentWritable } from './workflow-lock.js';

const DEFAULT_STATE: DesignState = { designName: 'Untitled', rooms: [] };

const PIPELINE_STAGES = ['concept', 'design', 'review', 'production', 'completed'] as const;

function coercePipelineStage(raw: string | null | undefined): PipelineStage {
  if (raw && (PIPELINE_STAGES as readonly string[]).includes(raw)) return raw as PipelineStage;
  return 'concept';
}

function parseState(raw: string): DesignState {
  try {
    const parsed = JSON.parse(raw);
    return recordDrawingReferences(DesignStateSchema.parse(parsed));
  } catch {
    return DEFAULT_STATE;
  }
}

/** Reserve on the same locked head as saves so two active editors cannot issue the same fixture mark. */
export async function reservePlacementMark(orgId: string, actorId: string, designId: string, roomId: string, instanceId: string, kind: 'light' | 'appliance') {
  return prisma.$transaction(async tx => {
    const design = await lockDesignVersionHead(tx, orgId, designId);
    if (!design?.currentVersion) throw NotFound('Design not found');
    assertDesignContentWritable(design);
    const head = design.currentVersion;
    const state = recordDrawingReferences(DesignStateSchema.parse(JSON.parse(head.state)));
    const key = JSON.stringify([roomId, instanceId]);
    const field = kind === 'light' ? 'drawingLightNumbers' : 'drawingApplianceNumbers';
    const register = state[field] ?? {};
    if (register[key]) return { drawingNumber: register[key], register };
    let last = 0;
    for (const n of Object.values(register)) last = Math.max(n, last);
    const drawingNumber = last + 1;
    const reserved = { ...register, [key]: drawingNumber };
    state[field] = reserved;
    const version = await tx.designVersion.create({ data: { designId, authorId: actorId,
      revision: head.revision + 1, state: JSON.stringify(state), message: (kind === 'light' ? 'Reserve lighting mark L-' : 'Reserve furniture or appliance number ') + drawingNumber } });
    await tx.design.update({ where: { id: designId }, data: { currentVersionId: version.id } });
    return { drawingNumber, register: reserved };
  });
}

export async function listForOrg(
  orgId: string,
  opts: { projectId?: string; cursor?: string; limit?: number } = {}
) {
  const limit = opts.limit ?? 50;
  const items = await prisma.design.findMany({
    where: {
      orgId,
      ...(opts.projectId
        ? {
            OR: [{ projectId: opts.projectId }, { lamnaPlusProjectId: opts.projectId }],
          }
        : {}),
    },
    take: limit + 1,
    cursor: opts.cursor ? { id: opts.cursor } : undefined,
    skip: opts.cursor ? 1 : 0,
    orderBy: [{ updatedAt: 'desc' }, { id: 'desc' }],
    select: {
      id: true,
      projectId: true,
      orgId: true,
      name: true,
      pipelineStage: true,
      createdAt: true,
      updatedAt: true,
      currentVersion: { select: { revision: true } },
    },
  });
  const hasMore = items.length > limit;
  const trimmed = hasMore ? items.slice(0, limit) : items;
  return {
    items: trimmed.map((d) => ({
      id: d.id,
      projectId: d.projectId ?? undefined,
      orgId: d.orgId,
      name: d.name,
      currentRevision: d.currentVersion?.revision ?? 0,
      pipelineStage: coercePipelineStage(d.pipelineStage),
      createdAt: d.createdAt.toISOString(),
      updatedAt: d.updatedAt.toISOString(),
    })),
    nextCursor: hasMore ? trimmed[trimmed.length - 1]?.id : undefined,
  };
}

export async function getDetail(orgId: string, id: string) {
  const design = await prisma.design.findFirst({
    where: { id, orgId },
    include: {
      currentVersion: true,
      project: { select: { salesChannelId: true } },
    },
  });
  if (!design) throw NotFound('Design not found');
  const parsed = design.currentVersion ? parseState(design.currentVersion.state) : DEFAULT_STATE;
  // Legacy rows: `Design.name` was set at creation but `state.designName` stayed "Untitled".
  const state =
    parsed.designName === 'Untitled' && design.name && design.name !== 'Untitled'
      ? { ...parsed, designName: design.name }
      : parsed;
  return {
    id: design.id,
    projectId: design.projectId ?? undefined,
    orgId: design.orgId,
    name: design.name,
    currentRevision: design.currentVersion?.revision ?? 0,
    pipelineStage: coercePipelineStage(design.pipelineStage),
    state,
    salesChannelId: design.salesChannelId ?? undefined,
    projectSalesChannelId: design.project?.salesChannelId ?? undefined,
    createdAt: design.createdAt.toISOString(),
    updatedAt: design.updatedAt.toISOString(),
  };
}

/** BI-C3 — set or clear the design-level sales channel override. */
export async function patchDesignSalesChannel(
  orgId: string,
  actorId: string,
  designId: string,
  salesChannelId: string | null
) {
  const d = await prisma.design.findFirst({ where: { id: designId, orgId } });
  if (!d) throw NotFound('Design not found');
  if (salesChannelId) {
    const ch = await prisma.salesChannel.findFirst({ where: { id: salesChannelId, orgId } });
    if (!ch) throw BadRequest('Unknown sales channel');
  }
  await prisma.design.update({
    where: { id: designId },
    data: { salesChannelId },
  });
  await audit.record({
    orgId,
    actorId,
    action: 'design.sales_channel.update',
    subjectType: 'Design',
    subjectId: designId,
    meta: { salesChannelId },
  });
  return getDetail(orgId, designId);
}

export async function create(
  orgId: string,
  actorId: string,
  input: { name: string; projectId?: string; projectName?: string; state?: DesignState },
  token?: string,
) {
  // `Design.name` is the catalog title; `state.designName` is what the canvas
  // ribbon reads. Clients often send a default state with designName: "Untitled"
  // while passing the real title in `name` — keep them aligned on create.
  const project = input.projectId ? await ensureProjectForSettings(orgId, token, input.projectId) : undefined;
  const defaults = ProjectSettingsSchema.parse(project?.designSettings ?? { rules: [], bands: [] });
  const parsed = input.state ? DesignStateSchema.parse(input.state) : DEFAULT_STATE;
  const rooms = project ? parsed.rooms.map(room => ({
    ...room, projectMaterialRules: room.projectMaterialRules ?? defaults.rules,
  })) : parsed.rooms;
  const state = recordDrawingReferences(await captureProductionMethods({ ...parsed, rooms, designName: input.name }, orgId));
  await assertCatalogPlacementsAllowed(orgId, null, state, actorId);
  const lpProjectId = parsePlusProjectId(input.projectId);
  const design = await prisma.$transaction(async (tx) => {
    if (project && input.projectName && project.name !== input.projectName) {
      await tx.project.update({ where: { id: project.id }, data: { name: input.projectName } });
    }
    const created = await tx.design.create({
      data: {
        orgId,
        projectId: input.projectId,
        name: input.name,
        ...(lpProjectId != null ? { lamnaPlusProjectId: String(lpProjectId) } : {}),
      },
    });
    const version = await tx.designVersion.create({
      data: {
        designId: created.id,
        revision: 1,
        state: JSON.stringify(state),
        authorId: actorId,
        message: 'Initial version',
      },
    });
    const withCurrent = await tx.design.update({
      where: { id: created.id },
      data: { currentVersionId: version.id },
      include: { currentVersion: true },
    });
    await audit.record(
      {
        orgId,
        actorId,
        action: 'design.create',
        subjectType: 'Design',
        subjectId: created.id,
      },
      tx
    );
    return withCurrent;
  });
  return getDetail(orgId, design.id);
}

export async function update(
  orgId: string,
  actorId: string,
  id: string,
  input: {
    name?: string;
    state: DesignState;
    expectedRevision?: number;
    message?: string;
    versionLabel?: string;
  }
) {
  const validatedState = await captureProductionMethods(DesignStateSchema.parse(input.state), orgId);
  return await prisma.$transaction(async (tx) => {
    const existing = await lockDesignVersionHead(tx, orgId, id);
    if (!existing) throw NotFound('Design not found');

    assertDesignContentWritable(existing);
    // Advisory edit lock (lockedByUserId) stays non-blocking. REST 412 still guards stale revisions.

    const currentRev = existing.currentVersion?.revision ?? 0;
    if (input.expectedRevision !== undefined && input.expectedRevision !== currentRev) {
      throw PreconditionFailed(
        `Design has been modified by another session (expected rev ${input.expectedRevision}, current rev ${currentRev})`
      );
    }

    const newRev = currentRev + 1;
    const previous = existing.currentVersion && parseState(existing.currentVersion.state);
    const registered = recordDrawingReferences(validatedState, validatedState.sheets, previous ?? undefined);
    await assertCatalogPlacementsAllowed(orgId, previous, registered, actorId);
    const version = await tx.designVersion.create({
      data: {
        designId: id,
        revision: newRev,
        state: JSON.stringify(registered),
        authorId: actorId,
        versionLabel: input.versionLabel?.trim() || null,
        message: input.message ?? null,
      },
    });
    const updated = await tx.design.update({
      where: { id },
      data: {
        currentVersionId: version.id,
        ...(input.name ? { name: input.name } : {}),
      },
      include: { currentVersion: true },
    });
    await audit.record(
      {
        orgId,
        actorId,
        action: 'design.update',
        subjectType: 'Design',
        subjectId: id,
        meta: { revision: newRev },
      },
      tx
    );
    const state = parseState(updated.currentVersion!.state);
    return {
      id: updated.id,
      projectId: updated.projectId ?? undefined,
      orgId: updated.orgId,
      name: updated.name,
      currentRevision: newRev,
      pipelineStage: coercePipelineStage(updated.pipelineStage),
      state,
      createdAt: updated.createdAt.toISOString(),
      updatedAt: updated.updatedAt.toISOString(),
    };
  });
}

/** Partial `world` patch; `null` clears a key. Creates a new design revision. */
export const PatchWorldBodySchema = z.object({
  lat: z.number().min(-90).max(90).nullable().optional(),
  lon: z.number().min(-180).max(180).nullable().optional(),
  northRotationDeg: z.number().min(-180).max(180).nullable().optional(),
  plotPolygon: z.array(Point2DSchema).max(64).nullable().optional(),
  unit: z.enum(['mm', 'cm', 'm', 'ft-in']).nullable().optional(),
  message: z.string().max(200).optional(),
  expectedRevision: z.number().int().optional(),
});

export type PatchWorldBody = z.infer<typeof PatchWorldBodySchema>;

export async function patchWorld(
  orgId: string,
  actorId: string,
  id: string,
  body: PatchWorldBody
) {
  const { message, expectedRevision, ...rawPatch } = body;
  return await prisma.$transaction(async (tx) => {
    const existing = await lockDesignVersionHead(tx, orgId, id);
    if (!existing) throw NotFound('Design not found');

    assertDesignContentWritable(existing);

    const currentRev = existing.currentVersion?.revision ?? 0;
    if (expectedRevision !== undefined && expectedRevision !== currentRev) {
      throw PreconditionFailed(
        `Design has been modified by another session (expected rev ${expectedRevision}, current rev ${currentRev})`
      );
    }

    const state = existing.currentVersion ? parseState(existing.currentVersion.state) : DEFAULT_STATE;
    const prevWorld = { ...(state.world ?? {}) };
    const nextWorld: Record<string, unknown> = { ...prevWorld };

    for (const [key, val] of Object.entries(rawPatch) as [string, unknown][]) {
      if (val === undefined) continue;
      if (val === null) {
        delete nextWorld[key];
        continue;
      }
      nextWorld[key] = val;
    }

    const worldKeys = Object.keys(nextWorld).filter((k) => nextWorld[k] !== undefined);
    const nextState: DesignState = {
      ...state,
      world: worldKeys.length ? (nextWorld as DesignState['world']) : undefined,
    };
    const validatedState = DesignStateSchema.parse(nextState);

    const newRev = currentRev + 1;
    const version = await tx.designVersion.create({
      data: {
        designId: id,
        revision: newRev,
        state: JSON.stringify(validatedState),
        authorId: actorId,
        message: message ?? 'World / site update',
      },
    });
    const updated = await tx.design.update({
      where: { id },
      data: { currentVersionId: version.id },
      include: { currentVersion: true },
    });
    await audit.record(
      {
        orgId,
        actorId,
        action: 'design.world.patch',
        subjectType: 'Design',
        subjectId: id,
        meta: { revision: newRev },
      },
      tx
    );
    if (!updated.currentVersion) throw Conflict('Patch did not apply');
    return {
      id: updated.id,
      projectId: updated.projectId ?? undefined,
      orgId: updated.orgId,
      name: updated.name,
      currentRevision: newRev,
      pipelineStage: coercePipelineStage(updated.pipelineStage),
      state: parseState(updated.currentVersion.state),
      createdAt: updated.createdAt.toISOString(),
      updatedAt: updated.updatedAt.toISOString(),
    };
  });
}

export async function remove(orgId: string, actorId: string, id: string) {
  const design = await prisma.design.findFirst({ where: { id, orgId } });
  if (!design) throw NotFound('Design not found');
  await prisma.$transaction(async (tx) => {
    await tx.design.delete({ where: { id } });
    await audit.record(
      { orgId, actorId, action: 'design.delete', subjectType: 'Design', subjectId: id },
      tx
    );
  });
}

export async function listVersions(orgId: string, id: string) {
  const design = await prisma.design.findFirst({ where: { id, orgId }, select: { id: true } });
  if (!design) throw NotFound('Design not found');
  const versions = await prisma.designVersion.findMany({
    where: { designId: id },
    orderBy: { revision: 'desc' },
    select: { id: true, revision: true, authorId: true, createdAt: true, message: true, versionLabel: true },
  });
  return versions.map((v) => ({
    id: v.id,
    revision: v.revision,
    authorId: v.authorId,
    createdAt: v.createdAt.toISOString(),
    versionLabel: v.versionLabel ?? undefined,
    message: v.message ?? undefined,
  }));
}

/** Pinned `DesignVersion` snapshot (BI-Doc3 / BI-X4 — export at exact revision). */
export async function getVersionSnapshot(orgId: string, designId: string, versionId: string) {
  const v = await prisma.designVersion.findFirst({
    where: { id: versionId, design: { id: designId, orgId } },
    include: { design: { select: { name: true, id: true } } },
  });
  if (!v) throw NotFound('Version not found');
  return {
    state: parseState(v.state),
    name: v.design.name,
    designId: v.design.id,
    versionId: v.id,
    revision: v.revision,
  };
}

export async function diffVersions(orgId: string, designId: string, versionIdA: string, versionIdB: string) {
  const design = await prisma.design.findFirst({ where: { id: designId, orgId }, select: { id: true } });
  if (!design) throw NotFound('Design not found');
  const [va, vb] = await Promise.all([
    prisma.designVersion.findFirst({ where: { id: versionIdA, designId } }),
    prisma.designVersion.findFirst({ where: { id: versionIdB, designId } }),
  ]);
  if (!va || !vb) throw NotFound('Version not found');
  const stateA = DesignStateSchema.parse(parseState(va.state));
  const stateB = DesignStateSchema.parse(parseState(vb.state));
  return compareDesignStates(stateA, stateB);
}

export async function restoreVersion(
  orgId: string,
  actorId: string,
  id: string,
  versionId: string
) {
  return await prisma.$transaction(async (tx) => {
    const design = await lockDesignVersionHead(tx, orgId, id);
    if (!design) throw NotFound('Design not found');
    assertDesignContentWritable(design);
    const target = await tx.designVersion.findFirst({
      where: { id: versionId, designId: id },
    });
    if (!target) throw NotFound('Version not found');
    const restored = parseState(target.state);
    const previous = design.currentVersion && parseState(design.currentVersion.state);
    const newRev = (design.currentVersion?.revision ?? 0) + 1;
    const newVersion = await tx.designVersion.create({
      data: {
        designId: id,
        revision: newRev,
        state: JSON.stringify(recordDrawingReferences(restored, restored.sheets, previous ?? undefined)),
        authorId: actorId,
        message: `Restored from revision ${target.revision}`,
      },
    });
    const updated = await tx.design.update({
      where: { id },
      data: { currentVersionId: newVersion.id },
      include: { currentVersion: true },
    });
    await audit.record(
      {
        orgId,
        actorId,
        action: 'design.restore',
        subjectType: 'Design',
        subjectId: id,
        meta: { fromRevision: target.revision, newRevision: newRev },
      },
      tx
    );
    if (!updated.currentVersion) throw Conflict('Restore did not apply');
    return {
      id: updated.id,
      projectId: updated.projectId ?? undefined,
      orgId: updated.orgId,
      name: updated.name,
      currentRevision: newRev,
      pipelineStage: coercePipelineStage(updated.pipelineStage),
      state: parseState(updated.currentVersion.state),
      createdAt: updated.createdAt.toISOString(),
      updatedAt: updated.updatedAt.toISOString(),
    };
  });
}

export async function patchPipelineStage(
  orgId: string,
  actorId: string,
  id: string,
  pipelineStage: PipelineStage
) {
  const existing = await prisma.design.findFirst({ where: { id, orgId } });
  if (!existing) throw NotFound('Design not found');
  const prev = coercePipelineStage(existing.pipelineStage);
  if (prev === pipelineStage) return getDetail(orgId, id);

  await prisma.design.update({
    where: { id },
    data: { pipelineStage },
  });

  await audit.record({
    orgId,
    actorId,
    action: 'design.pipeline_stage',
    subjectType: 'Design',
    subjectId: id,
    meta: { from: prev, to: pipelineStage },
  });
  logOpsEvent('design', 'pipeline_stage', { designId: id, from: prev, to: pipelineStage });
  void scheduleWebhookDeliveries(orgId, 'design.stage.changed', {
    designId: id,
    pipelineStage,
    previousStage: prev,
  });
  try {
    await notifications.notifyOrg({
      orgId,
      kind: 'design.pipeline',
      title: `Design moved to ${pipelineStage}`,
      body: existing.name,
      href: `/design/${id}`,
      meta: { designId: id, pipelineStage, previousStage: prev },
    });
  } catch {
    // Non-fatal — pipeline update already persisted.
  }

  return getDetail(orgId, id);
}

export async function listWipForUser(orgId: string, actorId: string, days: number) {
  return listWip(orgId, days, { actorId });
}

/** Org-wide designer WIP for admin Project Hub (P6). */
export async function listWipForOrg(orgId: string, days: number) {
  return listWip(orgId, days, {});
}

async function listWip(orgId: string, days: number, opts: { actorId?: string }) {
  const safeDays = Math.min(Math.max(days, 1), 30);
  const since = new Date();
  since.setHours(0, 0, 0, 0);
  since.setDate(since.getDate() - (safeDays - 1));

  const grouped = await prisma.auditLog.groupBy({
    by: ['subjectId'],
    where: {
      orgId,
      ...(opts.actorId ? { actorId: opts.actorId } : {}),
      subjectType: 'Design',
      action: { in: ['design.update', 'design.world.patch'] },
      createdAt: { gte: since },
    },
    _count: { _all: true },
    _max: { createdAt: true },
  });

  if (grouped.length === 0) return { items: [] };

  const ids = grouped.map((g) => g.subjectId);
  const designRows = await prisma.design.findMany({
    where: { id: { in: ids }, orgId },
    select: { id: true, name: true, pipelineStage: true },
  });

  const logs = await prisma.auditLog.findMany({
    where: {
      orgId,
      ...(opts.actorId ? { actorId: opts.actorId } : {}),
      subjectType: 'Design',
      subjectId: { in: ids },
      action: { in: ['design.update', 'design.world.patch'] },
      createdAt: { gte: since },
    },
    select: { subjectId: true, createdAt: true, actorId: true },
  });

  const heatmaps = new Map<string, number[]>();
  for (const id of ids) heatmaps.set(id, new Array(safeDays).fill(0));

  const lastActor = new Map<string, { actorId: string; at: number }>();
  const windowStart = since.getTime();
  for (const log of logs) {
    const arr = heatmaps.get(log.subjectId);
    if (arr) {
      const idx = Math.floor((log.createdAt.getTime() - windowStart) / 86_400_000);
      if (idx >= 0 && idx < safeDays) arr[idx] = (arr[idx] ?? 0) + 1;
    }
    const t = log.createdAt.getTime();
    const prev = lastActor.get(log.subjectId);
    if (!prev || t >= prev.at) lastActor.set(log.subjectId, { actorId: log.actorId, at: t });
  }

  const actorIds = [...new Set([...lastActor.values()].map((a) => a.actorId))];
  const users =
    actorIds.length > 0
      ? await prisma.user.findMany({
          where: { id: { in: actorIds }, orgId },
          select: { id: true, fullName: true, email: true },
        })
      : [];
  const actorLabel = (id: string) => {
    const u = users.find((x) => x.id === id);
    return u?.fullName?.trim() || u?.email || id;
  };

  const items = grouped
    .map((g) => {
      const row = designRows.find((d) => d.id === g.subjectId);
      const last = lastActor.get(g.subjectId);
      return {
        designId: g.subjectId,
        name: row?.name ?? g.subjectId,
        pipelineStage: coercePipelineStage(row?.pipelineStage),
        editCount: g._count._all,
        lastEditedAt: (g._max.createdAt ?? new Date(0)).toISOString(),
        activityHeatmap: heatmaps.get(g.subjectId) ?? new Array(safeDays).fill(0),
        ...(last
          ? { actorId: last.actorId, actorName: actorLabel(last.actorId) }
          : opts.actorId
            ? { actorId: opts.actorId }
            : {}),
      };
    })
    .sort((a, b) => b.lastEditedAt.localeCompare(a.lastEditedAt));

  return { items };
}
