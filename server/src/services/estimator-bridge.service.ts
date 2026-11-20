import { randomUUID } from 'node:crypto';
import type { DesignState, Door, Module, Point2D, Space, Wall, WindowOpening } from '@lamna/types';
import { DEFAULT_LAYERS, DesignStateSchema } from '@lamna/types';
import { smartPlace } from '@lamna/parametric';

/** Plus `toLamnaDesignStateV1` wire shape (walls use `a`/`b`, not start/end). */
export interface EstimatorStateV1 {
  schemaVersion?: number;
  units?: string;
  walls?: Array<{
    id?: string;
    a: [number, number];
    b: [number, number];
    thicknessMm?: number;
  }>;
  rooms?: Array<{
    id?: string;
    label?: string;
    boundaryMm?: [number, number][];
    areaM2?: number | null;
  }>;
}

export interface CabinetLineInput {
  moduleName: string;
  quantity: number;
  roomLabel?: string;
}

export type DesignAiPatch =
  | { op: 'addModule'; roomId: string; module: Module }
  | { op: 'addWall'; roomId: string; wall: Wall }
  | { op: 'addDoor'; roomId: string; door: Door }
  | { op: 'addWindow'; roomId: string; window: WindowOpening };

const KITCHEN_LINES: CabinetLineInput[] = [
  { moduleName: 'Kitchen base (std)', quantity: 4 },
  { moduleName: 'Kitchen wall (std)', quantity: 3 },
  { moduleName: 'Kitchen tall unit', quantity: 1 },
];

const MODULE_TEMPLATES: Record<
  string,
  Pick<Module, 'type' | 'width' | 'depth' | 'height'>
> = {
  'kitchen base (std)': { type: 'base', width: 600, depth: 580, height: 720 },
  'kitchen wall (std)': { type: 'wall', width: 600, depth: 350, height: 720 },
  'kitchen tall unit': { type: 'base', width: 600, depth: 580, height: 2100 },
  'wardrobe 2-door': { type: 'custom', width: 900, depth: 600, height: 2100 },
  'wardrobe 3-door': { type: 'custom', width: 1350, depth: 600, height: 2100 },
  'tv unit': { type: 'custom', width: 1800, depth: 450, height: 450 },
};

const DEFAULT_MATERIAL = 'BWR Ply';
const DEFAULT_THICK = 18;
const PLACE_GAP_MM = 50;

export function normRoomKey(s: string): string {
  return s.trim().toLowerCase();
}

function resolveTemplate(moduleName: string): Pick<Module, 'type' | 'width' | 'depth' | 'height'> {
  return (
    MODULE_TEMPLATES[normRoomKey(moduleName)] ?? {
      type: 'base',
      width: 600,
      depth: 580,
      height: 720,
    }
  );
}

export function convertWalls(v1: EstimatorStateV1): Wall[] {
  return (v1.walls ?? []).map((w, i) => ({
    id: w.id ?? `w-${i}`,
    start: { x: w.a[0], y: w.a[1] },
    end: { x: w.b[0], y: w.b[1] },
    height: 2750,
    thickness: w.thicknessMm ?? 100,
  }));
}

function roomCategory(label: string | undefined): Space['category'] {
  const k = normRoomKey(label ?? '');
  if (k.includes('kitchen')) return 'kitchen';
  if (k.includes('bed')) return 'bedroom';
  if (k.includes('bath')) return 'bath';
  if (k.includes('living')) return 'living';
  if (k.includes('dining')) return 'dining';
  return 'other';
}

function polygonCentroid(pts: [number, number][]): Point2D | null {
  if (pts.length < 3) return null;
  let a = 0;
  let cx = 0;
  let cy = 0;
  for (let i = 0; i < pts.length; i++) {
    const [x0, y0] = pts[i]!;
    const [x1, y1] = pts[(i + 1) % pts.length]!;
    const cross = x0 * y1 - x1 * y0;
    a += cross;
    cx += (x0 + x1) * cross;
    cy += (y0 + y1) * cross;
  }
  if (Math.abs(a) < 1e-6) return null;
  a *= 0.5;
  return { x: cx / (6 * a), y: cy / (6 * a) };
}

function wallMidpoint(w: Wall): Point2D {
  return { x: (w.start.x + w.end.x) / 2, y: (w.start.y + w.end.y) / 2 };
}

function wallLength(w: Wall): number {
  return Math.hypot(w.end.x - w.start.x, w.end.y - w.start.y);
}

function pickLongestWall(walls: Wall[]): Wall | undefined {
  if (!walls.length) return undefined;
  return walls.reduce((best, w) => (wallLength(w) > wallLength(best) ? w : best));
}

function pointAlongWall(w: Wall, t: number): Point2D {
  return {
    x: w.start.x + (w.end.x - w.start.x) * t,
    y: w.start.y + (w.end.y - w.start.y) * t,
  };
}

function makeModule(
  template: Pick<Module, 'type' | 'width' | 'depth' | 'height'>,
  position: Point2D,
  orientation: number
): Module {
  return {
    id: randomUUID(),
    type: template.type,
    x: position.x,
    y: position.y,
    width: template.width,
    depth: template.depth,
    height: template.height,
    thick: DEFAULT_THICK,
    shelves: template.type === 'wall' ? 0 : 1,
    drawers: 0,
    material: DEFAULT_MATERIAL,
    orientation,
  };
}

