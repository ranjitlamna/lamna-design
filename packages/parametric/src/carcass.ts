import type { PanelDefinition, PanelType } from '@lamna/types';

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
  /** Back panel inset from the rear face. 0 = flush, default 12 mm rabbet. */
  backInset?: number;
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
    drawerHeight = 150,
    backInset = 12,
    idPrefix = 'p',
  } = input;

  if (width <= 2 * thick) throw new Error('Carcass width must exceed 2 × thickness');
  if (height <= 2 * thick) throw new Error('Carcass height must exceed 2 × thickness');
  if (depth <= thick + backInset) throw new Error('Carcass depth must exceed thickness + backInset');
  if (shelves < 0 || drawers < 0) throw new Error('shelves / drawers must be non-negative');

  const interiorWidth = width - 2 * thick;
  const interiorHeight = height - 2 * thick;
  const sideLength = depth;
  const topBottomLength = interiorWidth;
  const backWidth = width - 2 * 2; // 2 mm relief either side, common default
  const backHeight = height - 2 * 2;
  const shelfLength = interiorWidth;
  const shelfWidth = depth - backInset - thick; // sit forward of the back panel

  const out: PanelDefinition[] = [
    panel(`${idPrefix}-left`, 'left', 'Left side', sideLength, height, thick, material, { f: FRONT }, 1),
    panel(`${idPrefix}-right`, 'right', 'Right side', sideLength, height, thick, material, { f: FRONT }, 1),
    panel(`${idPrefix}-top`, 'top', 'Top', topBottomLength, depth, thick, material, { f: FRONT }, 1),
    panel(`${idPrefix}-bottom`, 'bottom', 'Bottom', topBottomLength, depth, thick, material, { f: FRONT }, 1),
    panel(`${idPrefix}-back`, 'back', 'Back', backWidth, backHeight, thick, material, {}, 1),
  ];

  if (shelves > 0) {
    out.push(
      panel(
        `${idPrefix}-shelf`,
        'shelf',
        'Shelf',
        shelfWidth,
        shelfLength,
        thick,
        material,
        { f: FRONT_BACK },
        shelves
      )
    );
  }

  if (drawers > 0) {
    const drawerFrontWidth = width;
    out.push(
      panel(
        `${idPrefix}-drawer-front`,
        'drawer_front',
        'Drawer front',
        drawerFrontWidth,
        drawerHeight,
        thick,
        material,
        { f: ALL_EDGES, b: ALL_EDGES, l: ALL_EDGES, r: ALL_EDGES },
        drawers
      )
    );
  }

  // sanity: interior height must accommodate all stacked drawers
  if (drawers > 0 && drawers * drawerHeight > interiorHeight) {
    throw new Error('Stacked drawer fronts exceed interior height');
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
