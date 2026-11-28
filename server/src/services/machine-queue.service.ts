import { verifyShopRelease } from './lamnaplus-cutlist.service.js';
import { prisma } from '../db.js';
import { BadRequest, NotFound, Conflict } from '../errors.js';
import { recordMesUsage } from './mes-usage.service.js';

export const STATION_KINDS = ['beam-saw', 'panel-saw', 'cnc', 'edgeband', 'drilling', 'qc', 'packing'] as const;
export type StationKind = (typeof STATION_KINDS)[number];

export interface MachineQueuePayload {
  layoutRunId?: number;
  artifactUrls?: string[];
  factoryJobId?: string;
  designName?: string;
  designId?: string;
  algorithm?: string;
}

export function parseQueuePayload(raw: string): MachineQueuePayload {
  try {
    return JSON.parse(raw) as MachineQueuePayload;
  } catch {
    return {};
  }
}

export async function enqueueMachineQueueItems(input: {
  orgId: string;
  workOrderId: string;
  factoryJobId: string;
  designName?: string;
  designId?: string;
  layoutRun?: { layoutRunId: number; algorithm: string; machine: string };
  hasEdgeband?: boolean;
}): Promise<number> {
  const existing = await prisma.machineQueue.count({
    where: { orgId: input.orgId, workOrderId: input.workOrderId, status: { in: ['queued', 'claimed', 'in_progress'] } },
  });
  if (existing > 0) return 0;

  const basePayload: MachineQueuePayload = {
    factoryJobId: input.factoryJobId,
    designName: input.designName,
    designId: input.designId,
  };
  const rows: Array<{ stationKind: StationKind; priority: number; payload: MachineQueuePayload }> = [];

  if (input.layoutRun) {
    const kind: StationKind =
      input.layoutRun.machine === 'panel-saw' ? 'panel-saw' : 'beam-saw';
    rows.push({
      stationKind: kind,
      priority: 10,
      payload: {
        ...basePayload,
        layoutRunId: input.layoutRun.layoutRunId,
        algorithm: input.layoutRun.algorithm,
      },
    });
    rows.push({
      stationKind: 'cnc',
      priority: 20,
      payload: { ...basePayload, layoutRunId: input.layoutRun.layoutRunId },
    });
  }

  if (input.hasEdgeband) {
    rows.push({
      stationKind: 'edgeband',
      priority: 30,
      payload: basePayload,
    });
  }

  rows.push(
    { stationKind: 'drilling', priority: 40, payload: basePayload },
    { stationKind: 'qc', priority: 50, payload: basePayload },
    { stationKind: 'packing', priority: 60, payload: basePayload }
  );

  if (rows.length === 0) return 0;

  await prisma.machineQueue.createMany({
    data: rows.map((r) => ({
      orgId: input.orgId,
      workOrderId: input.workOrderId,
      stationKind: r.stationKind,
      priority: r.priority,
      status: 'queued',
      payloadJson: JSON.stringify(r.payload),
    })),
  });
  return rows.length;
}

export async function listStationQueue(
  orgId: string,
  stationKind: StationKind,
  limit = 20
) {
  if (!STATION_KINDS.includes(stationKind)) throw BadRequest('Unknown station kind');
  const items = await prisma.machineQueue.findMany({
    where: { orgId, stationKind, status: 'queued' },
    orderBy: [{ priority: 'asc' }, { createdAt: 'asc' }],
    take: Math.min(Math.max(1, limit), 50),
    include: {
      workOrder: {
        select: {
          id: true,
          factoryJobId: true,
          state: true,
          pinnedDesignRevision: true,
          design: { select: { id: true, name: true } },
        },
      },
    },
  });
  return items.map((q) => ({
    id: q.id,
    version: q.version,
    priority: q.priority,
    stationKind: q.stationKind,
    status: q.status,
    payload: parseQueuePayload(q.payloadJson),
    workOrder: q.workOrder,
    createdAt: q.createdAt.toISOString(),
  }));
}

export async function claimQueueItem(
  orgId: string,
  userId: string,
  stationKind: StationKind,
  queueId: string,
  ifMatch?: number,
  token?: string
) {
  const row = await prisma.machineQueue.findFirst({
    where: { id: queueId, orgId, stationKind },include:{workOrder:{select:{artifacts:true,releaseKey:true}}},
  });
  if (!row) throw NotFound('Queue item not found');
  if(row.workOrder?.releaseKey) await verifyShopRelease(token,row.workOrder);
  if (row.status !== 'queued') throw Conflict('Queue item is not available to claim');
  if (ifMatch != null && ifMatch !== row.version) {
    throw Conflict('Queue item version mismatch — refresh and retry');
  }

  const updated = await prisma.machineQueue.updateMany({
    where: { id: queueId, orgId, status: 'queued', version: row.version },
    data: {
      status: 'claimed',
      claimedByUserId: userId,
      claimedAt: new Date(),
      version: { increment: 1 },
    },
  });
  if (updated.count === 0) throw Conflict('Queue item was claimed by another station');

  const fresh = await prisma.machineQueue.findUniqueOrThrow({ where: { id: queueId } });
  await recordMesUsage({
    orgId,
    kind: 'queue.claimed',
    subjectId: queueId,
    meta: { workOrderId: row.workOrderId, stationKind, userId },
  });
  return fresh;
}

export async function completeQueueItem(
  orgId: string,
  userId: string,
  stationKind: StationKind,
  queueId: string,
  ifMatch?: number,
  token?: string
) {
  const row = await prisma.machineQueue.findFirst({
    where: { id: queueId, orgId, stationKind },include:{workOrder:{select:{artifacts:true,releaseKey:true}}},
  });
  if (!row) throw NotFound('Queue item not found');
  if(row.workOrder?.releaseKey) await verifyShopRelease(token,row.workOrder);
  if (row.status !== 'claimed' && row.status !== 'in_progress') {
    throw BadRequest('Queue item is not in a completable state');
  }
  if (ifMatch != null && ifMatch !== row.version) {
    throw Conflict('Queue item version mismatch — refresh and retry');
  }

  const updated = await prisma.machineQueue.updateMany({
    where: { id: queueId, orgId, version: row.version, status: { in: ['claimed', 'in_progress'] } },
    data: { status: 'done', version: { increment: 1 } },
  });
  if (updated.count === 0) throw Conflict('Queue item state changed — refresh and retry');

  await recordMesUsage({
    orgId,
    kind: 'queue.completed',
    subjectId: queueId,
    meta: { workOrderId: row.workOrderId, stationKind, userId },
  });
  return prisma.machineQueue.findUniqueOrThrow({ where: { id: queueId } });
}

/** True when any cutlist row has a banded edge. */
export function cutlistHasEdgeband(rows: Array<{ f?: string; b?: string; l?: string; r?: string }>): boolean {
  const isBand = (c?: string) => {
    const t = (c ?? '').trim().toLowerCase();
    return t.length > 0 && t !== 'none' && t !== '0' && t !== '-';
  };
  return rows.some((r) => isBand(r.f) || isBand(r.b) || isBand(r.l) || isBand(r.r));
}