/** Match cabinet lines to a room by label (fuzzy contains). */
export function groupCabinetLinesByRoom(
  rooms: Array<{ id: string; name: string }>,
  lines: CabinetLineInput[]
): Map<string, CabinetLineInput[]> {
  const byRoom = new Map<string, CabinetLineInput[]>();
  const unassigned: CabinetLineInput[] = [];

  for (const line of lines) {
    const label = line.roomLabel?.trim();
    if (!label) {
      unassigned.push(line);
      continue;
    }
    const key = normRoomKey(label);
    const match = rooms.find(
      (r) => normRoomKey(r.name) === key || normRoomKey(r.name).includes(key) || key.includes(normRoomKey(r.name))
    );
    if (match) {
      const cur = byRoom.get(match.id) ?? [];
      cur.push(line);
      byRoom.set(match.id, cur);
    } else {
      unassigned.push(line);
    }
  }

  if (unassigned.length && rooms[0]) {
    const cur = byRoom.get(rooms[0].id) ?? [];
    byRoom.set(rooms[0].id, [...cur, ...unassigned]);
  }
  return byRoom;
}

/**
 * Place cabinet SKU lines into one room using smartPlacement along the longest wall.
 */
export function autoPlaceCabinetLinesInRoom(
  room: Pick<Space, 'walls' | 'modules'>,
  lines: CabinetLineInput[],
  anchor?: Point2D | null
): Module[] {
  const placed: Module[] = [];
  const walls = room.walls;
  const dropAnchor =
    anchor ??
    (walls.length ? wallMidpoint(pickLongestWall(walls)!) : { x: 0, y: 0 });
  const longest = pickLongestWall(walls);
  let slotIndex = 0;
  const scratchModules = [...room.modules];

  for (const line of lines) {
    const qty = Math.max(0, Math.min(50, Math.floor(line.quantity)));
    if (qty === 0) continue;
    const template = resolveTemplate(line.moduleName);
    for (let q = 0; q < qty; q++) {
      let drop = dropAnchor;
      if (longest && wallLength(longest) > template.width) {
        const usable = wallLength(longest) - template.width;
        const step = template.width + PLACE_GAP_MM;
        const offset = Math.min(usable, slotIndex * step);
        const t = usable > 0 ? offset / wallLength(longest) : 0.5;
        drop = pointAlongWall(longest, Math.min(0.95, Math.max(0.05, t)));
        slotIndex += 1;
      } else {
        // No wall to snap to — lay modules out in a row from the anchor so
        // multiple units never stack on the exact same point.
        drop = {
          x: dropAnchor.x + slotIndex * (template.width + PLACE_GAP_MM),
          y: dropAnchor.y,
        };
        slotIndex += 1;
      }
      const result = smartPlace({
        drop,
        width: template.width,
        depth: template.depth,
        walls,
        modules: scratchModules,
        defaultOrientation: 0,
      });
      const mod = makeModule(template, result.position, result.orientation);
      scratchModules.push(mod);
      placed.push(mod);
    }
  }
  return placed;
}

/** Plan kitchen auto-layout patches for an open design room. */
export function planAutoLayoutKitchen(
  state: DesignState,
  roomId: string
): DesignAiPatch[] {
  const room = state.rooms.find((r) => r.id === roomId);
  if (!room) return [];
  if (room.walls.length === 0) return [];
  const mods = autoPlaceCabinetLinesInRoom(room, KITCHEN_LINES);
  return mods.map((module) => ({ op: 'addModule', roomId, module }));
}

/**
 * Convert Plus estimator v1 state + optional cabinet lines into a full DesignState
 * with smartPlacement auto-furnish per matched room.
 */
export function buildDesignStateFromEstimator(
  v1: EstimatorStateV1,
  opts: { drawingId?: number; cabinetLines?: CabinetLineInput[] } = {}
): DesignState {
  const walls = convertWalls(v1);
  const v1Rooms = v1.rooms ?? [];
  const primaryLabel = v1Rooms[0]?.label ?? 'Room 1';

  const rooms: DesignState['rooms'] =
    v1Rooms.length > 0
      ? v1Rooms.map((r, i) => ({
          id: r.id ?? `room-${i}`,
          name: r.label?.trim() || `Room ${i + 1}`,
          walls: i === 0 ? walls : [],
          modules: [],
          category: roomCategory(r.label),
        }))
      : [
          {
            id: 'room-0',
            name: primaryLabel,
            walls,
            modules: [],
            category: roomCategory(primaryLabel),
          },
        ];

  const lines = opts.cabinetLines ?? [];
  const grouped = groupCabinetLinesByRoom(
    rooms.map((r) => ({ id: r.id, name: r.name })),
    lines
  );

  for (const room of rooms) {
    const roomLines = grouped.get(room.id);
    if (!roomLines?.length) continue;
    const v1Room = v1Rooms.find((vr, i) => (vr.id ?? `room-${i}`) === room.id);
    const boundary = v1Room?.boundaryMm;
    const anchor =
      (boundary?.length ? polygonCentroid(boundary) : null) ??
      (room.walls.length ? wallMidpoint(pickLongestWall(room.walls)!) : null);
    room.modules.push(...autoPlaceCabinetLinesInRoom(room, roomLines, anchor));
  }

  const name =
    opts.drawingId != null
      ? `Estimator drawing #${opts.drawingId}`
      : `Estimator ${primaryLabel}`;

  const state: DesignState = {
    designName: name,
    rooms,
    layers: DEFAULT_LAYERS,
  };
  return DesignStateSchema.parse(state);
}
