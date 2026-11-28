/**
 * LamnaPlus outbox: durable queue for sync writes that fail (network, 5xx,
 * transient permission issues). The canvas keeps moving; the SyncStatusPill
 * surfaces queue depth and retry status.
 *
 * Design choices:
 *  - SQLite-backed (`LamnaPlusOutbox` table) for durability across restarts.
 *  - Poll claims a row with `updateMany` where status is still `pending`, so two
 *    replicas cannot both execute it.
 *  - Exponential backoff: 2^attempts * BASE_DELAY_MS, capped at 5 min.
 *  - Permanent failure after MAX_ATTEMPTS — operator must intervene via the
 *    LamnaPlusPanel "Retry failed" button (which resets `attempts` to 0).
 *
 * Important: the *first* attempt happens inline (before enqueuing) so the
 * happy path keeps round-trip latency low. Only failures hit the queue.
 */

import { createCipheriv, createDecipheriv, createHash, randomBytes } from 'node:crypto';
import { prisma } from '../db.js';
import { env } from '../config/env.js';
import { logger } from '../logger.js';
import {
  LamnaPlusError,
  createSpace,
  renameSpace,
  deleteSpace,
  createSpaceItem,
  updateSpaceItem,
  deleteSpaceItem,
  replaceCutlistPreservingOverrides,
  parseLpCutlistIds,
  createMaterial,
  listSpaceItemsForSpace,
  spaceItemsForModule,
  type LpPanelInput,
} from './lamnaplus-cutlist.service.js';

const BASE_DELAY_MS = 2_000;
const MAX_DELAY_MS = 5 * 60_000;
const MAX_ATTEMPTS = 8;
const POLL_INTERVAL_MS = 3_000;

export type OutboxKind =
  | 'space.create'
  | 'space.rename'
  | 'space.delete'
  | 'spaceItem.create'
  | 'spaceItem.rename'
  | 'spaceItem.delete'
  | 'cutlist.replace'
  | 'material.create';

export interface OutboxEnqueueInput {
  orgId: string;
  designId?: string;
  kind: OutboxKind;
  payload: Record<string, unknown>;
  /** Token used when retrying. Persisted only as `_tokenEnc` (AES-256-GCM). */
  token: string;
}

function tokenKey(): Buffer {
  return createHash('sha256').update(env.JWT_SECRET).digest();
}

/** AES-256-GCM seal so a table dump does not contain the bearer token. */
export function sealOutboxToken(token: string): string {
  const iv = randomBytes(12);
  const cipher = createCipheriv('aes-256-gcm', tokenKey(), iv);
  const enc = Buffer.concat([cipher.update(token, 'utf8'), cipher.final()]);
  const tag = cipher.getAuthTag();
  return Buffer.concat([iv, tag, enc]).toString('base64');
}

export function openOutboxToken(sealed: string): string {
  const buf = Buffer.from(sealed, 'base64');
  const iv = buf.subarray(0, 12);
  const tag = buf.subarray(12, 28);
  const enc = buf.subarray(28);
  const decipher = createDecipheriv('aes-256-gcm', tokenKey(), iv);
  decipher.setAuthTag(tag);
  return Buffer.concat([decipher.update(enc), decipher.final()]).toString('utf8');
}

function payloadWithToken(payload: Record<string, unknown>, token: string): Record<string, unknown> {
  return { ...payload, _tokenEnc: sealOutboxToken(token) };
}

export async function enqueue(input: OutboxEnqueueInput): Promise<{ id: string }> {
  const payload = payloadWithToken(input.payload, input.token);
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  const row = await (prisma as any).lamnaPlusOutbox.create({
    data: {
      orgId: input.orgId,
      designId: input.designId,
      kind: input.kind,
      payload: JSON.stringify(payload),
      status: 'pending',
      nextAttemptAt: new Date(),
    },
    select: { id: true },
  });
  return { id: row.id };
}

interface OutboxRow {
  id: string;
  orgId: string;
  designId: string | null;
  kind: OutboxKind;
  payload: string;
  attempts: number;
  status: string;
}

