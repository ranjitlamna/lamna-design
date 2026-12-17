import type { KwCountertopPrefs, Module, Point2D, Space, Wall, Worktop } from '@lamna/types';
import { isArcWall, wallLength } from './arcs.js';
import polygonClipping, { type Pair, type Polygon } from 'polygon-clipping';
import { modulePlanCorners, modulePlanOutline, modulePlanPoint } from './planDrawScale.js';
import { wallSolids, wallChordPlanCorners, wallInsideSide } from './wallSolids.js';
import { cabinetHeightRule, displayWorktopTopZ, moduleCarcassCenterYMm, resolveCabinetStack, wallMounted, worktopTopZForModules, type CabinetStackStyle } from './cabinetStack.js';
import { pointInPolygon } from './placementWarnings.js';

export function supportsWorktop(m: Module): boolean {
  return !m.hidden && (m.type === 'base' || m.type === 'corner') &&
    cabinetHeightRule({ moduleType: m.type, catalogItemId: m.catalogItemId, heightMm: m.height, depthMm: m.depth }) === 'base-excludes-skirt-and-top';
}

function worktopStock(top: Worktop): Polygon {
  return [top.polygon, ...(top.cutouts ?? []).filter(hole => hole.length >= 3)]
    .map(ring => ring.map(({ x, y }): Pair => [x, y]));
}

/** A linked or centred slab can replace the default top only where it has material. */
export function worktopReplacesAutomaticTop(top: Worktop, module: Module): boolean {
  if (top.hidden || top.polygon.length < 3) return false;
  if (!top.sourceModuleIds?.includes(module.id) && !pointInPolygon(modulePlanCenter(module), top.polygon)) return false;
  return polygonClipping.intersection(worktopStock(top), slabPolygon(module, 0)).length > 0;
}

/** Display the module's explicit template until a separate worktop covers it. */
export function automaticWorktopWithCutout(module: Module, style?: CabinetStackStyle): Worktop | undefined {
  return module.worktopCutout ? automaticWorktopForDisplay(module, style) : undefined;
}

/** Use the worktop mesh for a saved profile or a saved opening. */
export function automaticWorktopForDisplay(module: Module, style?: CabinetStackStyle): Worktop | undefined {
  const profile = module.countertopSpec?.edgeProfile;
  if (!profile && !module.worktopCutout) return;
  const stack = resolveCabinetStack(module, style);
  if (stack.countertopMm <= 0) return;
  const slab = buildWorktopFromModules([module], {
    overhang: 0, thickness: stack.countertopMm, topZ: stack.carcassTopMm + stack.countertopMm,
    material: module.countertopSpec?.material ?? 'countertop', edgeProfile: profile ?? 'square',
  });
  if (!slab || (module.worktopCutout && !slab.cutouts?.length)) return;
  return {
    ...slab,
    id: module.worktopCutout ? `automatic-cutout-${module.id}` : `automatic-profile-${module.id}`,
    cutouts: module.worktopCutout ? slab.cutouts : undefined,
  };
}

