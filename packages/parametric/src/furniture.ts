import { curtainGatherForWidth, curtainPanelWidth, type BedLinen, type CurtainPanel } from './bedLinen.js';
import { rugFringeMesh } from './rugFringe.js';
import { circularBrushedStainlessFinish, homePropParts } from './homeProps.js';
import { catalogueMirrorKind, catalogueMirrorParts } from './mirrorParts.js';
import { easedRoundTabletop } from './roundTabletop.js';
import { appliancePullMesh, formedDoorMesh } from './applianceDoor.js';
import type { DecorInstance } from '@lamna/types';
import { DECOR_SEED } from './decorCatalog.js';
import { studioPropById } from './studioProps.js';
import { collectionById, collectionFamily, kitchenObjectParts } from './kitchenCollections.js';
import { kelvinToRgbHex } from './lighting.js';
import { deeperThrowAssetSlug, floorDrapeThrowAssetSlug, hasAsymmetricThrowVariant, relaxedBedAssetSlug, residentialFiberSheenWhiteShare, roundedSofaAssetSlug, turnedDuvetAssetSlug } from './residentialFurniture.js';

const studioModels: ReadonlyMap<string, string> = new Map([
  ['built-in:decor:app-fridge-sage-column', '/furniture/fridge-sage-column.glb'],
  ['built-in:decor:app-fridge-white-enamel', '/furniture/fridge-white-enamel.glb'],
  ['built-in:decor:sofa-3seat', '/furniture/velvet-sofa.glb'],
  ['built-in:decor:chair-dining', '/furniture/dining-chair.glb'],
  ['built-in:decor:table-coffee-rect', '/furniture/modern-coffee-table.glb'],
  ['built-in:decor:plant-foliage-pot', '/furniture/foliage-planter.glb'],
  ['built-in:decor:plant-medium', '/furniture/areca-palm.glb'],
  ['built-in:decor:acc-cushion-pair', '/furniture/woven-pillows.glb'],
  ['built-in:decor:lt-chandelier-classic', '/furniture/traditional-chandelier.glb'],
  ['built-in:decor:dining-draped', '/furniture/draped-table.glb'],
  ['built-in:decor:plant-tabletop-haworthia', '/furniture/haworthia.glb'],
  ['built-in:decor:bath-pedestal-basin', '/furniture/pedestal-basin.glb'],
  ['built-in:decor:bath-close-coupled-wc', '/furniture/close-coupled-wc.glb'],
  ['built-in:decor:bath-shower-column', '/furniture/rain-shower.glb'],
  ['built-in:decor:art-vanity-mirror', '/furniture/oval-vanity-mirror.glb'],
]);
const cushionPairId = 'built-in:decor:acc-cushion-pair';
const terraceBalustradeId = 'built-in:decor:studio-courtyard-balustrade';
const velvetSofaId = 'built-in:decor:sofa-3seat';
// The primary fabric slots. Seams, hardware and accent fabrics retain their catalogue finish.
const studioPropFabric = new Map([
  ['studio-channel-lumbar', 'ab634d00.88'],
  ['studio-quilted-euro', '557a7900.92'],
  ['studio-leaning-linen-pillow', 'Washed linen'],
  ['studio-linen-bolster', 'a69d8100.92'],
  ['studio-round-tufted-cushion', '60748700.93'],
  ['studio-layered-bed-pillows', 'a69d8100.92'],
  ['studio-hanging-linen-shirt', 'Stone linen'],
  ['studio-hanging-cardigan', 'Merino knit'],
  ['studio-hanging-wool-coat', 'Camel wool'],
  ['studio-hanging-pleated-skirt', 'Olive twill'],
]);
const upholsteryProfiles = {
  woven: { roughness: .78, sheen: .24, sheenRoughness: .72, normalScale: .45 },
  leather: { roughness: .42, sheen: 0, sheenRoughness: .6, normalScale: .12 },
  velvet: { roughness: .88, sheen: .70, sheenRoughness: .60, normalScale: .5 },
} as const;
const decorById = new Map(DECOR_SEED.map(entry=>[entry.id,entry]));
const cloudSofaId = 'built-in:decor:studio-sofa-cloud';
const cloudLinenFinish = 'Scanned oatmeal linen';
const brownLeatherFinish = 'Scanned brown leather';
const modernArmchairId = 'built-in:decor:studio-modern-arm-chair-01';
const armchairFlaxFinish = 'Woven flax upholstery';
const armchairBoucleFinish = 'Textured wool bouclé';
const oakLinenChairId = 'built-in:decor:studio-oak-linen-dining-chair';
const scannedOakFinishes = ['Scanned oak 1', 'Scanned oak 2'];
const saddleStoolId = 'built-in:decor:studio-saddle-counter-stool';
const saddleLinenFinish = 'Woven oatmeal linen';
const saddleEbonizedFinish = 'Ebonized oak and linen';
const linenShirtId = 'built-in:decor:studio-hanging-linen-shirt';
const wovenShirtFinish = 'Textured linen with pocket';
const garmentFiberSheen = new Map<string, { color: [number, number, number]; roughness: number }>([
  [linenShirtId, { color: [.10, .091, .075], roughness: .48 }],
  ['built-in:decor:studio-hanging-pleated-skirt', { color: [.053, .064, .045], roughness: .58 }],
]);
const woolCoatId = 'built-in:decor:studio-hanging-wool-coat';
const woolTwillFinish = 'Wool twill';
const callaArrangementId = 'built-in:decor:studio-flowers-calla';
const clearVaseFinish = 'Clear glass';
const glassCoffeeTableId = 'built-in:decor:studio-clear-glass-coffee-table';
const warmSmokeGlassFinish = 'Warm smoke glass';
const leaningLinenPillowId = 'built-in:decor:studio-leaning-linen-pillow';
const fullLoftFinish = 'Full loft';
const quiltStackId = 'built-in:decor:studio-quilt-stack';
const layeredFoldFinish = 'Layered folds';
const neutralLayeredFoldFinish = 'Neutral layered folds';
const pottedOliveId = 'built-in:decor:studio-potted-olive-tree';
const weatheredOliveFinishes = ['Weathered bark', 'Weathered bark and terracotta'];
const cushionPairFinishes = ['Natural Linen', 'Oat and Sage Linen', 'Oat and Slate Linen'];
const fridgeFinishes = new Map([
  ['Black stainless steel', { door: '#595959', body: '#434444', enamel: false }],
  ['Warm white enamel', { door: '#ece9df', body: '#deddd3', enamel: true }],
  ['Graphite enamel', { door: '#434745', body: '#383a39', enamel: true }],
]);

export function hasApplianceFinishOptions(item: DecorInstance) {
  return !item.catalogModel?.modelUrl && ['built-in:decor:app-fridge-2d', 'built-in:decor:app-fridge-2d-l'].includes(item.catalogItemId);
}

export function hasEditableUpholstery(item: DecorInstance) {
  const id = item.catalogItemId;
  if (item.catalogModel?.modelUrl || studioPropById.has(id)) return false;
  const kind = placedFurnitureModel(item)?.decorKind;
  return kind === 'sofa' || (kind === 'chair' &&
    (id === 'built-in:decor:chair-accent' || id.startsWith('built-in:decor:chair-ottoman')));
}

export function builtInFurnitureModelUrl(catalogItemId: string, variant?: string) {
  if (catalogItemId === pottedOliveId && weatheredOliveFinishes.includes(variant ?? '')) {
    return '/furniture/studio-potted-olive-tree-weathered.glb';
  }
  if (variant === brownLeatherFinish) {
    if (catalogItemId === cloudSofaId) return '/furniture/studio-sofa-cloud-brown-leather.glb';
    if (catalogItemId === modernArmchairId) return '/furniture/studio-modern-arm-chair-01-brown-leather.glb';
  }
  if (catalogItemId === cloudSofaId && variant === cloudLinenFinish) {
    return '/furniture/studio-sofa-cloud-scanned-linen.glb';
  }
  if (catalogItemId === saddleStoolId && variant === saddleEbonizedFinish) {
    return '/furniture/studio-saddle-counter-stool-ebonized.glb';
  }
  if (catalogItemId === saddleStoolId && variant === saddleLinenFinish) {
    return '/furniture/studio-saddle-counter-stool-linen.glb';
  }
  if (catalogItemId === linenShirtId && variant === wovenShirtFinish) {
    return '/furniture/studio-hanging-linen-shirt-woven.glb';
  }
  if (catalogItemId === woolCoatId && variant === woolTwillFinish) {
    return '/furniture/studio-hanging-wool-coat-twill.glb';
  }
  if (catalogItemId === leaningLinenPillowId && variant === fullLoftFinish) {
    return '/furniture/studio-leaning-linen-pillow-full-loft.glb';
  }
  if (catalogItemId === quiltStackId && (variant === layeredFoldFinish || variant === neutralLayeredFoldFinish)) {
    return '/furniture/studio-quilt-stack-layered.glb';
  }
  if (catalogItemId === callaArrangementId && variant === clearVaseFinish) {
    return '/furniture/studio-flowers-calla-clear-glass.glb';
  }
  if (catalogItemId === glassCoffeeTableId && variant === warmSmokeGlassFinish) {
    return '/furniture/studio-clear-glass-coffee-table-warm-smoke.glb';
  }
  if (catalogItemId === modernArmchairId && variant === armchairFlaxFinish) {
    return '/furniture/studio-modern-arm-chair-01-flax.glb';
  }
  if (catalogItemId === modernArmchairId && variant === armchairBoucleFinish) {
    return '/furniture/studio-modern-arm-chair-01-boucle.glb';
  }
  if (catalogItemId === oakLinenChairId && scannedOakFinishes.includes(variant ?? '')) {
    return '/furniture/studio-oak-linen-dining-chair-scan.glb';
  }
  if (catalogItemId === cushionPairId && cushionPairFinishes.includes(variant ?? '')) {
    return '/furniture/woven-pillows-linen.glb';
  }
  const prop = studioPropById.get(catalogItemId);
  if (prop) return '/furniture/' + prop.slug + '.glb';
  return studioModels.get(catalogItemId);
}

