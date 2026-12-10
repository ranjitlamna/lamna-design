import { moduleFittingPlacements, cutlistDatum } from './manufacturerFittings.js';
import type { CutlistRow, Module, ModuleStyle, PanelDefinition, PanelType, ShutterFaceDesign } from '@lamna/types';
import { issuedStockName, namedBoardCore } from './boardStock.js';
import { DEFAULT_PANEL_KEYWORDS } from './edge.js';
import { placedPanelEnvironment, resolveAllPanels } from './customModuleExpr.js';
import { resolvePanelDefinitionEdges } from './cutlist.js';
import type { PanelRole } from './explodedView.js';
import type { PanelShape } from './panelShape.js';
import {
  isShutterFaceRole,
  resolveShutterFace,
  shutterFaceMachiningInfo,
  type ShutterFaceResolved,
} from './shutterFace.js';
import { resolveCabinetStack, type CabinetStackStyle } from './cabinetStack.js';
import {
  backLayout,
  buildLCornerBoards,
  buildShopBoards,
  drawerPack,
  isSlidingWardrobe,
  isSink,
  lCornerExtents,
  panelEdgeBands,
  shelfLayout,
  SHELF_SIDE_CLEAR_MM,
  splitBackJoint,
  sideCenterZMm,
  sideDepthMm,
  topSpanMm,
  TOP_RAIL_DEPTH_MM,
  type ConstructionModule,
  type ShopBoard,
} from './carcassConstruction.js';

/**
 * Module-local millimetres, Y-up, origin at bbox centre — same frame as
 * `Preview3D` `ModuleMesh` (local X = width, Y = height, Z = depth).
 */
export interface PanelSolid {
  /** Module-local identity of a separately finishable door or drawer front. */
  frontKey?: string;
  id: string;
  moduleId: string;
  name: string;
  type: PanelType;
  role: PanelRole;
  width: number;
  length: number;
  thick: number;
  material: string;
  localMaterialId?: string;
  stockCore?: CutlistRow['stockCore'];
  panelMaterials?: CutlistRow['panelMaterials'];
  resolvedEdgeBandCodes?: string[];
  f: string;
  b: string;
  l: string;
  r: string;
  /** Centre of the panel box. */
  origin: [number, number, number];
  /** Box extents in the module frame (X, Y, Z). */
  boxSize: [number, number, number];
  /** Outward unit axis of the panel thickness. */
  thicknessAxis: [number, number, number];
  /** Resolved shutter-face tiling / grooves (D1). */
  shutterFace?: ShutterFaceResolved;
  shape?: PanelShape;
  info?: string;
}

type FaceKey = 'front' | 'back' | 'left' | 'right' | 'top' | 'bottom';

const finishFace: Partial<Record<PanelRole, FaceKey>> = {
  'drawer-front': 'front', shutter: 'front', front: 'front', 'side-L': 'left', 'side-R': 'right',
  top: 'top', bottom: 'bottom', back: 'back',
};

function panelStock(mod: Module, role: PanelRole, fallback: string) {
  const face = finishFace[role];
  const override = face && mod.faceFinish?.[face];
  const material = override || fallback || mod.material || 'White Laminate';
  // K&W backMaterial is an independent board; a selected facing on a shutter
  // or carcass retains the separately authored substrate.
  const substrate = namedBoardCore(fallback) ?? (fallback === mod.material ? mod.stockCore : undefined);
  const stockCore = namedBoardCore(material) ?? (face === 'back' && override ? undefined : substrate);
  return { material, ...(stockCore ? { stockCore } : {}) };
}

function roleFromType(type: PanelType, name: string): PanelRole {
  switch (type) {
    case 'left':
      return 'side-L';
    case 'right':
      return 'side-R';
    case 'top':
      return 'top';
    case 'bottom':
      return 'bottom';
    case 'back':
      return 'back';
    case 'shelf':
    case 'shelf_fixed':
    case 'shelf_adjustable':
      return 'shelf';
    case 'drawer_front':
      return 'drawer-front';
    case 'drawer_side':
      return 'drawer-side';
    case 'drawer_back':
      return 'drawer-back';
    case 'drawer_bottom':
      return 'drawer-bottom';
    case 'shutter':
    case 'facia':
      return 'shutter';
    default:
      return classifyName(name);
  }
}

function classifyName(panel: string): PanelRole {
  const lower = panel.toLowerCase();
  if (/left/.test(lower)) return 'side-L';
  if (/right/.test(lower)) return 'side-R';
  if (/^top|top panel|top rail/.test(lower)) return 'top';
  if (/bottom|bot /.test(lower)) return 'bottom';
  if (/back/.test(lower)) return 'back';
  if (/front|fp$/.test(lower)) return 'front';
  if (/shelf/.test(lower)) return 'shelf';
  if (/div/.test(lower)) return 'divider';
  if (/drawer.*front/.test(lower)) return 'drawer-front';
  if (/shutter|^door/.test(lower)) return 'shutter';
  return 'other';
}

