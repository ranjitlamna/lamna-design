import { expect, it } from 'vitest';
import { DecorInstanceSchema, type Space } from '@lamna/types';
import { DECOR_SEED } from './decorCatalog.js';
import { placeCatalogDecor } from './decorPlacement.js';
import { catalogFurnitureOutline, furnitureModelFit, furnitureModelUrl, isTurnedDuvetModel, supplierThrowUpholstery, supportsAsymmetricThrow, supportsBedFrameFinish, supportsDuvetStyle, supportsDuvetTopFold, supportsFloorDrapeThrow } from './furniture.js';
import { pointInPolygon } from './placementWarnings.js';
import { residentialCollections, roundedSofaAssetSlug } from './residentialFurniture.js';
import { residentialSupportHeight } from './residentialSupport.js';

const room = { walls: [], modules: [], decor: [] } as unknown as Space;
const point = { x: 1800, y: 2100 };
const model = (slug: string) => DECOR_SEED.find(m => m.id === 'built-in:decor:'+slug)!;

it('fits accessories to the saved channel bed duvet without changing the catalog footprint', () => {
  const neat = placeCatalogDecor(model('studio-bed-channel'), room, point, 'bed');
  const relaxed = DecorInstanceSchema.parse({ ...neat, duvetStyle: 'relaxed' });
  expect(supportsDuvetStyle(neat)).toBe(true);
  expect(supportsBedFrameFinish(neat)).toBe(false);
  expect(furnitureModelUrl(neat)).toBe('/furniture/studio-bed-channel.glb');
  expect(furnitureModelUrl(relaxed)).toBe('/furniture/studio-bed-channel-relaxed.glb');
  expect(furnitureModelFit(relaxed)).toEqual(furnitureModelFit(neat));
  const heights = [0, 200, 400, 600].map(offset => [
    residentialSupportHeight(neat, point.x, point.y + offset, true),
    residentialSupportHeight(relaxed, point.x, point.y + offset, true),
  ]);
  expect(heights.flat().every(height => height !== undefined)).toBe(true);
  expect(heights.some(([before, after]) => Math.abs(after! - before!) > 20)).toBe(true);
});

it('loads the saved long drape and uses its sampled bedding support at the catalog dimensions', () => {
  const neat = placeCatalogDecor(model('studio-bed-channel'), room, point, 'bed');
  const drape = DecorInstanceSchema.parse({ ...neat, duvetStyle: 'long-drape' });
  expect(furnitureModelUrl(drape)).toBe('/furniture/studio-bed-channel-long-drape.glb');
  expect(furnitureModelFit(drape)).toEqual(furnitureModelFit(neat));
  const height = residentialSupportHeight(drape, point.x, point.y);
  expect(height).toBeGreaterThan(450);
  expect(height).toBeLessThan(650);
  expect(height).toBe(residentialSupportHeight(drape, point.x, point.y, true));
});

it('fits the saved accent throw and keeps the plain long drape independently selectable', () => {
  const bed = placeCatalogDecor(model('studio-bed-channel'), room, point, 'bed');
  const dressed = DecorInstanceSchema.parse({ ...bed, duvetStyle: 'long-drape-throw', duvetThrowColor: '#787566' });
  const plain = DecorInstanceSchema.parse({ ...dressed, duvetStyle: 'long-drape' });
  expect(furnitureModelUrl(dressed)).toBe('/furniture/studio-bed-channel-long-drape-throw.glb');
  expect(furnitureModelUrl(plain)).toBe('/furniture/studio-bed-channel-long-drape.glb');
  expect(furnitureModelFit(dressed)).toEqual(furnitureModelFit(bed));
  expect(supplierThrowUpholstery(dressed)).toMatchObject({ color: '#787566', keepBaseColorTexture: true });
  expect(supplierThrowUpholstery(plain)).toBeUndefined();
  expect(residentialSupportHeight(dressed, point.x, point.y + 400)).toBeGreaterThan(450);
});

