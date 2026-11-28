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
  importGroupId?: string | null;
}

export interface PlannedCutlistReplace<TPanel> {
  idsToDelete: number[];
  keptOverrideIds: number[];
  panelsToCreate: TPanel[];
  /** Override ids to keep tracking; caller appends newly created ids. */
  nextTrackedIds: number[];
}

function revisionOf(intent: unknown): number | null {
  if (!intent || typeof intent !== 'object' || Array.isArray(intent)) return null;
  const revision = (intent as { revision?: unknown }).revision;
  return typeof revision === 'number' && Number.isInteger(revision) ? revision : null;
}

export function planCutlistReplace<TPanel extends { panel_type?: string; importIntent?: unknown; importGroupId?: string }>(args: {
  priorIds: number[];
  existing: ExistingCutlistRow[];
  panels: TPanel[];
  /** Issued revisions whose rows must stay. A later draft is inserted beside them. */
  preserveRevisions?: number[];
}): PlannedCutlistReplace<TPanel> {
  const byId = new Map(args.existing.map((r) => [r.id, r]));
  const incomingGroups = new Set(args.panels.map(p => p.importGroupId).filter(Boolean));
  const incomingRevisions = new Map<string, Set<number>>();
  for (const panel of args.panels) {
    const revision = revisionOf(panel.importIntent);
    if (!panel.importGroupId || revision == null) continue;
    const revisions = incomingRevisions.get(panel.importGroupId) ?? new Set<number>();
    revisions.add(revision);
    incomingRevisions.set(panel.importGroupId, revisions);
  }
  const sameOwner = (row: ExistingCutlistRow) => !incomingGroups.size || !row.importGroupId || incomingGroups.has(row.importGroupId);
  const preserved = new Set(args.preserveRevisions ?? []);
  const keptOverrideIds: number[] = [];
  const idsToDelete: number[] = [];
  for (const id of args.priorIds) {
    const row = byId.get(id);
    if (!row || !sameOwner(row)) continue;
    const revision = revisionOf(row.importIntent);
    if (revision != null && preserved.has(revision)) continue;
    if (isPlusOverrideIntent(row.importIntent)) keptOverrideIds.push(id);
    else idsToDelete.push(id);
  }
  const panelsToCreate = [...args.panels];
  function takeMatchingPanel(row: ExistingCutlistRow, requireRevision: boolean, contentHash?: string | null): boolean {
    const key = panelKeyFromIntent(row.importIntent, row.panel_type ?? '');
    if (!key) return false;
    const revision = revisionOf(row.importIntent);
    const index = panelsToCreate.findIndex(panel =>
      panelKeyFromIntent(panel.importIntent, panel.panel_type ?? '') === key
      && (!requireRevision || revisionOf(panel.importIntent) === revision)
      && (contentHash === undefined ||
        ((panel.importIntent as { panelContentHash?: unknown } | null)?.panelContentHash ?? null) === contentHash)
      && (!panel.importGroupId || !row.importGroupId || panel.importGroupId === row.importGroupId));
    if (index < 0) return false;
    panelsToCreate.splice(index, 1);
    return true;
  }
  for (const id of keptOverrideIds) takeMatchingPanel(byId.get(id)!, false);
  const claimed = new Set(args.priorIds);
  const adoptedIds: number[] = [];
  for (const row of args.existing) {
    if (!sameOwner(row)) continue;
    const intent = row.importIntent as { source?: unknown; panelContentHash?: unknown } | null;
    const revision = revisionOf(intent);
    const issued = revision != null && preserved.has(revision);
    if (claimed.has(row.id) && !issued) {
      if (intent?.source === 'lamna-design' && typeof intent.panelContentHash === 'string' &&
          idsToDelete.includes(row.id) && takeMatchingPanel(row, true, intent.panelContentHash)) {
        idsToDelete.splice(idsToDelete.indexOf(row.id), 1);
        adoptedIds.push(row.id);
      }
      continue;
    }
    if (intent?.source !== 'lamna-design' && !(issued && isPlusOverrideIntent(intent))) continue;
    if (isPlusOverrideIntent(intent) && !issued) continue;
    const contentHash = issued ? undefined : typeof intent?.panelContentHash === 'string' ? intent.panelContentHash : null;
    if (takeMatchingPanel(row, true, contentHash)) {
      adoptedIds.push(row.id);
    } else if (!issued && row.importGroupId && revision != null &&
      incomingRevisions.get(row.importGroupId)?.has(revision)) {
      // Recover excess draft rows left by a successful write whose receipt was lost.
      idsToDelete.push(row.id);
    }
  }
  return {
    idsToDelete,
    keptOverrideIds,
    panelsToCreate,
    nextTrackedIds: [...keptOverrideIds, ...adoptedIds],
  };
}