function typeFromName(name: string): PanelType {
  const role = classifyName(name);
  switch (role) {
    case 'side-L':
      return 'left';
    case 'side-R':
      return 'right';
    case 'top':
      return 'top';
    case 'bottom':
      return 'bottom';
    case 'back':
      return 'back';
    case 'shelf':
      return 'shelf';
    case 'drawer-front':
      return 'drawer_front';
    case 'drawer-side':
      return 'drawer_side';
    case 'drawer-back':
      return 'drawer_back';
    case 'drawer-bottom':
      return 'drawer_bottom';
    case 'shutter':
      return 'shutter';
    default:
      return 'other';
  }
}

function boxAndAxis(
  role: PanelRole,
  width: number,
  length: number,
  thick: number
): { boxSize: [number, number, number]; thicknessAxis: [number, number, number] } {
  switch (role) {
    case 'side-L':
      return { boxSize: [thick, length, width], thicknessAxis: [-1, 0, 0] };
    case 'side-R':
      return { boxSize: [thick, length, width], thicknessAxis: [1, 0, 0] };
    case 'top':
      return { boxSize: [width, thick, length], thicknessAxis: [0, 1, 0] };
    case 'bottom':
      return { boxSize: [width, thick, length], thicknessAxis: [0, -1, 0] };
    case 'back':
    case 'drawer-back':
      return { boxSize: [width, length, thick], thicknessAxis: [0, 0, -1] };
    case 'front':
    case 'shutter':
    case 'drawer-front':
      return { boxSize: [width, length, thick], thicknessAxis: [0, 0, 1] };
    case 'shelf':
    case 'drawer-bottom':
      return { boxSize: [width, thick, length], thicknessAxis: [0, 1, 0] };
    case 'divider':
    case 'drawer-side':
      return { boxSize: [thick, length, width], thicknessAxis: [1, 0, 0] };
    default:
      return { boxSize: [width, thick, length], thicknessAxis: [0, 1, 0] };
  }
}

function defaultOrigin(
  role: PanelRole,
  bbox: { w: number; h: number; d: number },
  thick: number,
  slot = 0,
  slotCount = 1
): [number, number, number] {
  const hx = bbox.w / 2;
  const hy = bbox.h / 2;
  const hz = bbox.d / 2;
  const t2 = thick / 2;
  const innerH = Math.max(bbox.h - 2 * thick, thick);
  switch (role) {
    case 'side-L':
      return [-hx + t2, 0, 0];
    case 'side-R':
      return [hx - t2, 0, 0];
    case 'top':
      return [0, hy - t2, 0];
    case 'bottom':
      return [0, -hy + t2, 0];
    case 'back':
    case 'drawer-back':
      return [0, 0, -hz + t2];
    case 'front':
    case 'shutter':
    case 'drawer-front': {
      const y =
        slotCount > 1
          ? -hy + thick + (slot + 0.5) * (innerH / slotCount)
          : 0;
      return [0, y, hz - t2];
    }
    case 'shelf':
    case 'drawer-bottom': {
      const y = -hy + thick + ((slot + 1) / (slotCount + 1)) * innerH;
      return [0, y, 0];
    }
    case 'divider':
    case 'drawer-side': {
      const x = slotCount > 1 ? ((slot + 1) / (slotCount + 1) - 0.5) * (bbox.w - 2 * thick) : 0;
      return [x, 0, 0];
    }
    default:
      return [0, 0, 0];
  }
}

interface SolidDraft {
  frontKey?: string;
  id: string;
  name: string;
  type: PanelType;
  role: PanelRole;
  width: number;
  length: number;
  thick: number;
  material: string;
  stockCore?: CutlistRow['stockCore'];
  f: string;
  b: string;
  l: string;
  r: string;
}

function poseDrafts(mod: Module, drafts: SolidDraft[]): PanelSolid[] {
  const bbox = { w: mod.width, h: mod.height, d: mod.depth };
  const counts = new Map<PanelRole, number>();
  const nextSlot = new Map<PanelRole, number>();
  for (const d of drafts) {
    counts.set(d.role, (counts.get(d.role) ?? 0) + 1);
  }
  const out: PanelSolid[] = [];
  for (const d of drafts) {
    const count = counts.get(d.role)!;
    const slot = nextSlot.get(d.role) ?? 0;
    nextSlot.set(d.role, slot + 1);
    const { boxSize, thicknessAxis } = boxAndAxis(d.role, d.width, d.length, d.thick);
    const origin = defaultOrigin(d.role, bbox, d.thick, slot, count);
    if (d.role === 'shutter' && d.name === 'Shutter leaf' && count === 2) {
      const gap = (mod.width - 2 * d.width) / 3;
      if (gap >= 0 && gap <= 20) {
        origin[0] = (slot === 0 ? -1 : 1) * (gap + d.width) / 2;
        origin[1] = 0;
      }
    }
    out.push({
      ...d,
      moduleId: mod.id,
      origin,
      boxSize,
      thicknessAxis,
    });
  }
  return out;
}