export function roundedSofaModelUrl(catalogItemId: string): string | undefined {
  const prop = studioPropById.get(catalogItemId);
  const slug = prop && roundedSofaAssetSlug(prop.slug);
  if (slug) return `/furniture/${slug}.glb`;
}

export function supportsWoolBoucleThrow(style: DecorInstance['duvetStyle']): boolean {
  return style === 'long-drape-wide-throw' || style === 'gathered-with-floor-throw';
}

export function relaxedBedModelUrl(catalogItemId: string, style?: DecorInstance['duvetStyle'],
  throwFinish?: DecorInstance['duvetThrowFinish'], deepFolds = false): string | undefined {
  const prop = studioPropById.get(catalogItemId);
  const deeper = deepFolds && prop && deeperThrowAssetSlug(prop.slug, style, throwFinish);
  if (deeper) return `/furniture/${deeper}.glb`;
  const slug = prop && relaxedBedAssetSlug(prop.slug, style);
  if (!slug) return;
  const suffix = supportsWoolBoucleThrow(style) && throwFinish === 'wool-boucle' ? '-boucle' : '';
  return `/furniture/${slug}${suffix}.glb`;
}

export function supportsDeeperThrowFolds(item: DecorInstance) {
  const prop = studioPropById.get(item.catalogItemId);
  return !item.catalogModel?.modelUrl && Boolean(prop &&
    deeperThrowAssetSlug(prop.slug, item.duvetStyle, item.duvetThrowFinish));
}

function floorDrapeThrowModelUrl(catalogItemId: string, style: DecorInstance['duvetStyle'],
  finish?: DecorInstance['duvetThrowFinish'], width?: DecorInstance['duvetThrowDrapeWidth']) {
  const prop = studioPropById.get(catalogItemId);
  const slug = prop && floorDrapeThrowAssetSlug(prop.slug, style, finish, width);
  return slug && '/furniture/' + slug + '.glb';
}

export function supportsDuvetTopFold(item: DecorInstance) {
  const prop = studioPropById.get(item.catalogItemId);
  return Boolean(prop && turnedDuvetAssetSlug(prop.slug, item));
}

export function supportsAsymmetricThrow(item: DecorInstance) {
  return Boolean(item.duvetTopFold && supportsDuvetTopFold(item) && hasAsymmetricThrowVariant(item));
}

export function isTurnedDuvetModel(catalogItemId: string, url: string) {
  const prop = studioPropById.get(catalogItemId);
  if (!prop) return false;
  const variants = [
    { duvetStyle: 'long-drape-throw' },
    { duvetStyle: 'long-drape-wide-throw' },
    { duvetStyle: 'long-drape-wide-throw', duvetThrowFinish: 'wool-boucle' },
    { duvetStyle: 'long-drape-with-fuller-pillows' },
    { duvetStyle: 'long-drape-with-fuller-pillows', duvetThrowDeepFolds: true },
    { duvetStyle: 'long-drape-throw', duvetThrowAsymmetric: true },
    { duvetStyle: 'long-drape-wide-throw', duvetThrowFinish: 'wool-boucle', duvetThrowAsymmetric: true },
    { duvetStyle: 'long-drape-throw', duvetThrowGathered: true },
    { duvetStyle: 'long-drape-wide-throw', duvetThrowFinish: 'wool-boucle', duvetThrowGathered: true },
    { duvetStyle: 'long-drape-throw', duvetThrowGathered: true, duvetLowerFolds: true },
    { duvetStyle: 'long-drape-wide-throw', duvetThrowFinish: 'wool-boucle', duvetThrowGathered: true, duvetLowerFolds: true },
  ] as const;
  return variants.some(variant => {
    const slug = turnedDuvetAssetSlug(prop.slug, variant);
    return !!slug && url === `/furniture/${slug}.glb`;
  });
}

export function isLowerFoldDuvetModel(catalogItemId: string, url: string) {
  return url.endsWith('-gathered-lower-folds.glb') && isTurnedDuvetModel(catalogItemId, url);
}

export function supportsFloorDrapeThrow(item: DecorInstance) {
  return !item.catalogModel?.modelUrl && Boolean(floorDrapeThrowModelUrl(
    item.catalogItemId, item.duvetStyle, item.duvetThrowFinish));
}

export function isFloorDrapeThrowModel(catalogItemId: string, url: string) {
  return ([undefined, 'narrow'] as const).some(width =>
    floorDrapeThrowModelUrl(catalogItemId, 'folded-with-floor-throw', undefined, width) === url ||
    floorDrapeThrowModelUrl(catalogItemId, 'gathered-with-floor-throw', 'wool-boucle', width) === url);
}

export function litChandelierModelUrl(catalogItemId: string): string | undefined {
  return catalogItemId === ornateChandelierId ? '/furniture/studio-chandelier-03-candles.glb' : undefined;
}

export function supportsSupplierUpholstery(item: DecorInstance) {
  return item.catalogItemId === velvetSofaId && !item.catalogModel?.modelUrl;
}

function hasStudioSofaWeave(item: DecorInstance) {
  if (item.catalogItemId === cloudSofaId && item.supplierVariant === brownLeatherFinish) return false;
  const model = studioPropById.get(item.catalogItemId);
  return !item.catalogModel?.modelUrl && model?.kind === 'sofa' && model.slug.startsWith('studio-sofa-');
}

function studioPropFabricSlot(item: DecorInstance) {
  if (item.catalogModel?.modelUrl) return;
  if (item.catalogItemId === saddleStoolId &&
    (item.supplierVariant === saddleLinenFinish || item.supplierVariant === saddleEbonizedFinish)) return 'Oatmeal saddle linen';
  if (item.catalogItemId === linenShirtId && item.supplierVariant === wovenShirtFinish) {
    return wovenShirtFinish;
  }
  const model = studioPropById.get(item.catalogItemId);
  if (model?.kind === 'bed' && model.slug.startsWith('studio-bed-')) return 'Washed linen';
  return model && studioPropFabric.get(model.slug);
}

export function supportsSupplierFabricColor(item: DecorInstance) {
  return supportsSupplierUpholstery(item) || hasStudioSofaWeave(item) || studioPropFabricSlot(item) !== undefined;
}

export function defaultFabricSheenPercent(item: DecorInstance) {
  return !item.catalogModel?.modelUrl && garmentFiberSheen.has(item.catalogItemId) ? 0 : 100;
}

/** Only the catalogue mesh's authored upholstery slots receive finish overrides. */
export function supplierUpholstery(item: DecorInstance) {
  const fabric = studioPropFabricSlot(item);
  const defaultSheen = defaultFabricSheenPercent(item);
  const scale = (item.fabricSheenPercent ?? defaultSheen) / 100;
  const garment = defaultSheen === 0 ? garmentFiberSheen.get(item.catalogItemId) : undefined;
  const fiberSheen = garment && scale > 0 ? {
    color: garment.color.map(channel => channel * scale) as [number, number, number],
    roughness: garment.roughness,
  } : undefined;
  const sheenScale = !garment && scale !== 1 ? scale : undefined;
  const sheen = sheenScale === undefined ? {} : { sheenScale };
  if (fabric && (item.tint || fiberSheen || sheenScale !== undefined)) {
    return {
      materialPrefix: fabric, color: item.tint, keepBaseColorTexture: true, ...sheen,
      ...(fiberSheen && { fiberSheen }),
      ...(fabric === 'Washed linen' && { sheenTintWhiteShare: residentialFiberSheenWhiteShare }),
    };
  }
  if (hasStudioSofaWeave(item) && (item.tint || sheenScale !== undefined)) {
    // Studio fabric uses a neutral weave texture with colour stored separately.
    return {
      materialPrefix: 'Upholstery weave', color: item.tint, keepBaseColorTexture: true,
      sheenTintWhiteShare: residentialFiberSheenWhiteShare, profile: undefined, ...sheen,
    };
  }
  if (!supportsSupplierUpholstery(item) || (!item.tint && !item.upholstery && sheenScale === undefined)) return undefined;
  return {
    materialPrefix: 'GlamVelvetSofa_fabric_',
    color: item.tint,
    profile: item.upholstery && upholsteryProfiles[item.upholstery],
    ...sheen,
  };
}

export const DEFAULT_DUVET_THROW_COLOR = '#946b51';

export function supplierThrowUpholstery(item: DecorInstance) {
  if (item.catalogModel?.modelUrl ||
      (item.duvetStyle !== 'long-drape-throw' && item.duvetStyle !== 'folded-with-throw' &&
        item.duvetStyle !== 'folded-with-floor-throw' && item.duvetStyle !== 'gathered-with-floor-throw' &&
        item.duvetStyle !== 'gathered-with-fuller-pillows' && item.duvetStyle !== 'long-drape-with-fuller-pillows' &&
        item.duvetStyle !== 'long-drape-wide-throw') ||
      !relaxedBedModelUrl(item.catalogItemId, item.duvetStyle)) return;
  const weavePercent = item.duvetThrowWeavePercent ?? 100;
  return {
    materialPrefix: 'Woven accent throw',
    color: item.duvetThrowColor ?? DEFAULT_DUVET_THROW_COLOR,
    keepBaseColorTexture: true,
    sheenTintWhiteShare: residentialFiberSheenWhiteShare,
    ...(weavePercent !== 100 && { textureRepeatScale: 100 / weavePercent }),
  };
}

export function furnitureModelUrl(item: DecorInstance) {
  if (item.catalogModel?.modelUrl) return item.catalogModel.modelUrl;
  if (item.duvetStyle) {
    if (item.duvetThrowFloorDrape) {
      const draped = floorDrapeThrowModelUrl(
        item.catalogItemId, item.duvetStyle, item.duvetThrowFinish, item.duvetThrowDrapeWidth);
      if (draped) return draped;
    }
    const prop = studioPropById.get(item.catalogItemId);
    const turned = item.duvetTopFold && prop && turnedDuvetAssetSlug(prop.slug, item);
    if (turned) return `/furniture/${turned}.glb`;
    const relaxed = relaxedBedModelUrl(item.catalogItemId, item.duvetStyle, item.duvetThrowFinish, item.duvetThrowDeepFolds);
    if (relaxed) return relaxed;
  }
  if (item.lamp?.on) {
    const lit = litChandelierModelUrl(item.catalogItemId);
    if (lit) return lit;
  }
  if (item.sofaArmShape === 'rounded') {
    const rounded = roundedSofaModelUrl(item.catalogItemId);
    if (rounded) return rounded;
  }
  if ((item.tint || item.upholstery) && !supportsSupplierUpholstery(item) && !studioPropById.has(item.catalogItemId)) return undefined;
  return builtInFurnitureModelUrl(item.catalogItemId, item.supplierVariant);
}

