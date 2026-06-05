import type { Space } from '@lamna/types';

/** Same shape as `selectionKey` in workspace store: `kind|id|roomId`. */
export function planEntityKey(kind: string, id: string, roomId: string): string {
  return `${kind}|${id}|${roomId}`;
}

function hide(obj: { hidden?: boolean }, on: boolean) {
  if (on) obj.hidden = true;
  else delete obj.hidden;
}

export function clearPlanHiddenInRoom(room: Space): void {
  const z = (o: { hidden?: boolean }) => {
    delete o.hidden;
  };
  for (const w of room.walls) z(w);
  for (const m of room.modules) z(m);
  for (const d of room.doors ?? []) z(d);
  for (const w of room.windows ?? []) z(w);
  for (const c of room.columns ?? []) z(c);
  for (const b of room.beams ?? []) z(b);
  for (const d of room.dimensions ?? []) z(d);
  for (const t of room.floorTilings ?? []) z(t);
  for (const tr of room.wallTreatments ?? []) z(tr);
  for (const st of room.stairs ?? []) z(st);
  for (const p of room.sectionPlanes ?? []) z(p);
  for (const l of room.lights ?? []) z(l);
  for (const n of room.leaders ?? []) z(n);
  for (const a of room.angularDims ?? []) z(a);
  for (const at of room.areaTags ?? []) z(at);
  for (const f of room.fillers ?? []) z(f);
  for (const wt of room.worktops ?? []) z(wt);
  for (const d of room.drafts ?? []) z(d);
}

/** Set `hidden` only on entities whose keys appear in `keys`. */
export function hidePlanKeysInRoom(room: Space, roomId: string, keys: Set<string>): void {
  for (const k of keys) {
    const parts = k.split('|');
    if (parts.length < 3 || parts[2] !== roomId) continue;
    const [kind, id] = parts;
    const o = resolveMutable(room, kind, id);
    if (o) hide(o, true);
  }
}

/**
 * Hide every plan entity in the room except those whose `planEntityKey`
 * appears in `visible`.
 */
export function isolatePlanInRoom(room: Space, roomId: string, visible: Set<string>): void {
  const v = (kind: string, id: string) => visible.has(planEntityKey(kind, id, roomId));

  for (const w of room.walls) hide(w, !v('wall', w.id));
  for (const m of room.modules) hide(m, !v('module', m.id));
  for (const d of room.doors ?? []) hide(d, !v('door', d.id));
  for (const w of room.windows ?? []) hide(w, !v('window', w.id));
  for (const c of room.columns ?? []) hide(c, !v('column', c.id));
  for (const b of room.beams ?? []) hide(b, !v('beam', b.id));
  for (const d of room.dimensions ?? []) hide(d, !v('dimension', d.id));
  for (const t of room.floorTilings ?? []) hide(t, !v('tiling', t.id));
  for (const tr of room.wallTreatments ?? []) hide(tr, !v('tiling', tr.wallId));
  for (const st of room.stairs ?? []) hide(st, !v('stair', st.id));
  for (const p of room.sectionPlanes ?? []) hide(p, !v('module', p.id));
  for (const l of room.lights ?? []) hide(l, !v('module', l.id));
  for (const n of room.leaders ?? []) hide(n, !v('comment', n.id));
  for (const a of room.angularDims ?? []) hide(a, !v('dimension', a.id));
  for (const at of room.areaTags ?? []) hide(at, !v('dimension', at.id));
  for (const f of room.fillers ?? []) hide(f, !v('filler', f.id));
  for (const wt of room.worktops ?? []) hide(wt, !v('worktop', wt.id));
  for (const d of room.drafts ?? []) hide(d, !v('draft', d.id));
}

function resolveMutable(room: Space, kind: string, id: string): { hidden?: boolean } | null {
  switch (kind) {
    case 'wall':
      return room.walls.find((w) => w.id === id) ?? null;
    case 'module':
      return (
        room.modules.find((m) => m.id === id) ??
        room.sectionPlanes?.find((p) => p.id === id) ??
        room.lights?.find((l) => l.id === id) ??
        null
      );
    case 'stair':
      return room.stairs?.find((s) => s.id === id) ?? null;
    case 'door':
      return room.doors?.find((d) => d.id === id) ?? null;
    case 'window':
      return room.windows?.find((w) => w.id === id) ?? null;
    case 'column':
      return room.columns?.find((c) => c.id === id) ?? null;
    case 'beam':
      return room.beams?.find((b) => b.id === id) ?? null;
    case 'dimension':
      return (
        room.dimensions?.find((d) => d.id === id) ??
        room.angularDims?.find((d) => d.id === id) ??
        room.areaTags?.find((t) => t.id === id) ??
        null
      );
    case 'tiling':
      return (
        room.floorTilings?.find((t) => t.id === id) ??
        room.wallTreatments?.find((t) => t.wallId === id) ??
        null
      );
    case 'floorTiling':
      return room.floorTilings?.find((t) => t.id === id) ?? null;
    case 'filler':
      return room.fillers?.find((f) => f.id === id) ?? null;
    case 'worktop':
      return room.worktops?.find((w) => w.id === id) ?? null;
    case 'comment':
      return room.leaders?.find((n) => n.id === id) ?? null;
    case 'draft':
      return room.drafts?.find((d) => d.id === id) ?? null;
    default:
      return null;
  }
}
