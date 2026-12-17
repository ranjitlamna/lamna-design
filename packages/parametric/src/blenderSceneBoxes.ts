import type { CabinetGlassCoating, Module, ModuleStyle, WardrobeInternal } from '@lamna/types';
import { ModuleSchema } from '@lamna/types';
import {
  moduleCarcassCenterYMm,
  resolveCabinetStack,
  wallMounted,
  type CabinetStackStyle,
} from './cabinetStack.js';
import { customBodySmoothAngle, customBodyStockVeneer, meshCornerNormals, orientedCustomBodyMesh, type RenderBodyMesh } from './customBodyMesh.js';
import { modulePlanCenter } from './worktop.js';
import { lCornerExtents } from './carcassConstruction.js';
import { supportsClearWardrobeShelf, wardrobeBoard, wardrobeRail, wardrobeRailFinish } from './wardrobeBoard.js';
import { rightHandHinge } from './hardwareMachining.js';
import { cabinetPresentationPanels, panelsOf, panelEdgeBandSurface, panelFinishKey, panelInnerFace, type PanelSolid } from './panelsOf.js';
import { shutterFaceSurfaces, shutterRouteCutters, type ShutterRouterBit } from './shutterFace.js';
import { cabinetPanelSurface, cabinetRoughnessMapRange, colorForMaterialName, panelPhotoAnchor, stockSurface, worktopRenderRoughness } from './materialAppearance.js';
import { cabinetGlassParts, reededGlassMesh } from './cabinetGlass.js';

/** Box list understood by `server/scripts/blender-render.py`. */
export interface BlenderSceneBox {
  shutterRoutes?: ShutterRouterBit[];
  routedCore?: string;
  sample?: import('@lamna/types').PanelSample;
  cabinetFront?: true;
  cabinetGlass?: true;
  cabinetGlassThicknessMm?: number;
  wardrobeRail?: true;
  cabinetGlassTint?: string;
  cabinetGlassRoughness?: number;
  cabinetGlassCoating?: CabinetGlassCoating;
  automaticCountertop?: true;
  photoAnchor?: [number, number];
  oakStockUvOrigin?: [number, number];
  walnutStockUvOrigin?: [number, number];
  verticalOakGrain?: true;
  geometry?: RenderBodyMesh;
  x: number;
  z: number;
  width: number;
  height: number;
  depth: number;
  rotation?: number;
  color?: string;
  metallic?: number;
  roughness?: number;
  cabinetRoughnessRange?: [number, number];
  clearcoat?: number;
  coatRoughness?: number;
  coatFollowsBaseNormal?: true;
  surfaceRelief?: 'hpl-suede';
  cornerRadiusMm?: number;
  horizontalBrush?: true;
  materialName?: string;
  localMaterialId?: string;
  laminateMasterId?: number;
  innerFace?: { index: number; id?: number; localMaterialId?: string; name: string; roughness?: number; metalness?: number; clearcoat?: number; coatRoughness?: number; coatFollowsBaseNormal?: true; surfaceRelief?: 'hpl-suede'; cabinetRoughnessRange?: [number, number] };
  backPanelFilter?: { index: number; tint: string };
  edgeBand?: NonNullable<ReturnType<typeof panelEdgeBandSurface>> & { roughness?: number; clearcoat?: number };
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
    localMaterialId: mod.localMaterialId,
  };
}