export function supportsSmokedOvenGlazing(item: DecorInstance): boolean {
  const family = collectionFamily(item.catalogItemId);
  return !item.catalogModel?.modelUrl && (family === 'oven' || family === 'double');
}

const TABLETOP_VARNISH_WEIGHT = .9;
const TABLETOP_VARNISH_ROUGHNESS = { satin: .32, gloss: .14 } as const;

export function supportsSupplierTabletopVarnish(item: DecorInstance) {
  return item.catalogItemId === 'built-in:decor:studio-ivory-oak-dining-table' && !item.catalogModel?.modelUrl;
}

export function supplierTabletopVarnish(item: DecorInstance) {
  if (!supportsSupplierTabletopVarnish(item) || !item.tabletopVarnish) return undefined;
  return {
    materials: ['Oiled oak tabletop', 'Varnished oak tabletop', 'Smoked oak tabletop'],
    weight: TABLETOP_VARNISH_WEIGHT,
    roughness: TABLETOP_VARNISH_ROUGHNESS[item.tabletopVarnish],
  };
}

export const CERAMIC_GLAZE = { weight: .9, roughness: .12 } as const;

export function supportsCeramicGlaze(item: DecorInstance): boolean {
  return !item.catalogModel?.modelUrl && /^built-in:decor:studio-ceramic-vase-0[234]$/.test(item.catalogItemId);
}

export function supportsPorcelainBody(item: DecorInstance): boolean {
  return !item.catalogModel?.modelUrl && /^built-in:decor:studio-ceramic-vase-0[234]$/.test(item.catalogItemId);
}

export function supportsBackSilveredMirror(item: DecorInstance): boolean {
  return !item.catalogModel?.modelUrl
    && (item.catalogItemId === 'built-in:decor:art-vanity-mirror' || catalogueMirrorKind(item.catalogItemId) !== undefined);
}

export function supportsPendantCableExtension(item: DecorInstance): boolean {
  return !item.catalogModel?.modelUrl && /^built-in:decor:lt-pendant-(bell|small|large)$/.test(item.catalogItemId);
}

/** The shower's catalogue height is its installation height above the finished floor.
 * Its lowest visible part is the hose loop, 390 mm above that datum at nominal size. */
export function furnitureModelFit(item: DecorInstance) {
  const model = placedFurnitureModel(item);
  if (!model) return undefined;
  const sy = item.scale * (item.sizeFactors?.height ?? 1);
  const clearance = furnitureModelUrl(item) === '/furniture/rain-shower.glb' ? 390 * model.defaultHeight / 2150 : 0;
  return {
    width: model.defaultWidth * item.scale * (item.sizeFactors?.width ?? 1),
    depth: model.defaultDepth * item.scale * (item.sizeFactors?.depth ?? 1),
    height: (model.defaultHeight - clearance) * sy
      + (supportsPendantCableExtension(item) ? item.pendantCableExtensionMm ?? 0 : 0),
    bottom: item.z + clearance * sy,
  };
}

export function furnitureFinishVariants(item: DecorInstance): string[] {
  if (item.catalogModel?.modelUrl) return item.catalogModel.variants ?? [];
  if (hasApplianceFinishOptions(item)) return [...fridgeFinishes.keys()];
  if (item.catalogItemId === 'built-in:decor:acc-inset-sink') return [circularBrushedStainlessFinish];
  if (item.catalogItemId === cushionPairId) return [...cushionPairFinishes];
  if (item.catalogItemId === modernArmchairId) return [armchairFlaxFinish, armchairBoucleFinish, brownLeatherFinish];
  if (item.catalogItemId === oakLinenChairId) return [...scannedOakFinishes];
  if (item.catalogItemId === 'built-in:decor:studio-arched-mixer') return ['Polished chrome', 'Satin brass'];
  if (item.catalogItemId === cloudSofaId) return [cloudLinenFinish, brownLeatherFinish];
  if (item.catalogItemId === saddleStoolId) return [saddleLinenFinish, saddleEbonizedFinish];
  if (item.catalogItemId === linenShirtId) return [wovenShirtFinish];
  if (item.catalogItemId === woolCoatId) return [woolTwillFinish];
  if (item.catalogItemId === callaArrangementId) return [clearVaseFinish];
  if (item.catalogItemId === glassCoffeeTableId) return [warmSmokeGlassFinish];
  if (item.catalogItemId === leaningLinenPillowId) return [fullLoftFinish];
  if (item.catalogItemId === quiltStackId) return [layeredFoldFinish, neutralLayeredFoldFinish];
  if (item.catalogItemId === 'built-in:decor:studio-ivory-oak-dining-table') return ['Oiled oak tabletop', 'Varnished oak tabletop', 'Smoked oak tabletop'];
  if (item.catalogItemId === terraceBalustradeId) return ['Matte charcoal powder coat'];
  if (item.catalogItemId === 'built-in:decor:studio-potted-plant-02') return ['Graphite planter'];
  if (item.catalogItemId === pottedOliveId) {
    return ['Terracotta planter', ...weatheredOliveFinishes];
  }
  if (item.catalogItemId === 'built-in:decor:studio-coffee-table-round-01') return ['Polished stone tabletop'];
  if (item.catalogItemId === 'built-in:decor:studio-framed-magnolias') return ['Abstract curves'];
  return item.catalogItemId === 'built-in:decor:sofa-3seat'
    ? ['Champagne', 'Navy', 'Gray', 'Black', 'Pale Pink'] : [];
}

// Nominal total fixture output. Multi-globe fittings split this flux between their globes.
const lampOutputLm: Readonly<Record<string, number>> = {
  'lt-floor': 800, 'lt-floor-arc': 800, 'lt-table': 450, 'lt-table-tall': 450, 'lt-task': 450,
  'lt-pendant-bell': 450, 'lt-pendant-tube': 320, 'lt-pendant-small': 450, 'lt-pendant-large': 800,
  'lt-pendant-cluster': 1350, 'lt-chandelier': 2400, 'lt-chandelier-linear': 2000,
};

// Bulb mesh centers measured in the fitted GLB, from its bottom and plan center.
const traditionalChandelierBulbs = [
  [.3585, .4385, -.1721], [.3472, .4385, .1901], [-.3447, .4385, -.1956],
  [-.3586, .4385, .1728], [.0147, .4385, -.3707], [-.0016, .4385, .3705],
] as const;

const wovenRattanPendantId = 'built-in:decor:studio-woven-rattan-pendant';
const frostedDomePendantId = 'built-in:decor:studio-frosted-dome-pendant';
const ornateChandelierId = 'built-in:decor:studio-chandelier-03';

// Candle tip centers measured from the fitted supplier mesh. The lower ring
// has twelve candles, and the upper ring has six.
const ornateChandelierCandles = [
  [-.429975, .340842, .117866], [-.427598, .340842, -.127150],
  [-.321278, .340842, -.308999], [-.311257, .340842, .314967],
  [-.107023, .340842, -.430329], [-.093896, .340842, .430708],
  [.089331, .340842, .430313], [.104348, .340842, -.430692],
  [.307442, .340842, .315960], [.317815, .340842, -.307999],
  [.419650, .340842, .137637], [.430029, .340842, -.107175],
  [-.293844, .414902, -.003274], [-.147392, .414902, -.253134],
  [-.138762, .414902, .254683], [.135472, .414902, .254505],
  [.143442, .414902, -.253318], [.290009, .414902, .009509],
] as const;

function hasFrostedDomeOptics(item: DecorInstance) {
  return item.catalogItemId === frostedDomePendantId && !item.catalogModel?.modelUrl;
}

function hasTraditionalChandelierOptics(item: DecorInstance) {
  return item.catalogItemId === 'built-in:decor:lt-chandelier-classic' && !item.catalogModel?.modelUrl &&
    furnitureModelUrl(item) === '/furniture/traditional-chandelier.glb';
}

/** A whole-luminaire profile can be attached at one upright optical centre. */
export function supportsPendantPhotometry(item: DecorInstance): boolean {
  return !item.catalogModel?.modelUrl && /^(?:built-in:decor:)?lt-pendant-(small|large)$/.test(item.catalogItemId);
}

export function supportsPendantGlobeFinish(item: DecorInstance): boolean {
  return !item.catalogModel?.modelUrl &&
    /^(?:built-in:decor:)?lt-(?:pendant-(?:small|large|cluster)|chandelier(?:-linear)?)$/.test(item.catalogItemId);
}

// Sparse angular approximation from Hubbell lab report 18.00159, page 5.
// https://pdf.lowes.com/productdocuments/a73115a8-a979-4686-91c9-c3ee49fa3f5a/44366676.pdf#page=5
export const DOWNWARD_GLOBE_IES = [
  'IESNA:LM-63-2002', '[TEST] Downward globe approximation', 'TILT=NONE',
  '1 -1 1 7 1 1 2 0 0 0', '1 1 1',
  '0 30 60 90 120 150 180', '0', '54.6 53.8 46.4 32.8 15.9 3.2 0', '',
].join('\n');

export function isHangingFixture(catalogItemId: string): boolean {
  return collectionById.get(catalogItemId)?.mount === 'ceiling' ||
    studioPropById.get(catalogItemId)?.mount === 'ceiling' ||
    /^built-in:decor:lt-(chandelier|pendant)/.test(catalogItemId);
}

