import type { CatalogItem } from '@lamna/types';

function slugifySub(s: string): string {
  return s
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-|-$/g, '')
    .slice(0, 64);
}

/** Seed hardware / finish / core SKUs for catalog browser tabs (BOM attach + K&W picker). */
function supply(
  slug: string,
  name: string,
  subCategory: string,
  domain: CatalogItem['domain'],
  extra?: Partial<CatalogItem>
): CatalogItem {
  return {
    id: `built-in:${slug}`,
    name,
    type: 'custom',
    domain,
    category: domain ?? 'module',
    subCategory,
    catalogGroupSlug: slugifySub(subCategory),
    defaultWidth: 1,
    defaultHeight: 1,
    defaultDepth: 1,
    defaultThick: 1,
    defaultShelves: 0,
    defaultDrawers: 0,
    scope: 'default',
    ...extra,
  };
}

export const BUILTIN_SUPPLY_CATALOG: CatalogItem[] = [
  supply('hw-blum-110', 'Blum Clip-top 110° hinge', 'hw-hinge', 'hardware', { skuCode: 'BLUM-110' }),
  supply('hw-blum-170', 'Blum Clip-top 170° wide-angle', 'hw-hinge-special', 'hardware', {
    skuCode: 'BLUM-170',
  }),
  supply('hw-hett-165', 'Hettich Sensys 165° hinge', 'hw-hinge', 'hardware', { skuCode: 'HETT-165' }),
  supply('hw-tandem-450', 'Blum Tandembox 450 mm runner', 'hw-slide', 'hardware', { skuCode: 'TANDEM-450' }),
  supply('hw-metabox-500', 'Blum Metabox 500 mm drawer', 'hw-drawer-box', 'hardware', {
    skuCode: 'METABOX-500',
  }),
  supply('hw-handle-bar-128', 'Bar handle 128 mm SS', 'hw-handle', 'hardware', { skuCode: 'HDL-BAR-128' }),
  supply('hw-handle-knob-32', 'Knob 32 mm matte black', 'hw-handle', 'hardware', { skuCode: 'HDL-KNB-32' }),
  supply('hw-blum-clip-95', 'Blum Clip 95° hinge (inset)', 'hw-hinge', 'hardware', { skuCode: 'BLUM-95' }),
  supply('hw-hett-8645i', 'Hettich InnoTech 450 mm', 'hw-slide', 'hardware', { skuCode: 'HETT-8645' }),
  supply('hw-grass-nova', 'Grass Nova Pro 500 mm', 'hw-slide', 'hardware', { skuCode: 'GR-NOVA-500' }),
  supply('hw-salice-110', 'Salice Silentia+ 110°', 'hw-hinge', 'hardware', { skuCode: 'SAL-110' }),
  supply('hw-gola-profile', 'Gola C-profile 3 m', 'hw-profile', 'hardware', { skuCode: 'GOLA-C' }),
  supply('fin-lam-walnut', 'Egger H1180 ST37 Walnut', 'fin-laminate', 'finish', {
    skuCode: 'EG-H1180',
    defaultFaceFinish: { front: 'laminate-walnut' },
  }),
  supply('fin-lam-white', 'Egger W1100 ST9 White', 'fin-laminate', 'finish', {
    skuCode: 'EG-W1100',
    defaultFaceFinish: { front: 'laminate-white' },
  }),
  supply('fin-lam-grey', 'Merino 2109 SF Grey', 'fin-laminate', 'finish', { skuCode: 'MR-2109' }),
  supply('fin-acrylic-white', 'Acrylic high-gloss white', 'fin-acrylic', 'finish', { skuCode: 'ACR-WHT' }),
  supply('core-mdf-18', 'MDF 18 mm carcass', 'core-mdf', 'core', { skuCode: 'MDF-18' }),
  supply('core-bwr-16', 'BWR plywood 16 mm', 'core-plywood', 'core', { skuCode: 'BWR-16' }),
  supply('shutter-shaker', 'Shaker shutter profile', 'shutter-profile', 'shutter', {
    defaultDoorStyle: 'shaker',
  }),
  supply('shutter-slab', 'Slab shutter profile', 'shutter-profile', 'shutter', { defaultDoorStyle: 'slab' }),
  supply('shutter-sys-hinged', 'Hinged shutter system (clip-top)', 'shutter-system', 'hardware', {
    skuCode: 'SYS-HINGED',
  }),
  supply('shutter-sys-sliding', 'Sliding shutter system (track + profile)', 'shutter-system', 'hardware', {
    skuCode: 'SYS-SLIDING',
  }),
];

export const SHUTTER_SYSTEM_SKUS = [
  { sku: 'SYS-HINGED', label: 'Hinged (clip-top)' },
  { sku: 'SYS-SLIDING', label: 'Sliding (track + profile)' },
] as const;