it('adds a saved and tintable throw to the floor-length duvet at the original bed footprint', () => {
  const plain = placeCatalogDecor(model('studio-bed-channel-floor-length'), room, point, 'bed');
  const layered = DecorInstanceSchema.parse({ ...plain, duvetStyle: 'long-drape-throw', duvetThrowColor: '#777367' });
  expect(supportsDuvetStyle(plain)).toBe(true);
  expect(furnitureModelUrl(plain)).toBe('/furniture/studio-bed-channel-floor-length.glb');
  expect(furnitureModelUrl(layered)).toBe('/furniture/studio-bed-channel-floor-length-long-drape-throw.glb');
  expect(furnitureModelFit(layered)).toEqual(furnitureModelFit(plain));
  expect(supplierThrowUpholstery(layered)).toMatchObject({ color: '#777367', keepBaseColorTexture: true });
  const heights = [200, 350, 500, 650, 800, 950].map(offset => [
    residentialSupportHeight(plain, point.x, point.y + offset, true),
    residentialSupportHeight(layered, point.x, point.y + offset, true),
  ]);
  expect(heights.flat().every(height => height !== undefined)).toBe(true);
  expect(heights.some(([before, after]) => after! > before! + 5)).toBe(true);
});

it('stores the throw weave size independently of its stock texture, tint and geometry', () => {
  const bed = placeCatalogDecor(model('studio-bed-channel-floor-length'), room, point, 'bed');
  const baseline = DecorInstanceSchema.parse({ ...bed, duvetStyle: 'folded-with-floor-throw', duvetThrowColor: '#676676' });
  const larger = DecorInstanceSchema.parse({ ...baseline, duvetThrowWeavePercent: 160 });
  expect(supplierThrowUpholstery(larger)).toEqual({
    ...supplierThrowUpholstery(baseline),
    textureRepeatScale: .625,
  });
  expect(furnitureModelUrl(larger)).toBe(furnitureModelUrl(baseline));
  expect(furnitureModelFit(larger)).toEqual(furnitureModelFit(baseline));
  expect(supplierThrowUpholstery({ ...larger, duvetStyle: 'folded' })).toBeUndefined();
});

it('fits the folded duvet and provides sampled support without changing the bed envelope', () => {
  const bed = placeCatalogDecor(model('studio-bed-channel-floor-length'), room, point, 'bed');
  const folded = DecorInstanceSchema.parse({ ...bed, duvetStyle: 'folded' });
  expect(furnitureModelUrl(folded)).toBe('/furniture/studio-bed-channel-floor-length-folded.glb');
  expect(furnitureModelFit(folded)).toEqual(furnitureModelFit(bed));
  expect(residentialSupportHeight(folded, point.x, point.y)).toBeGreaterThan(450);
  expect(residentialSupportHeight(folded, point.x, point.y)).toBeLessThan(700);
});

it.each(['folded-with-throw', 'folded-with-floor-throw', 'gathered-with-floor-throw', 'gathered-with-fuller-pillows', 'long-drape-with-fuller-pillows', 'long-drape-wide-throw'] as const)(
  'preserves the bed footprint and tints the woven throw in %s', duvetStyle => {
    const bed = placeCatalogDecor(model('studio-bed-channel-floor-length'), room, point, 'bed');
    const folded = DecorInstanceSchema.parse({ ...bed, duvetStyle: 'folded' });
    const draped = DecorInstanceSchema.parse({ ...folded, duvetStyle, duvetThrowColor: '#5b554b' });
    expect(furnitureModelUrl(draped)).toBe(`/furniture/studio-bed-channel-floor-length-${duvetStyle}.glb`);
    expect(furnitureModelFit(draped)).toEqual(furnitureModelFit(folded));
    expect(supplierThrowUpholstery(draped)).toMatchObject({ color: '#5b554b', materialPrefix: 'Woven accent throw' });
    expect(supplierThrowUpholstery(folded)).toBeUndefined();
    expect(residentialSupportHeight(draped, point.x, point.y)).toBeGreaterThan(450);
  });

it.each(['long-drape-wide-throw', 'gathered-with-floor-throw'] as const)(
  'keeps the %s fit, tint and weave scale for its wool bouclé finish', (duvetStyle) => {
  const bed = placeCatalogDecor(model('studio-bed-channel-floor-length'), room, point, 'bed');
  const woven = DecorInstanceSchema.parse({ ...bed, duvetStyle,
    duvetThrowColor: '#5b554b', duvetThrowWeavePercent: 120 });
  const boucle = DecorInstanceSchema.parse({ ...woven, duvetThrowFinish: 'wool-boucle' });
  expect(furnitureModelUrl(boucle)).toBe(`/furniture/studio-bed-channel-floor-length-${duvetStyle}-boucle.glb`);
  expect(furnitureModelFit(boucle)).toEqual(furnitureModelFit(woven));
  expect(supplierThrowUpholstery(boucle)).toEqual(supplierThrowUpholstery(woven));
  expect(residentialSupportHeight(boucle, point.x, point.y)).toBe(residentialSupportHeight(woven, point.x, point.y));
  expect(furnitureModelUrl({ ...boucle, duvetStyle: 'folded-with-throw' }))
    .toBe('/furniture/studio-bed-channel-floor-length-folded-with-throw.glb');
});

