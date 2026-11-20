/** Tick the live-sync engine when the designer edits *or* a server hydrate lands. */
export function shouldScheduleLiveSync(
  prev: { revision: number; serverRevision: number },
  next: { revision: number; serverRevision: number }
): boolean {
  return next.revision !== prev.revision || next.serverRevision !== prev.serverRevision;
}

/** First module keeps a shared Plus space-item; later clones need a new row. */
export function modulesNeedingNewSpaceItem(
  moduleLinks: Array<{ moduleId: string; lpSpaceItemId: string }>,
  moduleOrder: string[]
): Set<string> {
  const seen = new Set<string>();
  const need = new Set<string>();
  const byId = new Map(moduleLinks.map((l) => [l.moduleId, l.lpSpaceItemId]));
  for (const id of moduleOrder) {
    const lpId = byId.get(id);
    if (!lpId) continue;
    if (seen.has(lpId)) need.add(id);
    else seen.add(lpId);
  }
  return need;
}

/** Re-push when hash moved, Plus space-item drifted, or last write stored no ids. */
export function shouldReplaceCutlist(args: {
  contentHash: string;
  existingHash?: string;
  moduleSpaceItemId: string;
  existingSpaceItemId?: string;
  existingCutlistIds?: string;
  panelCount: number;
}): boolean {
  if (args.panelCount <= 0) return false;
  if (args.existingSpaceItemId && args.existingSpaceItemId !== args.moduleSpaceItemId) return true;
  if (args.panelCount > 0 && !hasTrackedCutlistIds(args.existingCutlistIds)) return true;
  return args.existingHash !== args.contentHash;
}

export function hasTrackedCutlistIds(raw?: string): boolean {
  if (!raw) return false;
  try {
    const parsed = JSON.parse(raw) as unknown;
    return Array.isArray(parsed) && parsed.some((id) => Number(id) > 0);
  } catch {
    return false;
  }
}

/** Outbox `resultIds` JSON → numeric Plus id (`lpSpaceId`, `lpSpaceItemId`, …). */
export function parseLpResultId(resultIds: string | undefined, key: string): number | null {
  if (!resultIds) return null;
  try {
    const parsed = JSON.parse(resultIds) as Record<string, unknown>;
    const n = Number(parsed[key]);
    return Number.isFinite(n) && n > 0 ? n : null;
  } catch {
    return null;
  }
}
