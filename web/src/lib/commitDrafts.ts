/** Fired by Save and autosave so a focused number field commits before the store is read. */
export const COMMIT_DRAFTS_EVENT = 'lamna:commit-drafts';

export function commitActiveDrafts(): void {
  if (typeof window === 'undefined') return;
  window.dispatchEvent(new Event(COMMIT_DRAFTS_EVENT));
}
