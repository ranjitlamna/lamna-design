import type { DesignState, Space } from '@lamna/types';

export type QaGeometryRoom = {
  id: string;
  /** `null` for top-level `state.rooms`, otherwise the owning `floors[].id`. */
  floorId: string | null;
  walls: { id: string; start: { x: number; y: number }; end: { x: number; y: number }; thickness?: number; height?: number }[];
  constraints: { id: string; kind: string; refs: string[]; value?: number }[];
  modules: {
    id: string;
    type: string;
    x: number;
    y: number;
    width: number;
    height: number;
    depth: number;
    orientation: number;
    material?: string;
  }[];
};

function roomSnap(r: Space, floorId: string | null): QaGeometryRoom {
  return {
    id: r.id,
    floorId,
    walls: (r.walls ?? []).map((w) => ({
      id: w.id,
      start: { x: w.start.x, y: w.start.y },
      end: { x: w.end.x, y: w.end.y },
      thickness: w.thickness,
      height: w.height,
    })),
    constraints: (r.constraints ?? []).map((c) => ({
      id: c.id,
      kind: c.kind,
      refs: [...c.refs],
      value: c.value,
    })),
    modules: (r.modules ?? []).map((m) => ({
      id: m.id,
      type: m.type,
      x: m.x,
      y: m.y,
      width: m.width,
      height: m.height,
      depth: m.depth,
      orientation: m.orientation ?? 0,
      material: m.material,
    })),
  };
}

/** Plain-JSON wall/constraint/module geometry for assertions (read-only copy). */
export function designGeometrySnapshot(state: DesignState): { activeFloorId: string | null; rooms: QaGeometryRoom[] } {
  return {
    activeFloorId: state.activeFloorId ?? null,
    rooms: [
      ...(state.rooms ?? []).map((r) => roomSnap(r, null)),
      ...(state.floors ?? []).flatMap((f) => f.rooms.map((r) => roomSnap(r, f.id))),
    ],
  };
}