async function executeOne(row: OutboxRow): Promise<{ resultIds?: string }> {
  const payload = JSON.parse(row.payload) as Record<string, unknown> & { _token?: string; _tokenEnc?: string };
  const token = payload._tokenEnc ? openOutboxToken(String(payload._tokenEnc)) : String(payload._token ?? '');
  if (!token) throw new Error('Outbox row missing token');

  switch (row.kind) {
    case 'space.create': {
      const designId = String(payload.designId);
      const roomId = String(payload.roomId);
      const floorId = String(payload.floorId ?? 'ground');
      const projectId = String(payload.lpProjectId);
      return prisma.$transaction(async tx => {
        const key = JSON.stringify([row.orgId, designId, roomId, floorId]);
        await tx.$executeRaw`SELECT pg_advisory_xact_lock(112209, hashtext(${key}))`;
        const where = { designId_roomId_floorId: { designId, roomId, floorId } };
        const link = await tx.lamnaPlusSpaceLink.findUnique({ where });
        if (link?.orgId === row.orgId && link.lamnaPlusProjectId === projectId) {
          return { resultIds: JSON.stringify({ lpSpaceId: Number(link.lpSpaceId), reused: true }) };
        }
        const room = await createSpace(token, {
          project_id: Number(projectId), name: String(payload.name),
          space_master_id: payload.spaceMasterId ? Number(payload.spaceMasterId) : null,
        });
        const data = { lpSpaceId: String(room.id), nameKey: String(payload.name), lamnaPlusProjectId: projectId };
        await tx.lamnaPlusSpaceLink.upsert({
          where, update: data, create: { orgId: row.orgId, designId, roomId, floorId, ...data },
        });
        return { resultIds: JSON.stringify({ lpSpaceId: room.id }) };
      }, { maxWait: 15_000, timeout: 60_000 });
    }
    case 'space.rename': {
      await renameSpace(token, Number(payload.lpSpaceId), String(payload.name));
      return {};
    }
    case 'space.delete': {
      await deleteSpace(token, Number(payload.lpSpaceId));
      return {};
    }
    case 'spaceItem.create': {
      const designId = String(payload.designId);
      const moduleId = String(payload.moduleId);
      const roomId = String(payload.roomId);
      const name = String(payload.name);
      const description = payload.description ? String(payload.description) : undefined;
      const spaceId = Number(payload.lpSpaceId);
      return prisma.$transaction(async tx => {
        const key = JSON.stringify([row.orgId, designId, moduleId]);
        await tx.$executeRaw`SELECT pg_advisory_xact_lock(112210, hashtext(${key}))`;
        const where = { designId_moduleId: { designId, moduleId } };
        const link = await tx.lamnaPlusModuleLink.findUnique({ where });
        const items = (await listSpaceItemsForSpace(token, spaceId)).filter(item => item.space_id === spaceId);
        const linked = link?.lpSpaceId === String(spaceId) ? items.find(item => String(item.id) === link.lpSpaceItemId) : undefined;
        const matches = spaceItemsForModule(items, moduleId);
        if (!linked && matches.length > 1) throw new Error('Multiple Plus cabinets carry the same module ID in this room.');
        const existing = linked ?? matches[0];
        // Old rooms can contain issued cutlists. Keep their item and records intact when relinking.
        const target = existing ?? await createSpaceItem(token, { space_id: spaceId, name, description });
        if (existing && (existing.name !== name || existing.description !== description)) {
          await updateSpaceItem(token, existing.id, { name, description });
        }
        const data = { roomId, lpSpaceItemId: String(target.id), lpSpaceId: String(spaceId), nameKey: name };
        await tx.lamnaPlusModuleLink.upsert({ where, update: data, create: { orgId: row.orgId, designId, moduleId, ...data } });
        return { resultIds: JSON.stringify({ lpSpaceItemId: target.id, reused: Boolean(existing) }) };
      }, { maxWait: 15_000, timeout: 60_000 });
    }
    case 'spaceItem.rename': {
      await updateSpaceItem(token, Number(payload.lpSpaceItemId), {
        name: String(payload.name),
      });
      return {};
    }
    case 'spaceItem.delete': {
      await deleteSpaceItem(token, Number(payload.lpSpaceItemId));
      return {};
    }
    case 'cutlist.replace': {
      const lpProjectId = Number(payload.lpProjectId);
      const lpSpaceId = Number(payload.lpSpaceId);
      const lpSpaceItemId = Number(payload.lpSpaceItemId);
      const panels = (payload.panels ?? []) as LpPanelInput[];
      const contentHash = String(payload.contentHash ?? '');

      // eslint-disable-next-line @typescript-eslint/no-explicit-any
      const priorLink = await (prisma as any).lamnaPlusCutlistLink.findUnique({
        where: {
          designId_moduleId: {
            designId: String(payload.designId),
            moduleId: String(payload.moduleId),
          },
        },
        select: { lpCutlistIds: true },
      });
      const priorIds = parseLpCutlistIds(priorLink?.lpCutlistIds);
      const preserveRevisions = Array.isArray(payload.preserveRevisions)
        ? payload.preserveRevisions.filter((n): n is number => typeof n === 'number')
        : undefined;
      const createdIds = await replaceCutlistPreservingOverrides(token, {
        projectId: lpProjectId,
        spaceId: lpSpaceId,
        moduleId: lpSpaceItemId,
        panels,
        priorIds,
        preserveRevisions,
      });
      // eslint-disable-next-line @typescript-eslint/no-explicit-any
      await (prisma as any).lamnaPlusCutlistLink.upsert({
        where: {
          designId_moduleId: {
            designId: String(payload.designId),
            moduleId: String(payload.moduleId),
          },
        },
        update: {
          lpSpaceItemId: String(lpSpaceItemId),
          contentHash,
          lpCutlistIds: JSON.stringify(createdIds),
          syncedAt: new Date(),
        },
        create: {
          orgId: row.orgId,
          designId: String(payload.designId),
          moduleId: String(payload.moduleId),
          lpSpaceItemId: String(lpSpaceItemId),
          contentHash,
          lpCutlistIds: JSON.stringify(createdIds),
        },
      });
      // Stamp the design with last-sync time.
      // eslint-disable-next-line @typescript-eslint/no-explicit-any
      await (prisma as any).design.update({
        where: { id: String(payload.designId) },
        data: { lamnaPlusLastSyncAt: new Date() },
      });
      return { resultIds: JSON.stringify(createdIds) };
    }
    case 'material.create': {
      const { parseDesignMaterialName, formatDesignMaterialName, toPlusWoodType } = await import(
        './lp-material-sync.service.js'
      );
      const thicknessFallback = payload.thickness ? Number(payload.thickness) : 18;
      const parsed =
        payload.laminateName && payload.woodType
          ? {
              laminateName: String(payload.laminateName),
              innerLaminateName: payload.innerLaminateName
                ? String(payload.innerLaminateName)
                : undefined,
              woodType: String(payload.woodType),
              thicknessMm: thicknessFallback,
            }
          : parseDesignMaterialName(String(payload.name ?? ''), thicknessFallback);
      const catalogName = formatDesignMaterialName(parsed);
      const r = await createMaterial(token, {
        project_id: Number(payload.lpProjectId),
        laminate_name: parsed.laminateName,
        wood_type: toPlusWoodType(parsed.woodType),
        coreThicknessMm: parsed.thicknessMm,
        boardSize: typeof payload.boardSize === 'string' ? payload.boardSize : undefined,
        hasGrain: typeof payload.hasGrain === 'boolean' ? (payload.hasGrain ? 'yes' : 'no') : undefined,
        edge_banding_master_id: payload.edgeBandingMasterId
          ? Number(payload.edgeBandingMasterId)
          : undefined,
        inner_laminate_name: parsed.innerLaminateName,
      });
      return { resultIds: JSON.stringify({ lpMaterialId: r.id, catalogName }) };
    }
    default:
      throw new Error(`Unknown outbox kind: ${row.kind}`);
  }
}

