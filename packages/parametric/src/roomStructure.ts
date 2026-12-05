import type { Space } from '@lamna/types';

export type StructureRenderBox = {
  id: string;
  kind: 'column' | 'beam';
  x: number;
  y: number;
  z: number;
  width: number;
  height: number;
  depth: number;
  rotation: number;
  paintColor?: string;
};

export const ROOM_STRUCTURE_COLOR = '#94a3b8';
export const ROOM_CEILING_PAINT_COLOR = '#f8f6f2';

/** Centred boxes in plan millimetres, with Y as height above finished floor. */
export function roomStructureBoxes(room: Pick<Space, 'columns' | 'beams' | 'structurePaintColor'>, ceilingMm: number): StructureRenderBox[] {
  const finish = room.structurePaintColor ? { paintColor: room.structurePaintColor } : {};
  const columns: StructureRenderBox[] = (room.columns ?? []).filter(col => !col.hidden).map(col => ({
    id: col.id, kind: 'column', x: col.x + col.width / 2, y: col.height / 2, z: col.y + col.depth / 2,
    width: col.width, height: col.height, depth: col.depth, rotation: 0, ...finish,
  }));
  const beams: StructureRenderBox[] = (room.beams ?? []).flatMap(beam => {
    const dx = beam.end.x - beam.start.x, dz = beam.end.y - beam.start.y;
    const length = Math.hypot(dx, dz);
    if (beam.hidden || length < 1e-6) return [];
    return [{
      id: beam.id, kind: 'beam', x: beam.start.x + dx / 2, y: ceilingMm - beam.height / 2,
      z: beam.start.y + dz / 2, width: length, height: beam.height, depth: beam.width,
      rotation: Math.atan2(dz, dx) * 180 / Math.PI, ...finish,
    }];
  });
  return [...columns, ...beams];
}
