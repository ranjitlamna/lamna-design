import type { CatalogItem, Module, ModuleType, Space } from '@lamna/types';
import {
  applyCatalogModuleDefaults,
  applyKwPrefs,
  defaultCabinetLibrary,
  getKwPrefs,
  SANE_KW_PREFS_DEFAULTS,
} from '@lamna/parametric';
import { newId } from './ids';
import {
  collectRunModuleIds,
  edgeSpanMm,
  findBestKitchenRunEdge,
  findGalleyWallPair,
  findLShapeWallCorner,
  findPolygonCornerPair,
  layoutModulesOnWallEdge,
  rebalanceWallRun,
  type WallEdge,
} from './wallRunPlacement';

function resolveKitchenKwPrefs(kwPrefs: Parameters<typeof getKwPrefs>[0]) {
  return getKwPrefs(kwPrefs, 'kitchen') ?? SANE_KW_PREFS_DEFAULTS.find((p) => p.category === 'kitchen');
}

export interface KitchenRunKitOptions {
  /** Number of base cabinets along the longest wall span. Default 3. */
  baseCount?: number;
  /** Base module width mm. Default 600. */
  baseWidthMm?: number;
  /** Match wall units to base count. Default true. */
  includeWallRow?: boolean;
  /** Loft row aligned to base run. Default true when includeWallRow. */
  includeLoftRow?: boolean;
  /** Tall pantry pullout at run start. Default true. */
  includeTallPantry?: boolean;
  /** Place matching run on galley opposite wall when detected. Default true. */
  galleyOppositeRun?: boolean;
  /** Place shorter run on L-shape perpendicular leg when detected. Default true. */
  lShapeCornerRun?: boolean;
  /** Oven/appliance tower at run end. Default true. */
  includeApplianceTower?: boolean;
}

export interface KitchenRunKitResult {
  baseModules: Module[];
  wallModules: Module[];
  loftModules: Module[];
  tallModules: Module[];
  applianceModules: Module[];
  wallSpanMm: number;
  gapMm: number;
}

function libraryItemToCatalog(it: ReturnType<typeof defaultCabinetLibrary>[number]): CatalogItem {
  return {
    id: `pack:${it.id}`,
    name: it.name,
    type: it.type,
    category: it.category,
    defaultWidth: it.defaultWidth,
    defaultHeight: it.defaultHeight,
    defaultDepth: it.defaultDepth,
    defaultThick: it.defaultThick,
    defaultShelves: it.defaultShelves,
    defaultDrawers: it.defaultDrawers,
  };
}

function pickCatalogTemplate(type: ModuleType, width: number): CatalogItem {
  const lib = defaultCabinetLibrary();
  const hit =
    lib.find((i) => i.type === type && i.defaultWidth === width) ??
    lib.find((i) => i.type === type) ??
    lib[0]!;
  return libraryItemToCatalog(hit);
}

function pickLibraryById(libId: string, fallbackType: ModuleType, width: number): CatalogItem {
  const lib = defaultCabinetLibrary();
  const hit = lib.find((i) => i.id === libId) ?? lib.find((i) => i.type === fallbackType && i.defaultWidth === width);
  if (!hit) return pickCatalogTemplate(fallbackType, width);
  return libraryItemToCatalog(hit);
}

function finalizeModule(
  item: CatalogItem,
  id: string,
  x: number,
  y: number,
  orientation: number,
  kwPrefs: ReturnType<typeof getKwPrefs>
): Module {
  const mod: Module = {
    id,
    type: item.type,
    x,
    y,
    width: item.defaultWidth,
    height: item.defaultHeight,
    depth: item.defaultDepth,
    thick: item.defaultThick,
    shelves: item.defaultShelves,
    drawers: item.defaultDrawers,
    material: 'mdf-18',
    orientation,
    ...(item.id ? { catalogItemId: item.id } : {}),
  };
  const applied = applyKwPrefs(mod, kwPrefs);
  return applyCatalogModuleDefaults(item, applied.module);
}

/**
 * Place a full kitchen run: tall pantry + N bases + appliance tower + wall + loft rows.
 */
