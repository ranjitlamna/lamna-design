import type { CatalogItem } from '@lamna/types';
import { defaultCabinetLibrary } from './defaultCabinetLibrary.js';

const library = new Map(defaultCabinetLibrary().map(item => ['built-in:cab:' + item.id, item]));

const shelfTemplates = {
  single: { id: 'built-in:cab:kbase-1d-600x720x580-1d', name: '1 shutter, 1 shelf' },
  double: { id: 'built-in:cab:kbase-2d-900x720x580-2d', name: '2 shutters, 1 shelf' },
  blind: { id: 'built-in:cab:kcorn-base-blind-900x720x580-blind', name: 'Blind corner, 1 shelf' },
};

function shelfFamily(id: string) {
  if (/^kbase-1d-|^vol-kbase-.*-1d$/.test(id)) return 'single';
  if (/^kbase-2d-/.test(id)) return 'double';
  if (/^kcorn-base-blind-/.test(id)) return 'blind';
  return undefined;
}

/** Collapse dimension presets for standard built-ins. Keep the full SKU library
 * for existing designs, integrations, and admin visibility controls. */
export function componentCatalogTemplates(items: CatalogItem[]): CatalogItem[] {
  const grouped = new Map<string, { item: CatalogItem; rank: number }>();
  items.forEach((item, index) => {
    const original = item.id && library.get(item.id);
    if (!original || (item.scope && item.scope !== 'default') || item.skuCode || item.brandId ||
        item.customModuleId || item.customPanels?.length || item.publishedCustomPanelsRaw?.length ||
        item.publishedCustomCutlist?.length || item.moduleParameters?.length || item.modelUrl ||
        item.supplierVariants?.length || item.defaultDoorStyle || Object.keys(item.defaultFaceFinish ?? {}).length ||
        Object.keys(item.defaultEdgeBands ?? {}).length) {
      grouped.set('item:' + (item.id ?? index), { item, rank: 0 });
      return;
    }
    const family = shelfFamily(original.id);
    const shelf = family && shelfTemplates[family];
    if (shelf) {
      const next = { ...item, name: shelf.name, category: 'kitchen-base', subCategory: 'Shelf units', catalogGroupSlug: 'shelf-units' };
      const group = 'shelf:' + family;
      if (!grouped.has(group) || shelf.id === item.id) grouped.set(group, { item: next, rank: 0 });
      return;
    }
    // Size-dependent fittings and appliance openings remain actual SKUs.
    const match = /^(.*?)-\d+x\d+x\d+(?:-(.*))?$/.exec(original.id);
    if (!match || /^kpull-|^kroll|^kcorn-|^ktall-|^ws-/.test(original.id) ||
        /appliance|sliding/.test(original.category)) {
      grouped.set('item:' + item.id, { item, rank: 0 });
      return;
    }
    const group = JSON.stringify([match[1], match[2], original.category, original.subCategory, original.type,
      original.defaultThick, original.defaultShelves, original.defaultDrawers, original.material, original.tags]);
    const rank = Math.abs(item.defaultWidth - 600) + Math.abs(item.defaultHeight - 720)
      + Math.abs(item.defaultDepth - 580);
    const current = grouped.get(group);
    if (!current || rank < current.rank) grouped.set(group, { item, rank });
  });
  return [...grouped.values()].map(entry => entry.item);
}
