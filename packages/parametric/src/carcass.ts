import type { PanelDefinition, PanelType } from '@lamna/types';
import {
  backLayout,
  buildShopBoards,
  drawerPack,
  isSlidingWardrobe,
  isSink,
  shelfLayout,
  sideDepthMm,
  topSpanMm,
  TOP_RAIL_DEPTH_MM,
  hingedFrontLayout,
  wantsDoor,
  SHUTTER_GAP_MM,
  DRAWER_BOTTOM_EXT_MM,
  DRAWER_BOTTOM_THICK_MM,
  type ConstructionModule,
} from './carcassConstruction.js';
import { resolveCabinetStack } from './cabinetStack.js';
import { panelsOf } from './panelsOf.js';

/**
 * Component-Designer carcass generator.
 *
 * Given outer dimensions + thickness + interior counts, emit the
 * `PanelDefinition[]` that a "standard" 6-side carcass needs (left, right,
 * top, bottom, back, N shelves, N drawer fronts). Edge-band sides default
 * to the visible faces of each panel ("front" for verticals, "front+back"
 * for shelves, all four edges for drawer fronts), matching the convention
 * the existing cutlist + nesting modules already expect.
 *
 * All units are millimetres. Ids are deterministic so the same input always
 * yields the same panel set (handy for diffing two custom modules and for
 * idempotent rebuilds).
 */
export interface CarcassInput {
  /** Overall outer width (X). */
  width: number;
  /** Overall outer height (Z). */
  height: number;
  /** Overall outer depth (Y). */
  depth: number;
  /** Panel thickness used for every side / shelf / front. */
  thick: number;
  /** Material slug applied to every panel (the cutlist groups by material). */
  material: string;
  /** Interior horizontal shelves (between left + right verticals). */
  shelves?: number;
  /** Drawer fronts stacked at the bottom. Each consumes `drawerHeight` mm. */
  drawers?: number;
  /** Height of each drawer front when `drawers > 0`. Defaults to 150 mm. */
  drawerHeight?: number;
  /** Back board setback from the rear face. Default 12 mm. */
  backInset?: number;
  /** Back board thickness. Default 8 mm. */
  backThickMm?: number;
  /** Catalog id so sink rails, sliding extras, and blind doors match the placed module. */
  catalogItemId?: string;
  slidingFront?: ConstructionModule['slidingFront'];
  backJoint?: ConstructionModule['backJoint'];
  /** Optional id prefix so two carcasses in the same module don't collide. */
  idPrefix?: string;
}

const NO_BAND = '';
const FRONT = 'front';
const FRONT_BACK = 'front,back';
const ALL_EDGES = 'front,back,left,right';

function panel(
  id: string,
  type: PanelType,
  name: string,
  width: number,
  length: number,
  thick: number,
  material: string,
  edges: { f?: string; b?: string; l?: string; r?: string } = {},
  copies = 1
): PanelDefinition {
  return {
    id,
    type,
    name,
    width,
    length,
    thick,
    copies,
    material,
    f: edges.f ?? NO_BAND,
    b: edges.b ?? NO_BAND,
    l: edges.l ?? NO_BAND,
    r: edges.r ?? NO_BAND,
  };
}