function solidToBox(mod: Module, s: Pick<PanelSolid, 'origin' | 'boxSize' | 'material' | 'panelMaterials'> & Partial<Omit<PanelSolid, 'origin' | 'boxSize' | 'material' | 'panelMaterials'>>, carcassCenterYMm: number): BlenderSceneBox {
  const yaw = mod.orientation ?? 0;
  const { x: cx, y: cz } = modulePlanCenter(mod);
  const rot = rotatePlan(s.origin[0], s.origin[2], yaw);
  const inner = s.panelMaterials?.inner;
  const panelKey = s.id && s.moduleId ? panelFinishKey({ id: s.id, moduleId: s.moduleId }) : undefined;
  const sheen = panelKey ? mod.panelSheen?.[panelKey] : undefined;
  const sample = panelKey ? mod.panelSamples?.[panelKey] : undefined;
  const outerId = s.panelMaterials?.outer?.id ?? (s.localMaterialId ? undefined : inner?.id);
  const cabinetFront = s.role === 'shutter' || s.role === 'drawer-front';
  const surface = cabinetPanelSurface(s.material, sheen?.outer, outerId, cabinetFront && !s.localMaterialId);
  const roughnessRange = (cabinetFront || outerId || s.localMaterialId) && sheen?.outer && surface
    ? cabinetRoughnessMapRange(surface.roughness) : undefined;
  const innerName = inner?.name ?? s.material;
  const innerId = inner?.id ?? s.panelMaterials?.outer?.id;
  const innerSheen = sheen?.inner ?? (!inner ? sheen?.outer : undefined);
  const innerSurface = cabinetPanelSurface(innerName, innerSheen, inner?.id ?? outerId, cabinetFront && !s.localMaterialId);
  const innerRoughnessRange = (innerId || (!outerId && (cabinetFront || s.localMaterialId))) && innerSheen && innerSurface
    ? cabinetRoughnessMapRange(innerSurface.roughness) : undefined;
  const index = s.role && panelInnerFace(s.role, s.boxSize);
  const innerTint = panelKey === 'back' ? mod.backPanelInnerTint : undefined;
  const w = s.boxSize[0];
  const h = s.boxSize[1];
  const d = s.boxSize[2];
  const edgeBand = s.thicknessAxis && s.f !== undefined && s.b !== undefined && s.l !== undefined && s.r !== undefined
    ? panelEdgeBandSurface({ ...s, thicknessAxis: s.thicknessAxis, f: s.f, b: s.b, l: s.l, r: s.r }) : undefined;
  const edgeSurface = edgeBand && sheen?.edge ? stockSurface('', sheen.edge) : undefined;
  return {
    x: cx + rot.x - w / 2,
    z: cz + rot.z - d / 2,
    width: w,
    height: h,
    depth: d,
    ...(cabinetFront && { cabinetFront: true as const }),
    ...(roughnessRange && { cabinetRoughnessRange: roughnessRange }),
    ...(yaw ? { rotation: yaw } : {}),
    materialName: s.material,
    ...(s.localMaterialId && { localMaterialId: s.localMaterialId }),
    ...(sample && { sample }),
    ...(surface && { roughness: surface.roughness, metallic: surface.metalness, clearcoat: surface.clearcoat, ...(surface.coatRoughness !== undefined && { coatRoughness: surface.coatRoughness }), ...(surface.coatFollowsBaseNormal && { coatFollowsBaseNormal: true as const }), surfaceRelief: surface.surfaceRelief }),
    ...(innerTint && innerTint.toLowerCase() !== '#ffffff' && index !== undefined && { backPanelFilter: { index, tint: innerTint } }),
    ...((inner || sheen?.inner || sample?.inner || sample?.outer) && index !== undefined && { innerFace: {
      index, id: innerId, name: innerName,
      ...(!innerId && s.localMaterialId && { localMaterialId: s.localMaterialId }),
      ...innerSurface,
      ...(innerRoughnessRange && { cabinetRoughnessRange: innerRoughnessRange }),
    } }),
    laminateMasterId: outerId,
    ...(outerId && s.id && { photoAnchor: panelPhotoAnchor(s.id) }),
    ...(edgeBand && { edgeBand: edgeSurface ? { ...edgeBand, roughness: edgeSurface.roughness, clearcoat: edgeSurface.clearcoat } : edgeBand }),
    y: carcassCenterYMm + s.origin[1],
  };
}

