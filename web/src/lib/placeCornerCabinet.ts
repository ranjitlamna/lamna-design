import type { Module, Point2D, Space, Wall } from '@lamna/types';
import {
  applyCatalogModuleDefaults,
  applyKwPrefs,
  cabinetConflicts,
  cabinetIntersectsWall,
  cabinetOutsideBoundary,
  closedRoomBoundary,
  lCornerExtents,
  defaultCabinetLibrary,
  getKwPrefs,
  SANE_KW_PREFS_DEFAULTS,
} from '@lamna/parametric';
import { newId } from './ids';

export type CornerCabinetVariant = 'L' | 'blind' | 'magic' | 'lazy' | 'diag';

const VARIANT_MATCH: Record<CornerCabinetVariant, (name: string, sub: string) => boolean> = {
  L: (_, sub) => sub === 'L-shape base',
  blind: (_, sub) => sub === 'Blind corner',
  magic: (_, sub) => sub === 'Magic corner',
  lazy: (_, sub) => sub === 'Lazy susan',
  diag: (_, sub) => sub === 'Diagonal base',
};

function pickCornerLibItem(variant: CornerCabinetVariant) {
  const match = VARIANT_MATCH[variant];
  return defaultCabinetLibrary().find(
    (i) => i.category === 'kitchen-corner' && match(i.name, i.subCategory)
  );
}

function cornerDraft(variant: CornerCabinetVariant, kwPrefs: Parameters<typeof getKwPrefs>[0]): Module | null {
  const libItem = pickCornerLibItem(variant);
  if (!libItem) return null;
  const kw = getKwPrefs(kwPrefs, 'kitchen') ?? SANE_KW_PREFS_DEFAULTS.find((p) => p.category === 'kitchen');
  const draft: Module = {
    id: '',
    type: libItem.type,
    x: 0,
    y: 0,
    width: libItem.defaultWidth,
    height: libItem.defaultHeight,
    depth: libItem.defaultDepth,
    thick: libItem.defaultThick,
    shelves: libItem.defaultShelves,
    drawers: libItem.defaultDrawers,
    material: 'mdf-18',
    orientation: 0,
    catalogItemId: `pack:${libItem.id}`,
  };
  const withKw = applyKwPrefs(draft, kw);
  return applyCatalogModuleDefaults(
    {
      id: `pack:${libItem.id}`,
      name: libItem.name,
      type: libItem.type,
      category: libItem.category,
      defaultWidth: libItem.defaultWidth,
      defaultHeight: libItem.defaultHeight,
      defaultDepth: libItem.defaultDepth,
      defaultThick: libItem.defaultThick,
      defaultShelves: libItem.defaultShelves,
      defaultDrawers: libItem.defaultDrawers,
    },
    withKw.module
  );
}

function ray(wall: Wall, start: Point2D, end: Point2D) {
  const length = Math.hypot(end.x - start.x, end.y - start.y);
  return { start, length, dx: (end.x - start.x) / length, dy: (end.y - start.y) / length, wall };
}

export function listCornerPlacements(room: Space, variant: CornerCabinetVariant, kwPrefs: Parameters<typeof getKwPrefs>[0]) {
  const options: { id: string; label: string; module: Module }[] = [];
  const draft = cornerDraft(variant, kwPrefs);
  if (!draft) return options;
  const boundary = closedRoomBoundary(room);
  const span = lCornerExtents(draft);
  const walls = room.walls.map((wall, index) => ({
    wall, index, rays: [ray(wall, wall.start, wall.end), ray(wall, wall.end, wall.start)],
  })).filter(({wall, rays}) => !wall.hidden && wall.shape !== 'arc' && rays[0]!.length > 2);
  for (const [i, a] of walls.entries()) {
    for (const b of walls.slice(i + 1)) {
      for (const u of a.rays) for (const v of b.rays) {
        if (Math.hypot(u.start.x - v.start.x, u.start.y - v.start.y) > 2) continue;
        if (Math.abs(u.dx * v.dx + u.dy * v.dy) > 0.0005) continue;
        const [x, y] = u.dx * v.dy - u.dy * v.dx > 0 ? [u, v] : [v, u];
        const insetX = y.wall.thickness / 2, insetY = x.wall.thickness / 2;
        if (insetX + (span?.spanX ?? draft.width) > x.length || insetY + (span?.spanY ?? draft.depth) > y.length) continue;
        const candidate = { ...draft,
          x: (u.start.x + v.start.x) / 2 + x.dx * insetX + y.dx * insetY,
          y: (u.start.y + v.start.y) / 2 + x.dy * insetX + y.dy * insetY,
          orientation: (Math.atan2(x.dy, x.dx) * 180 / Math.PI + 360) % 360 };
        if (cabinetOutsideBoundary(candidate, boundary) || cabinetIntersectsWall(room, candidate) || cabinetConflicts(room, candidate).length) continue;
        options.push({ id: JSON.stringify([a.wall.id, b.wall.id].sort()),
          label: `Wall ${a.index + 1} / Wall ${b.index + 1}`, module: candidate });
      }
    }
  }
  return options;
}

export function placeCornerCabinetInRoom(room: Space, variant: CornerCabinetVariant,
  kwPrefs: Parameters<typeof getKwPrefs>[0], locationId?: string): Module | null {
  const options = listCornerPlacements(room, variant, kwPrefs);
  const chosen = locationId ? options.find(option => option.id === locationId) : options[0];
  return chosen ? { ...chosen.module, id: newId('mod') } : null;
}

export function listCornerCabinetVariants(): Array<{ id: CornerCabinetVariant; label: string }> {
  return [
    { id: 'L', label: 'L-shape base' },
    { id: 'blind', label: 'Blind corner' },
    { id: 'magic', label: 'Magic corner' },
    { id: 'lazy', label: 'Lazy susan' },
    { id: 'diag', label: 'Diagonal base' },
  ];
}
