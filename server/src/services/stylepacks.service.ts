import { createHash } from 'node:crypto';
import type { DecorInstance, DesignState, Module, Point2D, Space, WallTreatment } from '@lamna/types';
import {
  automaticWorktopForDisplay, catalogFurnitureParts, closedRoomBoundary, DECOR_SEED, displayWorktopTopZ,
  modulePlanOutline, placeCatalogDecor, pointInPolygon, wallSolidChords, worktopReplacesAutomaticTop,
} from '@lamna/parametric';
import * as designs from './design.service.js';
import { prisma } from '../db.js';

/**
 * A stylepack is a small, declarative bundle that pre-configures finishes for
 * a whole design at once. Apply = derives a new DesignState by mutating room
 * treatments + cabinet defaults + (optionally) lighting metadata, then saves
 * it as a new design version. Stylepacks are intentionally additive — they
 * never remove user content.
 */
export interface Stylepack {
  id: string;
  name: string;
  description: string;
  /** Hex `#rrggbb`. Applied to walls that don't already carry a paint color. */
  wallPaint?: string;
  /** Hex + tile geometry. Applied to floorTilings that have no color set. */
  floor?: { color: string; tileWidth: number; tileHeight: number; grout: number };
  /** Default cabinet material name pushed onto modules whose material is the
   *  legacy fallback `White Laminate`. Set deliberately conservative so we
   *  don't overwrite considered choices. */
  cabinetMaterial?: string;
  /** Default scene lighting hints — the renderer + CenterStage HUD pick this
   *  up via the design payload's loose `lighting` field. */
  lighting?: { hdri?: string; daylightHour?: number; lightsOn?: boolean };
  /** Cover swatch hex or remote thumbnail (purely cosmetic for the picker). */
  swatch: string;
  /** Catalogue prop descriptions resolved into editable placements at apply time. */
  decor?: DecorPlacement[];
  /** True when this pack came from the OrgStylepack table; false for built-ins. */
  source?: 'builtin' | 'org';
}

export interface DecorPlacement {
  /** Stable id used by the editor to allow undo/remove. */
  id: string;
  /** Display name ("Potted plant", "Table lamp"). */
  label: string;
  /** Catalog kind. The renderer maps this to a primitive or GLB asset. */
  kind: 'plant' | 'vase' | 'frame' | 'rug' | 'lamp' | 'book-stack' | 'cushion';
  /** Hex tint (used when no texture available). */
  color?: string;
  /** Approximate footprint in mm. */
  width?: number;
  depth?: number;
  height?: number;
  /** Where to drop the prop. `floor-corner` picks an empty room corner.
   *  `surface-top` lands on the closest cabinet top. `wall-center` mounts on
   *  the longest empty wall. */
  anchor: 'floor-corner' | 'surface-top' | 'wall-center';
}