export function buildKitchenRunModules(
  room: Space,
  kwPrefs: Parameters<typeof getKwPrefs>[0],
  opts: KitchenRunKitOptions = {}
): KitchenRunKitResult | null {
  const galleyPair = opts.galleyOppositeRun !== false ? findGalleyWallPair(room) : null;
  const lShapeCorner =
    !galleyPair && opts.lShapeCornerRun !== false
      ? findLShapeWallCorner(room) ?? findPolygonCornerPair(room)
      : null;
  const edge = galleyPair?.primary ?? lShapeCorner?.primary ?? findBestKitchenRunEdge(room);
  if (!edge) return null;

  const primary = buildKitchenRunOnEdge(room, kwPrefs, edge, opts);
  if (!primary) return null;

  if (galleyPair?.secondary) {
    const secondary = buildKitchenRunOnEdge(room, kwPrefs, galleyPair.secondary, {
      ...opts,
      baseCount: Math.min(2, opts.baseCount ?? 3),
      includeTallPantry: false,
      includeApplianceTower: false,
      includeLoftRow: false,
    });
    if (!secondary) return primary;

    return {
      baseModules: [...primary.baseModules, ...secondary.baseModules],
      wallModules: [...primary.wallModules, ...secondary.wallModules],
      loftModules: primary.loftModules,
      tallModules: primary.tallModules,
      applianceModules: primary.applianceModules,
      wallSpanMm: primary.wallSpanMm,
      gapMm: primary.gapMm,
    };
  }

  if (lShapeCorner?.secondary) {
    const secondary = buildKitchenRunOnEdge(room, kwPrefs, lShapeCorner.secondary, {
      ...opts,
      baseCount: Math.min(2, opts.baseCount ?? 3),
      includeTallPantry: false,
      includeApplianceTower: false,
      includeLoftRow: false,
      includeWallRow: true,
    });
    if (!secondary) return primary;

    return {
      baseModules: [...primary.baseModules, ...secondary.baseModules],
      wallModules: [...primary.wallModules, ...secondary.wallModules],
      loftModules: [...primary.loftModules, ...secondary.loftModules],
      tallModules: primary.tallModules,
      applianceModules: primary.applianceModules,
      wallSpanMm: primary.wallSpanMm,
      gapMm: Math.max(primary.gapMm, secondary.gapMm),
    };
  }

  return primary;
}

function buildKitchenRunOnEdge(
  room: Space,
  kwPrefs: Parameters<typeof getKwPrefs>[0],
  edge: WallEdge,
  opts: KitchenRunKitOptions
): KitchenRunKitResult | null {
  const baseCount = opts.baseCount ?? 3;
  const baseWidthMm = opts.baseWidthMm ?? 600;
  const includeWallRow = opts.includeWallRow ?? true;
  const includeLoftRow = opts.includeLoftRow ?? includeWallRow;
  const includeTallPantry = opts.includeTallPantry ?? true;
  const includeApplianceTower = opts.includeApplianceTower ?? true;

  const wallSpanMm = edgeSpanMm(edge);
  const endInsetMm = edge.thickness / 2;
  const kwBase = resolveKitchenKwPrefs(kwPrefs);

  const baseItem = pickCatalogTemplate('base', baseWidthMm);
  const wallItem = pickCatalogTemplate('wall', baseWidthMm);
  const loftItem = pickLibraryById('wloft', 'wall', baseWidthMm);
  const tallItem = pickLibraryById('ktall-pull', 'base', baseWidthMm);
  const applianceItem = pickLibraryById('kapp-oven', 'base', baseWidthMm);

  type Stub = { id: string; width: number; depth: number; orientation: number; item: CatalogItem; role: 'tall' | 'base' | 'appliance' };
  const floorStubs: Stub[] = [];

  if (includeTallPantry) {
    floorStubs.push({
      id: newId('mod'),
      width: tallItem.defaultWidth,
      depth: tallItem.defaultDepth,
      orientation: 0,
      item: tallItem,
      role: 'tall',
    });
  }

  for (let i = 0; i < baseCount; i++) {
    floorStubs.push({
      id: newId('mod'),
      width: baseItem.defaultWidth,
      depth: baseItem.defaultDepth,
      orientation: 0,
      item: baseItem,
      role: 'base',
    });
  }

  if (includeApplianceTower) {
    floorStubs.push({
      id: newId('mod'),
      width: applianceItem.defaultWidth,
      depth: applianceItem.defaultDepth,
      orientation: 0,
      item: applianceItem,
      role: 'appliance',
    });
  }

  const floorLayout = layoutModulesOnWallEdge(
    edge,
    floorStubs.map(({ id, width, depth, orientation }) => ({ id, width, depth, orientation })),
    { endInsetMm }
  );

  const baseModules: Module[] = [];
  const tallModules: Module[] = [];
  const applianceModules: Module[] = [];

  for (const stub of floorStubs) {
    const pos = floorLayout.positions.find((p) => p.id === stub.id)!;
    const mod = finalizeModule(stub.item, stub.id, pos.x, pos.y, pos.orientation ?? 0, kwBase);
    if (stub.role === 'tall') tallModules.push(mod);
    else if (stub.role === 'appliance') applianceModules.push(mod);
    else baseModules.push(mod);
  }

  const wallModules: Module[] = [];
  const loftModules: Module[] = [];

  if (includeWallRow) {
    const wallStubs = baseModules.map((base) => ({
      id: newId('mod'),
      width: wallItem.defaultWidth,
      depth: wallItem.defaultDepth,
      orientation: 0,
    }));
    const wallLayout = layoutModulesOnWallEdge(edge, wallStubs, { endInsetMm });
    for (let i = 0; i < wallStubs.length; i++) {
      const stub = wallStubs[i]!;
      const pos = wallLayout.positions.find((p) => p.id === stub.id)!;
      wallModules.push(finalizeModule(wallItem, stub.id, pos.x, pos.y, pos.orientation ?? 0, kwBase));
    }
  }

  if (includeLoftRow && baseModules.length > 0) {
    const loftStubs = baseModules.map((base) => ({
      id: newId('mod'),
      width: loftItem.defaultWidth,
      depth: loftItem.defaultDepth,
      orientation: 0,
    }));
    const loftLayout = layoutModulesOnWallEdge(edge, loftStubs, { endInsetMm });
    for (const stub of loftStubs) {
      const pos = loftLayout.positions.find((p) => p.id === stub.id)!;
      loftModules.push(finalizeModule(loftItem, stub.id, pos.x, pos.y, pos.orientation ?? 0, kwBase));
    }
  }

  return {
    baseModules,
    wallModules,
    loftModules,
    tallModules,
    applianceModules,
    wallSpanMm,
    gapMm: floorLayout.gapMm,
  };
}

