import { CameraBookmarkSchema, type CameraBookmark, ProjectSheetSchema, sheetScheduleKey, type ProjectSheet } from './design.js';

export const STOCK_SELECTION_MAP = 'project-stock-selections';

function stockByKey(sheets: ProjectSheet[] = []) {
  return new Map(sheets.map(sheet => [sheetScheduleKey(sheet.finish, sheet.core, sheet.thick), sheet]));
}

export function stockSelectionChanges(before?: ProjectSheet[], after?: ProjectSheet[]) {
  const previous = stockByKey(before);
  const current = stockByKey(after);
  const edits = new Map<string, ProjectSheet | null>();
  for (const [key, value] of current) {
    if (JSON.stringify(previous.get(key)) !== JSON.stringify(value)) edits.set(key, value);
  }
  for (const key of previous.keys()) if (!current.has(key)) edits.set(key, null);
  return edits;
}

export function applyStockSelectionChanges(base: ProjectSheet[] | undefined, edits: Iterable<[string, unknown]>) {
  const result = stockByKey(base);
  for (const [key, raw] of edits) {
    if (raw === null) { result.delete(key); continue; }
    const parsed = ProjectSheetSchema.safeParse(raw);
    if (parsed.success && key === sheetScheduleKey(parsed.data.finish, parsed.data.core, parsed.data.thick)) result.set(key, parsed.data);
  }
  return [...result.keys()].sort().map(key => result.get(key)!);
}

export const CAMERA_BOOKMARK_MAP = 'camera-bookmarks';
export const CAMERA_ORDER_MAP = 'camera-bookmark-order';

export function cameraBookmarkChanges(before: CameraBookmark[] = [], after: CameraBookmark[] = []) {
  const previous = new Map(before.map((camera, index) => [camera.id, { camera, index }]));
  const records = new Map<string, CameraBookmark | null>();
  const order = new Map<string, number>();
  after.forEach((camera, index) => {
    const old = previous.get(camera.id);
    if (JSON.stringify(camera) !== JSON.stringify(old?.camera)) records.set(camera.id, camera);
    if (index !== old?.index) order.set(camera.id, index);
    previous.delete(camera.id);
  });
  for (const id of previous.keys()) records.set(id, null);
  return { records, order };
}

export function mergeCameraBookmarks(base: CameraBookmark[], records: Iterable<[string, unknown]>, order: { get(id: string): unknown }) {
  const cameras = new Map(base.map(camera => [camera.id, camera]));
  const indices = new Map(base.map((camera, index) => [camera.id, index]));
  for (const [id, raw] of records) {
    if (raw === null) { cameras.delete(id); continue; }
    const parsed = CameraBookmarkSchema.safeParse(raw);
    if (parsed.success && parsed.data.id === id) cameras.set(id, parsed.data);
  }
  const rank = (id: string) => {
    const index = order.get(id);
    return typeof index === 'number' && Number.isSafeInteger(index) && index >= 0 ? index : indices.get(id) ?? Infinity;
  };
  return [...cameras.values()].sort((a,b) => rank(a.id) - rank(b.id) || (a.id < b.id ? -1 : a.id > b.id ? 1 : 0));
}

export const DELETED_ROOM_MAP = 'deleted-rooms';
export const ROOM_FLOOR_MAP = 'room-floors';

/** A room may also occur in saved floor and building snapshots. */
export function withoutDeletedRooms<T extends object>(node: T, deleted: ReadonlySet<string>): T {
  if (!deleted.size) return node;
  const source = node as Record<string, unknown>;
  let result = source;
  if (Array.isArray(source.rooms) && source.rooms.some(room => deleted.has(room?.id))) {
    result = { ...result, rooms: source.rooms.filter(room => !deleted.has(room?.id)) };
  }
  for (const key of ['floors', 'buildings']) {
    const items = source[key];
    if (!Array.isArray(items)) continue;
    const next = items.map(item => item && typeof item === 'object' ? withoutDeletedRooms(item, deleted) : item);
    if (items.some((item, i) => item !== next[i])) result = { ...result, [key]: next };
  }
  return result as T;
}