type PullStyle = Partial<Pick<ModuleStyle, 'pull' | 'leaves' | 'doorStyle' | 'glassFrameWidthMm' | 'glassTint'>>;

export interface CabinetPullPart {
  offset: [number, number, number];
  size: [number, number, number];
  radius: number;
  material: string;
  color: string;
  roughness: number;
  metalness: number;
  horizontalBrush?: true;
}

const PULL_APPEARANCES = new Map([
  ['matte-black', { color: '#171719', roughness: .58, metalness: .22 }],
  ['aged-brass', { color: '#b89a61', roughness: .36, metalness: .82 }],
  ['polished', { color: '#e2e8f0', roughness: .16, metalness: .9 }],
  ['matte', { color: '#777c83', roughness: .66, metalness: .25 }],
  ['self', { color: '#555451', roughness: .58, metalness: .05 }],
]);

/** Keep the handle within the mounting face, along the axis it actually spans. */
export function cabinetPullLength(
  widthMm: number, heightMm: number, drawer: boolean, kind: NonNullable<PullStyle['pull']>['kind'],
  requestedMm: number,
) {
  const shortSide = Math.min(widthMm, heightMm);
  if (shortSide <= 40) return 0;
  const span = kind === 'knob' ? shortSide : drawer ? widthMm : heightMm;
  return Math.min(requestedMm, span - 40);
}

/** Generic visual hardware referenced to the actual compiled front. Dimensions are in mm. */
export function cabinetPullParts(solids: PanelSolid[], style?: PullStyle): Map<string, CabinetPullPart[]> {
  const result = new Map<string, CabinetPullPart[]>();
  if (style?.doorStyle === 'open') return result;
  let leafIndex = 0;
  for (const front of solids) {
    if (!front.frontKey) continue;
    const index = leafIndex++;
    const leaf = style?.leaves?.[index];
    if (front.frontKey.startsWith('sliding-') && !leaf?.pull) continue;
    const pull = { ...style?.pull, ...leaf?.pull };
    if (pull.kind === 'none') continue;
    const [width, height, thick] = front.boxSize;
    const drawer = front.role === 'drawer-front' || leaf?.isDrawer === true;
    const length = cabinetPullLength(width, height, drawer, pull.kind, pull.size ?? 128);
    if (length <= 0) continue;
    const right = rightHandHinge(leaf?.hingeSide, index);
    const stile = !drawer && cabinetGlassParts(front, style)?.frame[0];
    const x = drawer ? 0 : (right ? -1 : 1) * Math.max(0, width / 2 - (stile ? stile.size[0] / 2 : 25));
    const edgeInset = Math.min(height / 2, Math.max(60, drawer ? 12 : length / 2 + 5));
    const y = pull.position === 'top' ? height / 2 - edgeInset : pull.position === 'bottom' ? edgeInset - height / 2 : 0;
    const material = pull.finish ?? 'brushed-steel';
    const key = material === 'black' ? 'matte-black' : material === 'brass' ? 'aged-brass' : material;
    const surface = PULL_APPEARANCES.get(key) ?? { color: '#b2b5b9', roughness: .32, metalness: .82 };
    const parts: CabinetPullPart[] = [];
    const part = (along: number, projection: number, size: CabinetPullPart['size'], radius: number) => {
      parts.push({ offset: [x + (drawer ? along : 0), y + (drawer ? 0 : along), thick / 2 + projection],
        size, radius, material, ...surface,
        ...(material === 'brushed-steel' && size[0] > 2 * size[1] && { horizontalBrush: true }) });
    };
    if (pull.kind === 'knob') {
      const neck = Math.min(14, length * .55);
      part(0, 6, [neck, neck, 12], Math.min(2, neck / 4));
      part(0, 17, [length, length, 12], Math.min(5, length / 4));
    } else if (pull.kind === 'finger' || pull.kind === 'recessed') {
      part(0, 1.5, drawer ? [length, 12, 3] : [12, length, 3], 1);
    } else {
      const section = Math.min(12, length / 3);
      const post = length / 2 - section * .75;
      part(-post, 10, [section, section, 20], Math.min(1.6, section / 4));
      part(post, 10, [section, section, 20], Math.min(1.6, section / 4));
      part(0, 23, drawer ? [length, section, section] : [section, length, section], Math.min(2.7, section / 4));
    }
    result.set(front.id, parts);
  }
  return result;
}