function worktopSupportClearance(
  top: Worktop,
  room: Pick<Space, 'modules' | 'moduleStyles'>,
  includeModeledSupports: boolean,
): { fitTopZ: number; overlapMm: number; gapMm: number; modeledSupport?: true } | undefined {
  if (top.hidden || top.polygon.length < 3 || (!top.sourceModuleIds?.length && top.thickness > 120)) return;
  const slab = worktopStock(top);
  const supportHeights = room.modules.flatMap(module => {
    if (module.hidden || (top.sourceModuleIds?.length && !top.sourceModuleIds.includes(module.id))) return [];
    // A shallow storage base has no automatic top, but can support an authored slab.
    const storageBase = (module.type === 'base' || module.type === 'corner') &&
      module.height >= 400 && module.height <= 1100 && !wallMounted(module) &&
      (top.sourceModuleIds?.includes(module.id) || pointInPolygon(modulePlanCenter(module), top.polygon));
    if ((!supportsWorktop(module) && !storageBase) ||
      !polygonClipping.intersection(slab, slabPolygon(module, 0)).length) return [];
    const style = room.moduleStyles?.find(candidate => candidate.moduleId === module.id);
    return [moduleCarcassCenterYMm(module, style) + module.height / 2];
  });
  if (!supportHeights.length) return;
  const cabinetTop = Math.max(...supportHeights);
  const displayedTop = displayWorktopTopZ(top, room.modules, room.moduleStyles);
  const underside = displayedTop - top.thickness;
  let supportTop = cabinetTop;
  if (includeModeledSupports && underside > cabinetTop) {
    for (const module of room.modules) {
      // Only planar native solids have a reliable cap at the saved height.
      if (module.type !== 'massing' || module.hidden || module.excludedFromProduction ||
        module.massingPitchDeg || module.massingRollDeg || module.importMeshGeometry ||
        module.csgOps?.length || module.massingEdgeRadiusMm) continue;
      const cap = (module.mountBottomMm ?? 0) + module.height;
      if (cap <= supportTop || cap > underside + 0.5) continue;
      if (polygonClipping.intersection(slab, slabPolygon(module, 0)).length) supportTop = cap;
    }
  }
  const fitTopZ = supportTop + top.thickness;
  const overlapMm = fitTopZ - displayedTop;
  return {
    fitTopZ, overlapMm: Math.max(0, overlapMm), gapMm: Math.max(0, -overlapMm),
    ...(supportTop > cabinetTop && { modeledSupport: true }),
  };
}

/** Fit a slab against its cabinets without lowering it through a modeled support. */
export function worktopCabinetClearance(top: Worktop, room: Pick<Space, 'modules' | 'moduleStyles'>) {
  return worktopSupportClearance(top, room, true);
}

/** Move only slabs still at their generated height. Explicit offsets and outlines stay authored. */
export function refitLinkedWorktopElevations(room: Space, moduleId: string, nextModule: Module): Worktop[] | undefined {
  if (!room.worktops?.length) return room.worktops;
  const nextRoom = { ...room, modules: room.modules.map(module => module.id === moduleId ? nextModule : module) };
  let changed = false;
  const fitted = room.worktops.map(top => {
    if (top.outlineLocked || !top.sourceModuleIds?.includes(moduleId)) return top;
    const prior = worktopSupportClearance(top, room, false);
    const next = worktopSupportClearance(top, nextRoom, false);
    if (!prior || !next || Math.abs(top.topZ - prior.fitTopZ) > 0.5 || top.topZ === next.fitTopZ) return top;
    changed = true;
    return { ...top, topZ: next.fitTopZ };
  });
  return changed ? fitted : room.worktops;
}