export const BUILTIN_STYLEPACKS: Stylepack[] = [
  {
    id: 'scandi-light',
    name: 'Scandi Light',
    description: 'Bright whites, oak floors, soft daylight.',
    wallPaint: '#f3f1ec',
    floor: { color: '#c9a86b', tileWidth: 200, tileHeight: 1200, grout: 2 },
    cabinetMaterial: 'White Laminate',
    lighting: { hdri: 'studio_small_03_4k.exr', daylightHour: 11, lightsOn: false },
    swatch: '#f3f1ec',
    decor: [
      { id: 'sl-plant', label: 'Fiddle-leaf fig', kind: 'plant', color: '#3d6a3a', width: 350, depth: 350, height: 1400, anchor: 'floor-corner' },
      { id: 'sl-vase', label: 'White ceramic vase', kind: 'vase', color: '#f5f5f5', width: 180, depth: 180, height: 260, anchor: 'surface-top' },
      { id: 'sl-rug', label: 'Wool rug', kind: 'rug', color: '#d8c8a6', width: 1800, depth: 1200, height: 10, anchor: 'floor-corner' },
    ],
  },
  {
    id: 'urban-walnut',
    name: 'Urban Walnut',
    description: 'Warm walnut cabinets, charcoal walls, evening glow.',
    wallPaint: '#2c2a26',
    floor: { color: '#8a5a3b', tileWidth: 240, tileHeight: 1500, grout: 1 },
    cabinetMaterial: 'Walnut Veneer',
    lighting: { hdri: 'kloofendal_dusk_4k.exr', daylightHour: 18, lightsOn: true },
    swatch: '#8a5a3b',
    decor: [
      { id: 'uw-lamp', label: 'Brass table lamp', kind: 'lamp', color: '#c39a4f', width: 300, depth: 300, height: 520, anchor: 'surface-top' },
      { id: 'uw-frame', label: 'Framed art', kind: 'frame', color: '#1c1c1c', width: 800, depth: 30, height: 1100, anchor: 'wall-center' },
      { id: 'uw-cushion', label: 'Mustard cushion', kind: 'cushion', color: '#c9963a', width: 450, depth: 450, height: 120, anchor: 'surface-top' },
    ],
  },
  {
    id: 'monochrome-marble',
    name: 'Monochrome Marble',
    description: 'Cool marble floors, matte black, high contrast.',
    wallPaint: '#ebe9e6',
    floor: { color: '#dcdcdc', tileWidth: 600, tileHeight: 600, grout: 2 },
    cabinetMaterial: 'Grey Melamine',
    lighting: { hdri: 'photo_studio_loft_hall_4k.exr', daylightHour: 12, lightsOn: true },
    swatch: '#cfcfcf',
    decor: [
      { id: 'mm-vase', label: 'Black sculptural vase', kind: 'vase', color: '#0d0d0d', width: 220, depth: 220, height: 380, anchor: 'surface-top' },
      { id: 'mm-books', label: 'Hardcover stack', kind: 'book-stack', color: '#222222', width: 280, depth: 200, height: 180, anchor: 'surface-top' },
    ],
  },
  {
    id: 'coastal-teal',
    name: 'Coastal Teal',
    description: 'Sea-glass teals, light oak, hazy noon.',
    wallPaint: '#dceae8',
    floor: { color: '#b89366', tileWidth: 200, tileHeight: 1200, grout: 2 },
    cabinetMaterial: 'White Laminate',
    lighting: { hdri: 'kiara_1_dawn_4k.exr', daylightHour: 9, lightsOn: false },
    swatch: '#dceae8',
    decor: [
      { id: 'ct-plant', label: 'Pampas grass', kind: 'plant', color: '#dccfa6', width: 300, depth: 300, height: 1500, anchor: 'floor-corner' },
      { id: 'ct-frame', label: 'Coastal print', kind: 'frame', color: '#1f4f5b', width: 600, depth: 30, height: 800, anchor: 'wall-center' },
    ],
  },
  {
    id: 'industrial-loft',
    name: 'Industrial Loft',
    description: 'Concrete floors, brick walls, dim warehouse lighting.',
    wallPaint: '#7a4a3a',
    floor: { color: '#7d7d7d', tileWidth: 1200, tileHeight: 1200, grout: 4 },
    cabinetMaterial: 'Plywood',
    lighting: { hdri: 'old_depot_4k.exr', daylightHour: 16, lightsOn: true },
    swatch: '#7d7d7d',
    decor: [
      { id: 'il-rug', label: 'Worn jute rug', kind: 'rug', color: '#b58a5a', width: 2000, depth: 1400, height: 8, anchor: 'floor-corner' },
      { id: 'il-lamp', label: 'Filament cage lamp', kind: 'lamp', color: '#3a3a3a', width: 240, depth: 240, height: 380, anchor: 'surface-top' },
    ],
  },
];

/**
 * Merge built-in packs with org overrides. Org rows override builtin packs by
 * matching slug, and `isHidden` rows hide their builtin counterpart.
 */
