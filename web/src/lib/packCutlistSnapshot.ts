import type { CutlistRow } from '@lamna/types';

// Older snapshots used a session-local edit counter, which cannot identify a saved revision after reopening.
const PREFIX = 'lamna-pack-saved-revision:';

export interface PackCutlistSnapshot {
  revision: number;
  rows: CutlistRow[];
  savedAt: string;
}

function storageKey(designId: string): string {
  return `${PREFIX}${designId}`;
}

/** Persist cutlist rows after a successful production pack download (rev 11 P0). */
export function savePackCutlistSnapshot(designId: string, revision: number, rows: CutlistRow[]): void {
  if (!designId || rows.length === 0) return;
  const payload: PackCutlistSnapshot = {
    revision,
    rows,
    savedAt: new Date().toISOString(),
  };
  try {
    localStorage.setItem(storageKey(designId), JSON.stringify(payload));
  } catch {
    /* quota / private mode — pack still downloads without diff */
  }
}

export function loadPackCutlistSnapshot(designId: string): PackCutlistSnapshot | null {
  if (!designId) return null;
  try {
    const raw = localStorage.getItem(storageKey(designId));
    if (!raw) return null;
    const parsed = JSON.parse(raw) as PackCutlistSnapshot;
    if (!parsed || typeof parsed.revision !== 'number' || !Array.isArray(parsed.rows)) return null;
    return parsed;
  } catch {
    return null;
  }
}

/** Resolve prior rows for revision-diff.csv when caller did not pass them explicitly. */
export function resolvePackRevisionDiffInput(
  designId: string,
  clientRevision: number,
  explicit?: { previousRows?: CutlistRow[]; previousRevision?: number }
): { previousRows?: CutlistRow[]; previousRevision?: number } {
  if (explicit?.previousRows?.length && explicit.previousRevision != null) {
    return explicit;
  }
  const snap = loadPackCutlistSnapshot(designId);
  if (!snap?.rows.length || snap.revision === clientRevision) return {};
  return { previousRows: snap.rows, previousRevision: snap.revision };
}