/** Editable backsplash rectangles for straight slab edges meeting this wall face. */
export function worktopBacksplashRegions(
  wall: Wall, tops: Pick<Worktop, 'id' | 'polygon' | 'topZ' | 'hidden'>[], boundary?: Point2D[],
  modules: Module[] = [], styles?: CabinetStackStyle[],
) {
  const length = wallLength(wall);
  if (isArcWall(wall) || !length || wall.hidden) return [];
  const dx = (wall.end.x - wall.start.x) / length, dy = (wall.end.y - wall.start.y) / length;
  const face = wall.thickness / 2;
  const inside = wallInsideSide(wall, boundary);
  const along = (p: Point2D) => (p.x - wall.start.x) * dx + (p.y - wall.start.y) * dy;
  const across = (p: Point2D) => (p.y - wall.start.y) * dx - (p.x - wall.start.x) * dy;
  const overheads = modules.flatMap(mod => {
    if (mod.hidden || !wallMounted(mod)) return [];
    const ring = modulePlanCorners(mod);
    const bottom = moduleCarcassCenterYMm(mod, styles?.find(style => style.moduleId === mod.id)) - mod.height / 2;
    return ring.flatMap((a, i) => {
      const b = ring[(i + 1) % ring.length]!;
      const at = across(a);
      if (Math.abs(across(b) - at) > 1 || Math.abs(at - inside * face) > 20.01) return [];
      return [{ start: Math.min(along(a), along(b)), end: Math.max(along(a), along(b)), bottom }];
    });
  }).sort((a, b) => a.start - b.start);
  return tops.flatMap(top => top.hidden || top.topZ >= wall.height ? [] : top.polygon.flatMap((a, i, ring) => {
    const b = ring[(i + 1) % ring.length]!;
    const distance = across(a);
    // Allow a fitting gap of up to 20 mm. Reject diagonal edges and free-standing islands.
    if (Math.abs(across(b) - distance) > 1 || Math.abs(distance - inside * face) > 20) return [];
    const start = Math.max(0, Math.min(along(a), along(b)));
    const end = Math.min(length, Math.max(along(a), along(b)));
    if (end - start < 1) return [];
    const above = overheads.filter(c => c.bottom > top.topZ && c.end > start + 1 && c.start < end - 1);
    const underside = Math.min(...above.map(c => c.bottom));
    let coveredTo = start;
    for (const cabinet of above) {
      if (Math.abs(cabinet.bottom - underside) < 1 && cabinet.start <= coveredTo + 1)
        coveredTo = Math.max(coveredTo, cabinet.end);
    }
    const cabinetBottom = coveredTo >= end - 1 && Number.isFinite(underside) ? underside : undefined;
    const head = Math.min(wall.height, cabinetBottom ?? Math.min(top.topZ + 600, underside));
    return [{ worktopId: top.id, start, end, cabinetBottom, shapeMask: {
      u0: start / length, u1: end / length, v0: top.topZ / wall.height, v1: head / wall.height,
    } }];
  }));
}

/** Use the same visible worktop footprint and height as the cabinet preview. */
export function roomWorktopBacksplashRegions(
  wall: Wall, room: Pick<Space, 'modules' | 'moduleStyles' | 'worktops'>, boundary?: Point2D[],
) {
  const authored = room.worktops ?? [];
  const automaticByHeight = new Map<number, Polygon[]>();
  for (const mod of room.modules) {
    if (!supportsWorktop(mod) || authored.some(top => worktopReplacesAutomaticTop(top, mod))) continue;
    const style = room.moduleStyles?.find(candidate => candidate.moduleId === mod.id);
    const stack = resolveCabinetStack(mod, style);
    if (stack.countertopMm <= 0) continue;
    const topZ = stack.carcassTopMm + stack.countertopMm;
    const profiles = automaticByHeight.get(topZ) ?? [];
    profiles.push(slabPolygon(mod, 0));
    automaticByHeight.set(topZ, profiles);
  }
  const automatic = Array.from(automaticByHeight).flatMap(([topZ, polygons]) =>
    polygonClipping.union(polygons[0]!, ...polygons.slice(1)).map(([outer], index) => ({
      id: `automatic-${topZ}-${index}`, topZ,
      polygon: outer!.slice(0, -1).map(([x, y]) => ({ x, y })),
    })),
  );
  const displayed = authored.map(top => ({
    ...top, topZ: displayWorktopTopZ(top, room.modules, room.moduleStyles),
  }));
  return worktopBacksplashRegions(wall, [...displayed, ...automatic], boundary, room.modules, room.moduleStyles);
}

/**
 * Build one worktop over the given base modules. A straight run stays a
 * rectangle. An L or U keeps the empty corner out of the polygon. A sink
 * base adds a cutout that is saved with the slab.
 */
