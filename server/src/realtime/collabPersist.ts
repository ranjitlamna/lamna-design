/** A connected room waits out a short burst. The last peer, or a shutdown, writes immediately. */
export const COLLAB_PERSIST_DEBOUNCE_MS = 250;

export function collabPersistDelayMs(openPeers: number): number {
  return openPeers > 0 ? COLLAB_PERSIST_DEBOUNCE_MS : 0;
}