export function buildStandardCarcass(input: CarcassInput): PanelDefinition[] {
  const {
    width,
    height,
    depth,
    thick,
    material,
    shelves = 0,
    drawers = 0,
    drawerHeight = 85,
    backInset = 12,
    backThickMm,
    catalogItemId,
    idPrefix = 'p',
  } = input;

  if (width <= 2 * thick) throw new Error('Carcass width must exceed 2 × thickness');
  if (height <= 2 * thick) throw new Error('Carcass height must exceed 2 × thickness');
  if (depth <= 60) throw new Error('Carcass depth must exceed the shelf front and back clearances');
  if (shelves < 0 || drawers < 0) throw new Error('shelves / drawers must be non-negative');
  if (input.backJoint && isSlidingWardrobe(input)) {
    return panelsOf({ id: idPrefix, type: 'base', x: 0, y: 0, width, height, depth, thick, shelves, drawers,
      material, catalogItemId, backOffsetMm: backInset, backThickMm, slidingFront: input.slidingFront,
      backJoint: input.backJoint }).map(s => panel(s.id, s.type, s.name, s.width, s.length,
        s.thick, s.material, { f: s.f, b: s.b, l: s.l, r: s.r }));
  }

  const spec: ConstructionModule = {
    type: 'base',
    width,
    height,
    depth,
    thick,
    shelves,
    drawers,
    catalogItemId,
    backOffsetMm: backInset,
    slidingFront: input.slidingFront,
    backThickMm,
  };
  const interiorHeight = height - 2 * thick;
  const back = backLayout(spec);
  const sideD = sideDepthMm(spec);
  const span = topSpanMm(spec);

  const out: PanelDefinition[] = [
    panel(`${idPrefix}-left`, 'left', 'Left side', sideD, height, thick, material, { f: FRONT }, 1),
    panel(`${idPrefix}-right`, 'right', 'Right side', sideD, height, thick, material, { f: FRONT }, 1),
  ];
  if (isSink(spec)) {
    out.push(
      panel(`${idPrefix}-rail-f`, 'top', 'Top Rail Front', span, TOP_RAIL_DEPTH_MM, thick, material, { f: FRONT }, 1),
      panel(`${idPrefix}-rail-b`, 'top', 'Top Rail Back', span, TOP_RAIL_DEPTH_MM, thick, material, { f: FRONT }, 1)
    );
  } else {
    out.push(panel(`${idPrefix}-top`, 'top', 'Top', span, depth, thick, material, { f: FRONT }, 1));
  }
  out.push(
    panel(`${idPrefix}-bottom`, 'bottom', 'Bottom', width - 2 * thick, depth, thick, material, { f: FRONT }, 1),
    panel(`${idPrefix}-back`, 'back', 'Back', back.span, back.height, back.thick, material, {}, 1)
  );

  const shelf = shelfLayout(spec);
  if (shelves > 0 && shelf) {
    out.push(
      panel(
        `${idPrefix}-shelf`,
        'shelf',
        'Shelf',
        shelf.span,
        shelf.depth,
        thick,
        material,
        { f: FRONT_BACK },
        shelves
      )
    );
  }

  if (drawers > 0 && drawers * drawerHeight > interiorHeight) {
    throw new Error('Stacked drawer fronts exceed interior height');
  }

  if (isSlidingWardrobe(spec)) {
    const boards = buildShopBoards(spec, resolveCabinetStack({ type: 'base', height, depth, catalogItemId }));
    for (const b of boards) {
      out.push(panel(idPrefix + '-' + b.idSuffix, b.type, b.name, b.width, b.length, b.thick, material,
        { f: ALL_EDGES, b: ALL_EDGES, l: ALL_EDGES, r: ALL_EDGES }));
    }
    return out;
  }
  const pack = drawerPack(spec, drawerHeight);
  if (pack) {
    const frontW = Math.round(width - 2 * SHUTTER_GAP_MM);
    out.push(
      panel(
        `${idPrefix}-drawer-front`,
        'drawer_front',
        'Drawer front',
        frontW,
        pack.frontH,
        thick,
        material,
        { f: ALL_EDGES, b: ALL_EDGES, l: ALL_EDGES, r: ALL_EDGES },
        pack.n
      ),
      panel(
        `${idPrefix}-drawer-side`,
        'drawer_side',
        'Drawer side',
        pack.sideLen,
        pack.boxH,
        pack.sideT,
        material,
        { f: FRONT },
        pack.n * 2
      ),
      panel(
        `${idPrefix}-drawer-box-front`,
        'other',
        'Drawer box front',
        pack.innerW,
        pack.boxH,
        pack.sideT,
        material,
        {},
        pack.n
      ),
      panel(
        `${idPrefix}-drawer-back`,
        'drawer_back',
        'Drawer back',
        pack.innerW,
        pack.boxH,
        pack.sideT,
        material,
        {},
        pack.n
      ),
      panel(
        `${idPrefix}-drawer-bottom`,
        'drawer_bottom',
        'Drawer bottom',
        pack.innerW + 2 * DRAWER_BOTTOM_EXT_MM,
        pack.sideLen - 2 * pack.sideT + 2 * DRAWER_BOTTOM_EXT_MM,
        DRAWER_BOTTOM_THICK_MM,
        material,
        {},
        pack.n
      )
    );
  }

  if (drawers === 0 && wantsDoor(spec)) {
    const { count: leaves, width: leafW } = hingedFrontLayout(width);
    out.push(
      panel(
        `${idPrefix}-shutter`,
        'shutter',
        leaves === 1 ? 'Shutter' : 'Shutter leaf',
        leafW,
        Math.round(height - 2 * SHUTTER_GAP_MM),
        thick,
        material,
        { f: ALL_EDGES, b: ALL_EDGES, l: ALL_EDGES, r: ALL_EDGES },
        leaves
      )
    );
  }

  return out;
}