export async function listStylepacks(orgId: string): Promise<Stylepack[]> {
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  const rows: Array<{ slug: string; payload: string; isHidden: boolean; name: string }> = await (prisma as any).orgStylepack.findMany({
    where: { orgId },
  });
  const overrides = new Map<string, { hidden: boolean; pack?: Stylepack }>();
  for (const r of rows) {
    if (r.isHidden) {
      overrides.set(r.slug, { hidden: true });
    } else {
      try {
        const p = JSON.parse(r.payload) as Omit<Stylepack, 'id'>;
        overrides.set(r.slug, { hidden: false, pack: { ...p, id: r.slug, name: r.name, source: 'org' } });
      } catch {
        // skip malformed payloads
      }
    }
  }
  const merged: Stylepack[] = [];
  for (const b of BUILTIN_STYLEPACKS) {
    const o = overrides.get(b.id);
    if (o?.hidden) continue;
    if (o?.pack) {
      merged.push(o.pack);
      overrides.delete(b.id);
    } else {
      merged.push({ ...b, source: 'builtin' });
    }
  }
  // Remaining org-only packs (slugs that don't match any builtin).
  for (const [, v] of overrides) if (v.pack) merged.push(v.pack);
  return merged;
}

export async function getStylepack(orgId: string, id: string): Promise<Stylepack | undefined> {
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  const row: { slug: string; payload: string; isHidden: boolean; name: string } | null = await (prisma as any).orgStylepack.findUnique({
    where: { orgId_slug: { orgId, slug: id } },
  });
  if (row) {
    if (row.isHidden) return undefined;
    try {
      const p = JSON.parse(row.payload) as Omit<Stylepack, 'id'>;
      return { ...p, id: row.slug, name: row.name, source: 'org' };
    } catch {
      // fall through to builtin
    }
  }
  const b = BUILTIN_STYLEPACKS.find((s) => s.id === id);
  return b ? { ...b, source: 'builtin' } : undefined;
}

/**
 * Upsert an org stylepack. `slug` is what the editor sees as the id; passing
 * a slug that matches a built-in pack overrides it for this org only.
 */
export async function upsertOrgStylepack(
  orgId: string,
  authorId: string,
  input: { slug: string; name: string; payload: Omit<Stylepack, 'id' | 'name' | 'source'>; isHidden?: boolean }
): Promise<Stylepack> {
  const data = {
    orgId,
    slug: input.slug,
    name: input.name,
    authorId,
    payload: JSON.stringify(input.payload),
    isHidden: input.isHidden ?? false,
  };
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  const row = await (prisma as any).orgStylepack.upsert({
    where: { orgId_slug: { orgId, slug: input.slug } },
    create: data,
    update: data,
  });
  return { ...input.payload, id: row.slug, name: row.name, source: 'org' } as Stylepack;
}

export async function deleteOrgStylepack(orgId: string, slug: string): Promise<boolean> {
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  const res = await (prisma as any).orgStylepack.deleteMany({ where: { orgId, slug } });
  return res.count > 0;
}

interface ApplyResult {
  changedRooms: number;
  changedWalls: number;
  changedFloors: number;
  changedModules: number;
  placedDecor: number;
}

const propKeys: Record<DecorPlacement['kind'], string> = {
  plant: 'plant-large', vase: 'acc-vase-medium', frame: 'art-frame-medium',
  rug: 'rug-150x210', lamp: 'lt-table', 'book-stack': 'acc-books', cushion: 'acc-cushion',
};
const propCatalogue = new Map(DECOR_SEED.map(item => [item.id, item]));