export function buildWorktopFromModules(
  modules: Module[],
  opts: {
    overhang?: number;
    thickness?: number;
    edgeProfile?: Worktop['edgeProfile'];
    material?: string;
    /** Top surface above the slab, mm. Defaults to the Infurnia base stack. */
    topZ?: number;
    styles?: CabinetStackStyle[];
    room?: Pick<Space, 'walls' | 'doors' | 'windows'>;
  } = {}
): Omit<Worktop, 'id'> | null {
  if (!modules.length || !modules.every(supportsWorktop)) return null;
  const overhang = opts.overhang ?? 20;
  const thickness = opts.thickness ?? 40;
  const topZ = opts.topZ ?? worktopTopZForModules(modules, { thicknessMm: thickness, styles: opts.styles });
  // Offset each cabinet in its own footprint before joining the outlines. A narrow
  // joint is covered only when the requested overhang actually spans it.
  const slabs = modules.map(m => slabPolygon(m, overhang));
  let joined = polygonClipping.union(slabs[0]!, ...slabs.slice(1));
  if (opts.room) {
    const room = opts.room;
    const walls = room.walls.flatMap(w => wallSolids(w, room.doors ?? [], room.windows ?? []))
      .filter(p => p.bottom < topZ && p.bottom + p.height > topZ - thickness)
      .map(p => [wallChordPlanCorners(p).map(({x,y}): Pair => [x,y])]);
    if (walls.length) joined = polygonClipping.difference(joined, ...walls);
  }
  if (joined.length !== 1) return null;
  const rings = joined[0]!.map(ring => ring.slice(0, -1).map(([x, y]) => ({ x, y })));
  const polygon = rings[0]!;
  const cutouts = rings.slice(1);
  for (const mod of modules) {
    if (mod.worktopCutout) {
      if (cutoutFitError(mod.width, mod.depth, mod.worktopCutout)) return null;
      const opening = templateCutout(mod);
      const hole: Polygon = [opening.map(({ x, y }): Pair => [x, y])];
      if (polygonClipping.difference(hole, joined).length) return null;
      cutouts.push(opening);
    } else if (isSinkModule(mod)) {
      const opening = sinkCutout(mod);
      if (opening) cutouts.push(opening);
    }
  }
  return {
    polygon,
    topZ,
    thickness,
    overhang,
    edgeProfile: opts.edgeProfile ?? 'eased',
    material: opts.material ?? 'quartz-white',
    ...(cutouts.length ? { cutouts } : {}),
  };
}

export function isSinkModule(mod: Module): boolean {
  const id = `${mod.catalogItemId ?? ''} ${mod.id}`.toLowerCase();
  return id.includes('ksink') || /(^|[^a-z])sink([^a-z]|$)/.test(id);
}

export function cutoutFitError(width: number, depth: number, spec: NonNullable<Module['worktopCutout']>): string | undefined {
  const left = spec.leftMm ?? (width - spec.width) / 2;
  const back = spec.backMm ?? (depth - spec.depth) / 2;
  if (left <= 0 || back <= 0 || left + spec.width >= width || back + spec.depth >= depth)
    return 'The appliance opening must fit inside the cabinet. Check the template dimensions and offsets.';
  if ((spec.radiusMm ?? 0) > Math.min(spec.width, spec.depth) / 2)
    return 'The corner radius cannot exceed half the smaller opening dimension.';
}

/** Positive bulge is a counterclockwise arc in the source coordinate plane. */
export function templateCutoutPath(mod: Module): Array<Point2D & { bulge?: number }> {
  return cutoutVertices(mod, true);
}

export function templateCutout(mod: Module): Point2D[] {
  return cutoutVertices(mod, false);
}

