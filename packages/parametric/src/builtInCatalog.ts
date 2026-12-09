import type { CatalogItem, ModuleType } from '@lamna/types';
import { catalogThumbWebPath } from './catalogThumbSlug.js';
import { defaultCabinetLibrary, type DefaultCabinetItem } from './defaultCabinetLibrary.js';
import { DECOR_SEED } from './decorCatalog.js';
import { BUILTIN_SUPPLY_CATALOG } from './builtInSupplyCatalog.js';

export { BUILTIN_SUPPLY_CATALOG, SHUTTER_SYSTEM_SKUS, MANUFACTURER_LAMINATES, SENSYS_HINGES } from './builtInSupplyCatalog.js';

/**
 * Unified built-in catalog used by the in-app catalog browser before any
 * org-uploaded SKUs are merged in.
 *
 * Three-level taxonomy
 * --------------------
 *
 *   group              section            category
 *   ─────────────────  ─────────────────  ──────────────────────
 *   modular-furniture  Kitchen            kitchen-base
 *                                         kitchen-wall
 *                                         kitchen-tall
 *                                         kitchen-corner
 *                                         kitchen-appliance
 *                      Wardrobe & Bedroom wardrobe-hinged
 *                                         wardrobe-sliding
 *                                         wardrobe-walkin
 *                                         wardrobe-loft
 *                                         wardrobe-corner
 *                                         bedroom-storage
 *                      Living Room        tv-unit
 *                                         living-storage
 *                      Dining             dining-storage
 *                      Washroom           bath-storage
 *                      Utility & Entry    entry-storage
 *   appliances         Cooking            appliance-cooking
 *                      Cooling            appliance-cooling
 *                      Laundry & Clean    appliance-cleaning
 *                      Water              appliance-water
 *                      Electronics        appliance-elec
 *                      Climate & Fans     appliance-comfort
 *   decor              Seating            decor-seating
 *                      Tables             decor-tables
 *                      Bedding            decor-bedding
 *                      Rugs               decor-rugs
 *                      Plants             decor-plants
 *                      Art & Mirrors      decor-art
 *                      Lighting           decor-lighting
 *                      Accessories        decor-accessories
 *                      Outdoor            decor-outdoor
 */

function slugifySub(s: string): string {
  return s
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-|-$/g, '')
    .slice(0, 64);
}

function cabToCatalogItem(it: DefaultCabinetItem): CatalogItem {
  const type: ModuleType = it.type;
  const id = `built-in:cab:${it.id}`;
  return {
    id,
    type,
    name: it.name,
    defaultWidth: it.defaultWidth,
    defaultHeight: it.defaultHeight,
    defaultDepth: it.defaultDepth,
    defaultThick: it.defaultThick,
    defaultShelves: it.defaultShelves,
    defaultDrawers: it.defaultDrawers,
    category: it.category,
    subCategory: it.subCategory,
    catalogGroupSlug: slugifySub(it.subCategory),
    thumbnailUrl: catalogThumbWebPath(id),
  };
}

/** Every built-in catalog item, cabinets first then decor / appliance. */
export const BUILTIN_CATALOG: CatalogItem[] = [
  ...defaultCabinetLibrary().map(cabToCatalogItem),
  ...DECOR_SEED,
  ...BUILTIN_SUPPLY_CATALOG,
];

/** Optional 5th-level group under a category leaf (Infurnia-style SKU group). */
export interface CatalogGroupLeaf {
  slug: string;
  label: string;
  /** Display order within the leaf (ascending). */
  order?: number;
}

/** Single category leaf (the existing `CatalogItem.category` slug). */
export interface CatalogCategoryLeaf {
  slug: string;
  label: string;
  /** e.g. drawer bank vs plain shelf under the same `kitchen-base` leaf. */
  groups?: CatalogGroupLeaf[];
}

/** Mid-level grouping inside a top group (e.g. "Kitchen" inside Modular). */
export interface CatalogSection {
  slug: string;
  label: string;
  /** Heroicon name hint (rendered in the panel sidebar). */
  icon?: string;
  categories: CatalogCategoryLeaf[];
}

/** Infurnia-style product domain — drives server filtering & browser tabs. */
export type CatalogDomain = 'module' | 'hardware' | 'finish' | 'core' | 'shutter';