function draftFromDefinition(
  mod: Module,
  p: PanelDefinition,
  copyIndex: number,
  keywords: Record<string, string>
): SolidDraft {
  const e = resolvePanelDefinitionEdges(p);
  const name = p.name;
  const role = roleFromType(p.type, name);
  void keywords;
  return {
    id: p.copies > 1 ? `${p.id}#${copyIndex}` : p.id,
    ...(isFront(role, name) && { frontKey: `part:${p.id}:${copyIndex}` }),
    name,
    type: p.type,
    role,
    width: isFront(role, name) ? p.width : Math.round(p.width),
    length: Math.round(p.length),
    thick: Math.round(p.thick),
    ...panelStock(mod, role, p.material),
    f: e.f,
    b: e.b,
    l: e.l,
    r: e.r,
  };
}

function asConstruction(mod: Module): ConstructionModule {
  return {
    type: mod.type,
    width: mod.width,
    height: mod.height,
    depth: mod.depth,
    thick: mod.thick,
    shelves: mod.shelves,
    drawers: mod.drawers,
    drawerFrontGapMm: mod.drawerFrontGapMm,
    hingedShutterCount: mod.hingedShutterCount,
    shutterMounting: mod.shutterMounting,
    catalogAccessoryRefs: mod.catalogAccessoryRefs,
    catalogItemId: mod.catalogItemId,
    backOffsetMm: mod.backOffsetMm,
    backJoint: mod.backJoint,
    backThickMm: mod.backThickMm,
    shutterWidthMm: mod.shutterWidthMm,
    slidingFront: mod.slidingFront,
    edgeBands: mod.edgeBands,
    skirtingSpec: mod.skirtingSpec,
  };
}

function standardDrafts(mod: Module, keywords: Record<string, string>): SolidDraft[] {
  const t = mod.thick;
  const w = mod.width;
  const h = mod.height;
  const d = mod.depth;
  const spec = asConstruction(mod);
  const back = backLayout(spec);
  const drafts: SolidDraft[] = [];

  const add = (
    id: string,
    type: PanelType,
    name: string,
    width: number,
    length: number,
    panelThick = t
  ) => {
    const edge = panelEdgeBands(spec, name, keywords);
    drafts.push({
      id,
      name,
      type,
      role: roleFromType(type, name),
      width: Math.round(width),
      length: Math.round(length),
      thick: panelThick,
      ...panelStock(mod, roleFromType(type, name), mod.material),
      f: edge.f,
      b: edge.b,
      l: edge.l,
      r: edge.r,
    });
  };

  const sideD = sideDepthMm(spec);
  const span = topSpanMm(spec);
  add(`${mod.id}-left`, 'left', 'Left Panel', sideD, h);
  add(`${mod.id}-right`, 'right', 'Right Panel', sideD, h);
  if (isSink(spec)) {
    add(`${mod.id}-rail-f`, 'top', 'Top Rail Front', span, TOP_RAIL_DEPTH_MM);
    add(`${mod.id}-rail-b`, 'top', 'Top Rail Back', span, TOP_RAIL_DEPTH_MM);
  } else {
    add(`${mod.id}-top`, 'top', 'Top Panel', span, d);
  }
  add(`${mod.id}-bottom`, 'bottom', 'Bottom Panel', w - 2 * t, d);
  add(`${mod.id}-back`, 'back', 'Back Panel', back.span, back.height, back.thick);

  const includeShelves = mod.type === 'base' || mod.type === 'open' || mod.type === 'wall' || mod.type === 'corner';
  const shelf = includeShelves ? shelfLayout(spec) : null;
  if (shelf && mod.shelves > 0) {
    for (let i = 0; i < mod.shelves; i++) {
      add(`${mod.id}-shelf-${i + 1}`, 'shelf', `Shelf ${i + 1}`, shelf.span, shelf.depth);
    }
  }
  return drafts;
}

function applySiteJoints(mod: Module, solids: PanelSolid[]): PanelSolid[] {
  const spec = asConstruction(mod);
  const back = backLayout(spec);
  const shelf = shelfLayout(spec);
  const sideZ = sideCenterZMm(spec);
  const hz = mod.depth / 2;
  return solids.map((s) => {
    if (s.name === 'Back Panel') {
      return { ...s, origin: [s.origin[0], s.origin[1], back.centerZ] };
    }
    if (s.role === 'shelf' && shelf) {
      return { ...s, origin: [s.origin[0], s.origin[1], shelf.centerZ] };
    }
    if ((s.role === 'side-L' || s.role === 'side-R') && sideZ !== 0) {
      return { ...s, origin: [s.origin[0], s.origin[1], sideZ] };
    }
    if (s.name === 'Top Rail Front') {
      return { ...s, origin: [s.origin[0], s.origin[1], hz - TOP_RAIL_DEPTH_MM / 2] };
    }
    if (s.name === 'Top Rail Back') {
      return { ...s, origin: [s.origin[0], s.origin[1], -hz + TOP_RAIL_DEPTH_MM / 2] };
    }
    return s;
  });
}