export function furnitureLampSettings(item: DecorInstance): DecorInstance['lamp'] {
  if (item.catalogModel?.modelUrl) return;
  if (item.catalogItemId === ornateChandelierId) return item.lamp ?? { on: false, lumens: 315, kelvin: 2700 };
  if (hasTraditionalChandelierOptics(item)) return item.lamp ?? { on: false, lumens: 1260, kelvin: 2700 };
  if (hasFrostedDomeOptics(item)) return item.lamp ?? { on: true, lumens: 650, kelvin: 3000 };
  if (item.catalogItemId === wovenRattanPendantId) return item.lamp ?? { on: true, lumens: 450, kelvin: 2700 };
  if (collectionById.get(item.catalogItemId)?.group === 'lighting') {
    return item.lamp ?? { on: true, lumens: 650, kelvin: 3000 };
  }
  const id = item.catalogItemId.replace(/^built-in:decor:/, '');
  if (!Object.hasOwn(lampOutputLm, id)) return;
  return item.lamp ?? { on: true, lumens: lampOutputLm[id]!, kelvin: id === 'lt-task' ? 3500 : 2700 };
}

/** Photometry for known catalogue meshes. Imported user models remain geometry-only. */
export function supplierLampOptics(item: DecorInstance) {
  const frostedDome = hasFrostedDomeOptics(item);
  const wovenRattan = item.catalogItemId === wovenRattanPendantId && !item.catalogModel?.modelUrl;
  // Legacy placements were décor only. Until a lamp setting is saved, they
  // must not disable the room's fallback lighting.
  const ornateChandelier = item.catalogItemId === ornateChandelierId && !!item.lamp && !item.catalogModel?.modelUrl;
  if (!frostedDome && !wovenRattan && !ornateChandelier && !hasTraditionalChandelierOptics(item)) return;
  const lamp = furnitureLampSettings(item)!;
  const fit = furnitureModelFit(item)!;
  const yaw = item.orientation * Math.PI / 180;
  const cos = Math.cos(yaw), sin = Math.sin(yaw);
  // The dome GLB's bulb is centred 198.64 mm above the lowest mesh vertex
  // and measures 71.12 × 71.12 × 85.65 mm before fitting.
  const centers = ornateChandelier ? ornateChandelierCandles
    : frostedDome ? [[0, .20875, 0]] as const
    : wovenRattan ? [[0, .196708, 0]] as const : traditionalChandelierBulbs;
  const radiusMm = ornateChandelier
    ? 14 * Math.min(fit.width / 780, fit.depth / 785, fit.height / 1041)
    : frostedDome
    ? Math.min(fit.width * .0824, fit.depth * .0824, fit.height * .045) * .8
    : wovenRattan ? Math.min(fit.width * .0817, fit.depth * .0817, fit.height * .0489) * .8
    : Math.min(fit.width * .028, fit.depth * .025, fit.height * .04) * .67;
  const lumens = lamp.on ? lamp.lumens / centers.length : 0;
  return {
    material: ornateChandelier ? 'Chandelier_03_candle_tip'
      : frostedDome ? 'modern_ceiling_globe'
      : wovenRattan ? 'Opal pendant bulb' : 'lamps_classic_chandelier_1',
    color: '#' + kelvinToRgbHex(lamp.kelvin).toString(16).padStart(6, '0'),
    radiusMm,
    lumens,
    centers: centers.map(([x, y, z]): [number, number, number] => [
      item.position.x + x * fit.width * cos + z * fit.depth * sin,
      fit.bottom + y * fit.height,
      item.position.y - x * fit.width * sin + z * fit.depth * cos,
    ]),
  };
}

export function placedFurnitureModel(item: DecorInstance) {
  if (item.catalogItemId === 'built-in:decor:acc-throw' && !item.catalogModel?.modelUrl &&
    item.catalogModel?.defaultDepth === 50 && item.catalogModel.defaultHeight === 1500) {
    // Older catalogue snapshots stored the throw upright like a picture frame.
    return decorById.get(item.catalogItemId);
  }
  return item.catalogModel ?? decorById.get(item.catalogItemId);
}

export function sectionalKind(id: string) {
  if (id === 'built-in:decor:sofa-sectional-L') return 'L';
  if (id === 'built-in:decor:sofa-sectional-U') return 'U';
}

export function furnitureInstallationNote(item: DecorInstance) {
  const kind = sectionalKind(item.catalogItemId);
  if (kind === 'L') return 'Chaise on ' + (item.chaiseSide ?? 'left') + ' facing sofa';
  if (kind === 'U') return 'Chaise on both ends';
  return /^built-in:decor:app-(hob|induction|cooktop)-/.test(item.catalogItemId) ? 'Check supplier cutout template' : '';
}

/** The catalogue specifies outer dimensions. Model the main run at standard sofa depth and each return as one seat and arm. */
function sofaLayout(item: DecorInstance, width: number, depth: number) {
  const kind = sectionalKind(item.catalogItemId);
  const seats = Math.max(1, Math.round(width / 720));
  const arm = width * .09, pitch = (width - 2 * arm) / seats;
  const left = kind === 'U' || (kind === 'L' && item.chaiseSide !== 'right');
  const right = kind === 'U' || (kind === 'L' && item.chaiseSide === 'right');
  return { seats, arm, pitch, left, right, run: kind ? Math.min(900, depth) : depth, returnWidth: arm + pitch };
}

/** Nominal catalogue footprint in plan millimetres. It is independent of the manufacturer's cutting template. */
export function catalogFurnitureOutline(item: DecorInstance) {
  const entry = placedFurnitureModel(item);
  if (!entry) return [];
  const w = entry.defaultWidth * item.scale / 2, d = entry.defaultDepth * item.scale / 2;
  const yaw = item.orientation * Math.PI / 180, cos = Math.cos(yaw), sin = Math.sin(yaw);
  const { run, left, right, returnWidth } = sofaLayout(item, entry.defaultWidth, entry.defaultDepth);
  const front = -d + run * item.scale, wing = returnWidth * item.scale;
  const corners: [number, number][] = [[-w, -d], [w, -d]];
  if (right) corners.push([w,d], [w-wing,d], [w-wing,front]);
  else corners.push([w,front]);
  if (left) corners.push([-w+wing,front], [-w+wing,d], [-w,d]);
  else corners.push([-w,front]);
  const sx = item.sizeFactors?.width ?? 1, sz = item.sizeFactors?.depth ?? 1;
  if (/^built-in:decor:studio-sofa-(chaise|corner|pit)$/.test(item.catalogItemId)) {
    const arm = 140 * item.scale;
    const seatWidth = (2 * w - 2 * arm) / 3;
    const returnWidth = seatWidth + arm;
    const mainFront = -d + 920 * item.scale;
    corners.splice(0, corners.length, [-w, -d], [w, -d]);
    if (item.catalogItemId.endsWith('-pit')) {
      corners.push([w, d], [w - returnWidth, d], [w - returnWidth, mainFront]);
    } else corners.push([w, mainFront]);
    corners.push([-w + returnWidth, mainFront], [-w + returnWidth, d], [-w, d]);
  }
  if (item.catalogItemId === 'built-in:decor:desk-l-shape') {
    const leg = 600 * item.scale;
    corners.splice(0, corners.length, [-w,-d], [w,-d], [w,-d+leg], [-w+leg,-d+leg], [-w+leg,d], [-w,d]);
  }
  const round = (entry.decorKind === 'dining' || entry.decorKind === 'rug') && item.catalogItemId.includes('-round');
  const outline = round ? Array.from({ length: 48 }, (_, i) => {
    const angle = i * 2 * Math.PI / 48;
    return [w * Math.cos(angle), d * Math.sin(angle)] as const;
  }) : corners;
  return outline.map(([x, y]) => ({
    x: item.position.x + cos * x * sx + sin * y * sz,
    y: item.position.y + cos * y * sz - sin * x * sx,
  }));
}

export interface FurniturePart {
  shape: 'box' | 'cylinder' | 'sphere';
  mesh?: { positions: number[]; indices: number[]; normals?: number[] };
  /** A single, forward-facing reflective plane, not a frame or other polished surface. */
  planarMirror?: true;
  backSilveredMirror?: true;
  /** Revolved section, normalized radius and height. Used for hollow ceramic fittings. */
  profile?: Array<[number, number]>;
  center: [number, number, number]; // Editor X, height, plan depth, in mm.
  size: [number, number, number];
  yaw: number;
  color: string;
  roughness: number;
  metalness?: number;
  clearcoat?: number;
  coatRoughness?: number;
  highHazeGlobe?: true;
  finish?: 'White Marble' | 'Beige Travertine' | 'wood' | 'stained-teak-veneer' | 'rug-binding' | 'rug-pile' | 'rug-heathered-pile' | 'rug-chevron-weave' | 'rug-scanned-wool' | 'rug-diamond-wool' | 'brushed-steel' | 'stainless-steel' | 'circular-brushed-stainless' | 'appliance-enamel' | 'lamp-shade' | 'mattress-ticking' | 'pendant-clear-globe' | 'pendant-etched-globe' | 'pendant-inner-lamp' | 'oven-door-glass';
  veneerRoughnessOverride?: true;
  rugTextureScalePercent?: number;
  cornerRadiusMm?: number;
  welting?: { radiusMm: number; paths: Array<Array<[number, number, number]>> };
  linen?: BedLinen;
  beddingDrape?: DecorInstance['beddingDrape'];
  beddingSupport?: true;
  curtainFabric?: DecorInstance['curtainFabric'];
  curtainFold?: DecorInstance['curtainFold'];
  curtainYarnWidthPercent?: number;
  curtainPanel?: CurtainPanel;
  curtainGather?: number;
  curtainClosedWidth?: number;
  sheen?: number;
  emission?: number;
  lightBulb?: { lumens: number; radiusMm: number; downwardArea?: true; opalDiffuser?: true; recessedAperture?: { widthMm: number; depthMm: number; centerInsetMm: number } };
  upholstery?: 'woven' | 'leather' | 'velvet';
}

function diffuserAreaM2([width, height, depth]: FurniturePart['size']) {
  const a = width / 2000, b = height / 2000, c = depth / 2000;
  const exponent = 1.6075;
  return 4 * Math.PI * (((a*b)**exponent + (a*c)**exponent + (b*c)**exponent) / 3) ** (1/exponent);
}

