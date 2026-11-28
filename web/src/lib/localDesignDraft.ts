import type { DesignState } from '@lamna/types';

const PREFIX = 'lamna.designDraft.v1:';

export interface LocalDesignDraft {
  designId: string;
  serverRevision: number;
  clientRevision: number;
  state: DesignState;
  savedAt: string;
}

function key(designId: string): string {
  return `${PREFIX}${designId}`;
}

export function readLocalDraft(designId: string): LocalDesignDraft | null {
  if (typeof localStorage === 'undefined') return null;
  try {
    const raw = localStorage.getItem(key(designId));
    if (!raw) return null;
    const parsed = JSON.parse(raw) as LocalDesignDraft;
    if (!parsed || parsed.designId !== designId || !parsed.state) return null;
    if (typeof parsed.serverRevision !== 'number' || typeof parsed.clientRevision !== 'number') return null;
    return parsed;
  } catch {
    return null;
  }
}

export function writeLocalDraft(draft: LocalDesignDraft): boolean {
  if (typeof localStorage === 'undefined') return false;
  try {
    localStorage.setItem(key(draft.designId), JSON.stringify(draft));
    return true;
  } catch {
    return false;
  }
}

export function clearLocalDraft(designId: string): void {
  if (typeof localStorage === 'undefined') return;
  try {
    localStorage.removeItem(key(designId));
  } catch {
    /* ignore */
  }
}

/** A draft can replace the server copy only when it was saved against that same revision. */
export function draftMatchesServer(draft: LocalDesignDraft, serverRevision: number): boolean {
  return draft.serverRevision === serverRevision;
}

/** Move stale work out of the autosave slot before resuming shared work. */
export function archiveLocalDraft(draft: LocalDesignDraft): boolean {
  try {
    localStorage.setItem(recoveryKey(draft.designId, draft.savedAt), JSON.stringify(draft));
    if (readLocalDraft(draft.designId)?.savedAt === draft.savedAt) clearLocalDraft(draft.designId);
    return true;
  } catch { return false; }
}

function recoveryKey(id: string, timestamp: string) {
  return 'lamna.designRecovery.v1:' + encodeURIComponent(id) + ':' + timestamp;
}

export function archivedDraft(id: string): LocalDesignDraft | null {
  try {
    const prefix = recoveryKey(id, '');
    const latest = Object.keys(localStorage).filter(k => k.startsWith(prefix)).sort().pop();
    return latest ? JSON.parse(localStorage.getItem(latest)!) : null;
  } catch { return null; }
}

export function clearArchivedDraft(draft: LocalDesignDraft) {
  localStorage.removeItem(recoveryKey(draft.designId, draft.savedAt));
}
