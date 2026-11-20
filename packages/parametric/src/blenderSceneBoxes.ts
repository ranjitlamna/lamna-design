import type { Module } from '@lamna/types';
import {
  moduleCarcassCenterYMm,
  resolveCabinetStack,
  type CabinetStackStyle,
} from './cabinetStack.js';
import { panelsOf, type PanelSolid } from './panelsOf.js';

/** Box list understood by `server/scripts/blender-render.py`. */
export interface BlenderSceneBox {
  x: number;
  z: number;
  width: number;
  height: number;
  depth: number;
  rotation?: number;
  color?: string;
  materialName?: string;
  /** Vertical centre in mm. Omit to sit the box on the floor (`height/2`). */
  y?: number;
}

function rotatePlan(dx: number, dz: number, deg: number): { x: number; z: number } {
  const rad = (deg * Math.PI) / 180;
  const c = Math.cos(rad);
  const s = Math.sin(rad);
  return { x: dx * c - dz * s, z: dx * s + dz * c };
}

/** Plan area (mm²) of a massing polygon or the top of an imported mesh. */
export function moduleFootprintMm2(mod: Module): number | null {
  const poly = mod.massingProfile?.kind === 'polygon' ? mod.massingProfile.uvPoints : undefined;
  if (poly && poly.length >= 3) {
    let a = 0;
    for (let i = 0; i < poly.length; i++) {
      const p = poly[i]!;
      const q = poly[(i + 1) % poly.length]!;
      a += p.u * q.v - q.u * p.v;
    }
    const area = Math.abs(a) / 2;
    if (area > 1) return area;
  }
  const pos = mod.importMeshGeometry?.positions;
  if (pos && pos.length >= 9) {
    let a = 0;
    for (let i = 0; i + 8 < pos.length; i += 9) {
      const ax = pos[i]!;
      const ay = pos[i + 1]!;
      const az = pos[i + 2]!;
      const bx = pos[i + 3]!;
      const by = pos[i + 4]!;
      const bz = pos[i + 5]!;
      const cx = pos[i + 6]!;
      const cy = pos[i + 7]!;
      const cz = pos[i + 8]!;
      const ny = (bz - az) * (cx - ax) - (bx - ax) * (cz - az);
      if (ny > 0) a += ny / 2;
    }
    const mm2 = a * 1e6;
    if (mm2 > 1) return mm2;
  }
  return null;
}

function footprintBox(mod: Module, areaMm2: number): BlenderSceneBox {
  const side = Math.sqrt(areaMm2);
  const rotation = mod.orientation ?? 0;
  return {
    x: mod.x + (mod.width - side) / 2,
    z: mod.y + (mod.depth - side) / 2,
    width: side,
    height: mod.height,
    depth: side,
    ...(rotation ? { rotation } : {}),
    materialName: typeof mod.material === 'string' ? mod.material : undefined,
  };
}

function aabbBox(mod: Module): BlenderSceneBox {
  const rotation = mod.orientation ?? 0;
  return {
    x: mod.x,
    z: mod.y,
    width: mod.width,
    height: mod.height,
    depth: mod.depth,
    ...(rotation ? { rotation } : {}),
    materialName: typeof mod.material === 'string' ? mod.material : undefined,
  };
}

function solidToBox(mod: Module, s: PanelSolid, carcassCenterYMm: number): BlenderSceneBox {
  const yaw = mod.orientation ?? 0;
  const cx = mod.x + mod.width / 2;
  const cz = mod.y + mod.depth / 2;
  const rot = rotatePlan(s.origin[0], s.origin[2], yaw);
  const w = s.boxSize[0];
  const h = s.boxSize[1];
  const d = s.boxSize[2];
  return {
    x: cx + rot.x - w / 2,
    z: cz + rot.z - d / 2,
    width: w,
    height: h,
    depth: d,
    ...(yaw ? { rotation: yaw } : {}),
    materialName: s.material,
    y: carcassCenterYMm + s.origin[1],
  };
}

/**
 * One Blender box per compiled panel, so CPU-preview / EEVEE match `panelsOf`.
 * Massing and CSG imports stay a single AABB (no triangle soup in the script).
 */
export function moduleToBlenderBoxes(mod: Module, style?: CabinetStackStyle): BlenderSceneBox[] {
  if (mod.type === 'massing' || mod.importMeshGeometry) {
    const area = moduleFootprintMm2(mod);
    return [area ? footprintBox(mod, area) : aabbBox(mod)];
  }
  const stack = resolveCabinetStack(mod, style);
  const solids = panelsOf(mod, undefined, { style });
  if (!solids.length) return [aabbBox(mod)];
  const center = moduleCarcassCenterYMm(mod, style);
  const boxes = solids.map((s) => solidToBox(mod, s, center));
  const yaw = mod.orientation ?? 0;
  if (stack.skirtingMm > 0 && stack.rule !== 'includes-skirting') {
    boxes.push({
      x: mod.x,
      z: mod.y,
      width: mod.width,
      height: stack.skirtingMm,
      depth: mod.depth,
      ...(yaw ? { rotation: yaw } : {}),
      materialName: 'skirting',
      y: stack.floorTileMm + stack.skirtingMm / 2,
    });
  }
  if (stack.countertopMm > 0) {
    boxes.push({
      x: mod.x,
      z: mod.y,
      width: mod.width,
      height: stack.countertopMm,
      depth: mod.depth,
      ...(yaw ? { rotation: yaw } : {}),
      materialName: mod.countertopSpec?.material ?? 'countertop',
      y: stack.carcassTopMm + stack.countertopMm / 2,
    });
  }
  return boxes;
}

/** Coerce a loose DesignState module record into a {@link Module} for compile. */
export function looseRecordToModule(m: Record<string, unknown>): Module {
  const type = typeof m.type === 'string' ? m.type : 'base';
  return {
    id: String(m.id ?? 'mod'),
    type: type as Module['type'],
    x: Number(m.x ?? 0),
    y: Number(m.y ?? 0),
    width: Number(m.width ?? 600),
    height: Number(m.height ?? 720),
    depth: Number(m.depth ?? 580),
    thick: Number(m.thick ?? 18),
    shelves: Number(m.shelves ?? 0),
    drawers: Number(m.drawers ?? 0),
    material: typeof m.material === 'string' ? m.material : 'White Laminate',
    orientation: Number(m.orientation ?? m.rotation ?? 0),
    catalogItemId: typeof m.catalogItemId === 'string' ? m.catalogItemId : undefined,
    countertopSpec:
      m.countertopSpec && typeof m.countertopSpec === 'object'
        ? (m.countertopSpec as Module['countertopSpec'])
        : undefined,
    customPanelsRaw: Array.isArray(m.customPanelsRaw)
      ? (m.customPanelsRaw as Module['customPanelsRaw'])
      : undefined,
    customPanels: Array.isArray(m.customPanels) ? (m.customPanels as Module['customPanels']) : undefined,
    customParameterValues:
      m.customParameterValues && typeof m.customParameterValues === 'object'
        ? (m.customParameterValues as Module['customParameterValues'])
        : undefined,
    shutterFace: m.shutterFace as Module['shutterFace'],
    importMeshGeometry: m.importMeshGeometry as Module['importMeshGeometry'],
    faceFinish: m.faceFinish as Module['faceFinish'],
  };
}
