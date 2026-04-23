/**
 * Use crypto.randomUUID() for all client-generated ids. `Date.now()`-based ids
 * collide on rapid undo/redo and re-import.
 */
export function newId(prefix = ''): string {
  const id = (globalThis.crypto?.randomUUID?.() ?? fallback());
  return prefix ? `${prefix}-${id}` : id;
}

function fallback(): string {
  // RFC4122 v4 minimal fallback for very old runtimes.
  return 'xxxxxxxx-xxxx-4xxx-yxxx-xxxxxxxxxxxx'.replace(/[xy]/g, (c) => {
    const r = (Math.random() * 16) | 0;
    const v = c === 'x' ? r : (r & 0x3) | 0x8;
    return v.toString(16);
  });
}