export function isCabinetGlassShelf(panel: PanelSolid): boolean {
  return panel.role === 'shelf' && Math.abs(panel.thicknessAxis[1]) === 1 && !panel.shape;
}

/** A presentation roundover around a rectangular door or drawer front. */
export function cabinetFrontEdgeRadius(front: PanelSolid, requested: number | undefined) {
  if (requested === undefined || front.shape ||
      (front.role !== 'shutter' && front.role !== 'drawer-front')) return;
  return Math.min(requested, Math.min(...front.boxSize) / 2);
}

/** Stock presentation cut inside the leaf datum. Authored machining takes precedence. */
export function cabinetPresetRecess(front: PanelSolid, style?: ModuleStyle['doorStyle']): ShutterRouterBit | undefined {
  if (front.role !== 'shutter' || front.shutterFace || (style !== 'shaker' && style !== 'raised')) return;
  const [width, height, thickness] = front.boxSize;
  if (Math.min(width, height) < 130 || thickness < 10) return;
  const rail = Math.min(60, width * .19, height * .19);
  const x = .5 - rail / width;
  const y = .5 - rail / height;
  const back = .5 - Math.min(5, thickness / 3) / thickness;
  const face = .5 + 1 / thickness;
  if (style === 'raised') {
    if (front.shape || !front.thicknessAxis[2]) return;
    const border = Math.max(32, rail);
    const bevel = 9;
    const groove = 7;
    const ring = (inset: number, z: number): ShutterRouterBit['vertices'] => {
      const halfWidth = .5 - inset / width;
      const halfHeight = .5 - inset / height;
      return [[-halfWidth, -halfHeight, z], [halfWidth, -halfHeight, z],
        [halfWidth, halfHeight, z], [-halfWidth, halfHeight, z]];
    };
    const vertices = [...ring(border, back), ...ring(border + groove, back),
      ...ring(border, face), ...ring(border + groove + bevel, face)];
    const faces = [0, 1, 2, 3].flatMap(i => {
      const next = (i + 1) % 4;
      return [[i, i + 4, next + 4, next], [i + 8, next + 8, next + 12, i + 12],
        [i, next, next + 8, i + 8], [i + 4, i + 12, next + 12, next + 4]];
    });
    return { vertices, faces };
  }
  return {
    vertices: [[-x,-y,back],[x,-y,back],[x,y,back],[-x,y,back],
      [-x,-y,face],[x,-y,face],[x,y,face],[-x,y,face]],
    faces: [[3,2,1,0],[4,5,6,7],[0,1,5,4],[1,2,6,5],[2,3,7,6],[3,0,4,7]],
  };
}

/**
 * One Blender box per compiled panel, so CPU-preview / EEVEE match `panelsOf`.
 * Authored massing and imported meshes retain their vertices and triangles.
 */