function cutoutVertices(mod: Module, exact: boolean): Array<Point2D & { bulge?: number }> {
  const spec = mod.worktopCutout;
  if (!spec) return [];
  const x = spec.leftMm ?? (mod.width - spec.width) / 2, y = spec.backMm ?? (mod.depth - spec.depth) / 2;
  const r = spec.radiusMm ?? 0;
  if (r > 0) {
    // Bound chord error to 0.1 mm. Keep the exact radius in the template for fabrication.
    const steps = exact ? 1 : Math.max(1, Math.ceil(Math.PI / (4 * Math.acos(Math.max(0, 1 - 0.1 / r)))));
    const points: Array<Point2D & { bulge?: number }> = [];
    const centres = [[x + spec.width - r, y + r], [x + spec.width - r, y + spec.depth - r],
      [x + r, y + spec.depth - r], [x + r, y + r]];
    centres.forEach(([cx, cy], corner) => {
      for (let i = 0; i <= steps; i++) {
        const angle = (corner - 1 + i / steps) * Math.PI / 2;
        const p = modulePlanPoint(mod, cx! + r * Math.cos(angle), cy! + r * Math.sin(angle));
        const last = points.at(-1);
        if (!last || Math.hypot(p.x - last.x, p.y - last.y) > 1e-8) points.push(p);
        if (exact && i === 0) points[points.length - 1]!.bulge = Math.tan(Math.PI / 8);
      }
    });
    const first = points[0]!, last = points.at(-1)!;
    if (Math.hypot(first.x - last.x, first.y - last.y) < 1e-8) points.pop();
    return points;
  }
  return [[x, y], [x + spec.width, y], [x + spec.width, y + spec.depth], [x, y + spec.depth]]
    .map(([u, v]) => modulePlanPoint(mod, u!, v!));
}

export function matchesCutoutTemplate(ring: Point2D[], module: Module): boolean {
  const corners = templateCutout(module);
  if (ring.length !== corners.length || !corners.length) return false;
  return ring.some((_, start) => [1, -1].some(direction =>
    corners.every((corner, i) => {
      const p = ring[(start + direction * i + ring.length) % ring.length]!;
      return Math.hypot(corner.x - p.x, corner.y - p.y) < 0.01;
    })
  ));
}

/** Bases that touch `seeds`, including the seeds. Gap is the open joint between carcasses. */
export function connectedBaseModules(bases: Module[], seeds: Module[], gapMm = 40): Module[] {
  const pool = bases.filter(supportsWorktop);
  const profiles = new Map([...pool, ...seeds].map(m => {
    const polygon = slabPolygon(m, gapMm / 2);
    const xs = polygon[0]!.map(p => p[0]), ys = polygon[0]!.map(p => p[1]);
    return [m.id, { polygon, left: Math.min(...xs), right: Math.max(...xs), top: Math.min(...ys), bottom: Math.max(...ys) }];
  }));
  const chosen = new Map<string, Module>();
  const queue = seeds.filter(supportsWorktop);
  while (queue.length) {
    const current = queue.pop()!;
    if (chosen.has(current.id)) continue;
    chosen.set(current.id, current);
    const a = profiles.get(current.id)!;
    for (const other of pool) {
      if (chosen.has(other.id)) continue;
      const b = profiles.get(other.id)!;
      if (a.left > b.right || b.left > a.right || a.top > b.bottom || b.top > a.bottom) continue;
      if (polygonClipping.union(a.polygon, b.polygon).length === 1) queue.push(other);
    }
  }
  return [...chosen.values()];
}