function resolvePackProp(space: Space, prop: DecorPlacement, id: string): DecorInstance | undefined {
  const base = propCatalogue.get('built-in:decor:' + propKeys[prop.kind]);
  const boundary = closedRoomBoundary(space);
  if (!base || !boundary) return undefined;
  const item = {
    ...base, name: prop.label,
    defaultWidth: prop.width ?? base.defaultWidth, defaultDepth: prop.depth ?? base.defaultDepth,
    defaultHeight: prop.height ?? base.defaultHeight,
  };
  const ring = boundary.map(([x, y]) => ({ x, y }));
  const { defaultWidth: w, defaultDepth: d, defaultHeight: h } = item;
  const margin = 25;
  const xs = ring.map(p => p.x), ys = ring.map(p => p.y);
  const halfWidth = w / 2 + margin, halfDepth = d / 2 + margin;
  const wallInset = Math.max(0, ...space.walls.filter(wall => !wall.hidden).map(wall => wall.thickness / 2)) + 1;
  const minX = Math.min(...xs) + halfWidth + wallInset, maxX = Math.max(...xs) - halfWidth - wallInset;
  const minY = Math.min(...ys) + halfDepth + wallInset, maxY = Math.max(...ys) - halfDepth - wallInset;
  const middle = { x: (minX + maxX) / 2, y: (minY + maxY) / 2 };
  const floorCandidates = prop.kind === 'rug' ? [middle] : [
    { x: maxX, y: maxY }, { x: minX, y: maxY }, { x: maxX, y: minY }, { x: minX, y: minY }, middle,
  ];
  const corners = ({ x, y }: Point2D) => [
    { x: x - halfWidth, y: y - halfDepth }, { x: x + halfWidth, y: y - halfDepth },
    { x: x + halfWidth, y: y + halfDepth }, { x: x - halfWidth, y: y + halfDepth },
  ];
  const contains = (center: Point2D, p: Point2D) =>
    Math.abs(p.x - center.x) <= halfWidth && Math.abs(p.y - center.y) <= halfDepth;
  const occupied = (p: Point2D, z: number) => (space.decor ?? []).some(other => {
    const footprint = other.catalogModel ?? propCatalogue.get(other.catalogItemId);
    if (!footprint || Math.abs(other.z - z) >= Math.max(25, h)) return false;
    const extents = Math.max(footprint.defaultWidth * (other.sizeFactors?.width ?? 1),
      footprint.defaultDepth * (other.sizeFactors?.depth ?? 1)) * other.scale / 2;
    return Math.abs(other.position.x - p.x) < halfWidth + extents &&
      Math.abs(other.position.y - p.y) < halfDepth + extents;
  });
  const placedAt = (p: Point2D, z: number, orientation = 0): DecorInstance => {
    const instance = { ...placeCatalogDecor(item, space, p, id), position: p, z, orientation, tint: prop.color };
    if (prop.kind === 'frame') {
      // Legacy frame presets already offset their mesh above their placement origin.
      const bottom = Math.min(...catalogFurnitureParts(instance).map(part => part.center[1] - part.size[1] / 2));
      if (Number.isFinite(bottom)) instance.z += z - bottom;
    }
    return instance;
  };

  if (prop.anchor === 'surface-top') {
    const tops = (space.worktops ?? []).filter(top => !top.hidden);
    const supports = [...tops, ...space.modules.flatMap(mod => {
      if (mod.hidden || mod.excludedFromProduction || tops.some(top => worktopReplacesAutomaticTop(top, mod))) return [];
      const top = automaticWorktopForDisplay(mod, space.moduleStyles?.find(style => style.moduleId === mod.id));
      return top ? [top] : [];
    })];
    for (const top of supports) {
      if (top.polygon.length < 3) continue;
      const xs = top.polygon.map(p => p.x), ys = top.polygon.map(p => p.y);
      const x = Math.min(...xs) + halfWidth, y = Math.min(...ys) + halfDepth;
      const spanX = Math.max(...xs) - halfWidth - x, spanY = Math.max(...ys) - halfDepth - y;
      if (spanX < 0 || spanY < 0) continue;
      const z = displayWorktopTopZ(top, space.modules, space.moduleStyles);
      const fractions = [.5, .15, .85];
      const candidates = fractions.flatMap(u => fractions.map(v => ({ x: x + spanX * u, y: y + spanY * v })));
      const available = candidates.find(center => {
        const footprint = [center, ...corners(center)];
        const obstructed = (top.cutouts ?? []).some(hole => footprint.some(p => pointInPolygon(p, hole)) ||
          hole.some(p => contains(center, p)));
        return !obstructed && !occupied(center, z) && footprint.every(p => pointInPolygon(p, top.polygon));
      });
      if (available) return placedAt(available, z);
    }
    return undefined;
  }
  if (prop.anchor === 'wall-center') {
    const z = Math.max(0, 1500 - h / 2);
    const faces = space.walls.filter(wall => !wall.hidden && wall.shape !== 'arc')
      .flatMap(wall => wallSolidChords(wall, space.doors ?? [], space.windows ?? []).map(part => part.chord))
      .sort((a, b) => b.length - a.length);
    for (const face of faces) {
      if (face.length < w + margin * 2 || z < face.bottom || z + h > face.bottom + face.height) continue;
      const radians = face.angleDeg * Math.PI / 180, dx = Math.cos(radians), dy = Math.sin(radians);
      const offset = (face.thickness + d) / 2 + 1;
      for (const side of [1, -1]) {
        const p = { x: face.x + dx * face.length / 2 - side * dy * offset,
          y: face.z + dy * face.length / 2 + side * dx * offset };
        if (pointInPolygon(p, ring) && !occupied(p, z)) return placedAt(p, z, -face.angleDeg + (side < 0 ? 180 : 0));
      }
    }
    return undefined;
  }
  const carcasses = space.modules.filter(mod => !mod.hidden && !mod.excludedFromProduction).map(modulePlanOutline);
  const floor = minX <= maxX && minY <= maxY && floorCandidates.find(p => !occupied(p, 0) &&
    [p, ...corners(p)].every(q => pointInPolygon(q, ring)) &&
    !carcasses.some(outline => [p, ...corners(p)].some(q => pointInPolygon(q, outline)) || outline.some(q => contains(p, q))));
  return floor ? placedAt(floor, 0) : undefined;
}