function shopToSolid(mod: Module, board: ShopBoard, keywords: Record<string, string>): PanelSolid {
  const edges = board.edges ?? panelEdgeBands(asConstruction(mod), board.name, keywords);
  const stock = board.name.includes('Skirting')
    ? panelStock(mod, 'other', mod.skirtingSpec?.material || mod.material)
    : panelStock(mod, board.role, mod.material);
  return {
    id: `${mod.id}-${board.idSuffix}`,
    ...(isFront(board.role, board.name) && { frontKey: board.idSuffix }),
    moduleId: mod.id,
    name: board.name,
    info: board.info,
    type: board.type,
    role: board.role,
    width: board.width,
    length: board.length,
    thick: board.thick,
    ...stock,
    f: edges.f,
    b: edges.b,
    l: edges.l,
    r: edges.r,
    origin: board.origin,
    boxSize: board.boxSize,
    thicknessAxis: board.axis,
  };
}

export type PanelsOfOptions = {
  style?: CabinetStackStyle & { revealMm?: number; shutterGapMm?: number };
  category?: string | null;
  legacySkirtingFinish?: boolean;
};

/**
 * Wardrobe sides run to the floor (Infurnia 8473086). The typed height
 * includes the skirting, so the bottom, back, and shelves sit above it,
 * and only front and back skirting panels are added.
 */
function withWardrobePlinth(mod: Module, solids: PanelSolid[], plinthMm: number): PanelSolid[] {
  if (plinthMm <= 0) return solids;
  const hy = mod.height / 2;
  const hz = mod.depth / 2;
  const t = mod.thick;
  const shelves = solids.filter((s) => s.role === 'shelf');
  const drawers = solids.filter((s) => s.role === 'drawer-front');
  const innerBottom = -hy + plinthMm + t;
  const innerTop = hy - t;
  const span = Math.max(t, innerTop - innerBottom);
  const pack = isSlidingWardrobe(mod) ? drawerPack(asConstruction(mod)) : null;
  const shelfStart = innerBottom + (pack ? Math.min(span, pack.n * pack.setH) : 0);
  const adjusted = solids.map((s) => {
    if (s.name === 'Bottom Panel') {
      return { ...s, origin: [0, -hy + plinthMm + t / 2, 0] as [number, number, number] };
    }
    if (s.name === 'Back Panel') {
      const length = Math.max(t, Math.round(mod.height - plinthMm - 2 * t));
      return {
        ...s,
        length,
        boxSize: [s.boxSize[0], length, s.boxSize[2]] as [number, number, number],
        origin: [s.origin[0], plinthMm / 2, s.origin[2]] as [number, number, number],
      };
    }
    if (s.role === 'shelf') {
      const idx = Math.max(0, shelves.indexOf(s));
      const n = Math.max(1, shelves.length);
      const y = shelfStart + ((idx + 1) / (n + 1)) * (innerTop - shelfStart);
      return { ...s, origin: [s.origin[0], y, s.origin[2]] as [number, number, number] };
    }
    if (s.role === 'drawer-front') {
      const idx = Math.max(0, drawers.indexOf(s));
      const n = Math.max(1, drawers.length);
      const length = Math.max(80, Math.round(span / n - 4));
      const y = innerBottom + (idx + 0.5) * (span / n);
      return {
        ...s,
        length,
        boxSize: [s.boxSize[0], length, s.boxSize[2]] as [number, number, number],
        origin: [s.origin[0], y, s.origin[2]] as [number, number, number],
      };
    }
    return s;
  });
  const skirtW = Math.max(t, Math.round(mod.width - 2 * t));
  const skirtL = Math.round(plinthMm);
  const fascia = (name: string, id: string, z: number, axis: number): PanelSolid => ({
    id,
    moduleId: mod.id,
    name,
    type: 'other',
    role: 'other',
    width: skirtW,
    length: skirtL,
    thick: t,
    ...panelStock(mod, 'other', mod.skirtingSpec?.material || mod.material),
    f: '0.8',
    b: '0.8',
    l: '0.8',
    r: '0.8',
    origin: [0, -hy + skirtL / 2, z],
    boxSize: [skirtW, skirtL, t],
    thicknessAxis: [0, 0, axis],
  });
  return [
    ...adjusted,
    fascia('Front Skirting', `${mod.id}-skirt-f`, hz - t / 2, 1),
    fascia('Back Skirting', `${mod.id}-skirt-b`, -hz + t / 2, -1),
  ];
}

/** Apply display-only front visibility without changing construction panels. */
export function cabinetPresentationPanels(panels: PanelSolid[], doorStyle?: ModuleStyle['doorStyle']): PanelSolid[] {
  return doorStyle === 'open' ? panels.filter(panel => panel.role !== 'shutter') : panels;
}

/**
 * Compile every visible panel of a module to a posed solid.
 * Same list feeds 3D, explode, elevations, and {@link panelSolidToCutlistRow}.
 */
