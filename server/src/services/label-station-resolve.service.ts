import { parseLabelQrInput } from '@lamna/parametric';
import { prisma } from '../db.js';

export interface StationLabelResolveResult {
  workOrderId?: string;
  panelUuid?: string;
  designId?: string;
  clientRevision?: number;
  legacy: boolean;
  reason?: string;
}

/**
 * Map a scanned panel QR to a Design work order for `/station/:id`.
 * Plus v1 payloads carry `did` + `cr`; production WOs are pinned to that revision.
 */
export async function resolveStationFromLabelQr(
  orgId: string,
  qrRaw: string
): Promise<StationLabelResolveResult> {
  const parsed = parseLabelQrInput(qrRaw);
  const payload = parsed.payload;

  if (payload?.did && payload.cr != null) {
    const wo = await prisma.workOrder.findFirst({
      where: {
        orgId,
        designId: payload.did,
        pinnedDesignRevision: payload.cr,
      },
      select: { id: true },
      orderBy: { createdAt: 'desc' },
    });
    if (wo) {
      return {
        workOrderId: wo.id,
        panelUuid: parsed.panelUuid ?? undefined,
        designId: payload.did,
        clientRevision: payload.cr,
        legacy: parsed.legacy,
      };
    }
    return {
      panelUuid: parsed.panelUuid ?? undefined,
      designId: payload.did,
      clientRevision: payload.cr,
      legacy: parsed.legacy,
      reason: 'No work order for this design revision — release to factory first.',
    };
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
        'Panel registered in LamnaPlus — factory scans are recorded there. Enter work-order id manually to open shop outputs.',
    };
  }

  return {
    legacy: parsed.legacy,
    reason: 'Unrecognised label QR — use a released work-order id or a Plus v1 panel label.',
  };
}