/** Plan-aligned bounds of the placed geometry used for automatic room framing. */
export function furnitureSubject(parts: FurniturePart[], item?: DecorInstance) {
  if (!parts.length) return undefined;
  let minX = Infinity, minZ = Infinity, bottom = Infinity;
  let maxX = -Infinity, maxZ = -Infinity, top = -Infinity;
  for (const { center: [x, y, z], size: [w, h, d], yaw } of parts) {
    const c = Math.abs(Math.cos(yaw)), s = Math.abs(Math.sin(yaw));
    const dx = (c * w + s * d) / 2, dz = (s * w + c * d) / 2;
    minX = Math.min(minX, x - dx); maxX = Math.max(maxX, x + dx);
    minZ = Math.min(minZ, z - dz); maxZ = Math.max(maxZ, z + dz);
    bottom = Math.min(bottom, y - h / 2); top = Math.max(top, y + h / 2);
  }
  const kind = item && placedFurnitureModel(item)?.decorKind;
  const sanitaryFront = item && ['built-in:decor:bath-pedestal-basin', 'built-in:decor:bath-close-coupled-wc'].includes(item.catalogItemId);
  return { x: (minX + maxX) / 2, z: (minZ + maxZ) / 2, width: maxX - minX, depth: maxZ - minZ, bottom, top, yaw: 0,
    ...(sanitaryFront && { sanitaryFrontDeg: item.orientation }),
    ...(item?.catalogItemId === 'built-in:decor:art-vanity-mirror' && { vanityMirror: true }),
    ...(kind === 'bed' && { bed: true }),
    ...(item && isHangingFixture(item.catalogItemId) && { hangingLight: true }),
    ...(item && (kind === 'sofa' || kind === 'bed' || kind === 'dining') && { furnitureFrontDeg: item.orientation }) };
}

export function supportsFurnitureWoodGrain(item: DecorInstance) {
  return placedFurnitureModel(item)?.decorKind === 'dining' && !furnitureModelUrl(item);
}

export function supportsDiningTableEdge(item: DecorInstance) {
  return /^built-in:decor:(dining-(2|4|6|8|10|extendable|4-round|6-round)|table-console(-long)?)$/.test(item.catalogItemId) &&
    !furnitureModelUrl(item);
}

export function supportsStoneTabletop(item: DecorInstance) {
  return /^built-in:decor:dining-(4|6)-round$/.test(item.catalogItemId) && supportsDiningTableEdge(item);
}

export function supportsDuvetStyle(item: DecorInstance) {
  return (!item.catalogModel?.modelUrl && Boolean(
    relaxedBedModelUrl(item.catalogItemId) || relaxedBedModelUrl(item.catalogItemId, 'long-drape-throw'),
  )) || supportsBedFrameFinish(item);
}

export function supportsBedFrameFinish(item: DecorInstance) {
  const id = item.catalogItemId;
  return placedFurnitureModel(item)?.decorKind === 'bed' && !furnitureModelUrl(item) &&
    !/:bed-(bunk|loft|cot|headboard|platform|divan)\b/.test(id);
}

function applyUpholstery(part: FurniturePart, finish: DecorInstance['upholstery']) {
  part.upholstery = finish ?? 'woven';
  if (finish === 'leather') part.roughness = .42;
  if (finish === 'velvet') {
    part.roughness = .92;
    part.sheen = .8;
  }
}

