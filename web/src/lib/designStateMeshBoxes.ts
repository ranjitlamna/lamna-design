import type { DesignState, Module, Space } from '@lamna/types';
import { collectFloorRollouts, collectRooms, moduleCarcassCenterYMm, orientedCustomBodyMesh, modulePlanCenter, panelsOf, wardrobeBoard } from '@lamna/parametric';

export interface DesignMeshBox {
  geometry?: Module['importMeshGeometry'];
  moduleId: string;
  partName: string;
  /** Panel centre in module-local mm (carcass frame). */
  origin: [number, number, number];
  boxSize: [number, number, number];
  /** Plan centre of the module, mm (x, plan-y). */
  planCenter: [number, number];
  yawDeg: number;
  /** Floor elevation added on export, mm. Top-level rooms are 0. */
  elevationMm: number;
  /** Carcass centre above the floor, mm. */
  carcassCenterYMm: number;
  material: string;
}

function roomsAtElevation(state: DesignState): Array<{ room: Space; elevationMm: number }> {
  const elevations = new Map<string, number>();
  for (const floor of collectFloorRollouts(state)) {
    for (const room of floor.rooms) elevations.set(room.id, floor.elevationMm ?? 0);
  }
  return collectRooms(state).map(room => ({ room, elevationMm: elevations.get(room.id) ?? 0 }));
}

function boxesForModule(mod: Module, room: Space, elevationMm: number): DesignMeshBox[] {
  const yawDeg = mod.orientation ?? 0;
  const centre = modulePlanCenter(mod);
  const planCenter: [number, number] = [centre.x, centre.y];
  const style = room.moduleStyles?.find(item => item.moduleId === mod.id);
  const carcassCenterYMm = moduleCarcassCenterYMm(mod, style);
  const geometry = orientedCustomBodyMesh(mod);
  if (geometry) return [{
    moduleId: mod.id, partName: mod.displayName ?? mod.type, origin: [0, 0, 0],
    boxSize: [mod.width, mod.height, mod.depth], planCenter, yawDeg: 0,
    elevationMm, carcassCenterYMm, material: mod.material, geometry,
  }];
  const inserts = (room.wardrobeInternals ?? []).flatMap(insert => {
    const board = insert.moduleId === mod.id && wardrobeBoard(mod, insert, style);
    return board ? [{ ...board, name: insert.kind }] : [];
  });
  return [...panelsOf(mod, undefined, { style }), ...inserts].map((s) => ({
    partName: s.name,
    moduleId: mod.id,
    origin: s.origin,
    boxSize: s.boxSize,
    planCenter,
    yawDeg,
    elevationMm,
    carcassCenterYMm,
    material: s.material,
  }));
}

/** Client mesh list from parametric solids (no Blender). Includes `floors[].rooms`. */
export function designStateMeshBoxes(state: DesignState): DesignMeshBox[] {
  const out: DesignMeshBox[] = [];
  for (const { room, elevationMm } of roomsAtElevation(state)) {
    for (const mod of room.modules ?? []) out.push(...boxesForModule(mod, room, elevationMm));
  }
  return out;
}
