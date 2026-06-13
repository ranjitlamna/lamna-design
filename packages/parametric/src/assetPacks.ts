import type { CatalogItem } from '@lamna/types';
import { DECOR_SEED } from './decorCatalog.js';
import { defaultCabinetLibrary, type DefaultCabinetItem } from './defaultCabinetLibrary.js';

function libraryItemToCatalog(it: DefaultCabinetItem): CatalogItem {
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

const LIB = defaultCabinetLibrary();
const KITCHEN_PACK_ITEMS = LIB.filter((i) => i.category.startsWith('kitchen-')).slice(0, 15).map(libraryItemToCatalog);
const WARDROBE_PACK_ITEMS = LIB.filter((i) => i.category.startsWith('wardrobe-')).slice(0, 12).map(libraryItemToCatalog);
const JAALI_PACK_ITEMS: CatalogItem[] = [
  {
    id: 'pack:jaali-geometric-600',
    name: 'Jaali · Geometric 600',
    type: 'custom',
    category: 'jaali',
    defaultWidth: 600,
    defaultHeight: 600,
    defaultDepth: 18,
    defaultThick: 18,
    defaultShelves: 0,
    defaultDrawers: 0,
  },
  {
    id: 'pack:jaali-floral-900',
    name: 'Jaali · Floral 900',
    type: 'custom',
    category: 'jaali',
    defaultWidth: 900,
    defaultHeight: 600,
    defaultDepth: 18,
    defaultThick: 18,
    defaultShelves: 0,
    defaultDrawers: 0,
  },
  {
    id: 'pack:jaali-arches-1200',
    name: 'Jaali · Arches 1200',
    type: 'custom',
    category: 'jaali',
    defaultWidth: 1200,
    defaultHeight: 400,
    defaultDepth: 18,
    defaultThick: 18,
    defaultShelves: 0,
    defaultDrawers: 0,
  },
];

/**
 * Asset-pack registry. Each pack bundles a set of `CatalogItem`s — usually
 * with a `modelUrl` pointing at a CC0 / org-owned GLB — that designers can
 * "subscribe" to from the Asset-packs panel.
 *
 * v1 ships as a local stub: subscribe is purely client-side (the items get
 * merged into the catalog hook's session-local override). v2 will hit a
 * `/v1/asset-packs` endpoint that mirrors the same shape, so the UI does
 * not need to change when the server side lands.
 */
export interface AssetPack {
  id: string;
  name: string;
  vendor: string;
  description: string;
  category: 'decor' | 'kitchen' | 'wardrobe' | 'lighting' | 'misc';
  /** Items the subscriber gets, ready to be merged into the catalog. */
  items: CatalogItem[];
  /** Bytes the pack is expected to add (UI hint, not enforced). */
  approxSizeMb?: number;
}

export const ASSET_PACKS: AssetPack[] = [
  {
    id: 'pack:lamna-essentials',
    name: 'Lamna · Essentials',
    vendor: 'Lamna',
    description:
      'Sofas, dining tables, beds, plants, art frames and major appliances. Procedural placeholders — no GLB downloads.',
    category: 'decor',
    items: DECOR_SEED,
    approxSizeMb: 0,
  },
  {
    id: 'pack:lamna-kitchen-glb-stub',
    name: 'Lamna · Kitchen bases pack',
    vendor: 'Lamna',
    description: 'Factory-ready kitchen base, wall, and tall modules with cutlist defaults.',
    category: 'kitchen',
    items: KITCHEN_PACK_ITEMS,
    approxSizeMb: 2,
  },
  {
    id: 'pack:lamna-wardrobe-glb-stub',
    name: 'Lamna · Wardrobe internals pack',
    vendor: 'Lamna',
    description: 'Hinged and sliding wardrobe carcasses with shelf/drawer presets.',
    category: 'wardrobe',
    items: WARDROBE_PACK_ITEMS,
    approxSizeMb: 2,
  },
  {
    id: 'pack:lamna-jaali-motifs',
    name: 'Lamna · Jaali motifs',
    vendor: 'Lamna',
    description: 'CNC-ready jaali panels — geometric, floral, and arch patterns.',
    category: 'misc',
    items: JAALI_PACK_ITEMS,
    approxSizeMb: 1,
  },
];

export function findAssetPack(id: string): AssetPack | undefined {
  return ASSET_PACKS.find((p) => p.id === id);
}