it('places every residential style on the floor at its advertised dimensions, with a usable seat or mattress', () => {
  for (const collection of residentialCollections) for (const [slug,,width,depth,height] of collection.models) {
    const instance = placeCatalogDecor(model(slug),room,point,slug);
    expect(furnitureModelUrl(instance)).toBe('/furniture/'+(roundedSofaAssetSlug(slug) ?? slug)+'.glb');
    expect(furnitureModelFit(instance)).toMatchObject({width,depth,height,bottom:0});
    const support = residentialSupportHeight(instance,point.x,point.y);
    expect(support,slug).toBeGreaterThan(200);
    expect(support,slug).toBeLessThan(height);
  }
});

it.each(['studio-sofa-chester', 'studio-sofa-camel'])('keeps saved flat arms and defaults new %s placements to rounded arms', (slug) => {
  const added = placeCatalogDecor(model(slug),room,point,'sofa');
  const rounded = DecorInstanceSchema.parse(added);
  const flat = DecorInstanceSchema.parse({ ...added, sofaArmShape: undefined });
  expect(rounded.sofaArmShape).toBe('rounded');
  expect(furnitureModelUrl(rounded)).toBe(`/furniture/${slug}-rounded.glb`);
  expect(furnitureModelUrl(flat)).toBe(`/furniture/${slug}.glb`);
  expect(furnitureModelFit(rounded)).toEqual(furnitureModelFit(flat));
  expect(catalogFurnitureOutline(rounded)).toEqual(catalogFurnitureOutline(flat));
});

it('preserves the free floor area between sectional returns in the editor plan', () => {
  for (const style of ['chaise', 'corner', 'pit']) {
    const instance = placeCatalogDecor(model('studio-sofa-'+style),room,point,style);
    const plan = catalogFurnitureOutline(instance);
    const atFrontCentre = {x: point.x, y: point.y + 575};
    expect(pointInPolygon(atFrontCentre,plan)).toBe(false);
    expect(pointInPolygon({x:point.x-990,y:atFrontCentre.y},plan)).toBe(true);
  }
});

it('uses the actual fitted mattress and sofa surfaces when placing accessories on rotated, resized models', () => {
  for(const slug of ['studio-bed-tatami','studio-sofa-crescent']) {
    const item=placeCatalogDecor(model(slug),room,point,'base');
    const adjusted={...item,orientation:90,z:115,sizeFactors:{width:1.2,depth:.8,height:1.3}};
    const at={x:point.x+160,y:point.y};
    const before=residentialSupportHeight(item,point.x,point.y+200)!;
    const placed=placeCatalogDecor(model('acc-cushion'),{...room,decor:[adjusted]},at,'cushion');
    expect(placed.z).toBeCloseTo(115+1.3*before);
    const outside=placeCatalogDecor(model('acc-cushion'),{...room,decor:[adjusted]},{x:9000,y:9000},'loose');
    expect(outside.z).toBe(0);
  }
});

it.each([
  { duvetStyle: 'gathered-with-floor-throw', duvetThrowFinish: 'wool-boucle' },
  { duvetStyle: 'long-drape-with-fuller-pillows' },
] as const)('loads the deeper throw for $duvetStyle and samples its support', dressing => {
  const bed = DecorInstanceSchema.parse({
    ...placeCatalogDecor(model('studio-bed-channel-floor-length'), room, point, 'bed'),
    ...dressing,
  });
  const deeper = DecorInstanceSchema.parse({ ...bed, duvetThrowDeepFolds: true });
  expect(furnitureModelUrl(deeper)).toBe(furnitureModelUrl(bed)!.replace('.glb', '-sewn-folds.glb'));
  expect(supplierThrowUpholstery(deeper)).toEqual(supplierThrowUpholstery(bed));
  expect(furnitureModelFit(deeper)).toEqual(furnitureModelFit(bed));
  const probes = Array.from({ length: 19 * 19 }, (_, i) => [
    point.x + 100 * (i % 19 - 9), point.y + 100 * (Math.floor(i / 19) - 9),
  ] as const);
  expect(probes.some(([x, y]) => {
    const before = residentialSupportHeight(bed, x, y, true);
    const after = residentialSupportHeight(deeper, x, y, true);
    return before !== undefined && after !== undefined && after - before > 5;
  })).toBe(true);
  const unsupported = DecorInstanceSchema.parse({ ...deeper, duvetStyle: 'folded-with-throw' });
  expect(furnitureModelUrl(unsupported)).toBe('/furniture/studio-bed-channel-floor-length-folded-with-throw.glb');
});