export function panelsOf(
  mod: Module,
  keywords: Record<string, string> = DEFAULT_PANEL_KEYWORDS,
  options?: PanelsOfOptions
): PanelSolid[] {
  // A mass models a volume. It has no board construction to send to a saw.
  if (mod.type === 'massing') return [];
  const draftMod = mod;
  if (mod.type === 'custom') {
    if (mod.customPanelsRaw?.length) {
      const env = placedPanelEnvironment(mod);
      const resolved = resolveAllPanels(mod.customPanelsRaw, env);
      const drafts: SolidDraft[] = [];
      for (const p of resolved) {
        const copies = p.copies || 1;
        for (let i = 0; i < copies; i++) drafts.push(draftFromDefinition(mod, p, i, keywords));
      }
      return attachShutterFaces(mod, poseDrafts(draftMod, drafts), mod.customPanelsRaw ?? [], options?.legacySkirtingFinish);
    }
    if (mod.customPanels?.length) {
      const drafts = mod.customPanels.flatMap((row, i) => {
        const name = row.panel;
        const type = typeFromName(name);
        const role = roleFromType(type, name);
        const front = isFront(role, name);
        return Array.from({ length: row.copies }, (_, copy) => ({
          id: `${mod.id}-custom-${i}${copy ? '#' + copy : ''}`,
          ...(front && { frontKey: snapshotFrontKey(i, copy) }),
          name,
          type,
          role,
          width: front ? row.width : Math.round(row.width),
          length: Math.round(row.length),
          thick: Math.round(row.thick),
          ...panelStock(mod, role, row.finishMaterial ?? row.material),
          ...(row.stockCore && { stockCore: row.stockCore }),
          f: row.f,
          b: row.b,
          l: row.l,
          r: row.r,
        }));
      });
      return attachShutterFaces(mod, poseDrafts(mod, drafts), [], options?.legacySkirtingFinish);
    }
  }
  if (lCornerExtents(asConstruction(mod))) {
    const stack = resolveCabinetStack(mod, options?.style, options?.category);
    const boards = buildLCornerBoards(asConstruction(mod), stack, options?.style?.revealMm);
    return attachShutterFaces(
      mod,
      boards.map((board) => shopToSolid(mod, board, keywords)),
      [],
      options?.legacySkirtingFinish
    );
  }
  const posed = applySiteJoints(draftMod, poseDrafts(draftMod, standardDrafts(draftMod, keywords)));
  const stack = resolveCabinetStack(mod, options?.style, options?.category);
  const plinth = stack.rule === 'includes-skirting' ? stack.skirtingMm : 0;
  let carcass = withWardrobePlinth(mod, posed, plinth);
  const joint = splitBackJoint(mod);
  if (joint) carcass = splitWardrobeCarcass(mod, carcass, joint.axes);
  const shop = buildShopBoards(asConstruction(mod), stack, options?.style?.revealMm, options?.style?.shutterGapMm)
    .map((board) => shopToSolid(mod, board, keywords));
  return attachShutterFaces(mod, [...carcass, ...shop], [], options?.legacySkirtingFinish);
}

/** Keep the seam on solid timber and leave clearance for each shelf beside the partition. */
function splitWardrobeCarcass(mod: Module, solids: PanelSolid[], axes: number[]): PanelSolid[] {
  const back = solids.find(part => part.role === 'back');
  const shelf = shelfLayout(asConstruction(mod));
  if (!back || !shelf || back.width <= mod.thick + 4 * SHELF_SIDE_CLEAR_MM) return solids;
  const jointPositions = axes.map(at => at - mod.width / 2);
  const partitions = jointPositions.map((jointX, i): PanelSolid => ({
    id: mod.id + '-joint-partition-' + (i + 1), moduleId: mod.id, name: 'Rear joint partition ' + (i + 1), type: 'other', role: 'divider',
    width: shelf.depth, length: back.length, thick: mod.thick, ...panelStock(mod, 'divider', mod.material),
    f: solids.find(part => part.role === 'side-L')?.f ?? 'none', b: 'none', l: 'none', r: 'none',
    origin: [jointX, back.origin[1], shelf.centerZ], boxSize: [mod.thick, back.length, shelf.depth],
    thicknessAxis: [1, 0, 0], info: 'Full-height support for the rear joint and both shelf bays',
  }));
  const split = solids.flatMap(part => {
    if (part !== back && part.role !== 'shelf') return [part];
    const clearance = part === back ? 0 : mod.thick / 2 + SHELF_SIDE_CLEAR_MM;
    const boundaries = [-part.width / 2, ...jointPositions, part.width / 2];
    return boundaries.slice(1).map((end, i): PanelSolid => {
      const side = String.fromCharCode(65 + i);
      const left = boundaries[i]! + (i > 0 ? clearance : 0);
      const right = end - (i < axes.length ? clearance : 0);
      const width = Number((right - left).toFixed(3));
      const x = (left + right) / 2;
      return { ...part, id: part.id + '-' + side, name: part.name + ' ' + side, width,
        origin: [x, part.origin[1], part.origin[2]], boxSize: [width, part.boxSize[1], part.boxSize[2]],
        ...(part === back && { l: i ? 'none' : part.l, r: i < axes.length ? 'none' : part.r, info: 'Unbanded joint on rear partition' }),
      };
    });
  });
  return [...split, ...partitions];
}

function pickFaceForSolid(
  mod: Module,
  solid: PanelSolid,
  defs: PanelDefinition[]
): ShutterFaceDesign | undefined {
  const baseId = solid.id.split('#')[0] ?? solid.id;
  const def = defs.find((d) => d.id === baseId);
  if (def?.shutterFace) return def.shutterFace;
  if (isShutterFaceRole(solid.type, solid.name)) return mod.shutterFace;
  return undefined;
}

