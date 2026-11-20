/**
 * Design republish vs Plus factory overrides.
 *
 * Plus-overridden rows (importIntent.plusOverride or source=plus-override)
 * stay. Designer pin is first write; shop correction is last write until an
 * operator explicitly discards overrides (not this helper).
 */

export function isPlusOverrideIntent(intent: unknown): boolean {
  if (!intent || typeof intent !== 'object' || Array.isArray(intent)) return false;
  const rec = intent as { plusOverride?: unknown; source?: unknown };
  return rec.plusOverride === true || rec.source === 'plus-override';
}

export function panelKeyFromIntent(intent: unknown, fallback: string): string {
  if (intent && typeof intent === 'object' && !Array.isArray(intent)) {
    const key = (intent as { panelKey?: unknown }).panelKey;
    if (typeof key === 'string' && key.trim()) return key.trim();
  }
  return fallback;
}

export function parseLpCutlistIds(raw: unknown): number[] {
  if (typeof raw === 'string') {
    try {
      return parseLpCutlistIds(JSON.parse(raw));
    } catch {
      return [];
    }
  }
  if (!Array.isArray(raw)) return [];
  return raw
    .map((id) => (typeof id === 'number' ? id : typeof id === 'string' ? Number(id) : NaN))
    .filter((id) => Number.isInteger(id) && id > 0);
}

export interface ExistingCutlistRow {
  id: number;
  importIntent?: unknown;
  panel_type?: string | null;
}

export interface PlannedCutlistReplace<TPanel> {
  idsToDelete: number[];
  keptOverrideIds: number[];
  panelsToCreate: TPanel[];
  /** Override ids to keep tracking; caller appends newly created ids. */
  nextTrackedIds: number[];
}

export function planCutlistReplace<TPanel extends { panel_type?: string; importIntent?: unknown }>(args: {
  priorIds: number[];
  existing: ExistingCutlistRow[];
  panels: TPanel[];
}): PlannedCutlistReplace<TPanel> {
  const byId = new Map(args.existing.map((r) => [r.id, r]));
  const keptOverrideIds: number[] = [];
  const idsToDelete: number[] = [];
  for (const id of args.priorIds) {
    const row = byId.get(id);
    if (!row) continue;
    if (isPlusOverrideIntent(row.importIntent)) keptOverrideIds.push(id);
    else idsToDelete.push(id);
  }
  const keptKeys = new Set(
    keptOverrideIds.map((id) => {
      const row = byId.get(id);
      return panelKeyFromIntent(row?.importIntent, row?.panel_type ?? '');
    })
  );
  // Rows written by a lost response are not in priorIds. Reuse them instead of inserting twins.
  const claimed = new Set(args.priorIds);
  const adoptedIds: number[] = [];
  const adoptedKeys = new Set<string>();
  for (const row of args.existing) {
    if (claimed.has(row.id) || isPlusOverrideIntent(row.importIntent)) continue;
    const source =
      row.importIntent && typeof row.importIntent === 'object'
        ? (row.importIntent as { source?: unknown }).source
        : undefined;
    if (source !== 'lamna-design') continue;
    const key = panelKeyFromIntent(row.importIntent, row.panel_type ?? '');
    if (!key || adoptedKeys.has(key)) continue;
    const wanted = args.panels.some(
      (p) => panelKeyFromIntent(p.importIntent, p.panel_type ?? '') === key
    );
    if (!wanted) continue;
    adoptedIds.push(row.id);
    adoptedKeys.add(key);
  }
  const panelsToCreate = args.panels.filter((p) => {
    const key = panelKeyFromIntent(p.importIntent, p.panel_type ?? '');
    return (!key || !keptKeys.has(key)) && !adoptedKeys.has(key);
  });
  return {
    idsToDelete,
    keptOverrideIds,
    panelsToCreate,
    nextTrackedIds: [...keptOverrideIds, ...adoptedIds],
  };
}