it.each([
  { duvetStyle: 'gathered-with-floor-throw', duvetThrowFinish: 'wool-boucle' },
  { duvetStyle: 'folded-with-floor-throw' },
] as const)('preserves bed fit and throw finish with the saved floor drape for $duvetStyle', dressing => {
  const bed = { ...placeCatalogDecor(model('studio-bed-channel-floor-length'), room, point, 'bed'), ...dressing };
  const draped = DecorInstanceSchema.parse({ ...bed, duvetThrowFloorDrape: true });
  expect(supportsFloorDrapeThrow(bed)).toBe(true);
  expect(furnitureModelUrl(draped)).toBe(furnitureModelUrl(bed)!.replace('.glb', '-draped.glb'));
  expect(furnitureModelFit(draped)).toEqual(furnitureModelFit(bed));
  expect(supplierThrowUpholstery(draped)).toEqual(supplierThrowUpholstery(bed));
  expect(residentialSupportHeight(draped, point.x, point.y, true)).toBeGreaterThan(0);
  const narrow = DecorInstanceSchema.parse({ ...draped, duvetThrowDrapeWidth: 'narrow' });
  expect(furnitureModelUrl(narrow)).toBe(furnitureModelUrl(draped)!.replace('-draped.glb', '-narrow-draped.glb'));
  expect(furnitureModelFit(narrow)).toEqual(furnitureModelFit(draped));
  expect(supplierThrowUpholstery(narrow)).toEqual(supplierThrowUpholstery(draped));
  expect(residentialSupportHeight(narrow, point.x, point.y, true)).toBeGreaterThan(0);
  expect(furnitureModelUrl({ ...narrow, duvetThrowFloorDrape: undefined })).toBe(furnitureModelUrl(bed));
  expect(furnitureModelUrl({ ...narrow, duvetStyle: 'folded-with-throw' }))
    .toBe('/furniture/studio-bed-channel-floor-length-folded-with-throw.glb');
  const unsupported = DecorInstanceSchema.parse({ ...draped, duvetStyle: 'folded-with-throw' });
  expect(supportsFloorDrapeThrow(unsupported)).toBe(false);
  expect(furnitureModelUrl(unsupported)).toBe('/furniture/studio-bed-channel-floor-length-folded-with-throw.glb');
});

it.each([
  { duvetStyle: 'long-drape-throw' },
  { duvetStyle: 'long-drape-wide-throw' },
  { duvetStyle: 'long-drape-wide-throw', duvetThrowFinish: 'wool-boucle' },
  { duvetStyle: 'long-drape-with-fuller-pillows' },
  { duvetStyle: 'long-drape-with-fuller-pillows', duvetThrowDeepFolds: true },
] as const)('saves the turned-down layer and uses its accessory support for $duvetStyle', dressing => {
  const bed = DecorInstanceSchema.parse({
    ...placeCatalogDecor(model('studio-bed-channel-floor-length'), room, point, 'bed'),
    ...dressing,
  });
  const turned = DecorInstanceSchema.parse({ ...bed, duvetTopFold: true });
  expect(supportsDuvetTopFold(bed)).toBe(true);
  const url = furnitureModelUrl(turned)!;
  expect(url).toBe(furnitureModelUrl(bed)!.replace('.glb', '-turned-down.glb'));
  expect(isTurnedDuvetModel(bed.catalogItemId, url)).toBe(true);
  expect(isTurnedDuvetModel(bed.catalogItemId, url.replace('-turned-down', '-custom'))).toBe(false);
  expect(furnitureModelFit(turned)).toEqual(furnitureModelFit(bed));
  expect(supplierThrowUpholstery(turned)).toEqual(supplierThrowUpholstery(bed));
  const probes = [-240, -160, -80, 0, 80, 160, 240];
  const lifts = probes.map(offset => {
    const base = residentialSupportHeight(bed, point.x, point.y + offset, true);
    const raised = residentialSupportHeight(turned, point.x, point.y + offset, true);
    return base !== undefined && raised !== undefined ? raised - base : 0;
  });
  expect(Math.max(...lifts)).toBeGreaterThan(30);
  const plain = DecorInstanceSchema.parse({ ...turned, duvetStyle: 'relaxed' });
  expect(supportsDuvetTopFold(plain)).toBe(false);
  expect(furnitureModelUrl(plain)).toBe(furnitureModelUrl({ ...plain, duvetTopFold: undefined }));
});