/** Build the run from the clicked cabinet's slab specification and support level. */
export function buildWorktopRun(
  room: Pick<Space, 'modules' | 'moduleStyles' | 'worktops' | 'walls' | 'doors' | 'windows'>,
  anchor: Module,
  defaults: Partial<KwCountertopPrefs> = {},
): Omit<Worktop, 'id'> | null {
  const styleFor = (mod: Module) => room.moduleStyles?.find(style => style.moduleId === mod.id);
  const covered = (mod: Module) => room.worktops?.some(top => worktopReplacesAutomaticTop(top, mod));
  if (!supportsWorktop(anchor) || covered(anchor)) return null;
  const specFor = (mod: Module) => ({
    material: mod.countertopSpec?.material ?? defaults.material ?? 'quartz-white',
    thickness: mod.countertopSpec?.thicknessMm ?? defaults.thicknessMm ?? 40,
    edgeProfile: mod.countertopSpec?.edgeProfile ?? defaults.edgeProfile ?? 'eased' as const,
    bottom: resolveCabinetStack(mod, styleFor(mod)).carcassTopMm,
  });
  const spec = specFor(anchor);
  const compatible = room.modules.filter(mod => {
    if (!supportsWorktop(mod) || covered(mod)) return false;
    const other = specFor(mod);
    return other.material === spec.material && other.thickness === spec.thickness &&
      other.edgeProfile === spec.edgeProfile && Math.abs(other.bottom - spec.bottom) <= .01;
  });
  const run = connectedBaseModules(compatible, [anchor]);
  const slab = buildWorktopFromModules(run, {
    room, overhang: 20, thickness: spec.thickness, edgeProfile: spec.edgeProfile,
    material: spec.material, topZ: spec.bottom + spec.thickness,
  });
  if (!slab) return null;
  const sourceModuleIds = run.map(mod => mod.id);
  const overlapsLevel = (bottom: number, top: number) => Math.min(top, slab.topZ) > Math.max(bottom, spec.bottom) + .01;
  const adjacent = room.modules.filter(mod => !sourceModuleIds.includes(mod.id) && supportsWorktop(mod)).flatMap(mod => {
    const other = specFor(mod);
    return overlapsLevel(other.bottom, other.bottom + other.thickness) ? [slabPolygon(mod, 0)] : [];
  });
  const occupied = (room.worktops ?? []).filter(top => !top.hidden).flatMap(top => {
    const level = displayWorktopTopZ(top, room.modules, room.moduleStyles);
    return overlapsLevel(level - top.thickness, level) ? [worktopStock(top).slice(0, 1)] : [];
  });
  const planRing = (polygon: Point2D[]): Pair[] => polygon.map(({ x, y }) => [x, y]);
  const outline = [planRing(slab.polygon)];
  const blockers = [...adjacent, ...occupied].filter(other => polygonClipping.intersection(outline, other).length);
  if (!blockers.length) return { ...slab, sourceModuleIds };
  const trimmed = polygonClipping.difference(outline, ...blockers);
  if (trimmed.length !== 1 || slab.cutouts?.some(hole => polygonClipping.difference([planRing(hole)], trimmed).length)) return null;
  const [outer, ...holes] = trimmed[0]!.map(ring => ring.slice(0, -1).map(([x, y]) => ({ x, y })));
  // A boundary trimmed against another slab is an authored outline.
  return { ...slab, polygon: outer!, cutouts: [...holes, ...(slab.cutouts ?? [])], sourceModuleIds, outlineLocked: true };
}

/**
 * A cabinet move rebuilds a top that was generated from that cabinet.
 * A designer-edited outline (`outlineLocked`) stays where it was drawn.
 */
export function refreshLinkedWorktops<T extends Worktop & { sourceModuleIds?: string[]; outlineLocked?: boolean }>(
  worktops: T[] | undefined,
  modules: Module[],
  changedId: string,
  room?: Pick<Space, 'walls' | 'doors' | 'windows' | 'moduleStyles'>,
): T[] | undefined {
  if (!worktops?.length) return worktops;
  let changed = false;
  const next = worktops.map((wt) => {
    if (wt.outlineLocked || !wt.sourceModuleIds?.includes(changedId)) return wt;
    const bases = modules.filter((m) => wt.sourceModuleIds!.includes(m.id));
    if (bases.length === 0) return wt;
    const rebuilt = buildWorktopFromModules(bases, {
      room, styles: room?.moduleStyles,
      overhang: wt.overhang,
      thickness: wt.thickness,
      edgeProfile: wt.edgeProfile,
      material: wt.material,
    });
    if (!rebuilt) return wt;
    changed = true;
    return {
      ...wt,
      polygon: rebuilt.polygon,
      cutouts: rebuilt.cutouts,
      topZ: rebuilt.topZ,
    };
  });
  return changed ? next : worktops;
}

