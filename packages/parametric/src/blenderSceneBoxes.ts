import type { Module, ModuleStyle, WardrobeInternal } from '@lamna/types';
import {
  moduleCarcassCenterYMm,
  resolveCabinetStack,
  type CabinetStackStyle,
} from './cabinetStack.js';
import { orientedCustomBodyMesh, type CustomBodyMesh } from './customBodyMesh.js';
import { modulePlanCenter } from './worktop.js';
import { lCornerExtents } from './carcassConstruction.js';
import { wardrobeBoard } from './wardrobeBoard.js';
import { rightHandHinge } from './hardwareMachining.js';
import { panelsOf, type PanelSolid } from './panelsOf.js';
import { shutterFaceSurfaces } from './shutterFace.js';

/** Box list understood by `server/scripts/blender-render.py`. */
export interface BlenderSceneBox {
  geometry?: CustomBodyMesh;
  x: number;
  z: number;
  width: number;
  height: number;
  depth: number;
  rotation?: number;
  color?: string;
  metallic?: number;
  roughness?: number;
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

function solidToBox(mod: Module, s: Pick<PanelSolid, 'origin' | 'boxSize' | 'material'>, carcassCenterYMm: number): BlenderSceneBox {
  const yaw = mod.orientation ?? 0;
  const { x: cx, y: cz } = modulePlanCenter(mod);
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
 * Authored massing and imported meshes retain their vertices and triangles.
 */
export function moduleToBlenderBoxes(mod: Module, style?: CabinetStackStyle & Partial<Pick<ModuleStyle, 'pull' | 'leaves' | 'doorStyle'>>, includeCountertop = true, inserts: WardrobeInternal[] = []): BlenderSceneBox[] {
  const geometry = orientedCustomBodyMesh(mod);
  if (geometry) {
    const center = modulePlanCenter(mod);
    const y = moduleCarcassCenterYMm(mod, style);
    return [{ ...aabbBox(mod), x: center.x - mod.width / 2, z: center.y - mod.depth / 2,
      ...(y !== mod.height / 2 ? { y } : {}), geometry, rotation: 0 }];
  }
  const stack = resolveCabinetStack(mod, style);
  const solids = panelsOf(mod, undefined, { style });
  if (!solids.length) return [aabbBox(mod)];
  const center = moduleCarcassCenterYMm(mod, style);
  const boxes = solids.map((s) => solidToBox(mod, s, center));
  for (const solid of solids) {
    for (const face of shutterFaceSurfaces(solid, solid.material)) {
      const box = solidToBox(mod, solid, center);
      const positions = face.geometry.positions.slice();
      for (let i = 0; i < positions.length; i += 3) {
        const rotated = rotatePlan(positions[i]!, positions[i + 2]!, mod.orientation ?? 0);
        positions[i] = rotated.x;
        positions[i + 2] = rotated.z;
      }
      boxes.push({ ...box, rotation: 0, materialName: face.material, geometry: { ...face.geometry, positions } });
    }
  }
  let leafIndex = 0;
  for (const front of solids) {
    if (!front.frontKey) continue;
    const index = leafIndex++;
    const leaf = style?.leaves?.[index];
    if (front.frontKey.startsWith('sliding-') && !leaf?.pull) continue;
    const pull = { ...style?.pull, ...leaf?.pull };
    if (pull.kind === 'none' || style?.doorStyle === 'open') continue;
    const [width, height, thick] = front.boxSize;
    const length = Math.min(pull.size ?? 128, Math.min(width, height) - 40);
    if (length <= 0) continue;
    const drawer = front.role === 'drawer-front' || leaf?.isDrawer;
    const knob = pull.kind === 'knob';
    const flush = pull.kind === 'recessed' || pull.kind === 'finger';
    const size: [number, number, number] = knob ? [26,26,22] : [drawer ? length : 12, drawer ? 12 : length, flush ? 5 : 18];
    const right = rightHandHinge(leaf?.hingeSide, index);
    const x = drawer ? 0 : (right ? -1 : 1) * Math.max(0,width/2 - 25);
    const y = pull.position === 'top' ? height/2 - 60 : pull.position === 'bottom' ? 60 - height/2 : 0;
    const material = pull.finish ?? 'satin';
    const box = solidToBox(mod, { material, boxSize: size,
      origin: [front.origin[0] + x, front.origin[1] + y, front.origin[2] + (thick + size[2])/2] }, center);
    boxes.push({ ...box, color: material === 'brass' ? '#c5a572' : material === 'black' ? '#151517' : '#a5abb2',
      metallic: 0.75, roughness: material === 'polished' ? 0.18 : 0.38 });
  }
  for (const insert of inserts) {
    const board = wardrobeBoard(mod, insert, style);
    if (board) boxes.push(solidToBox(mod, board, center));
  }
  const yaw = mod.orientation ?? 0;
  const ext = lCornerExtents(mod);
  const addSlab = (x: number, z: number, width: number, depth: number, height: number, y: number, materialName: string) => {
    const p = rotatePlan(x + width / 2, z + depth / 2, yaw);
    boxes.push({ x: mod.x + p.x - width / 2, z: mod.y + p.z - depth / 2,
      width, height, depth, y, materialName, ...(yaw ? { rotation: yaw } : {}) });
  };
  if (!solids.some(s => s.name.includes('Skirting')) && stack.skirtingMm > 0 && stack.rule !== 'includes-skirting') {
    addSlab(0, 0, mod.width, Math.max(20, mod.depth - stack.skirtingRecessMm), stack.skirtingMm,
      stack.floorTileMm + stack.skirtingMm / 2, mod.skirtingSpec?.material ?? 'skirting');
  }
  if (includeCountertop && stack.countertopMm > 0) {
    const y = stack.carcassTopMm + stack.countertopMm / 2;
    const material = mod.countertopSpec?.material ?? 'countertop';
    addSlab(0, 0, mod.width, ext?.leg ?? mod.depth, stack.countertopMm, y, material);
    if (ext) addSlab(0, ext.leg, ext.leg, ext.spanY - ext.leg, stack.countertopMm, y, material);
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
    drawerFrontGapMm: typeof m.drawerFrontGapMm === 'number' ? m.drawerFrontGapMm : undefined,
    hingedShutterCount: m.hingedShutterCount === 1 || m.hingedShutterCount === 2 ? m.hingedShutterCount : undefined,
    material: typeof m.material === 'string' ? m.material : 'White Laminate',
    mountBottomMm: typeof m.mountBottomMm === 'number' ? m.mountBottomMm : undefined,
    orientation: Number(m.orientation ?? m.rotation ?? 0),
    catalogItemId: typeof m.catalogItemId === 'string' ? m.catalogItemId : undefined,
    countertopSpec:
      m.countertopSpec && typeof m.countertopSpec === 'object'
        ? (m.countertopSpec as Module['countertopSpec'])
        : undefined,
    skirtingSpec: m.skirtingSpec && typeof m.skirtingSpec === 'object' ? m.skirtingSpec as Module['skirtingSpec'] : undefined,
    customPanelsRaw: Array.isArray(m.customPanelsRaw)
      ? (m.customPanelsRaw as Module['customPanelsRaw'])
      : undefined,
    customPanels: Array.isArray(m.customPanels) ? (m.customPanels as Module['customPanels']) : undefined,
    customParameterValues:
      m.customParameterValues && typeof m.customParameterValues === 'object'
        ? (m.customParameterValues as Module['customParameterValues'])
        : undefined,
    massingPitchDeg: typeof m.massingPitchDeg === 'number' ? m.massingPitchDeg : undefined,
    massingRollDeg: typeof m.massingRollDeg === 'number' ? m.massingRollDeg : undefined,
    massingProfile: m.massingProfile as Module['massingProfile'],
    backThickMm: typeof m.backThickMm === 'number' ? m.backThickMm : undefined,
    backOffsetMm: typeof m.backOffsetMm === 'number' ? m.backOffsetMm : undefined,
    backJoint: m.backJoint as Module['backJoint'],
    shutterFace: m.shutterFace as Module['shutterFace'],
    importMeshGeometry: m.importMeshGeometry as Module['importMeshGeometry'],
    faceFinish: m.faceFinish as Module['faceFinish'],
    frontFinishes: m.frontFinishes as Module['frontFinishes'],
    panelFinishes: m.panelFinishes as Module['panelFinishes'],
    slidingFront: m.slidingFront as Module['slidingFront'],
  };
}