/**
 * Compute total panel count (including copies) and total surface area in m².
 * Used by the Component Designer summary header.
 */
/**
 * Sketch-3D **push/pull**: take a 2D footprint (axis-aligned bbox) plus a
 * height, return a `Module` of type `'custom'` with the matching carcass
 * panels prefilled. `customPanels` carries the exploded `CutlistRow`
 * shape so the cutlist pipeline picks it up without further conversion.
 *
 * Returns just the module shape — the caller decides which room to drop
 * it into (this is intentionally not a store action so it stays pure /
 * unit-testable).
 */
export interface ExtrudeInput {
  /** Module id (caller-provided, usually `newId('mod')`). */
  id: string;
  /** Footprint x (mm, room-local). */
  x: number;
  /** Footprint y (mm, room-local). */
  y: number;
  /** Footprint width (X). */
  width: number;
  /** Footprint depth (Y). */
  depth: number;
  /** Extrude height (Z). */
  height: number;
  /** Carcass panel thickness. */
  thick?: number;
  /** Material slug applied to every generated panel. */
  material?: string;
}

export function extrudeFootprintToCustomModule(input: ExtrudeInput): {
  id: string;
  type: 'custom';
  x: number;
  y: number;
  width: number;
  height: number;
  depth: number;
  thick: number;
  shelves: number;
  drawers: number;
  material: string;
  customPanels: Array<{
    panel: string;
    copies: number;
    thick: number;
    width: number;
    length: number;
    material: string;
    f: string;
    b: string;
    l: string;
    r: string;
    info: string;
  }>;
} {
  const { id, x, y, width, depth, height } = input;
  const thick = input.thick ?? 18;
  const material = input.material ?? 'MDF18';
  if (width <= 2 * thick || depth <= thick + 12 || height <= 2 * thick) {
    throw new Error('Extrude footprint too small for a standard carcass');
  }
  const panels = buildStandardCarcass({
    width,
    height,
    depth,
    thick,
    material,
    idPrefix: `${id}-p`,
  });
  return {
    id,
    type: 'custom',
    x,
    y,
    width,
    height,
    depth,
    thick,
    shelves: 0,
    drawers: 0,
    material,
    customPanels: panels.map((p) => ({
      panel: p.name,
      copies: p.copies,
      thick: p.thick,
      width: p.width,
      length: p.length,
      material: p.material,
      f: p.f,
      b: p.b,
      l: p.l,
      r: p.r,
      info: '',
    })),
  };
}

export function carcassStats(panels: PanelDefinition[]): { count: number; areaSqm: number } {
  let count = 0;
  let area = 0;
  for (const p of panels) {
    count += p.copies;
    area += (p.width * p.length * p.copies) / 1_000_000;
  }
  return { count, areaSqm: area };
}
