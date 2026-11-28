import { applyStockSelectionChanges, stockSelectionChanges, type ProjectSheet } from '@lamna/types';

type RecordValue = Record<string, unknown>;
type Patch = (snapshot: unknown) => unknown;

function isRecord(value: unknown): value is RecordValue {
  return !!value && typeof value === 'object' && !Array.isArray(value);
}

function hasId(value: unknown): value is RecordValue & { id: string } {
  return isRecord(value) && typeof value.id === 'string';
}

/** Apply only a peer's changed fields to earlier local undo and redo snapshots. */
export function sharedHistoryPatch(before: unknown, after: unknown): Patch | undefined {
  if (before === after) return;
  if (Array.isArray(before) && Array.isArray(after)) {
    if (before.every(hasId) && after.every(hasId)) {
      const previous = new Map(before.map(item => [item.id, item]));
      const current = new Map(after.map(item => [item.id, item]));
      const changes = new Map(after.map(item => [item.id, sharedHistoryPatch(previous.get(item.id), item)]));
      const orderChanged = before.length !== after.length || before.some((item,i) => item.id !== after[i]?.id);
      if (!orderChanged && !Array.from(changes.values()).some(Boolean)) return;
      return snapshot => {
        if (!Array.isArray(snapshot) || !snapshot.every(hasId)) return after;
        const retained = snapshot.filter(item => !previous.has(item.id) || current.has(item.id));
        const updated = retained.map(item => changes.get(item.id)?.(item) ?? item);
        const ids = new Set(retained.map(item => item.id));
        // Keep an object a peer has edited even when it predates this local snapshot.
        for (const item of after) if (!ids.has(item.id) && changes.get(item.id)) updated.push(item);
        if (orderChanged) {
          const byId = new Map(updated.filter(hasId).map(item => [item.id, item]));
          const sorted = after.flatMap(item => byId.has(item.id) ? [byId.get(item.id)!] : []);
          let i = 0;
          return updated.map(item => hasId(item) && current.has(item.id) ? sorted[i++] : item);
        }
        return updated;
      };
    }
    // Anonymous arrays such as polygon vertices have positional meaning.
    if (before.length === after.length && before.every((item,i) => !sharedHistoryPatch(item,after[i]))) return;
    return () => after;
  }
  if (isRecord(before) && isRecord(after)) {
    const fields = new Map<string, Patch>();
    for (const key of new Set([...Object.keys(before), ...Object.keys(after)])) {
      if (key === 'cameraBookmarks') {
        const patch = sharedHistoryPatch(before[key] ?? [], after[key] ?? []);
        if (patch) fields.set(key, snapshot => patch(snapshot ?? []));
        continue;
      }
      if (key === 'stockSelections') {
        const edits = stockSelectionChanges(before[key] as ProjectSheet[] | undefined, after[key] as ProjectSheet[] | undefined);
        if (edits.size) fields.set(key, snapshot => applyStockSelectionChanges(snapshot as ProjectSheet[] | undefined, edits));
        continue;
      }
      const patch = sharedHistoryPatch(before[key], after[key]);
      if (patch) fields.set(key, patch);
    }
    if (!fields.size) return;
    return snapshot => {
      if (!isRecord(snapshot)) return after;
      const updated = { ...snapshot };
      for (const [key, patch] of fields) {
        if (Object.hasOwn(after, key)) updated[key] = patch(snapshot[key]);
        else delete updated[key];
      }
      return updated;
    };
  }
  return () => after;
}