/** Interior side in BoxGeometry face order (+X, -X, +Y, -Y, +Z, -Z).
 * Limit the inference to carcass parts with a known inner side and thickness axis. */
export function panelInnerFace(role: PanelRole, dimensions: [number, number, number]) {
  const index = ({ 'side-L': 0, 'side-R': 1, bottom: 2, 'drawer-bottom': 2,
    top: 3, back: 4, 'drawer-back': 4, front: 5, shutter: 5, 'drawer-front': 5 } as Partial<Record<PanelRole, number>>)[role];
  return index !== undefined && dimensions[Math.floor(index / 2)] === Math.min(...dimensions) ? index : undefined;
}

export function panelFinishKey(solid: Pick<PanelSolid, 'id' | 'moduleId'>): string {
  const prefix = solid.moduleId + '-';
  return solid.id.startsWith(prefix) ? solid.id.slice(prefix.length) : solid.id;
}

/** Lay matching, coplanar front faces out on one continuous print at the current cabinet dimensions. */
export function matchFrontGrain(panels: PanelSolid[], anchor: PanelSolid, samples: Module['panelSamples'],
  source = samples?.[panelFinishKey(anchor)]?.outer) {
  const finishId = anchor.panelMaterials?.outer?.id;
  if (!anchor.frontKey || !finishId || !source || panelInnerFace(anchor.role, anchor.boxSize) !== 5) return;
  const updated = { ...samples };
  let matches = 0, changed = 0;
  for (const panel of panels) {
    if ((panel.id === anchor.id && panel.moduleId === anchor.moduleId) || !panel.frontKey || panel.panelMaterials?.outer?.id !== finishId ||
      panelInnerFace(panel.role, panel.boxSize) !== 5) continue;
    const frontZ = panel.origin[2] + panel.boxSize[2] / 2;
    if (Math.abs(frontZ - anchor.origin[2] - anchor.boxSize[2] / 2) > .1) continue;
    const key = panelFinishKey(panel);
    matches++;
    const offsetXmm = source.offsetXmm + anchor.origin[0] - panel.origin[0];
    const offsetYmm = source.offsetYmm + anchor.origin[1] - panel.origin[1];
    const current = samples?.[key]?.outer;
    if (current && current.widthMm === source.widthMm && current.heightMm === source.heightMm &&
      current.rotationDeg === source.rotationDeg && (current.wrap ?? 'repeat') === (source.wrap ?? 'repeat') &&
      Math.abs(current.offsetXmm - offsetXmm) < 1e-6 &&
      Math.abs(current.offsetYmm - offsetYmm) < 1e-6) continue;
    updated[key] = { ...updated[key], outer: { ...source, offsetXmm, offsetYmm } };
    changed++;
  }
  return matches ? { samples: updated, matches, changed } : undefined;
}

/** BoxGeometry material slots, in cabinet-local coordinates before installation rotation. */
export function panelEdgeBandSurface(panel: Pick<PanelSolid, 'panelMaterials' | 'f' | 'b' | 'l' | 'r' | 'shape' | 'thicknessAxis'> & Partial<Pick<PanelSolid, 'role'>>) {
  const code = panel.panelMaterials?.edgeBandCode?.trim().toUpperCase();
  if (!code || panel.shape?.kind === 'contour' || panel.shape?.holesMm?.length) return;
  const taped = (edge: string) => !!edge.trim() && !/^(?:0(?:\.0+)?|none|bare|nil)$/i.test(edge.trim());
  const thickness = panel.thicknessAxis.findIndex(axis => Math.abs(axis) === 1);
  if (thickness < 0) return;
  if (![panel.f, panel.b, panel.l, panel.r].every(taped)) {
    // Horizontal carcass boards use cabinet front/back (+Z/-Z) and left/right (-X/+X).
    if (thickness === 1 && (panel.role === 'top' || panel.role === 'bottom' || panel.role === 'shelf')) {
      const faces = [panel.r, panel.l, '', '', panel.f, panel.b].flatMap((edge, i) => taped(edge) ? [i] : []);
      return faces.length ? { code, faces } : undefined;
    }
    if (thickness === 0 && (panel.role === 'side-L' || panel.role === 'side-R') && !taped(panel.l) && !taped(panel.r)) {
      const faces = [panel.f, panel.b].flatMap((edge, i) => taped(edge) ? [4 + i] : []);
      return faces.length ? { code, faces } : undefined;
    }
    return;
  }
  const faces = [0, 1, 2, 3, 4, 5].filter(index => Math.floor(index / 2) !== thickness);
  return { code, faces };
}