export function moduleToBlenderBoxes(mod: Module, style?: CabinetStackStyle & PullStyle & Pick<ModuleStyle, 'oakGrainDirection' | 'glassFrameFinish' | 'glassThicknessMm' | 'glassTexture' | 'glassRoughness' | 'glassReedDepthMm' | 'glassCoating'>, includeCountertop = true, inserts: WardrobeInternal[] = [], photographic = false, useSavedFronts = true, legacySkirtingFinish = false): BlenderSceneBox[] {
  const geometry = orientedCustomBodyMesh(mod);
  if (geometry) {
    const center = modulePlanCenter(mod);
    const y = moduleCarcassCenterYMm(mod, style);
    const angle = customBodySmoothAngle(mod);
    const finish = mod.outerLaminate;
    const appearance = finish && stockSurface(finish.name, undefined, finish.id);
    const walnut = customBodyStockVeneer(mod) === 'walnut' ? stockSurface('Walnut Veneer') : undefined;
    return [{ ...aabbBox(mod), x: center.x - mod.width / 2, z: center.y - mod.depth / 2,
      ...(y !== mod.height / 2 ? { y } : {}), rotation: 0,
      ...(finish && { materialName: finish.name, laminateMasterId: finish.id,
        color: colorForMaterialName(finish.name, finish.id), roughness: appearance?.roughness,
        metallic: appearance?.metalness, clearcoat: appearance?.clearcoat, surfaceRelief: appearance?.surfaceRelief }),
      ...(walnut && { roughness: walnut.roughness, metallic: walnut.metalness }),
      geometry: angle == null || geometry.cornerNormals ? geometry : { ...geometry, cornerNormals: meshCornerNormals(geometry, angle) } }];
  }
  const stack = resolveCabinetStack(mod, style);
  const compiled = panelsOf(mod, undefined, { style, legacySkirtingFinish });
  const renderSavedFronts = photographic || useSavedFronts;
  const solids = renderSavedFronts ? cabinetPresentationPanels(compiled, style?.doorStyle) : compiled;
  if (!solids.length) return [aabbBox(mod)];
  const center = moduleCarcassCenterYMm(mod, style);
  // Native floor finishes are thin render surfaces at slab level. Close the
  // nominal tile allowance under the plinth without moving the cabinet or top.
  const floorAllowance = photographic && !wallMounted(mod) ? stack.floorTileMm : 0;
  const boxes = solids.flatMap(s => {
    if (mod.clearGlassShelves && isCabinetGlassShelf(s)) {
      const shelf = solidToBox(mod, { origin: s.origin, boxSize: s.boxSize, material: 'Clear cabinet glass' }, center);
      return { ...shelf, cabinetGlass: true as const, cabinetGlassThicknessMm: s.boxSize[1] };
    }
    const box = solidToBox(mod, s, center);
    if (box.cabinetFront && style?.oakGrainDirection === 'vertical') box.verticalOakGrain = true;
    if (floorAllowance && stack.skirtingMm > 0 && s.id.startsWith(`${mod.id}-skirt-`) &&
        Math.abs(box.y! - box.height / 2 - floorAllowance) < .01) {
      box.height += floorAllowance;
      box.y! -= floorAllowance / 2;
    }
    const glass = renderSavedFronts ? cabinetGlassParts(s, style) : undefined;
    const glassRoughness = glass?.roughness === undefined ? {} : { cabinetGlassRoughness: glass.roughness };
    const glassCoating = glass?.coating ? { cabinetGlassCoating: glass.coating } : {};
    if (glass?.frame.length) {
      const partAt = ({ size, offset }: typeof glass.glass, material: string) => solidToBox(mod, {
        origin: [s.origin[0] + offset[0], s.origin[1] + offset[1], s.origin[2] + offset[2]],
        boxSize: size, material,
      }, center);
      return [
        { ...partAt(glass.glass, glass.tint ? 'Tinted cabinet glass' : 'Clear cabinet glass'), cabinetGlass: true as const,
          ...glassRoughness,
          ...glassCoating,
          ...(glass.reeded && { geometry: reededGlassMesh(glass.glass.size, glass.reedDepthMm) }),
          ...(glass.tint && { cabinetGlassTint: glass.tint.transmissionColor }) },
        ...glass.frame.map(part => ({ ...partAt(part, style?.glassFrameFinish ?? 'Charcoal cabinet glazing frame'),
          color: glass.frameFinish.color, roughness: glass.frameFinish.roughness,
          metallic: glass.frameFinish.metalness, cornerRadiusMm: glass.frameFinish.radiusMm })),
      ];
    }
    if (glass) {
      return { x: box.x, y: box.y, z: box.z + (box.depth - glass.glass.size[2]) / 2, width: box.width, height: box.height,
        depth: glass.glass.size[2], rotation: box.rotation, materialName: glass.tint ? 'Tinted cabinet glass' : 'Clear cabinet glass',
        ...(glass.reeded && { geometry: reededGlassMesh(glass.glass.size, glass.reedDepthMm) }),
        cabinetGlass: true as const, ...glassRoughness, ...glassCoating, ...(glass.tint && { cabinetGlassTint: glass.tint.transmissionColor }) };
    }
    const routes = s.shutterFace && shutterRouteCutters(s);
    if (routes?.length) {
      box.shutterRoutes = routes;
      if (s.panelMaterials?.outer && s.panelMaterials.core) box.routedCore = s.panelMaterials.core;
    } else if (renderSavedFronts) {
      const recess = cabinetPresetRecess(s, style?.doorStyle);
      if (recess) box.shutterRoutes = [recess];
    }
    const edgeRadius = cabinetFrontEdgeRadius(s, mod.frontEdgeRadiusMm);
    if (edgeRadius !== undefined) box.cornerRadiusMm = edgeRadius;
    return box;
  });
  for (const solid of solids) {
    if (!solid.shutterFace) continue;
    const box = solidToBox(mod, solid, center);
    for (const face of shutterFaceSurfaces(solid, solid.material, box.sample?.outer)) {
      let oakStockUvOrigin: [number, number] | undefined;
      let walnutStockUvOrigin: [number, number] | undefined;
      const sameFinish = face.material === box.materialName;
      const finishName = face.material.trim().toLowerCase();
      const stockOak = finishName === 'natural oak';
      const stockWalnut = finishName === 'walnut veneer';
      if ((stockOak || stockWalnut) && !(sameFinish && (box.sample?.outer || box.laminateMasterId))) {
        // Native rendering chooses the stock coordinates only if no photo replaces the scan.
        const angle = (box.rotation ?? 0) * Math.PI / 180;
        const along = ((box.x + box.width / 2) * Math.cos(angle) + (box.z + box.depth / 2) * Math.sin(angle)) / 1000;
        const origin: [number, number] = [along, (box.y ?? box.height / 2) / 1000];
        if (stockOak) oakStockUvOrigin = origin;
        if (stockWalnut) walnutStockUvOrigin = origin;
      }
      const positions = face.geometry.positions.slice();
      for (let i = 0; i < positions.length; i += 3) {
        const rotated = rotatePlan(positions[i]!, positions[i + 2]!, mod.orientation ?? 0);
        positions[i] = rotated.x;
        positions[i + 2] = rotated.z;
      }
      boxes.push({ ...box, innerFace: undefined, edgeBand: undefined, rotation: 0, materialName: face.material,
        ...(face.material !== box.materialName && { clearcoat: undefined, coatRoughness: undefined, coatFollowsBaseNormal: undefined, roughness: undefined, cabinetRoughnessRange: undefined, metallic: undefined, surfaceRelief: undefined, sample: undefined,
          ...cabinetPanelSurface(face.material, undefined, undefined, true) }),
        laminateMasterId: face.material === box.materialName ? box.laminateMasterId : undefined,
        localMaterialId: face.material === box.materialName ? box.localMaterialId : undefined,
        ...(oakStockUvOrigin && { oakStockUvOrigin }),
        ...(walnutStockUvOrigin && { walnutStockUvOrigin }),
        ...(oakStockUvOrigin && style?.oakGrainDirection === 'vertical' && { verticalOakGrain: true as const }),
        geometry: { ...face.geometry, positions } });
    }
  }
  const pulls = cabinetPullParts(solids, renderSavedFronts ? style : style && { ...style, glassFrameWidthMm: undefined });
  for (const front of solids) {
    for (const pull of pulls.get(front.id) ?? []) {
      const [x, y, z] = pull.offset;
      const draw = solidToBox(mod, { material: pull.material, boxSize: pull.size,
        origin: [front.origin[0] + x, front.origin[1] + y, front.origin[2] + z] }, center);
      boxes.push({ ...draw, color: pull.color, metallic: pull.metalness, roughness: pull.roughness,
        cornerRadiusMm: pull.radius, ...(pull.horizontalBrush && { horizontalBrush: true }) });
    }
  }
  for (const insert of inserts) {
    const board = wardrobeBoard(mod, insert, style);
    if (board) {
      if (insert.clearGlassShelf && supportsClearWardrobeShelf(insert.kind)) {
        const shelf = solidToBox(mod, { ...board, material: 'Clear cabinet glass' }, center);
        boxes.push({ ...shelf, cabinetGlass: true, cabinetGlassThicknessMm: board.boxSize[1] });
      } else {
        boxes.push(solidToBox(mod, board, center));
      }
    }
    const rail = wardrobeRail(mod, insert, style);
    if (rail) {
      const finish = wardrobeRailFinish(insert.railFinish);
      const box = solidToBox(mod, { origin: rail.origin, boxSize: [rail.length, rail.diameter, rail.diameter],
        material: finish.materialName }, center);
      boxes.push({ ...box, wardrobeRail: true, color: finish.color,
        roughness: finish.roughness, metallic: finish.metalness });
    }
  }
  const yaw = mod.orientation ?? 0;
  const ext = lCornerExtents(mod);
  const addSlab = (x: number, z: number, width: number, depth: number, height: number, y: number, materialName: string, finish?: Pick<BlenderSceneBox, 'automaticCountertop' | 'color' | 'roughness'>) => {
    const p = rotatePlan(x + width / 2, z + depth / 2, yaw);
    boxes.push({ x: mod.x + p.x - width / 2, z: mod.y + p.z - depth / 2,
      width, height, depth, y, materialName, ...(yaw ? { rotation: yaw } : {}), ...finish });
  };
  if (!solids.some(s => s.name.includes('Skirting')) && stack.skirtingMm > 0 && stack.rule !== 'includes-skirting') {
    addSlab(0, 0, mod.width, Math.max(20, mod.depth - stack.skirtingRecessMm), stack.skirtingMm + floorAllowance,
      stack.floorTileMm + (stack.skirtingMm - floorAllowance) / 2, mod.skirtingSpec?.material ?? 'skirting');
  }
  if (includeCountertop && stack.countertopMm > 0) {
    const y = stack.carcassTopMm + stack.countertopMm / 2;
    const material = mod.countertopSpec?.material ?? 'countertop';
    const appearance = mod.countertopSpec?.material && material !== 'countertop' ? {
      automaticCountertop: true as const, color: colorForMaterialName(material),
      roughness: stockSurface(material)?.roughness ?? worktopRenderRoughness(material),
    } : undefined;
    addSlab(0, 0, mod.width, ext?.leg ?? mod.depth, stack.countertopMm, y, material, appearance);
    if (ext) addSlab(0, ext.leg, ext.leg, ext.spanY - ext.leg, stack.countertopMm, y, material, appearance);
  }
  return boxes;
}