function applyToSpace(space: Space, pack: Stylepack, result: ApplyResult): void {
  if (pack.wallPaint) {
    const treatments: WallTreatment[] = (space.wallTreatments ?? []).map((t) => ({ ...t }));
    const wallById = new Map(treatments.map((t) => [t.wallId, t]));
    let touched = false;
    for (const wall of space.walls) {
      const cur = wallById.get(wall.id);
      if (!cur) {
        treatments.push({ wallId: wall.id, paintColor: pack.wallPaint });
        touched = true;
      } else if (!cur.paintColor) {
        cur.paintColor = pack.wallPaint;
        touched = true;
      }
    }
    if (touched) {
      space.wallTreatments = treatments;
      result.changedWalls += treatments.length;
    }
  }
  if (pack.floor && space.floorTilings && space.floorTilings.length) {
    for (const ft of space.floorTilings) {
      // Only touch tilings the user hasn't styled — match against a
      // grey "untouched" placeholder used by the floor tool.
      if (!ft.color || ft.color.toLowerCase() === '#cccccc') {
        ft.color = pack.floor.color;
        ft.tileWidth = pack.floor.tileWidth;
        ft.tileHeight = pack.floor.tileHeight;
        ft.grout = pack.floor.grout;
        result.changedFloors++;
      }
    }
  }
  if (pack.cabinetMaterial) {
    for (const mod of space.modules as Module[]) {
      if (!mod.material || mod.material === 'White Laminate') {
        mod.material = pack.cabinetMaterial;
        result.changedModules++;
      }
    }
  }
  if (pack.decor && pack.decor.length) {
    for (const prop of pack.decor) {
      const id = 'stylepack:' + createHash('sha256').update(JSON.stringify([pack.id, prop.id])).digest('hex');
      if ((space.decor?.length ?? 0) >= 500 || space.decor?.some(existing => existing.id === id || existing.id === prop.id)) continue;
      const placement = resolvePackProp(space, prop, id);
      if (!placement) continue;
      (space.decor ??= []).push(placement);
      result.placedDecor++;
    }
  }
  if (pack.wallPaint || pack.floor || pack.cabinetMaterial || (pack.decor && pack.decor.length))
    result.changedRooms++;
}

export async function applyStylepack(
  orgId: string,
  actorId: string,
  designId: string,
  stylepackId: string
): Promise<{ result: ApplyResult; pack: Stylepack; revision: number }> {
  const pack = await getStylepack(orgId, stylepackId);
  if (!pack) throw new Error(`Unknown stylepack '${stylepackId}'`);
  const detail = await designs.getDetail(orgId, designId);
  const state: DesignState = JSON.parse(JSON.stringify(detail.state));
  const result: ApplyResult = { changedRooms: 0, changedWalls: 0, changedFloors: 0, changedModules: 0, placedDecor: 0 };

  for (const r of state.rooms) applyToSpace(r, pack, result);
  if (state.floors) {
    for (const fl of state.floors) for (const r of fl.rooms) applyToSpace(r, pack, result);
  }

  const updated = await designs.update(orgId, actorId, designId, {
    state,
    expectedRevision: detail.currentRevision,
    message: `Applied stylepack: ${pack.name}`,
  });
  return { result, pack, revision: updated.currentRevision };
}