/** Move a designer-selected cabinet group after its connected walls have been revised. */
export function translateCabinetsWithWorktops(room: Space, ids: ReadonlySet<string>, dx: number, dy: number): Space | { error: string } {
  const shift = (p: Point2D) => ({ x: p.x + dx, y: p.y + dy });
  const modules = room.modules.map(m => ids.has(m.id) ? { ...m, ...shift(m) } : m);
  const worktops: Worktop[] = [];
  for (const top of room.worktops ?? []) {
    const sources = top.sourceModuleIds ?? [];
    if (!sources.some(id => ids.has(id))) {
      worktops.push(top);
      continue;
    }
    if (top.outlineLocked || top.seams?.length) {
      if (!sources.every(id => ids.has(id)))
        return { error: 'Select all cabinets supporting the worktop with the edited outline or seams to move it as one piece.' };
      worktops.push({ ...top, polygon: top.polygon.map(shift), cutouts: top.cutouts?.map(ring => ring.map(shift)) });
      continue;
    }
    const bases = modules.filter(m => sources.includes(m.id));
    const rebuilt = buildWorktopFromModules(bases, { room, styles: room.moduleStyles, overhang: top.overhang,
      topZ: top.topZ, thickness: top.thickness, material: top.material, edgeProfile: top.edgeProfile });
    if (bases.length !== sources.length || !rebuilt)
      return { error: 'The move would break the linked worktop. Select its other supports or revise the worktop first.' };
    worktops.push({ ...top, polygon: rebuilt.polygon, cutouts: rebuilt.cutouts });
  }
  return { ...room, modules, ...(room.worktops && { worktops }) };
}

export function modulePlanCenter(mod: Module): Point2D {
  const corners = modulePlanCorners(mod);
  const x = corners.reduce((sum, c) => sum + c.x, 0) / corners.length;
  const y = corners.reduce((sum, c) => sum + c.y, 0) / corners.length;
  return { x, y };
}

function slabPolygon(mod: Module, overhang: number): Polygon {
  const ring = offsetClosedRing(modulePlanOutline(mod), overhang);
  // Micrometre precision keeps independently rotated touching edges coincident.
  return [ring.map(({ x, y }): Pair => [Math.round(x * 1000) / 1000, Math.round(y * 1000) / 1000])];
}

function sinkCutout(mod: Module): Point2D[] | null {
  const ix = Math.min(80, mod.width / 4), iy = Math.min(80, mod.depth / 4);
  if (mod.width - 2 * ix < 80 || mod.depth - 2 * iy < 80) return null;
  return [[ix, iy], [mod.width - ix, iy], [mod.width - ix, mod.depth - iy], [ix, mod.depth - iy]]
    .map(([x, y]) => modulePlanPoint(mod, x!, y!));
}

function offsetClosedRing(ring: Point2D[], distance: number): Point2D[] {
  if (ring.length < 3 || distance === 0) return ring;
  let signed = 0;
  for (let i = 0; i < ring.length; i++) {
    const a = ring[i]!;
    const b = ring[(i + 1) % ring.length]!;
    signed += a.x * b.y - b.x * a.y;
  }
  const outward = signed > 0 ? -1 : 1;
  const lines = ring.map((a, i) => {
    const b = ring[(i + 1) % ring.length]!;
    const dx = b.x - a.x;
    const dy = b.y - a.y;
    const len = Math.hypot(dx, dy) || 1;
    const nx = ((-dy) / len) * distance * outward;
    const ny = (dx / len) * distance * outward;
    return { p: { x: a.x + nx, y: a.y + ny }, d: { x: dx, y: dy } };
  });
  const out: Point2D[] = [];
  for (let i = 0; i < lines.length; i++) {
    const prev = lines[(i - 1 + lines.length) % lines.length]!;
    const cur = lines[i]!;
    const hit = intersectOffset(prev.p, prev.d, cur.p, cur.d);
    out.push(hit ?? cur.p);
  }
  return out;
}

function intersectOffset(
  p: Point2D,
  d: Point2D,
  q: Point2D,
  e: Point2D
): Point2D | null {
  const det = d.x * e.y - d.y * e.x;
  if (Math.abs(det) < 1e-6) return null;
  const t = ((q.x - p.x) * e.y - (q.y - p.y) * e.x) / det;
  return { x: p.x + t * d.x, y: p.y + t * d.y };
}

