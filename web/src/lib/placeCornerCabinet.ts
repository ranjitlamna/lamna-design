import type { Module, Space } from '@lamna/types';
import {
  applyCatalogModuleDefaults,
  applyKwPrefs,
  defaultCabinetLibrary,
  getKwPrefs,
  SANE_KW_PREFS_DEFAULTS,
} from '@lamna/parametric';
import { newId } from './ids';
import { findLShapeWallCorner, type WallEdge } from './wallRunPlacement';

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

function cornerPoint(primary: WallEdge, secondary: WallEdge): { x: number; y: number } | null {
  if (primary.axis === 'h' && secondary.axis === 'v') {
    return { x: secondary.x, y: primary.y };
  }
  if (primary.axis === 'v' && secondary.axis === 'h') {
    return { x: primary.x, y: secondary.y };
  }
  return null;
}

/** Place a corner cabinet SKU at detected L-shape wall corner (rev 15 P2.11). */
export function placeCornerCabinetInRoom(
  room: Space,
  variant: CornerCabinetVariant,
  kwPrefs: Parameters<typeof getKwPrefs>[0]
): Module | null {
  const corner = findLShapeWallCorner(room);
  if (!corner) return null;

  const libItem = pickCornerLibItem(variant);
  if (!libItem) return null;

  const pt = cornerPoint(corner.primary, corner.secondary);
  if (!pt) return null;

  const halfP = corner.primary.thickness / 2;
  const halfS = corner.secondary.thickness / 2;
  let x = pt.x;
  let y = pt.y;
  let orientation = 0;

  if (corner.primary.axis === 'h' && corner.secondary.axis === 'v') {
    x = pt.x + halfS;
    y = pt.y + halfP;
    orientation = corner.primary.side === 'top' ? 0 : 180;
  } else if (corner.primary.axis === 'v' && corner.secondary.axis === 'h') {
    x = pt.x + halfS;
    y = pt.y + halfP;
    orientation = corner.secondary.side === 'top' ? 0 : 180;
  }

  const kw = getKwPrefs(kwPrefs, 'kitchen') ?? SANE_KW_PREFS_DEFAULTS.find((p) => p.category === 'kitchen');
  const draft: Module = {
    id: newId('mod'),
    type: libItem.type,
    x: Math.round(x),
    y: Math.round(y),
    width: libItem.defaultWidth,
    height: libItem.defaultHeight,
    depth: libItem.defaultDepth,
    thick: libItem.defaultThick,
    shelves: libItem.defaultShelves,
    drawers: libItem.defaultDrawers,
    material: 'mdf-18',
    orientation,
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

export function listCornerCabinetVariants(): Array<{ id: CornerCabinetVariant; label: string }> {
  return [
    { id: 'L', label: 'L-shape base' },
    { id: 'blind', label: 'Blind corner' },
    { id: 'magic', label: 'Magic corner' },
    { id: 'lazy', label: 'Lazy susan' },
    { id: 'diag', label: 'Diagonal base' },
  ];
}
