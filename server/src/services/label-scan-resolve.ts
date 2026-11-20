import { panelRowKey } from './panel-cut.service.js';

export interface LabelScanPanelHint {
  panelKey?: string;
  panelIdentifier?: string;
  panelUuid?: string;
  panelName?: string;
  dimension?: string;
  material?: string;
}

export interface LabelScanWorkOrderHint {
  workOrderId?: string;
  factoryJobId?: string;
  designId?: string;
  lamnaPlusProjectId?: string | number;
}

export type WorkOrderLookup =
  | { workOrderId: string }
  | { factoryJobId: string }
  | { designId: string }
  | { lamnaPlusProjectId: string }
  | Record<string, never>;

type CutlistLike = {
  panel: string;
  length: number;
  width: number;
  thick: number;
  material: string;
};

function rebuildKeyFromDimension(
  panelName: string,
  dimension: string,
  material: string
): string | null {
  const parts = dimension.split(/[x×]/i).map((s) => Number(s.trim()));
  if (parts.length < 3 || parts.slice(0, 3).some((n) => !Number.isFinite(n))) return null;
  return panelRowKey({
    panel: panelName,
    length: parts[0]!,
    width: parts[1]!,
    thick: parts[2]!,
    material,
  });
}

function matchEnriched(identifier: string, enriched: CutlistLike[]): string | null {
  const direct = enriched.find((r) => panelRowKey(r) === identifier);
  if (direct) return panelRowKey(direct);
  const byPanelName = enriched.find((r) => r.panel === identifier);
  if (byPanelName) return panelRowKey(byPanelName);
  const hashIdx = identifier.lastIndexOf('#');
  if (hashIdx > 0) {
    const name = identifier.slice(0, hashIdx);
    const byName = enriched.find((r) => r.panel === name);
    if (byName) return panelRowKey(byName);
  }
  return null;
}

/** Correlate a Plus scan payload to a Design cutlist row key. */
export function resolvePanelKeyFromScan(
  hint: LabelScanPanelHint,
  enriched: CutlistLike[]
): string | null {
  if (hint.panelKey?.trim()) {
    const hit = matchEnriched(hint.panelKey.trim(), enriched);
    if (hit) return hit;
  }
  if (hint.panelIdentifier?.trim()) {
    const hit = matchEnriched(hint.panelIdentifier.trim(), enriched);
    if (hit) return hit;
  }
  const name = hint.panelName?.trim();
  const dim = hint.dimension?.trim();
  const mat = hint.material?.trim();
  if (name && dim && mat) {
    const rebuilt = rebuildKeyFromDimension(name, dim, mat);
    if (rebuilt && enriched.some((r) => panelRowKey(r) === rebuilt)) return rebuilt;
  }
  if (name) {
    const hit = matchEnriched(name, enriched);
    if (hit) return hit;
  }
  return null;
}

export function resolveWorkOrderLookup(hint: LabelScanWorkOrderHint): WorkOrderLookup {
  const workOrderId = hint.workOrderId?.trim();
  if (workOrderId) return { workOrderId };
  const factoryJobId = hint.factoryJobId?.trim();
  if (factoryJobId) return { factoryJobId };
  const designId = hint.designId?.trim();
  if (designId) return { designId };
  if (hint.lamnaPlusProjectId != null && String(hint.lamnaPlusProjectId).trim()) {
    return { lamnaPlusProjectId: String(hint.lamnaPlusProjectId).trim() };
  }
  return {};
}