function backoffMs(attempts: number): number {
  return Math.min(MAX_DELAY_MS, BASE_DELAY_MS * 2 ** attempts);
}

async function runOnce(): Promise<void> {
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  const due: OutboxRow[] = await (prisma as any).lamnaPlusOutbox.findMany({
    where: {
      status: 'pending',
      nextAttemptAt: { lte: new Date() },
    },
    orderBy: { nextAttemptAt: 'asc' },
    take: 10,
  });

  for (const row of due) {
    // Conditional claim: only one replica wins when several poll the same row.
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    const claimed = await (prisma as any).lamnaPlusOutbox.updateMany({
      where: { id: row.id, status: 'pending' },
      data: { status: 'inflight' },
    });
    if (claimed.count !== 1) continue;
    try {
      const out = await executeOne(row);
      // eslint-disable-next-line @typescript-eslint/no-explicit-any
      await (prisma as any).lamnaPlusOutbox.update({
        where: { id: row.id },
        data: { status: 'done', resultIds: out.resultIds, lastError: null },
      });
    } catch (err) {
      const attempts = row.attempts + 1;
      const message = err instanceof LamnaPlusError ? `${err.status}: ${err.message}` : String(err);
      const permanent = err instanceof LamnaPlusError && err.status >= 400 && err.status < 500 && err.status !== 408 && err.status !== 429;
      const giveUp = permanent || attempts >= MAX_ATTEMPTS;
      // eslint-disable-next-line @typescript-eslint/no-explicit-any
      await (prisma as any).lamnaPlusOutbox.update({
        where: { id: row.id },
        data: {
          status: giveUp ? 'failed' : 'pending',
          attempts,
          lastError: message,
          nextAttemptAt: giveUp ? new Date() : new Date(Date.now() + backoffMs(attempts)),
        },
      });
      logger.warn({ err, kind: row.kind, attempts, giveUp }, 'lp outbox attempt failed');
    }
  }
}

