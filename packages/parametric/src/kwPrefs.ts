/**
 * Helpers around `KitchenWardrobePrefs`. Two roles:
 *
 *  1. Look up the active prefs row for a category (kitchen / wardrobe).
 *  2. Apply those prefs to a freshly-created module + its `ModuleStyle` so
 *     the carcass / back / finish / handle defaults flow into the placement
 *     instead of forcing the designer to retype them every time.
 *
 * The function is pure and only mutates copies; the design-store wraps it
 * inside an immer producer when calling.
 */
import { isSlidingWardrobe } from './carcassConstruction.js';
import type {
  CatalogItem,
  KitchenWardrobePrefs,
  Module,
  ModuleStyle,
} from '@lamna/types';

export type KwCategory = KitchenWardrobePrefs['category'];

/** Sane defaults for the first-open K&W wizard (T-W6b) + “Skip” path. */
export const SANE_KW_PREFS_DEFAULTS: KitchenWardrobePrefs[] = [
  {
    category: 'kitchen',
    carcassMaterial: 'bwr-ply-18',
    backMaterial: 'hdhmr-6',
    backThicknessMm: 6,
    extFinish: 'laminate-walnut',
    intFinish: 'laminate-white',
    edgeBand: 'pvc-2mm',
    shutterStyle: 'shaker',
    handleSku: 'EBC-HBR-128',
    hingeSku: 'BLUM-110',
    countertop: 'quartz-white',
    countertopSpec: { material: 'quartz-white', thicknessMm: 40, edgeProfile: 'eased' },
    skirtingSpec: { material: 'ss-finish', thicknessMm: 18, edgeProfile: 'square' },
    skirtingHeightMm: 100,
    skirtingMaterial: 'ss-finish',
  },
  {
    category: 'wardrobe',
    carcassMaterial: 'bwr-ply-18',
    backMaterial: 'hdhmr-6',
    backThicknessMm: 6,
    extFinish: 'laminate-walnut',
    intFinish: 'laminate-white',
    edgeBand: 'pvc-2mm',
    shutterStyle: 'slab',
    handleSku: 'EBC-HBR-128',
    hingeSku: 'BLUM-110',
    skirtingSpec: { material: 'mdf-18', thicknessMm: 18, edgeProfile: 'square' },
    skirtingHeightMm: 100,
    skirtingMaterial: 'mdf-18',
  },
];

export function getKwPrefs(
  prefs: KitchenWardrobePrefs[] | undefined,
  category: KwCategory
): KitchenWardrobePrefs | undefined {
  if (!prefs) return undefined;
  return prefs.find((p) => p.category === category);
}

/**
 * Decide which K&W category (if any) a catalog item belongs to. Used by the
 * drop handler to pick the right prefs row.
 */
export function categoryForCatalogItem(item: CatalogItem | undefined): KwCategory | undefined {
  if (!item) return undefined;
  const cat = (item.category ?? '').toLowerCase();
  if (cat.includes('kitchen')) return 'kitchen';
  if (cat.includes('wardrobe')) return 'wardrobe';
  return undefined;
}

export interface KwApplied {
  module: Module;
  /** Optional style row to upsert into the room's `moduleStyles[]`. */
  style?: ModuleStyle;
}

/**
 * Apply K&W prefs in-place onto a freshly-created module. Returns the
 * (possibly-updated) module + an optional ModuleStyle the caller should
 * upsert into the active room. Existing fields on the input module win
 * (so a designer that explicitly typed a material isn't overwritten).
 */
export function applyKwPrefs(mod: Module, prefs: KitchenWardrobePrefs | undefined): KwApplied {
  if (!prefs) return { module: mod };

  const out: Module = { ...mod };
  if (prefs.carcassMaterial && (!mod.material || mod.material === 'mdf-18')) {
    out.material = prefs.carcassMaterial;
  }

  // T-W6a — countertop + skirting structured prefs (module overrides win).
  if (prefs.category === 'kitchen') {
    const spec = prefs.countertopSpec ?? {};
    const mat = spec.material ?? prefs.countertop;
    const countertopSeed: NonNullable<Module['countertopSpec']> = {};
    if (mat) countertopSeed.material = mat;
    if (spec.thicknessMm !== undefined) countertopSeed.thicknessMm = spec.thicknessMm;
    if (spec.edgeProfile) countertopSeed.edgeProfile = spec.edgeProfile;
    if (Object.keys(countertopSeed).length > 0) {
      out.countertopSpec = { ...countertopSeed, ...(mod.countertopSpec ?? {}) };
    }
  }
  const skirtSpec = prefs.skirtingSpec ?? {};
  const skirtSeed: NonNullable<Module['skirtingSpec']> = {};
  if (skirtSpec.material) skirtSeed.material = skirtSpec.material;
  else if (prefs.skirtingMaterial) skirtSeed.material = prefs.skirtingMaterial;
  if (skirtSpec.thicknessMm !== undefined) skirtSeed.thicknessMm = skirtSpec.thicknessMm;
  if (skirtSpec.edgeProfile) skirtSeed.edgeProfile = skirtSpec.edgeProfile;
  if (Object.keys(skirtSeed).length > 0) {
    out.skirtingSpec = { ...skirtSeed, ...(mod.skirtingSpec ?? {}) };
  }

  if (mod.backThickMm == null && prefs.backThicknessMm != null) out.backThickMm = prefs.backThicknessMm;
  // Ext / int / back / edges go on `faceFinish` + `edgeBands` (added in the
  // 2026-05-07 schema bump).
  if (prefs.extFinish || prefs.intFinish || prefs.backMaterial) {
    out.faceFinish = {
      ...(out.faceFinish ?? {}),
      ...(prefs.extFinish ? { front: prefs.extFinish } : {}),
      ...(prefs.intFinish ? { left: prefs.intFinish, right: prefs.intFinish, top: prefs.intFinish, bottom: prefs.intFinish } : {}),
      ...(prefs.backMaterial ? { back: prefs.backMaterial } : {}),
    };
  }
  if (prefs.edgeBand) {
    out.edgeBands = {
      ...(out.edgeBands ?? {}),
      front: out.edgeBands?.front ?? prefs.edgeBand,
      back: out.edgeBands?.back ?? prefs.edgeBand,
      left: out.edgeBands?.left ?? prefs.edgeBand,
      right: out.edgeBands?.right ?? prefs.edgeBand,
    };
  }

  let style: ModuleStyle | undefined;
  if (prefs.shutterStyle || prefs.handleSku || prefs.skirtingHeightMm !== undefined) {
    const toeFinish =
      prefs.skirtingSpec?.material ?? prefs.skirtingMaterial ?? out.skirtingSpec?.material;
    style = {
      moduleId: mod.id,
      doorStyle: prefs.shutterStyle ?? 'slab',
      ...(prefs.handleSku ? { handleSku: prefs.handleSku } : {}),
      ...(prefs.skirtingHeightMm !== undefined
        ? {
            toeKick: {
              enabled: prefs.skirtingHeightMm > 0,
              height: prefs.skirtingHeightMm,
              depth: 60,
              ...(toeFinish ? { finishMaterial: toeFinish } : {}),
            },
          }
        : {}),
    };
  }

  if (prefs.hingeSku && !isSlidingWardrobe(out)) {
    const refs = [...(out.catalogAccessoryRefs ?? [])].filter((r) => r.role !== 'hinge');
    refs.push({ catalogItemId: prefs.hingeSku, role: 'hinge', qty: 2 });
    out.catalogAccessoryRefs = refs;
  }

  return style ? { module: out, style } : { module: out };
}
