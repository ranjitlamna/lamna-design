import type { DesignState } from '@lamna/types';
import { listDesignLabels } from './lamnaplus-cutlist.service.js';
import { buildProductionPackageFromState } from './production-cutlist.service.js';
import { packingKey, drawingUnitLabel, drawingUnitNumbers, factoryCopies, issuedStockName, labelRoomLocations, parseLabelQrInput, readFactoryHandoffMeta, resolveWorkscopeRooms } from '@lamna/parametric';
import { prisma } from '../db.js';

export interface StationLabelResolveResult {
  workOrderId?: string;
  panelUuid?: string;
  designId?: string;
  clientRevision?: number;
  legacy: boolean;
  reason?: string;
  panel?: { copyId: string; batchKey: string; name: string; copy: number; cabinet?: string; unit?: string; location?: string; dimensions: string; board?: string };
  candidates?: { id: string; scope: string }[];
}

/**
 * Map a scanned panel QR to a Design work order for `/station/:id`.
 * Plus v1 payloads carry `did` + `cr`; production WOs are pinned to that revision.
 */
export async function resolveStationFromLabelQr(
  orgId: string,
  qrRaw: string,
  token?: string
): Promise<StationLabelResolveResult> {
  const parsed = parseLabelQrInput(qrRaw);
  const payload = parsed.payload;

  if (payload?.did && payload.cr != null) {
    const result = { panelUuid: parsed.panelUuid ?? undefined, designId: payload.did, clientRevision: payload.cr, legacy: parsed.legacy };
    const orders = await prisma.workOrder.findMany({
      where: { orgId, designId: payload.did, pinnedDesignRevision: payload.cr },
      select: { id: true, artifacts: true },
    });
    if (!orders.length) return { ...result, reason: 'No work order for this design revision — release to factory first.' };
    if (!token) return { ...result, reason: 'Sign in to verify the label with LamnaPlus.' };
    const labels = await listDesignLabels(token, payload.did, payload.cr);
    const matches = labels.filter(label => label.panelUuid === parsed.panelUuid);
    if (matches.length !== 1) return { ...result, reason: 'LamnaPlus could not verify a unique label for this panel and revision.' };
    const label = matches[0]!;
    const verified = parseLabelQrInput(label.qrPayload).payload;
    if (!verified || verified.did !== payload.did || verified.cr !== payload.cr || verified.u !== payload.u ||
        verified.i !== payload.i || verified.n !== payload.n || verified.d !== payload.d || verified.bid !== payload.bid ||
        verified.m !== payload.m || verified.vid !== payload.vid) {
      return { ...result, reason: 'The scanned panel details differ from the registered label. Check the physical label.' };
    }
    const snapshot = await prisma.designVersion.findUnique({
      where: { designId_revision: { designId: payload.did, revision: payload.cr } }, select: { id: true, state: true },
    });
    if (!snapshot || (verified.vid && verified.vid !== snapshot.id)) {
      return { ...result, reason: 'The pinned design revision is unavailable or differs from the registered label.' };
    }
    const state = JSON.parse(snapshot.state) as DesignState;
    const candidates: NonNullable<StationLabelResolveResult['candidates']> = [];
    const byScope = new Map<string | undefined, StationLabelResolveResult['panel']>();
    for (const order of orders) {
      const scopeId = readFactoryHandoffMeta(order.artifacts)?.scopeId ?? state.activeWorkscopeId;
      const scope = state.workscopes?.find(item => item.id === scopeId);
      if (scopeId && !scope) continue;
      if (!byScope.has(scopeId)) {
        const scoped = { ...state, activeWorkscopeId: scopeId };
        const rows = buildProductionPackageFromState(scoped, undefined, true).rows;
        let detail: StationLabelResolveResult['panel'];
        for (const { row, copyId, copyIndex } of factoryCopies(rows)) {
          if (copyId !== label.panelIdentifier || copyIndex !== verified.i || row.panel !== verified.n ||
              verified.d !== [row.length, row.width, row.thick].join('x') || issuedStockName(row) !== verified.m) continue;
          const room = resolveWorkscopeRooms(scoped).find(room => room.id === row.roomId);
          const number = room && row.moduleId ? drawingUnitNumbers(room).get(row.moduleId) : undefined;
          detail = { copyId, batchKey: packingKey(row), name: row.panel, copy: copyIndex, cabinet: row.moduleId,
            unit: number == null ? undefined : drawingUnitLabel(number),
            location: row.roomId ? labelRoomLocations(scoped)[row.roomId] : undefined,
            dimensions: verified.d, board: verified.bid };
          break;
        }
        byScope.set(scopeId, detail);
      }
      if (byScope.get(scopeId)) candidates.push({ id: order.id, scope: scope?.name ?? 'Whole design' });
    }
    if (!candidates.length) return { ...result, reason: 'This registered panel does not match the parts in a pinned work order.' };
    const panel = [...byScope.values()].find(Boolean);
    if (candidates.length === 1) return { ...result, workOrderId: candidates[0]!.id, panel };
    return { ...result, panel, candidates, reason: 'This panel belongs to more than one work order. Select the order on the job card.' };
  }

  const trimmed = qrRaw.trim();
  if (trimmed.startsWith('{')) {
    try {
      const obj = JSON.parse(trimmed) as Record<string, unknown>;
      if (typeof obj.wo === 'string' && obj.wo.trim()) {
        const wo = await prisma.workOrder.findFirst({
          where: { orgId, id: obj.wo.trim() },
          select: { id: true },
        });
        if (wo) {
          return { workOrderId: wo.id, legacy: true };
        }
      }
    } catch {
      /* fall through */
    }
  }

  if (/^[a-z0-9_-]{6,}$/i.test(trimmed)) {
    const wo = await prisma.workOrder.findFirst({
      where: { orgId, id: trimmed },
      select: { id: true },
    });
    if (wo) {
      return { workOrderId: wo.id, legacy: true };
    }
  }

  if (parsed.panelUuid) {
    return {
      panelUuid: parsed.panelUuid,
      legacy: parsed.legacy,
      reason:
        'Use the full LamnaPlus panel QR or enter the work-order ID from the job card.',
    };
  }

  return {
    legacy: parsed.legacy,
    reason: 'Unrecognised label QR — use a released work-order id or a Plus v1 panel label.',
  };
}