let timer: NodeJS.Timeout | undefined;

export function startOutboxWorker(): void {
  if (timer) return;
  timer = setInterval(() => {
    runOnce().catch((err) => logger.error({ err }, 'lp outbox worker tick failed'));
  }, POLL_INTERVAL_MS);
  // Don't keep the process alive solely for the worker.
  if (typeof timer.unref === 'function') timer.unref();
  logger.info('lp outbox worker started');
}

export function stopOutboxWorker(): void {
  if (timer) {
    clearInterval(timer);
    timer = undefined;
  }
}

/**
 * Try inline first, fall through to outbox on failure. Returns whether the
 * call succeeded synchronously.
 */
export async function dispatchOrEnqueue(input: OutboxEnqueueInput): Promise<{
  succeeded: boolean;
  outboxId?: string;
  resultIds?: string;
  error?: string;
}> {
  const fakeRow: OutboxRow = {
    id: 'inline',
    orgId: input.orgId,
    designId: input.designId ?? null,
    kind: input.kind,
    payload: JSON.stringify(payloadWithToken(input.payload, input.token)),
    attempts: 0,
    status: 'inflight',
  };
  try {
    const out = await executeOne(fakeRow);
    return { succeeded: true, resultIds: out.resultIds };
  } catch (err) {
    const message = err instanceof LamnaPlusError ? `${err.status}: ${err.message}` : String(err);
    // Permanent client errors (4xx except 408/429) shouldn't be queued.
    if (err instanceof LamnaPlusError && err.status >= 400 && err.status < 500 && err.status !== 408 && err.status !== 429) {
      return { succeeded: false, error: message };
    }
    const enqueued = await enqueue(input);
    return { succeeded: false, outboxId: enqueued.id, error: message };
  }
}

export interface OutboxStatus {
  pending: number;
  failed: number;
  inflight: number;
  done24h: number;
  lastError?: { kind: string; message: string; at: string } | null;
}

export async function getStatus(orgId: string): Promise<OutboxStatus> {
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  const grouped: { status: string; _count: { _all: number } }[] = await (prisma as any).lamnaPlusOutbox.groupBy({
    by: ['status'],
    where: { orgId },
    _count: { _all: true },
  });
  const byStatus = Object.fromEntries(grouped.map((g) => [g.status, g._count._all])) as Record<string, number>;
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  const since = new Date(Date.now() - 24 * 3600_000);
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  const done24h = await (prisma as any).lamnaPlusOutbox.count({
    where: { orgId, status: 'done', updatedAt: { gte: since } },
  });
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  const lastFailed = await (prisma as any).lamnaPlusOutbox.findFirst({
    where: { orgId, lastError: { not: null } },
    orderBy: { updatedAt: 'desc' },
    select: { kind: true, lastError: true, updatedAt: true },
  });
  return {
    pending: byStatus.pending ?? 0,
    failed: byStatus.failed ?? 0,
    inflight: byStatus.inflight ?? 0,
    done24h,
    lastError: lastFailed
      ? {
          kind: String(lastFailed.kind),
          message: String(lastFailed.lastError),
          at: new Date(lastFailed.updatedAt).toISOString(),
        }
      : null,
  };
}

export async function retryFailed(orgId: string): Promise<{ retried: number }> {
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  const r = await (prisma as any).lamnaPlusOutbox.updateMany({
    where: { orgId, status: 'failed' },
    data: { status: 'pending', attempts: 0, nextAttemptAt: new Date(), lastError: null },
  });
  return { retried: r.count };
}
