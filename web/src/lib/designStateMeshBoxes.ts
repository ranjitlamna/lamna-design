import type { DesignState, Module, Space } from '@lamna/types';
import { moduleCarcassCenterYMm, moduleFootprintMm2, panelsOf } from '@lamna/parametric';

export interface DesignMeshBox {
  moduleId: string;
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
  const out: Array<{ room: Space; elevationMm: number }> = [];
  const seen = new Set<string>();
  const push = (room: Space, elevationMm: number) => {
    if (seen.has(room.id)) return;
    seen.add(room.id);
    out.push({ room, elevationMm });
  };
  for (const room of state.rooms ?? []) push(room, 0);
  for (const floor of state.floors ?? []) {
    const elev = floor.elevation ?? 0;
    for (const room of floor.rooms ?? []) push(room, elev);
  }
  return out;
}

function boxesForModule(mod: Module, elevationMm: number): DesignMeshBox[] {
  const yawDeg = mod.orientation ?? 0;
  const planCenter: [number, number] = [mod.x + mod.width / 2, mod.y + mod.depth / 2];
  const footprint = moduleFootprintMm2(mod);
  if (footprint && (mod.type === 'massing' || mod.importMeshGeometry)) {
    const side = Math.sqrt(footprint);
    return [
      {
        moduleId: mod.id,
        origin: [0, 0, 0],
        boxSize: [side, mod.height, side],
        planCenter,
        yawDeg,
        elevationMm,
        carcassCenterYMm: mod.height / 2,
        material: typeof mod.material === 'string' ? mod.material : 'massing',
      },
    ];
  }
  const carcassCenterYMm = moduleCarcassCenterYMm(mod);
  return panelsOf(mod).map((s) => ({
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
    for (const mod of room.modules ?? []) out.push(...boxesForModule(mod, elevationMm));
  }
  return out;
}