function attachShutterFaces(
  mod: Module,
  solids: PanelSolid[],
  defs: PanelDefinition[],
  legacySkirtingFinish = false,
): PanelSolid[] {
  const finished = solids.map((base) => {
    const finish = mod.panelFinishes?.[panelFinishKey(base)] ?? (base.frontKey ? mod.frontFinishes?.[base.frontKey] : undefined);
    const legacy = finish ? { ...base, ...frontStock(base, finish) } : base;
    const rule = mod.materialRule;
    const override = mod.panelMaterials?.[panelFinishKey(base)];
    const core = isFront(base.role, base.name) ? rule?.shutterCore : rule?.carcassCore;
    const face = finishFace[base.role];
    const localMaterialId = finish ? finish.localMaterialId
      : face && mod.faceFinish?.[face] ? mod.faceLocalMaterialIds?.[face]
      : base.material === mod.material ? mod.localMaterialId : undefined;
    const inheritedLaminate = face && mod.faceFinish?.[face] ? mod.faceLaminate?.[face] : mod.outerLaminate;
    const outer = !localMaterialId && inheritedLaminate?.name === legacy.material ? inheritedLaminate : undefined;
    const dedicatedSkirting = !legacySkirtingFinish && mod.skirtingSpec?.material?.trim() && base.name.includes('Skirting');
    const inner = dedicatedSkirting ? undefined : rule?.inner;
    const specification = rule || override || outer ? {
      core: core || undefined, inner, edgeBandCode: rule?.edgeBandCode || undefined, ...(outer && { outer }), ...override,
    } : undefined;
    const solid = specification ? {
      ...legacy,
      material: specification.outer?.name ?? (localMaterialId ? legacy.material : specification.inner?.name) ?? legacy.material,
      localMaterialId: specification.outer ? undefined : localMaterialId,
      stockCore: specification.core ? namedBoardCore(specification.core) : legacy.stockCore,
      panelMaterials: specification,
    } : localMaterialId ? { ...legacy, localMaterialId } : legacy;
    const shutterFace = pickFaceForSolid(mod, solid, defs);
    if (!shutterFace?.regions.length) return solid;
    const resolved = resolveShutterFace(shutterFace, solid.width, solid.length);
    const info = shutterFaceMachiningInfo(resolved);
    return { ...solid, shutterFace: resolved, info: [solid.info, info].filter(Boolean).join('; ') };
  });
  if (!mod.edgeBanding && !finished.some(panel => panel.panelMaterials?.edgeBandMode)) return finished;

  const exposed = new Set(mod.edgeBanding?.exposed);
  const exposedRoles = { left: 'side-L', right: 'side-R', top: 'top', bottom: 'bottom' } as const;
  const laminate = (panel?: PanelSolid) => panel?.panelMaterials?.outer ?? panel?.panelMaterials?.inner;
  const shutter = laminate(finished.find(panel => isFront(panel.role, panel.name)));
  const exposedFinish = (['bottom', 'left', 'right', 'top'] as const)
    .filter(side => exposed.has(side))
    .map(side => laminate(finished.find(panel => panel.role === exposedRoles[side])))
    .find(Boolean);

  return finished.map(panel => {
    const spec = panel.panelMaterials;
    const side = panel.role === 'side-L' || panel.role === 'side-R';
    const carcass = side || panel.role === 'top' || panel.role === 'bottom';
    const wallSide = mod.type === 'wall' && side;
    const adjacent = exposed.has('bottom') ? side || panel.role === 'top'
      : wallSide || (carcass && !(panel.role === 'side-L' && exposed.has('left'))
        && !(panel.role === 'side-R' && exposed.has('right')));
    const wrap = side && (exposed.has('bottom') || wallSide);
    const own = laminate(panel);
    const contrast = spec?.edgeBandMode === 'contrast' ? spec.edgeBandContrast : undefined;
    const front = isFront(panel.role, panel.name);
    const width = [22, 25, 30, 45, 65].find(size => size >= panel.thick + 3) ?? 65;
    const projectCodes = new Set<string>();

    const edge = (key: 'f' | 'b' | 'l' | 'r') => {
      if (panel.thick < 18) return '0';
      const original = panel[key].trim();
      if (!original || /^(0(?:\.0+)?|none|bare|nil)$/i.test(original)) return panel[key];
      const visible = (key === 'f' && adjacent) || (wrap && (key === 'l' || key === 'r'));
      const finish = contrast ?? (visible ? exposedFinish ?? shutter ?? own : own);
      const [existing = ''] = original.split('*');
      const projectCode = finish ? mod.edgeBanding?.projectCodes[String(finish.id)]
        ?? (finish.id === own?.id ? spec?.edgeBandCode : undefined) : spec?.edgeBandCode;
      if (projectCode) projectCodes.add(projectCode);
      const code = finish ? projectCode
        ?? `UNMAPPED-${finish.id}`
        : projectCode ?? (/[a-z]/i.test(existing) && !/^(?:pvc|abs)-[\d.]+mm$/i.test(existing) ? existing : undefined);
      const gauge = spec?.edgeBandThicknessMm ?? (front ? 2 : 0.8);
      return [code ?? gauge, gauge, width].join('*');
    };
    const edges = { f: edge('f'), b: edge('b'), l: edge('l'), r: edge('r') };
    return { ...panel, ...edges, resolvedEdgeBandCodes: [...projectCodes] };
  });
}

function isFront(role: PanelRole, name: string): boolean {
  return role === 'shutter' || (role === 'drawer-front' && !/\bbox\b/i.test(name));
}

function snapshotFrontKey(row: number, copy: number): string {
  return `snapshot:${row}:${copy}`;
}

