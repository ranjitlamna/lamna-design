export const FACTORY_HANDOFF_KIND = 'factory_handoff' as const;

export interface FactoryHandoffMeta {
  kind: typeof FACTORY_HANDOFF_KIND;
  cutlistHash: string;
  pinnedRevision: number;
  layoutRun?: { layoutRunId: number; algorithm: string; boardCount: number; machine: string };
  nestUtilizationPct?: number | null;
  createdAt: string;
  /** Workscope id/name stamped on the pin (A5). Omit = whole design. */
  scopeId?: string;
  scopeName?: string;
  /** designId:revision:scope — one in-flight release for that triple. */
  releaseKey?: string;
  /** Steps already acknowledged for this cutlist hash. Absent means a finished legacy pin. */
  steps?: { cutlist: boolean; labels: boolean; layout: boolean };
}

export interface PendingReleaseSteps {
  cutlist: boolean;
  labels: boolean;
  layout: boolean;
  complete: boolean;
}

/** A matching hash with no step record is a finished pin from before step tracking. */
export function pendingReleaseSteps(meta: FactoryHandoffMeta | null, cutlistHash: string): PendingReleaseSteps {
  if (!meta || meta.cutlistHash !== cutlistHash) {
    return { cutlist: true, labels: true, layout: true, complete: false };
  }
  if (!meta.steps) return { cutlist: false, labels: false, layout: false, complete: true };
  const cutlist = !meta.steps.cutlist;
  const labels = !meta.steps.labels;
  const layout = !meta.steps.layout;
  return { cutlist, labels, layout, complete: !cutlist && !labels && !layout };
}

function validLayoutRun(raw: unknown): raw is NonNullable<FactoryHandoffMeta['layoutRun']> {
  if (!raw || typeof raw !== 'object') return false;
  const r = raw as Record<string, unknown>;
  return typeof r.layoutRunId === 'number' && Number.isSafeInteger(r.layoutRunId) && r.layoutRunId > 0 &&
    typeof r.algorithm === 'string' && typeof r.boardCount === 'number' && typeof r.machine === 'string';
}

function readSteps(raw: unknown): FactoryHandoffMeta['steps'] | undefined {
  if (!raw || typeof raw !== 'object') return undefined;
  const s = raw as Record<string, unknown>;
  if (typeof s.cutlist !== 'boolean' || typeof s.labels !== 'boolean' || typeof s.layout !== 'boolean') {
    return undefined;
  }
  return { cutlist: s.cutlist, labels: s.labels, layout: s.layout };
}

function asArray(raw: unknown): unknown[] {
  if (typeof raw === 'string') {
    try {
      const v = JSON.parse(raw) as unknown;
      return Array.isArray(v) ? v : [];
    } catch {
      return [];
    }
  }
  return Array.isArray(raw) ? raw : [];
}

export function readFactoryHandoffMeta(raw: unknown): FactoryHandoffMeta | null {
  for (const item of asArray(raw)) {
    if (!item || typeof item !== 'object') continue;
    const o = item as Record<string, unknown>;
    if (o.kind !== FACTORY_HANDOFF_KIND) continue;
    if (typeof o.cutlistHash !== 'string' || typeof o.pinnedRevision !== 'number') continue;
    return {
      kind: FACTORY_HANDOFF_KIND,
      cutlistHash: o.cutlistHash,
      pinnedRevision: o.pinnedRevision,
      nestUtilizationPct: typeof o.nestUtilizationPct === 'number' ? o.nestUtilizationPct : null,
      createdAt: typeof o.createdAt === 'string' ? o.createdAt : '',
      ...(typeof o.scopeId === 'string' ? { scopeId: o.scopeId } : {}),
      ...(typeof o.scopeName === 'string' ? { scopeName: o.scopeName } : {}),
      ...(validLayoutRun(o.layoutRun) && { layoutRun: o.layoutRun }),
      ...(typeof o.releaseKey === 'string' ? { releaseKey: o.releaseKey } : {}),
      ...(o.steps !== undefined && { steps: readSteps(o.steps) ?? { cutlist: false, labels: false, layout: false } }),
    };
  }
  return null;
}

export function upsertFactoryHandoffMeta(
  existing: unknown[],
  meta: Omit<FactoryHandoffMeta, 'kind'>
): unknown[] {
  const rest = existing.filter((item) => {
    if (!item || typeof item !== 'object') return true;
    return (item as { kind?: string }).kind !== FACTORY_HANDOFF_KIND;
  });
  return [...rest, { kind: FACTORY_HANDOFF_KIND, ...meta }];
}

export function parseArtifactArray(raw: unknown): unknown[] {
  return asArray(raw);
}
