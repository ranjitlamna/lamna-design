export const FACTORY_HANDOFF_KIND = 'factory_handoff' as const;

export interface FactoryHandoffMeta {
  kind: typeof FACTORY_HANDOFF_KIND;
  cutlistHash: string;
  pinnedRevision: number;
  nestUtilizationPct?: number | null;
  createdAt: string;
  /** Workscope id/name stamped on the pin (A5). Omit = whole design. */
  scopeId?: string;
  scopeName?: string;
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