/** Merge ID-based insertions, deletions and field updates into the saved ordering. */
export function materializeRoomModules<T extends { id: string }>(
  base: T[], records: Iterable<[string, T | null]>,
  fieldsFor?: (id: string) => Iterable<[string, unknown]> | undefined,
  splitFields: boolean | 'decor' = false,
): T[] {
  const byId = new Map(base.map(module => [module.id, module]));
  for (const [id, module] of records) {
    if (module === null) byId.delete(id);
    else if (module?.id === id) byId.set(id, module);
  }
  const order = new Set(base.map(module => module.id));
  // Concurrent inserts absent from the room's ordering must converge on every peer.
  const added = [...byId.keys()].filter(id => !order.has(id)).sort();
  return [...order, ...added].flatMap(id => {
    const module = byId.get(id);
    if (!module) return [];
    const fields = fieldsFor?.(id);
    if (!fields) return [module];
    const values = new Map(Object.entries(entityEditFields(module, splitFields === true)));
    for (const [name, change] of fields) {
      if (name === 'id' || !Array.isArray(change)) continue;
      if (change.length === 0) values.delete(name);
      else if (change.length === 1) values.set(name, change[0]);
    }
    if (splitFields === 'decor') {
      const point = values.get('position') as { x: number; y: number } | undefined;
      if (point) values.set('position', {
        x: values.get('position.x') ?? point.x,
        y: values.get('position.y') ?? point.y,
      });
      values.delete('position.x');
      values.delete('position.y');
    }
    if (splitFields === true) {
      if (values.get('finishRepeat')) values.set('finishRepeat', {
        widthMm: values.get('finishRepeat.widthMm'), heightMm: values.get('finishRepeat.heightMm'),
      });
      values.delete('finishRepeat.widthMm');
      values.delete('finishRepeat.heightMm');
    }
    return [Object.fromEntries(values) as T];
  });
}

export function roomModuleMapName(roomId: string): string {
  return 'room-modules/' + roomId;
}

export function moduleFieldMapName(roomId: string, moduleId: string): string {
  return 'module-fields/' + JSON.stringify([roomId, moduleId]);
}

export function roomTileMapName(roomId: string): string {
  return 'room-floor-tiles/' + roomId;
}

export function tileFieldMapName(roomId: string, tileId: string): string {
  return 'floor-tile-fields/' + JSON.stringify([roomId, tileId]);
}

/** Store physical sample dimensions separately so a first edit on either axis can converge. */
export function entityEditFields(entity: { id: string }, splitFields: boolean | 'decor'): Record<string, unknown> {
  if (splitFields === 'decor') {
    const { position, ...fields } = entity as { id: string; position: { x: number; y: number } };
    return { ...fields, 'position.x': position.x, 'position.y': position.y };
  }
  if (!splitFields) return entity;
  const { finishRepeat, ...fields } = entity as { id: string; finishRepeat?: { widthMm: number; heightMm: number } };
  return { ...fields, ...(finishRepeat ? { finishRepeat: true } : {}),
    'finishRepeat.widthMm': finishRepeat?.widthMm ?? 1000, 'finishRepeat.heightMm': finishRepeat?.heightMm ?? 1000 };
}

function collectionMaps(key: 'walls' | 'doors' | 'windows' | 'worktops' | 'dimensions' | 'angularDims' | 'drafts' | 'leaders' | 'lights' | 'sectionPlanes' | 'decor') {
  return [key, (room: string) => 'room-' + key + '/' + room,
    (room: string, id: string) => key + '-fields/' + JSON.stringify([room, id])] as const;
}

export const roomEntityCollections = [
  ['modules', roomModuleMapName, moduleFieldMapName],
  ['floorTilings', roomTileMapName, tileFieldMapName],
  collectionMaps('walls'), collectionMaps('doors'), collectionMaps('windows'), collectionMaps('worktops'),
  collectionMaps('decor'),
  collectionMaps('dimensions'), collectionMaps('angularDims'), collectionMaps('drafts'), collectionMaps('leaders'), collectionMaps('lights'), collectionMaps('sectionPlanes'),
] as const;

export function applyRoomEntityMaps(
  room: Record<string, unknown>, roomId: string,
  recordsFor: (name: string) => Iterable<[string, { id: string } | null]> & { size: number },
  fieldsFor: (name: string) => Iterable<[string, unknown]> | undefined,
) {
  for (const [key, recordsName, fieldsName] of roomEntityCollections) {
    const base = room[key];
    const records = recordsFor(recordsName(roomId));
    if (Array.isArray(base) || records.size) {
      room[key] = materializeRoomModules(Array.isArray(base) ? base : [], records,
        id => fieldsFor(fieldsName(roomId, id)), key === 'decor' ? 'decor' : key === 'worktops');
    }
  }
}