/** Coerce a loose DesignState module record into a {@link Module} for compile. */
export function looseRecordToModule(m: Record<string, unknown>): Module {
  const type = typeof m.type === 'string' ? m.type : 'base';
  const edgeBands = m.edgeBands === undefined ? undefined : ModuleSchema.shape.edgeBands.safeParse(m.edgeBands);
  const worktopCutout = m.worktopCutout === undefined ? undefined : ModuleSchema.shape.worktopCutout.safeParse(m.worktopCutout);
  const localMaterialId = ModuleSchema.shape.localMaterialId.safeParse(m.localMaterialId);
  const frontEdgeRadius = ModuleSchema.shape.frontEdgeRadiusMm.safeParse(m.frontEdgeRadiusMm);
  const massingFinishRepeat = ModuleSchema.shape.massingFinishRepeat.safeParse(m.massingFinishRepeat);
  const massingFinishTint = ModuleSchema.shape.massingFinishTint.safeParse(m.massingFinishTint);
  const massingEdgeRadius = ModuleSchema.shape.massingEdgeRadiusMm.safeParse(m.massingEdgeRadiusMm);
  return {
    id: String(m.id ?? 'mod'),
    ...(edgeBands?.success ? { edgeBands: edgeBands.data } : {}),
    ...(worktopCutout?.success ? { worktopCutout: worktopCutout.data } : {}),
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
    shutterMounting: m.shutterMounting === 'inset' || m.shutterMounting === 'half-overlay' || m.shutterMounting === 'full-overlay'
      ? m.shutterMounting : undefined,
    shutterWidthMm: typeof m.shutterWidthMm === 'number' && Number.isFinite(m.shutterWidthMm) && m.shutterWidthMm > 0
      ? m.shutterWidthMm : undefined,
    material: typeof m.material === 'string' ? m.material : 'White Laminate',
    outerLaminate: m.outerLaminate as Module['outerLaminate'],
    ...(localMaterialId.success && localMaterialId.data && { localMaterialId: localMaterialId.data }),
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
    massingRoughness: typeof m.massingRoughness === 'number' ? m.massingRoughness : undefined,
    ...(massingEdgeRadius.success && massingEdgeRadius.data !== undefined && { massingEdgeRadiusMm: massingEdgeRadius.data }),
    ...(massingFinishRepeat.success && massingFinishRepeat.data && { massingFinishRepeat: massingFinishRepeat.data }),
    ...(massingFinishTint.success && massingFinishTint.data && { massingFinishTint: massingFinishTint.data }),
    massingFinishWorktopId: typeof m.massingFinishWorktopId === 'string' ? m.massingFinishWorktopId : undefined,
    massingOakGrainDirection: m.massingOakGrainDirection === 'horizontal' || m.massingOakGrainDirection === 'vertical'
      ? m.massingOakGrainDirection : undefined,
    ...(m.clearGlassShelves === true && { clearGlassShelves: true as const }),
    ...(frontEdgeRadius.success && frontEdgeRadius.data !== undefined && { frontEdgeRadiusMm: frontEdgeRadius.data }),
    massingProfile: m.massingProfile as Module['massingProfile'],
    backThickMm: typeof m.backThickMm === 'number' ? m.backThickMm : undefined,
    backOffsetMm: typeof m.backOffsetMm === 'number' ? m.backOffsetMm : undefined,
    backJoint: m.backJoint as Module['backJoint'],
    shutterFace: m.shutterFace as Module['shutterFace'],
    importMeshGeometry: m.importMeshGeometry as Module['importMeshGeometry'],
    importMeshSmoothAngleDeg: typeof m.importMeshSmoothAngleDeg === 'number' ? m.importMeshSmoothAngleDeg : undefined,
    faceFinish: m.faceFinish as Module['faceFinish'],
    faceLaminate: m.faceLaminate as Module['faceLaminate'],
    frontFinishes: m.frontFinishes as Module['frontFinishes'],
    panelFinishes: m.panelFinishes as Module['panelFinishes'],
    panelMaterials: m.panelMaterials as Module['panelMaterials'],
    ...(typeof m.backPanelInnerTint === 'string' && /^#[0-9a-f]{6}$/i.test(m.backPanelInnerTint) &&
      { backPanelInnerTint: m.backPanelInnerTint }),
    panelSheen: m.panelSheen as Module['panelSheen'],
    panelSamples: m.panelSamples as Module['panelSamples'],
    materialRule: m.materialRule as Module['materialRule'],
    slidingFront: m.slidingFront as Module['slidingFront'],
  };
}