export interface RunModulePatch {
  id: string;
  x: number;
  y: number;
  width?: number;
  orientation?: number;
}

/** Swap one run module width and rebalance equal gaps (rev 10 P1). */
export function swapRunModuleWidth(
  room: Space,
  moduleId: string,
  newWidthMm: number
): RunModulePatch[] | null {
  const mod = room.modules.find((m) => m.id === moduleId);
  if (!mod || newWidthMm <= 0) return null;
  const runIds = [...new Set(collectRunModuleIds(room, mod))];
  const updatedRoom: Space = {
    ...room,
    modules: room.modules.map((m) => (m.id === moduleId ? { ...m, width: newWidthMm } : m)),
  };
  const rebalanced = rebalanceWallRun(updatedRoom, runIds);
  if (!rebalanced) return null;
  return rebalanced.positions.map((p) => ({
    id: p.id,
    x: p.x,
    y: p.y,
    ...(p.orientation != null ? { orientation: p.orientation } : {}),
    ...(p.id === moduleId ? { width: newWidthMm } : {}),
  }));
}

/** Append a base cabinet to an existing wall run and rebalance gaps. */
export function appendBaseToRun(
  room: Space,
  anchorModuleId: string,
  baseWidthMm = 600,
  kwPrefs?: Parameters<typeof getKwPrefs>[0]
): { module: Module; patches: RunModulePatch[] } | null {
  const anchor = room.modules.find((m) => m.id === anchorModuleId);
  if (!anchor) return null;
  const runIds = [...new Set(collectRunModuleIds(room, anchor))];
  const baseItem = pickCatalogTemplate('base', baseWidthMm);
  const id = newId('mod');
  const kwBase = resolveKitchenKwPrefs(kwPrefs);
  const mod = finalizeModule(baseItem, id, anchor.x, anchor.y, anchor.orientation ?? 0, kwBase);
  const expandedRoom: Space = { ...room, modules: [...room.modules, mod] };
  const rebalanced = rebalanceWallRun(expandedRoom, [...runIds, id]);
  if (!rebalanced) return null;
  return {
    module: mod,
    patches: rebalanced.positions.map((p) => ({
      id: p.id,
      x: p.x,
      y: p.y,
      ...(p.id === id ? { width: mod.width } : {}),
    })),
  };
}