/** Top-level group surfaced as the primary tab in the catalog browser. */
export interface CatalogGroup {
  /** Built-ins use `modular-furniture` | `appliances` | `decor`; org overlays may add any kebab slug. */
  slug: string;
  label: string;
  /** Heroicon name hint. */
  icon: string;
  sections: CatalogSection[];
  /**
   * Which catalog domain this tab belongs to. Defaults to `module` (furniture / appliances / decor).
   * Hardware, finishes, core stock, and shutters use their own domains like Infurnia's admin sections.
   */
  catalogDomain?: CatalogDomain;
}

export const BUILTIN_CATALOG_TAXONOMY: CatalogGroup[] = [
  {
    slug: 'modular-furniture',
    label: 'Modular Furniture',
    icon: 'Squares2X2Icon',
    catalogDomain: 'module',
    sections: [
      {
        slug: 'kitchen',
        label: 'Kitchen',
        icon: 'FireIcon',
        categories: [
          { slug: 'kitchen-base', label: 'Kitchen base unit' },
          { slug: 'kitchen-wall', label: 'Wall cabinets' },
          { slug: 'kitchen-tall', label: 'Tall / pantry' },
          { slug: 'kitchen-corner', label: 'Corner units' },
          { slug: 'kitchen-appliance', label: 'Appliance housings' },
        ],
      },
      {
        slug: 'wardrobe-bedroom',
        label: 'Wardrobe & Bedroom',
        icon: 'MoonIcon',
        categories: [
          { slug: 'wardrobe-hinged', label: 'Hinged wardrobe' },
          { slug: 'wardrobe-sliding', label: 'Sliding wardrobe' },
          { slug: 'wardrobe-walkin', label: 'Walk-in modules' },
          { slug: 'wardrobe-loft', label: 'Loft units' },
          { slug: 'wardrobe-corner', label: 'Corner wardrobe' },
          { slug: 'bedroom-storage', label: 'Bedroom storage' },
        ],
      },
      {
        slug: 'living',
        label: 'Living Room',
        icon: 'TvIcon',
        categories: [
          { slug: 'tv-unit', label: 'TV / suspended units' },
          { slug: 'living-storage', label: 'Storage & shelving' },
        ],
      },
      {
        slug: 'dining',
        label: 'Dining',
        icon: 'CakeIcon',
        categories: [{ slug: 'dining-storage', label: 'Crockery & sideboards' }],
      },
      {
        slug: 'washroom',
        label: 'Washroom',
        icon: 'BeakerIcon',
        categories: [{ slug: 'bath-storage', label: 'Vanity & linen' }],
      },
      {
        slug: 'utility-entry',
        label: 'Utility & Entry',
        icon: 'HomeModernIcon',
        categories: [{ slug: 'entry-storage', label: 'Shoe & console' }],
      },
      {
        slug: 'interior-works',
        label: 'Interior works',
        icon: 'Square2StackIcon',
        categories: [{ slug: 'partition', label: 'Partition work' }],
      },
      { slug: 'custom-components', label: 'Component designer', icon: 'Squares2X2Icon',
        categories: [{ slug: 'custom-cabinets', label: 'Custom cabinets' }] },
    ],
  },
  {
    slug: 'appliances',
    label: 'Appliances',
    icon: 'BoltIcon',
    catalogDomain: 'module',
    sections: [
      {
        slug: 'cooking',
        label: 'Cooking',
        icon: 'FireIcon',
        categories: [{ slug: 'appliance-cooking', label: 'Ovens · hobs · hoods' }],
      },
      {
        slug: 'cooling',
        label: 'Cooling',
        icon: 'CloudIcon',
        categories: [{ slug: 'appliance-cooling', label: 'Refrigerators · wine' }],
      },
      {
        slug: 'cleaning',
        label: 'Laundry & Cleaning',
        icon: 'SparklesIcon',
        categories: [{ slug: 'appliance-cleaning', label: 'Washers · dryers · DW' }],
      },
      {
        slug: 'water',
        label: 'Water',
        icon: 'BeakerIcon',
        categories: [{ slug: 'appliance-water', label: 'Purifiers · geysers' }, { slug: 'appliance-sanitary', label: 'Basins · WCs · showers' }],
      },
      {
        slug: 'electronics',
        label: 'Electronics',
        icon: 'TvIcon',
        categories: [{ slug: 'appliance-elec', label: 'TVs · audio · games' }],
      },
      {
        slug: 'comfort',
        label: 'Climate & Fans',
        icon: 'SunIcon',
        categories: [{ slug: 'appliance-comfort', label: 'AC · fans · purifiers' }],
      },
    ],
  },
  {
    slug: 'decor',
    label: 'Decor',
    icon: 'PaintBrushIcon',
    catalogDomain: 'module',
    sections: [
      {
        slug: 'seating',
        label: 'Seating',
        icon: 'UsersIcon',
        categories: [{ slug: 'decor-seating', label: 'Sofas · chairs · benches' }],
      },
      {
        slug: 'tables',
        label: 'Tables',
        icon: 'TableCellsIcon',
        categories: [{ slug: 'decor-tables', label: 'Coffee · dining · desks' }],
      },
      {
        slug: 'bedding',
        label: 'Bedding',
        icon: 'MoonIcon',
        categories: [{ slug: 'decor-bedding', label: 'Beds · headboards · cots' }],
      },
      {
        slug: 'rugs',
        label: 'Rugs',
        icon: 'SwatchIcon',
        categories: [{ slug: 'decor-rugs', label: 'Standard sizes' }],
      },
      {
        slug: 'plants',
        label: 'Plants',
        icon: 'SunIcon',
        categories: [{ slug: 'decor-plants', label: 'Tabletop → floor' }, { slug: 'decor-flowers', label: 'Flowers' }],
      },
      {
        slug: 'art',
        label: 'Art & Mirrors',
        icon: 'PhotoIcon',
        categories: [{ slug: 'decor-art', label: 'Frames · murals · mirrors · panels' }],
      },
      {
        slug: 'lighting',
        label: 'Lighting',
        icon: 'LightBulbIcon',
        categories: [{ slug: 'decor-lighting', label: 'Pendants · floor · table' }],
      },
      {
        slug: 'accessories',
        label: 'Accessories',
        icon: 'GiftIcon',
        categories: [
          { slug: 'decor-accessories', label: 'General accessories' },
          { slug: 'decor-objects', label: 'Decor & sculpture' },
          { slug: 'decor-vessels', label: 'Vases & vessels' },
          { slug: 'decor-study', label: 'Study & leisure' },
          { slug: 'decor-textiles', label: 'Soft furnishings' },
        ],
      },
      {
        slug: 'kitchen-styling', label: 'Kitchen & dining', icon: 'TableCellsIcon',
        categories: [{ slug: 'decor-tableware', label: 'Kitchen & tableware' }, { slug: 'decor-produce', label: 'Fruit & produce' }],
      },
      {
        slug: 'bath-utility', label: 'Bath & utility', icon: 'SwatchIcon',
        categories: [{ slug: 'decor-bath', label: 'Bathroom accessories' }, { slug: 'decor-storage', label: 'Storage & utility' }],
      },
      {
        slug: 'outdoor',
        label: 'Outdoor',
        icon: 'SunIcon',
        categories: [{ slug: 'decor-outdoor', label: 'Patio · BBQ · swings' }],
      },
    ],
  },
  {
    slug: 'hardware',
    label: 'Hardware',
    icon: 'WrenchScrewdriverIcon',
    catalogDomain: 'hardware',
    sections: [
      {
        slug: 'hinges',
        label: 'Hinges',
        icon: 'ArrowsRightLeftIcon',
        categories: [
          { slug: 'hw-hinge', label: 'Concealed hinges' },
          { slug: 'hw-hinge-special', label: 'Specialty / wide-angle' },
        ],
      },
      {
        slug: 'drawer-systems',
        label: 'Drawer systems',
        icon: 'Squares2X2Icon',
        categories: [
          { slug: 'hw-slide', label: 'Runner systems' },
          { slug: 'hw-drawer-box', label: 'Metal drawer boxes' },
        ],
      },
      {
        slug: 'lift-stays',
        label: 'Lift & flap',
        icon: 'ArrowUpIcon',
        categories: [{ slug: 'hw-lift', label: 'Lift stays · flap fittings' }],
      },
      {
        slug: 'kitchen-storage',
        label: 'Kitchen storage',
        icon: 'Squares2X2Icon',
        categories: [
          { slug: 'hw-corner', label: 'Magic corner' },
          { slug: 'hw-bottle', label: 'Bottle pull-outs' },
          { slug: 'hw-spice', label: 'Spice & side pull-outs' },
          { slug: 'hw-pantry', label: 'Pantry & larder' },
          { slug: 'hw-pullout', label: 'Other pull-outs & fitted options' },
        ],
      },
      {
        slug: 'wardrobe-hardware',
        label: 'Wardrobe hardware',
        icon: 'RectangleStackIcon',
        categories: [
          { slug: 'hw-hanger', label: 'Hanger rods · supports' },
          { slug: 'hw-basket', label: 'Pull-outs · baskets' },
        ],
      },
      {
        slug: 'handles',
        label: 'Handles & knobs',
        icon: 'FingerPrintIcon',
        categories: [{ slug: 'hw-handle', label: 'Handles · knobs · profiles' }],
      },
    ],
  },
  {
    slug: 'finishes',
    label: 'Finishes',
    icon: 'SwatchIcon',
    catalogDomain: 'finish',
    sections: [
      {
        slug: 'laminates',
        label: 'Laminates',
        icon: 'Square2StackIcon',
        categories: [
          { slug: 'fin-laminate', label: 'High-pressure laminate' },
          { slug: 'fin-melamine', label: 'Melamine / prelam' },
        ],
      },
      {
        slug: 'veneer-pu',
        label: 'Veneer & paint',
        icon: 'PaintBrushIcon',
        categories: [
          { slug: 'fin-veneer', label: 'Natural veneer' },
          { slug: 'fin-pu', label: 'PU / paint systems' },
        ],
      },
      {
        slug: 'acrylic-glass',
        label: 'Acrylic & glass',
        icon: 'CubeTransparentIcon',
        categories: [
          { slug: 'fin-acrylic', label: 'Acrylic / PET' },
          { slug: 'fin-glass', label: 'Back-painted glass' },
        ],
      },
    ],
  },
  {
    slug: 'core-materials',
    label: 'Core materials',
    icon: 'CubeIcon',
    catalogDomain: 'core',
    sections: [
      {
        slug: 'boards',
        label: 'Board stock',
        icon: 'RectangleGroupIcon',
        categories: [
          { slug: 'core-ply', label: 'Plywood (BWR / MR / …)' },
          { slug: 'core-mdf', label: 'MDF' },
          { slug: 'core-pb', label: 'Particle board' },
          { slug: 'core-blockboard', label: 'Blockboard' },
        ],
      },
    ],
  },
  {
    slug: 'shutters',
    label: 'Shutters',
    icon: 'WindowIcon',
    catalogDomain: 'shutter',
    sections: [
      {
        slug: 'shutter-faces',
        label: 'Door & shutter faces',
        icon: 'Squares2X2Icon',
        categories: [
          { slug: 'shu-membrane', label: 'Membrane / foil' },
          { slug: 'shu-acrylic', label: 'Acrylic shutter' },
          { slug: 'shu-glass', label: 'Glass shutter' },
        ],
      },
    ],
  },
];

/** Lookup table: `category -> label` (and optional `groups[].slug -> label`). */
export const BUILTIN_CATEGORY_LABELS: Record<string, string> = Object.fromEntries(
  BUILTIN_CATALOG_TAXONOMY.flatMap((g) =>
    g.sections.flatMap((s) =>
      s.categories.flatMap((c) => {
        const rows: [string, string][] = [[c.slug, c.label]];
        for (const gr of c.groups ?? []) rows.push([gr.slug, gr.label]);
        return rows;
      })
    )
  )
);

/** Reverse lookup: `category -> { group, section }` for breadcrumb display. */
export const CATEGORY_TO_PATH: Record<string, { group: string; section: string }> =
  Object.fromEntries(
    BUILTIN_CATALOG_TAXONOMY.flatMap((g) =>
      g.sections.flatMap((s) =>
        s.categories.map((c) => [c.slug, { group: g.slug, section: s.slug }])
      )
    )
  );

/** Backwards-compat: keep the original flat groups export (deprecated). */
export const BUILTIN_CATALOG_GROUPS = BUILTIN_CATALOG_TAXONOMY.map((g) => ({
  slug: g.slug,
  label: g.label,
  categories: g.sections.flatMap((s) => s.categories),
}));