/** Cabinet-independent catalogue furniture. Both preview and final rendering consume these parts. */
export function catalogFurnitureParts(item: DecorInstance): FurniturePart[] {
  const catalog = placedFurnitureModel(item);
  if (!catalog) return [];
  const w = catalog.defaultWidth, h = catalog.defaultHeight, d = catalog.defaultDepth;
  const yaw = item.orientation * Math.PI / 180, scale = item.scale;
  const cos = Math.cos(yaw), sin = Math.sin(yaw);
  const tint = item.tint ?? '#94a3b8', wood = '#7c5a3a', leg = '#253038';
  const parts: FurniturePart[] = [];
  const sx = scale * (item.sizeFactors?.width ?? 1);
  const sy = scale * (item.sizeFactors?.height ?? 1);
  const sz = scale * (item.sizeFactors?.depth ?? 1);
  function box(x: number, y: number, z: number, width: number, height: number, depth: number, color: string, roughness = 0.6, shape: FurniturePart['shape'] = 'box', metalness = 0) {
    parts.push({
      shape, center: [item.position.x + cos * x * sx + sin * z * sz, item.z + sy * y,
      item.position.y + cos * z * sz - sin * x * sx], size: [width * sx, height * sy, depth * sz], yaw, color, roughness,
      ...(metalness > 0 && { metalness }),
      ...(color === wood && { finish: 'wood' as const }),
    });
  }
  function legs(height: number, thickness: number) {
    for (const x of [-1, 1]) for (const z of [-1, 1]) {
      box(x * (w / 2 - thickness), height / 2, z * (d / 2 - thickness), thickness, height, thickness, leg);
    }
  }
  function mattressPart(y: number, width: number, height: number, depth: number) {
    box(0, y, 0, width, height, depth, item.tint ?? '#d8dee2', .83);
    const part = parts[parts.length - 1]!;
    const [span, thickness, run] = part.size;
    const radius = Math.min(28 * Math.min(sx, sy, sz), thickness * .19, span * .12, run * .12);
    const thread = Math.min(1.65 * Math.min(sx, sy, sz), radius * .12);
    part.cornerRadiusMm = radius;
    part.finish = 'mattress-ticking';
    part.sheen = .24;
    const side = span / 2 - radius, end = run / 2 - radius;
    const corners = [[side, end], [-side, end], [-side, -end], [side, -end]];
    part.welting = {
      radiusMm: thread,
      paths: [-1, 1].map(sign => corners.flatMap(([x, z], corner) =>
        Array.from({ length: 9 }, (_, segment): [number, number, number] => {
          const angle = (corner + segment / 8) * Math.PI / 2;
          return [x! + (radius + thread / 2) * Math.cos(angle),
            sign * (thickness / 2 - radius - thread), z! + (radius + thread / 2) * Math.sin(angle)];
        }))),
    };
  }
  const family = !item.catalogModel?.modelUrl && collectionFamily(item.catalogItemId);
  switch (family ? 'art' : catalog.decorKind) {
    case 'sofa': {
      const { seats, arm, pitch, left, right, run, returnWidth } = sofaLayout(item, w, d);
      const back = -d / 2, runCentre = back + run / 2, extra = d - run;
      const returns = [ ...(left ? [-1] : []), ...(right ? [1] : []) ];
      for (const side of [-1, 1]) for (const z of [back + 45, back + run - 45]) {
        box(side * (w / 2 - 45), h * .05, z, 45, h * .10, 45, leg);
      }
      for (const side of returns) for (const inset of [45, returnWidth - 45]) {
        box(side * (w / 2 - inset), h * .05, d / 2 - 45, 45, h * .10, 45, leg);
      }
      const upholstered = parts.length;
      box(0, h * .25, runCentre, w, h * .30, run, tint, .85);
      for (const side of returns) box(side * (w - returnWidth) / 2, h * .25, d / 2 - extra / 2, returnWidth, h * .30, extra, tint, .85);
      box(0, h * .67, back + run * .07, w, h * .66, run * .14, tint, .85);
      for (const side of [-1, 1]) {
        const depth = returns.includes(side) ? d : run;
        box(side * (w - arm) / 2, h * .48, back + depth / 2, arm, h * .42, depth, tint, .85);
      }
      for (let i = 0; i < seats; i++) {
        const seatX = (i + .5 - seats / 2) * pitch;
        const extension = ((left && i === 0) || (right && i === seats - 1)) ? extra : 0;
        box(seatX, h * .45, runCentre + run * .065 + extension / 2, pitch - 7, h * .12, run * .84 + extension, tint, .85);
        box(seatX, h * .72, runCentre - run * .30, pitch - 9, h * .44, run * .18, tint, .85);
      }
      for (const part of parts.slice(upholstered)) {
        part.cornerRadiusMm = Math.min(50 * Math.min(sx, sy, sz), Math.min(...part.size) * .30);
        applyUpholstery(part, item.upholstery);
      }
      break;
    }
    case 'bed': {
      const id = item.catalogItemId;
      if (id.endsWith(':bed-headboard')) {
        box(0, h / 2, 0, w, h, d, tint, .85);
        break;
      }
      if (id.endsWith(':bed-bunk') || id.endsWith(':bed-loft')) {
        const post = 50, upper = h - 340;
        for (const x of [-1, 1]) for (const z of [-1, 1])
          box(x * (w - post) / 2, h / 2, z * (d - post) / 2, post, h, post, wood);
        const decks = id.endsWith(':bed-bunk') ? [270, upper] : [upper];
        for (const elevation of decks) {
          box(0, elevation - 30, 0, w - 2 * post, 60, d, wood);
          mattressPart(elevation + 65, w - 2 * post, 130, d - 2 * post);
        }
        box(-(w - post) / 2, h - 65, 0, post, 85, d - 2 * post, wood);
        box((w - post) / 2, h - 65, -200, post, 85, d - 400, wood);
        for (const x of [-165, 165]) box(x, upper / 2, (d - post) / 2, post, upper, post, wood);
        for (let y = 240; y < upper; y += 240) box(0, y, (d - post) / 2, 330, 30, post, wood);
        break;
      }
      const divan = id.includes(':bed-divan') || id.endsWith(':bed-platform');
      const base = divan ? h * .65 : h * .4;
      // Leave the overall dimensions and mattress height intact. A recessed
      // plinth carries the apron and a slightly projecting mattress platform.
      const plinth = Math.min(78, base * .23);
      const platform = Math.min(30, base * .15);
      const apron = base - plinth - platform;
      const frameFabric = item.bedFrameFabricColor && supportsBedFrameFinish(item) ? item.bedFrameFabricColor : undefined;
      if (divan) {
        box(0, base / 2, 0, w, base, d, wood);
      } else {
        box(0, plinth + apron / 2, 0, w - 18, apron, d - 18, frameFabric ?? wood, frameFabric ? .9 : .6);
        const apronPart = parts[parts.length - 1]!;
        apronPart.cornerRadiusMm = (frameFabric ? 26 : 4) * Math.min(sx, sy, sz);
        if (frameFabric) applyUpholstery(apronPart, 'woven');
      }
      const mattress = divan ? h - base : h * .2;
      mattressPart(base + mattress / 2, w * .96, mattress, d * .96);
      if (!divan) {
        const headboardDepth = 80;
        box(0, (h + plinth) / 2, (headboardDepth - d) / 2, w, h - plinth, headboardDepth, frameFabric ?? wood, frameFabric ? .9 : .6);
        const headboard = parts[parts.length - 1]!;
        headboard.cornerRadiusMm = (frameFabric ? 36 : 8) * Math.min(sx, sy, sz);
        if (frameFabric) applyUpholstery(headboard, 'woven');
        // Butt the deck into the headboard so their visible edges do not overlap.
        box(0, base - platform / 2, headboardDepth / 2, w, platform, d - headboardDepth, wood, .48);
        parts[parts.length - 1]!.cornerRadiusMm = 3 * Math.min(sx, sy, sz);
        box(0, plinth / 2, 0, w - 114, plinth, d - 130, '#463324', .8);
        const bedding = parts.length;
        const surface = base + mattress;
        box(0, surface - 24, d * .13, w * 1.035, 200, d * .75, item.tint ?? '#b5beb6', .88);
        parts[parts.length - 1]!.linen = item.duvetStyle === 'relaxed' && supportsDuvetStyle(item) ? 'relaxed-duvet' : 'duvet';
        box(0, surface + 52, -d * .15, w * .975, 22, d * .11, '#d4d8cf', .88);
        parts[parts.length - 1]!.beddingSupport = true;
        const count = w >= 1350 ? 2 : 1;
        for (let i = 0; i < count; i++) {
          box((i + .5 - count / 2) * w * .46, surface + 50, -d * .33,
            Math.min(720, w * .8 / count), 100, d * .19, '#ede8df', .9);
          parts[parts.length - 1]!.linen = 'pillow';
        }
        for (const part of parts.slice(bedding)) {
          part.cornerRadiusMm = Math.min(...part.size) * .44;
          part.upholstery = 'woven';
        }
      }
      break;
    }
    case 'chair': {
      const id = item.catalogItemId;
      if (id === 'built-in:decor:chair-accent') {
        legs(h * .24, Math.min(w, d) * .065);
        const fabric = item.tint ?? '#a2988a';
        const frameStart = parts.length;
        box(0, h * .32, 0, w, h * .25, d * .96, fabric, .82);
        box(0, h * .70, -d * .40, w * .95, h * .60, d * .20, fabric, .82);
        for (const side of [-1, 1]) {
          box(side * w * .415, h * .54, -d * .035, w * .17, h * .40, d * .88, fabric, .82);
        }
        box(0, h * .489, d * .108, w * .692, h * .125, d * .784, fabric, .88);
        box(0, h * .71, -d * .269, w * .688, h * .43, d * .15, fabric, .88);
        for (const part of parts.slice(frameStart)) {
          part.cornerRadiusMm = Math.min(...part.size) * .43;
          applyUpholstery(part, item.upholstery);
        }
        break;
      }
      if (id.includes(':chair-ottoman')) {
        box(0, h * .04, 0, w * .86, h * .08, d * .86, leg);
        box(0, h * .43, 0, w * .985, h * .70, d * .985, tint, .85);
        box(0, h * .89, 0, w, h * .22, d, tint, .85);
        for (const part of parts.slice(1)) {
          part.cornerRadiusMm = Math.min(55 * Math.min(sx, sy, sz), Math.min(...part.size) * .42);
          applyUpholstery(part, item.upholstery);
        }
        break;
      }
      if (id.includes('-stool') || id.includes(':chair-bench-')) {
        legs(h - 45, 35);
        box(0, h - 22.5, 0, w, 45, d, item.tint ?? wood);
        break;
      }
      const seat = h * .48;
      legs(seat - 20, 35);
      box(0, seat, 0, w, 40, d, item.tint ?? wood);
      box(0, (h + seat) / 2, -d / 2 + 20, w, h - seat, 40, item.tint ?? wood);
      break;
    }
    case 'dining': {
      const stain = item.tint && item.keepWoodGrain && supportsFurnitureWoodGrain(item);
      const setTopFinish = () => {
        if (stain) parts[parts.length - 1]!.finish = 'stained-teak-veneer';
      };
      if (item.catalogItemId === 'built-in:decor:desk-l-shape') {
        const runDepth = 600, rail = 45;
        box(0, h - rail / 2, (runDepth - d) / 2, w, rail, runDepth, item.tint ?? wood);
        setTopFinish();
        box((runDepth - w) / 2, h - rail / 2, runDepth / 2, runDepth, rail, d - runDepth, item.tint ?? wood);
        setTopFinish();
        for (const [cx, cz] of [[-w/2+rail, -d/2+rail], [w/2-rail, -d/2+rail], [w/2-rail, -d/2+runDepth-rail], [-w/2+rail, d/2-rail], [-w/2+runDepth-rail, d/2-rail]] as const) {
          box(cx, (h - rail) / 2, cz, rail, h - rail, rail, leg);
        }
        break;
      }
      const round = item.catalogItemId.includes('-round');
      if (round) {
        for (const x of [-1, 1]) for (const z of [-1, 1])
          box(x * w * .28, (h - 45) / 2, z * d * .28, 45, h - 45, 45, leg);
      } else legs(h - 45, 45);
      const editableTable = supportsDiningTableEdge(item);
      const tabletopRoughness = editableTable ? item.tabletopRoughness : undefined;
      box(0, h - 22.5, 0, w, 45, d, item.tint ?? wood, tabletopRoughness ?? .6, round ? 'cylinder' : 'box');
      const top = parts.at(-1)!;
      if (stain && tabletopRoughness !== undefined) top.veneerRoughnessOverride = true;
      if (editableTable && item.tabletopVarnish) {
        top.clearcoat = TABLETOP_VARNISH_WEIGHT;
        top.coatRoughness = TABLETOP_VARNISH_ROUGHNESS[item.tabletopVarnish];
      }
      if (item.tableEdgeRadiusMm && editableTable) {
        top.cornerRadiusMm = item.tableEdgeRadiusMm * Math.min(sx, sy, sz);
        if (round) top.mesh = easedRoundTabletop(...top.size, top.cornerRadiusMm);
      }
      setTopFinish();
      if (item.tabletopStone && supportsStoneTabletop(item)) {
        top.finish = item.tabletopStone;
        top.color = '#f4efdc';
        top.roughness = tabletopRoughness ?? (item.tabletopStone === 'White Marble' ? .19 : .26);
        delete top.clearcoat;
        delete top.coatRoughness;
        delete top.veneerRoughnessOverride;
      }
      break;
    }
    case 'art': {
      const collection = collectionById.get(item.catalogItemId);
      const silveredDepthMm = item.mirrorConstruction === 'back-silvered' ? d * sz : undefined;
      const mirror = !item.catalogModel?.modelUrl
        ? catalogueMirrorParts(item.catalogItemId, w, h, d, item.tint, silveredDepthMm)
        : [];
      const props = family ? kitchenObjectParts(family,w,h,d,item.tint ?? collection?.color ?? '#aeb4b9',furnitureLampSettings(item),collection?.design,collection?.doorFinish,item.ovenDoorGlazing === 'smoked')
        : mirror.length ? mirror : homePropParts(item.catalogItemId, w, d, h, item.tint, furnitureLampSettings(item), {
          curtainOpeningPercent: item.curtainOpeningPercent,
          blindSlatTiltDeg: item.blindSlatTiltDeg,
          blindDropPercent: item.blindDropPercent,
          blindSlatProfile: item.blindSlatProfile,
          sizeFactors: item.sizeFactors,
          supplierVariant: item.supplierVariant,
          pendantCableExtension: supportsPendantCableExtension(item) ? (item.pendantCableExtensionMm ?? 0) / sy : 0,
        });
      if (!props.length) box(0, item.catalogModel?.modelUrl || studioPropById.has(item.catalogItemId) || item.catalogItemId.endsWith(':art-vanity-mirror') ? h / 2 : 1500, 0, w, h, d, tint);
      for (const p of props) {
        const [x,y,z] = p.center, [pw,ph,pd] = p.size;
        box(x,y,z,pw,ph,pd,p.color,p.roughness,p.shape,p.metalness);
        const placed = parts[parts.length-1]!;
        placed.yaw += p.yaw;
        placed.mesh = p.mesh;
        if (p.planarMirror) placed.planarMirror = true;
        if (p.backSilveredMirror) placed.backSilveredMirror = true;
        placed.profile = p.profile;
        placed.linen = p.linen;
        if ((p.linen === 'quilt' || p.linen === 'throw') && item.beddingDrape) placed.beddingDrape = item.beddingDrape;
        if (p.linen === 'curtain') {
          const dropOffset = item.curtainDropOffsetMm ?? 0;
          const originalHeight = placed.size[1];
          const height = Math.max(Math.min(originalHeight, 20), originalHeight + dropOffset);
          placed.size[1] = height;
          placed.center[1] -= (height - originalHeight) / 2;
          placed.curtainFabric = item.curtainFabric ?? 'linen';
          if (item.curtainFold) placed.curtainFold = item.curtainFold;
          if (placed.curtainFabric !== 'dim-out' && item.curtainYarnWidthPercent !== undefined) {
            placed.curtainYarnWidthPercent = item.curtainYarnWidthPercent;
          }
          placed.curtainPanel = x < 0 ? 'left' : 'right';
          const closedWidth = curtainPanelWidth(w * sx, 0);
          const gather = curtainGatherForWidth(placed.size[0], placed.size[2], closedWidth, placed.curtainPanel, placed.curtainFold);
          if (gather > 1) {
            placed.curtainGather = gather;
            placed.curtainClosedWidth = closedWidth;
          }
        }
        placed.emission = p.emission;
        placed.finish = p.finish ?? placed.finish;
        if (p.highHazeGlobe) placed.highHazeGlobe = true;
        if (p.finish === 'pendant-inner-lamp' && p.emission) {
          placed.emission = p.emission * diffuserAreaM2(p.size) / diffuserAreaM2(placed.size);
        }
        if (p.lightBulb) {
          // Approximate ellipsoid area after resizing. A larger diffuser spreads the same flux.
          if (p.finish !== 'pendant-clear-globe' && p.finish !== 'pendant-etched-globe') {
            const area = p.lightBulb.downwardArea ? placed.size[0] * placed.size[2] / 1e6 : diffuserAreaM2(placed.size);
            placed.emission = p.lightBulb.lumens / (300 * Math.PI * area);
          }
          const aperture = p.lightBulb.recessedAperture;
          // A clear shell transmits light from the capsule. A diffusing shade is itself the extended source.
          const radiusMm = p.finish === 'pendant-clear-globe'
            ? p.lightBulb.radiusMm * Math.min(sx, sy, sz)
            : Math.min(...placed.size.map(mm => mm / 2000)) * 1000;
          placed.lightBulb = { ...p.lightBulb, radiusMm,
            ...(aperture && { recessedAperture: {
              widthMm: aperture.widthMm * sx, depthMm: aperture.depthMm * sz, centerInsetMm: aperture.centerInsetMm * sy,
            } }),
          };
        }
        if (p.cornerRadiusMm) placed.cornerRadiusMm = p.cornerRadiusMm * Math.min(sx,sy,sz);
      }
      break;
    }
    case 'rug': {
      const shape = item.catalogItemId.includes('round') ? 'cylinder' : 'box';
      const base = .56*h, border = Math.min(14, .035 * Math.min(w,d));
      box(0, base/2, 0, w, base, d, tint, .83, shape);
      const binding = parts[parts.length - 1]!;
      binding.finish = 'rug-binding';
      if (shape === 'box') binding.cornerRadiusMm = Math.min(2, base/3) * Math.min(sx, sy, sz);
      box(0, (base+h)/2, 0, w-2*border, h-base, d-2*border, tint, .97, shape);
      const pile = parts[parts.length - 1]!;
      const rugFinishes = {
        uniform: 'rug-pile', heathered: 'rug-heathered-pile', chevron: 'rug-chevron-weave',
        'scanned-wool': 'rug-scanned-wool', 'diamond-wool': 'rug-diamond-wool',
      } as const;
      pile.finish = rugFinishes[item.rugPile ?? 'uniform'];
      const scannedWool = item.rugPile === 'scanned-wool' || item.rugPile === 'diamond-wool';
      pile.sheen = scannedWool ? .3 : .65;
      if ((item.rugPile === 'chevron' || scannedWool) &&
          item.rugTextureScalePercent !== undefined && item.rugTextureScalePercent !== 100) {
        pile.rugTextureScalePercent = item.rugTextureScalePercent;
      }
      if (shape === 'box') pile.cornerRadiusMm = Math.min(4, (h-base)/2) * Math.min(sx, sy, sz);
      const fringe = item.rugFringeMm;
      if (fringe && shape === 'box') {
        const acrossDepth = w * sx > d * sz;
        const width = acrossDepth ? d * sz : w * sx;
        const height = base * sy;
        const extent = fringe + 2;
        const fibers = rugFringeMesh(width, height, fringe);
        for (const side of [-1, 1]) {
          const x = acrossDepth ? side * (w / 2 + (fringe - 2) / (2 * sx)) : 0;
          const z = acrossDepth ? 0 : side * (d / 2 + (fringe - 2) / (2 * sz));
          box(x, base / 2, z, w, base, d, item.rugFringeColor ?? '#dfd2b9', .89);
          Object.assign(parts[parts.length - 1]!, {
            mesh: fibers,
            finish: undefined,
            size: [width, height, extent],
            yaw: yaw + (acrossDepth ? side * Math.PI / 2 : side < 0 ? Math.PI : 0),
          });
        }
      }
      break;
    }
    case 'plant': {
      const pot = item.tint ?? '#946e57';
      box(0, h * .145, 0, w * .62, h * .29, d * .62, pot, .78, 'cylinder');
      box(0, h * .295, 0, w * .66, h * .03, d * .66, pot, .78, 'cylinder');
      box(0, h * .312, 0, w * .59, h * .012, d * .59, '#40352c', .98, 'cylinder');
      const greens = ['#456647', '#627e50', '#3b6142', '#728c55'];
      for (let stem = 0; stem < 6; stem++) {
        const angle = stem * Math.PI * (3 - Math.sqrt(5));
        const x = w * .12 * Math.cos(angle), z = d * .12 * Math.sin(angle);
        const length = h * (.47 + .19 * ((stem * 3) % 5) / 4);
        box(x, h * .305 + length / 2, z, w * .019, length, d * .019, '#586044', .85, 'cylinder');
        for (let leaf = 0; leaf < 6; leaf++) {
          const direction = angle + leaf * 2.4, radius = .16 * (1 - leaf * .075);
          box(x + w * radius * Math.cos(direction), h * .34 + length * (.28 + leaf * .14),
            z + d * radius * Math.sin(direction), w * radius * 2.3, h * .045, d * .115,
            greens[(leaf + stem) % greens.length]!, .8, 'sphere');
          parts[parts.length - 1]!.yaw -= direction;
        }
      }
      break;
    }
    case 'appliance': {
      const id = item.catalogItemId;
      if (id.includes(':bath-')) {
        const ceramic = item.tint ?? '#ecebe5', chrome = '#b3b7b9';
        if (id.endsWith('shower-column')) {
          box(0, h * .68, -d / 2 + 35, 26, h * .62, 26, chrome, .23, 'cylinder', .88);
          box(0, h - 12, -45, 25, 24, d - 155, chrome, .23, 'box', .88);
          box(0, h - 32, d / 2 - w / 2, w, 18, w, chrome, .28, 'cylinder', .80);
          box(0, h * .4, -d / 2 + 45, w, 46, 68, chrome, .25, 'box', .82);
          break;
        }
        const wc = id.endsWith('wc'), rim = wc ? 420 : h - 85;
        const bowlHeight = wc ? 245 : 155;
        const centreZ = wc ? d * .115 : 0;
        box(0, (rim - bowlHeight) / 2, centreZ, w * .44, rim - bowlHeight, d * .43, ceramic, .22, 'cylinder');
        box(0, rim - bowlHeight / 2, centreZ, w, bowlHeight, wc ? d * .77 : d, ceramic, .22, 'cylinder');
        parts[parts.length - 1]!.profile = [[0,-.5],[.27,-.5],[.37,-.31],[.47,.08],[.5,.39],
          [.49,.48],[.46,.5],[.43,.46],[.415,.28],[.32,-.02],[.14,-.28],[0,-.3]];
        if (wc) {
          box(0, rim + 8, centreZ, w * .985, 16, d * .76, ceramic, .29, 'cylinder');
          parts[parts.length - 1]!.profile = [[.4,-.5],[.48,-.5],[.5,-.15],[.49,.36],
            [.47,.5],[.40,.46],[.38,.1],[.4,-.5]];
          box(0, (rim + h) / 2, -d * .36, w * .93, h - rim, d * .28, ceramic, .22);
          parts[parts.length - 1]!.cornerRadiusMm = Math.min(...parts[parts.length - 1]!.size) * .09;
          box(0, h - 9, -d * .36, w * .95, 16, d * .28, ceramic, .21);
          parts[parts.length - 1]!.cornerRadiusMm = 6 * Math.min(sx, sy, sz);
          box(0, h, -d * .36, 44, 2, 36, chrome, .18, 'cylinder', .9);
        } else {
          box(0, rim - bowlHeight * .79 + 1, centreZ, 51, 3, 51, chrome, .19, 'cylinder', .94);
          box(0, rim - bowlHeight * .79 + 3, centreZ, 32, 2, 32, '#48494a', .38, 'cylinder');
          box(0, rim + 40, -d * .39, 28, 80, 28, chrome, .2, 'cylinder', .85);
          box(0, h - 8, -d * .28, 24, 16, d * .25, chrome, .2, 'box', .85);
          box(0, h - 17, -d * .17, 18, 8, 18, chrome, .21, 'cylinder', .85);
        }
        break;
      }
      const steel = item.tint ?? '#cbd5e1', glass = '#10161e';
      const body = (height = h, elevation = 0) => box(0, elevation + height / 2, 0, w, height, d, steel, .35, 'box', .7);
      if (catalog?.category === 'appliance-cooling') {
        const isDouble = id.includes('2d'), sideBySide = id.endsWith('sbs'), french = id.endsWith('french');
        const pressed = isDouble && !furnitureModelUrl(item);
        const coating = hasApplianceFinishOptions(item) ? fridgeFinishes.get(item.supplierVariant ?? '') : undefined;
        const doorColor = pressed ? item.tint ?? coating?.door ?? '#c5c4c1' : steel;
        const pullColor = coating ? '#b8b8b5' : doorColor;
        const plinth = Math.min(58, h * .055), doorDepth = Math.min(43, d * .07);
        const footHeight = pressed ? 14 : 0, hingeHeight = pressed ? 9 : 0;
        const bodyHeight = h-footHeight-hingeHeight;
        box(0, footHeight+bodyHeight/2, -doorDepth / 2, w - 4, bodyHeight, d - doorDepth, pressed ? item.tint ?? coating?.body ?? '#939592' : steel,
          pressed ? .43 : .36, 'box', coating?.enamel ? 0 : pressed ? .28 : .68);
        parts[parts.length - 1]!.cornerRadiusMm = 5 * Math.min(sx, sy, sz);
        if (!pressed) parts[parts.length - 1]!.finish = 'brushed-steel';
        if (coating?.enamel) parts[parts.length - 1]!.finish = 'appliance-enamel';
        if (pressed) {
          for (const side of [-1, 1]) for (const end of [-1, 1])
            box(side*(w/2-52), footHeight/2, end*(d/2-54), 42, footHeight, 42, '#262725', .62, 'cylinder');
          // Set the dark intake behind the grille so its slots have real depth.
          box(0, (plinth+footHeight)/2, d/2-doorDepth-1, w-20, plinth-footHeight, 4, '#242622', .76);
          for (const side of [-1, 1])
            box(side*(w/2-28), (plinth+footHeight)/2, d/2-doorDepth/2-6, 36, plinth-footHeight, doorDepth-12, '#444542', .46);
          for (let i=0; i<4; i++) {
            box(0, footHeight+5+i*(plinth-footHeight-10)/3, d/2-doorDepth/2-6, w-90, 4, doorDepth-12, '#474845', .46);
            parts[parts.length-1]!.cornerRadiusMm = Math.min(sx,sy,sz);
          }
          box(-w/2+45, h-hingeHeight/2, d/2-doorDepth-5, 58, hingeHeight, 63, '#60615d', .42);
          parts[parts.length-1]!.cornerRadiusMm = 3*Math.min(sx,sy,sz);
        } else box(0, plinth/2, d/2 - doorDepth, w - 14, plinth, doorDepth, '#303234', .48);
        const front = (x: number, low: number, high: number, width: number) => {
          const gasket = pressed ? 7 : 0;
          if (gasket) box(x, (low+high)/2, d/2-doorDepth+gasket/2, width-14, high-low-12, gasket, '#383937', .67);
          const sheetDepth = doorDepth-gasket;
          box(x, (low + high)/2, d/2 - sheetDepth/2, width, high - low, sheetDepth, doorColor,
            coating?.enamel ? .26 : .27, 'box', coating?.enamel ? 0 : .82);
          const door = parts[parts.length - 1]!;
          door.finish = coating?.enamel ? 'appliance-enamel' : 'brushed-steel';
          if (pressed) door.mesh = formedDoorMesh(...door.size, 8*Math.min(sx,sy,sz), 12*sz);
          else door.cornerRadiusMm = 7 * Math.min(sx, sy, sz);
        };
        if (sideBySide || french) {
          const low = french ? h * .32 : plinth;
          for (const side of [-1, 1]) front(side * w/4, low + 3, h, w/2 - 3);
          if (french) front(0, plinth, low - 2, w);
        } else if (isDouble) {
          front(0, plinth, h * .65 - 2, w);
          front(0, h * .65 + 2, h-hingeHeight, w);
          box(0, h * .65, d / 2 - doorDepth + 2, w - 8, 4, 4, '#272729', .54);
        } else front(0, plinth, h, w);
        if (id.endsWith('sbs') || id.endsWith('french')) {
          box(0, h / 2, d / 2 + 1, 4, h, 2, glass);
          for (const side of [-1, 1]) box(side * 32, h * .55, d / 2 + 10, 15, h * .28, 20, glass, .4, 'box', .55);
        } else {
          const handle = (height: number, length: number) => {
            // The pull feet must reach the curved skin at their own X position.
            if (pressed) {
              const recess = 12 * .78**2 + 1;
              box(w*.39, height, d/2+(32.5-recess)/2, 15, length, 32.5+recess, pullColor, .21, 'box', .92);
              const pull = parts[parts.length-1]!;
              pull.mesh = appliancePullMesh(...pull.size);
              pull.finish = 'brushed-steel';
              return;
            }
            for (const end of [-1,1]) box(w*.39, height + end*(length/2-8), d/2+12, 14, 16, 24, pullColor, .24, 'box', .86);
            box(w*.39, height, d/2+26, 15, length, 13, pullColor, .24, 'box', .86);
            parts[parts.length - 1]!.cornerRadiusMm = 5 * Math.min(sx, sy, sz);
            parts[parts.length - 1]!.finish = 'brushed-steel';
          };
          handle(h * .48, h * .25);
          if (isDouble) handle(h * .78, h * .17);
        }
      } else if (/app-(hob|induction|cooktop)/.test(id)) {
        const gas = id.includes('hob');
        const deck = Math.min(8, h * .14);
        box(0, deck / 2, 0, w, deck, d, '#14151a', .14);
        parts.at(-1)!.cornerRadiusMm = 1.5 * Math.min(sx, sy, sz);
        const count = Number(id.match(/-(\d+)$/)?.[1] ?? 2);
        const zones: [number, number][] = count === 2 ? [[0, -.23], [0, .23]] :
          count === 3 ? [[-.25, -.23], [-.25, .23], [.25, 0]] : [[-.27, -.23], [-.27, .23], [.27, -.23], [.27, .23]];
        if (count === 5) zones.push([0, 0]);
        const baseDiameter = Math.min(w, d) * .24;
        for (const [index, [x, z]] of zones.entries()) {
          const diameter = baseDiameter * (index === count - 1 ? 1.06 : index % 2 ? .78 : .9);
          const cx = x * w, cz = (z - .026) * d;
          if (!gas) {
            box(cx, deck + .15, cz, diameter, .3, diameter, '#6d7179', .37, 'cylinder');
            parts.at(-1)!.profile = [[.48,-.5],[.5,-.5],[.5,.5],[.48,.5],[.48,-.5]];
            continue;
          }
          box(cx, deck + 2, cz, diameter, 4, diameter, '#96969a', .35, 'cylinder', .5);
          box(cx, deck + 8, cz, diameter * .84, 10, diameter * .84, '#555457', .5, 'cylinder', .45);
          parts.at(-1)!.profile = [[0,-.5],[.48,-.5],[.5,-.28],[.43,.08],[.48,.30],[.44,.46],[0,.46]];
          box(cx, deck + 14, cz, diameter * .73, 5, diameter * .73, '#1c1c1e', .63, 'cylinder');
          parts.at(-1)!.profile = [[0,-.5],[.47,-.5],[.5,-.2],[.48,.25],[.43,.5],[0,.5]];
          for (const side of [-1, 1]) {
            const offset = side * diameter * .52;
            box(cx + offset, deck + 13, cz, 12, 26, 16, '#29282a', .64);
            box(cx, deck + 13, cz + offset, 16, 26, 12, '#29282a', .64);
            box(cx + offset, deck + 24, cz, diameter * .52, 7, 11, '#29282a', .68);
            parts.at(-1)!.cornerRadiusMm = 1.6 * Math.min(sx, sy, sz);
            box(cx, deck + 24, cz + offset, 11, 7, diameter * .52, '#29282a', .68);
            parts.at(-1)!.cornerRadiusMm = 1.6 * Math.min(sx, sy, sz);
          }
        }
        for (let control = 0; control < count; control++) {
          const x = (control - (count - 1) / 2) * Math.min(57, w / (count + 1));
          if (gas) {
            box(x, deck + 7, d * .405, 33, 14, 33, '#2e2c2d', .45, 'cylinder', .15);
            parts.at(-1)!.profile = [[0,-.5],[.5,-.5],[.5,.16],[.41,.48],[0,.5]];
            box(x, deck + 14.2, d * .410, 2, .6, 8, '#c8c8c6', .55);
          } else {
            box(x, deck + .2, d * .405, 15, .4, 1.4, '#96979b', .55);
          }
        }
      } else if (id.includes('hood')) {
        body(h * .4);
        box(0, h * .7, 0, w * .45, h * .6, d * .5, steel, .35, 'box', .7);
      } else if (id.endsWith('app-dw-built') || id.endsWith('app-dw-slim') || id.endsWith('app-dw-counter')) {
        const front = d / 2;
        const plinth = h * (id.endsWith('app-dw-counter') ? .055 : .105);
        const fascia = h * .115;
        box(0, h / 2, -17, w - 7, h, d - 34, '#373839', .58);
        box(0, plinth / 2, front - 25, w - 12, plinth, 14, '#292b2d', .58);
        const slotHeight = fascia * .24, slotWidth = w * .46;
        const slotCenter = h - fascia * .73;
        for (const [low, high] of [[h - fascia + 1, slotCenter - slotHeight / 2],
          [slotCenter + slotHeight / 2, h - 1]]) {
          box(0, (low! + high!) / 2, front - 9, w, high! - low!, 16, '#272a2d', .43);
        }
        for (const side of [-1, 1]) {
          box(side * (w + slotWidth) / 4, slotCenter, front - 9, (w - slotWidth) / 2, slotHeight, 16, '#272a2d', .43);
        }
        const doorHeight = h - plinth - fascia - 3;
        box(0, plinth + doorHeight / 2, front - 11, w - 3, doorHeight, 22, item.tint ?? '#aeb0af', .36, 'box', .66);
        const door = parts.at(-1)!;
        door.finish = 'brushed-steel';
        door.cornerRadiusMm = 3 * Math.min(sx, sy, sz);
        // A recessed grip reads as a dark opening between the two front planes.
        box(0, slotCenter, front - 13, slotWidth, slotHeight, 2, '#151618', .58);
        box(w * .31, h - fascia * .36, front - 1, w * .16, fascia * .26, 2, '#171b1d', .28);
      } else if (catalog?.category === 'appliance-cleaning' || catalog?.category === 'appliance-cooking') {
        body();
        box(0, h * .92, d / 2 + 5, w * .5, 12, 12, glass, .4, 'box', .6);
        box(0, h * .45, d / 2 + 1, w * .7, h * .55, 2, glass, .15, 'box', .3);
      } else if (catalog?.category === 'appliance-elec' && /tv/i.test(catalog.name)) {
        const bezel = 7;
        const screenWidth = Math.min(w - 2 * bezel, (h - 28 - 2 * bezel) * 16 / 9);
        const screenHeight = screenWidth * 9 / 16;
        const panelHeight = screenHeight + 2 * bezel;
        const bottom = h - panelHeight;
        const screenCenter = h - panelHeight / 2;
        const round = Math.min(sx, sy, sz);
        // The neck overlaps the foot and the back of the housing. The foot
        // starts at the saved elevation, including on a media console.
        box(0, 6, 0, w * .32, 12, d, item.tint ?? '#383b3e', .37, 'box', .55);
        parts.at(-1)!.cornerRadiusMm = 3 * round;
        box(0, (bottom + 22) / 2, 0, w * .07, bottom + 2, d * .36, '#242527', .43);
        box(0, screenCenter, -2, w, panelHeight, d - 4, '#202124', .40);
        parts.at(-1)!.cornerRadiusMm = 4 * round;
        // A powered-off flat panel is coated glass over a dark substrate.
        // Keep its reflected light dielectric and separate from the bezel.
        box(0, screenCenter, d / 2 - 2, screenWidth, screenHeight, 4, glass, .19);
        parts.at(-1)!.cornerRadiusMm = round;
      } else {
        body(h, catalog?.category === 'appliance-comfort' && /split|cassette/i.test(catalog.name) ? 2200 - h / 2 : 0);
      }
      break;
    }
  }
  // The stock bare brushed finish uses only the metal lobe. Saved tints and
  // named appliance finishes keep their selected material response.
  if (!item.tint && !item.supplierVariant && !item.catalogModel?.modelUrl) {
    for (const part of parts) {
      if (part.finish === 'brushed-steel') part.metalness = 1;
    }
  }
  return parts;
}