function frontStock(base: Pick<CutlistRow, 'material' | 'stockCore'>, finish: NonNullable<Module['frontFinishes']>[string]) {
  return { material: finish.material, stockCore: finish.stockCore ?? namedBoardCore(finish.material) ?? base.stockCore ?? namedBoardCore(base.material) };
}

/** Preserve original machining, contours and quantities on baked catalogue rows. */
export function finishedSnapshotRows(mod: Module): CutlistRow[] {
  const resolved = new Map(mod.edgeBanding || Object.values(mod.panelMaterials ?? {}).some(spec => spec.edgeBandMode)
    ? panelsOf(mod).filter(panel => panel.resolvedEdgeBandCodes).map(panel => [panelFinishKey(panel), panel] as const) : []);
  const placements = mod.catalogAccessoryRefs?.some(r => r.hingeMounts?.length)
    ? moduleFittingPlacements(mod.catalogAccessoryRefs, panelsOf(mod)) : [];
  return (mod.customPanels ?? []).flatMap((row, i) => {
    const front = isFront(roleFromType(typeFromName(row.panel), row.panel), row.panel);
    if (!front && !mod.panelFinishes && !mod.panelMaterials && !resolved.size) return [{ ...row }];
    const changed: CutlistRow[] = [];
    for (let copy = 0; copy < row.copies; copy++) {
      const key = snapshotFrontKey(i, copy);
      const panelKey = `custom-${i}${copy ? '#' + copy : ''}`;
      const finish = mod.panelFinishes?.[panelKey] ?? (front ? mod.frontFinishes?.[key] : mod.panelFinishes?.[`custom-${i}`]);
      const spec = mod.panelMaterials?.[panelKey];
      const compiled = resolved.get(panelKey);
      const edged = compiled ? {
        ...row, panelMaterials: compiled.panelMaterials, edgeBandCodes: compiled.resolvedEdgeBandCodes,
        f: compiled.f, b: compiled.b, l: compiled.l, r: compiled.r,
      } : spec?.edgeBandThicknessMm !== undefined ? {
        ...row, panelMaterials: { ...row.panelMaterials, ...spec },
        f: specifiedEdge(row.f, spec), b: specifiedEdge(row.b, spec),
        l: specifiedEdge(row.l, spec), r: specifiedEdge(row.r, spec),
      } : row;
      const datum = placements.filter(p => p.frontKey === key).map(cutlistDatum);
      const bound = datum.length ? {shutterDatum:datum} : {};
      if ((datum.length || edged !== row) && !finish) changed.push({...edged, ...bound, copies:1});
      if (!finish) continue;
      const stock = frontStock(row, finish);
      const material = issuedStockName(stock);
      changed.push({ ...edged, ...bound, ...stock, material, finishMaterial: material !== stock.material ? stock.material : undefined, copies: 1 });
    }
    const remaining = row.copies - changed.length;
    return [...(remaining ? [{ ...row, copies: remaining }] : []), ...changed];
  });
}

function specifiedEdge(original: string, spec: PanelSolid['panelMaterials']): string {
  const band = spec?.edgeBandCode;
  const thickness = spec?.edgeBandThicknessMm;
  if ((!band && thickness === undefined) || !original.trim() || /^(0(?:\.0+)?|none|bare|nil)$/i.test(original.trim())) return original;
  const [code = '', gauge, width] = original.trim().split('*');
  const namedBand = band || (Number(code) > 0 || /^(?:pvc|abs)-[\d.]+mm$/i.test(code) ? undefined : code);
  const mm = thickness ?? gauge ?? (Number(code) > 0 ? code : '0.8');
  return namedBand ? [namedBand, mm, width ?? '22'].join('*') : [mm, mm, width ?? '22'].join('*');
}

export function panelSolidToCutlistRow(solid: PanelSolid): CutlistRow {
  const material = solid.panelMaterials?.core || issuedStockName(solid);
  const edge = (original: string) => solid.resolvedEdgeBandCodes ? original : specifiedEdge(original, solid.panelMaterials);
  return {
    panel: solid.name,
    copies: 1,
    thick: solid.thick,
    width: solid.width,
    length: solid.length,
    material,
    ...(material !== solid.material ? { finishMaterial: solid.material.slice(0, 120) } : {}),
    ...(solid.stockCore ? { stockCore: solid.stockCore } : {}),
    ...(solid.panelMaterials ? { panelMaterials: solid.panelMaterials } : {}),
    ...(solid.resolvedEdgeBandCodes ? { edgeBandCodes: solid.resolvedEdgeBandCodes } : {}),
    f: edge(solid.f),
    b: edge(solid.b),
    l: edge(solid.l),
    r: edge(solid.r),
    info: solid.info ?? '',
    ...(solid.shape ? { shape: solid.shape } : {}),
  };
}

/** Explode a compiled solid along its thickness axis. `factor` 0 = rest. */
export function explodePanelSolid(solid: PanelSolid, factor: number, spanMm: number): PanelSolid {
  const f = Math.max(0, factor);
  const k = spanMm * f;
  return {
    ...solid,
    origin: [
      solid.origin[0] + solid.thicknessAxis[0] * k,
      solid.origin[1] + solid.thicknessAxis[1] * k,
      solid.origin[2] + solid.thicknessAxis[2] * k,
    ],
  };
}