it.each([
  { duvetStyle: 'long-drape-throw' },
  { duvetStyle: 'long-drape-wide-throw', duvetThrowFinish: 'wool-boucle' },
] as const)('resolves the saved asymmetric throw for $duvetStyle', dressing => {
  const bed = DecorInstanceSchema.parse({
    ...placeCatalogDecor(model('studio-bed-channel-floor-length'), room, point, 'bed'),
    ...dressing, duvetTopFold: true,
  });
  const asymmetric = DecorInstanceSchema.parse({ ...bed, duvetThrowAsymmetric: true });
  const original = furnitureModelUrl(bed)!;
  const candidate = furnitureModelUrl(asymmetric)!;
  expect(supportsAsymmetricThrow(asymmetric)).toBe(true);
  expect(candidate).toBe(original.replace('.glb', '-asymmetric.glb'));
  expect(isTurnedDuvetModel(asymmetric.catalogItemId, candidate)).toBe(true);
  expect(isTurnedDuvetModel(asymmetric.catalogItemId, candidate.replace('-asymmetric', '-unlisted'))).toBe(false);
  expect(furnitureModelFit(asymmetric)).toEqual(furnitureModelFit(bed));
  expect(supplierThrowUpholstery(asymmetric)).toEqual(supplierThrowUpholstery(bed));
  const footElevations = [-680, -480, -280].flatMap(dz => [-300, 0, 300].map(dx =>
    residentialSupportHeight(asymmetric, point.x + dx, point.y + dz, true)));
  expect(footElevations.some(height => height !== undefined)).toBe(true);
  const withoutFold = { ...asymmetric, duvetTopFold: undefined };
  expect(supportsAsymmetricThrow(withoutFold)).toBe(false);
  expect(furnitureModelUrl(withoutFold)).toBe(furnitureModelUrl({ ...withoutFold, duvetThrowAsymmetric: undefined }));
  const gathered = DecorInstanceSchema.parse({ ...bed, duvetThrowGathered: true });
  const gatheredUrl = furnitureModelUrl(gathered)!;
  expect(gatheredUrl).toBe(original.replace('.glb', '-gathered.glb'));
  expect(isTurnedDuvetModel(gathered.catalogItemId, gatheredUrl)).toBe(true);
  expect(furnitureModelFit(gathered)).toEqual(furnitureModelFit(bed));
  const lowerFolds = DecorInstanceSchema.parse({ ...gathered, duvetLowerFolds: true });
  const lowerFoldUrl = furnitureModelUrl(lowerFolds)!;
  expect(lowerFoldUrl).toBe(gatheredUrl.replace('.glb', '-lower-folds.glb'));
  expect(isTurnedDuvetModel(lowerFolds.catalogItemId, lowerFoldUrl)).toBe(true);
  expect(furnitureModelFit(lowerFolds)).toEqual(furnitureModelFit(gathered));
  expect(supplierThrowUpholstery(lowerFolds)).toEqual(supplierThrowUpholstery(gathered));
  expect(residentialSupportHeight(lowerFolds, point.x, point.y, true)).toBe(
    residentialSupportHeight(gathered, point.x, point.y, true),
  );
  const withoutGathered = { ...lowerFolds, duvetThrowGathered: undefined };
  expect(furnitureModelUrl(withoutGathered)).toBe(original);

  const gatheredWithoutFold = { ...gathered, duvetTopFold: undefined };
  expect(furnitureModelUrl(gatheredWithoutFold)).toBe(furnitureModelUrl(withoutFold));
});
