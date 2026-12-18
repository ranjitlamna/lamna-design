import { readFileSync } from 'node:fs';
import { expect, it } from 'vitest';
import { builtInFurnitureModelUrl, catalogFurnitureOutline, catalogFurnitureParts, defaultFabricSheenPercent, furnitureLampSettings, furnitureModelFit, furnitureModelUrl, furnitureFinishVariants, furnitureSubject, hasEditableUpholstery, supplierLampOptics, supplierUpholstery, supportsSupplierFabricColor, supportsPorcelainBody } from './furniture.js';
import { pointInPolygon } from './placementWarnings.js';
import { DECOR_SEED } from './decorCatalog.js';
import { canRestOnBedding } from './drapedLinen.js';

it('offers a layered quilt stack with its own bedding contact samples', () => {
  const stack = { id: 'stack', catalogItemId: 'built-in:decor:studio-quilt-stack',
    position: { x: 1300, y: 1200 }, z: 545, orientation: 35, scale: .52 };
  const layered = { ...stack, supplierVariant: 'Layered folds' };
  const neutral = { ...stack, supplierVariant: 'Neutral layered folds' };
  expect(furnitureFinishVariants(stack)).toEqual([layered.supplierVariant, neutral.supplierVariant]);
  expect(furnitureModelUrl(stack)).toBe('/furniture/studio-quilt-stack.glb');
  expect(furnitureModelUrl(layered)).toBe('/furniture/studio-quilt-stack-layered.glb');
  expect(furnitureModelFit(layered)).toEqual(furnitureModelFit(stack));
  expect(furnitureModelUrl(neutral)).toBe(furnitureModelUrl(layered));
  expect(furnitureModelFit(neutral)).toEqual(furnitureModelFit(layered));
  expect(canRestOnBedding(stack)).toBe(true);
  expect(canRestOnBedding(layered)).toBe(true);
  expect(canRestOnBedding(neutral)).toBe(true);
});

it.each(['rug-150x210', 'rug-round-150'])('scales the mapped pile on %s without scaling the rug', slug => {
  const item = { id: 'rug', catalogItemId: 'built-in:decor:' + slug,
    position: { x: 1500, y: 1200 }, z: 0, orientation: 90, scale: 1.1, rugPile: 'scanned-wool' as const };
  const original = catalogFurnitureParts(item);
  const adjusted = catalogFurnitureParts({ ...item, rugTextureScalePercent: 160 });
  expect(original.some(part => part.finish === 'rug-scanned-wool')).toBe(true);
  expect(adjusted).toEqual(original.map(part => part.finish === 'rug-scanned-wool'
    ? { ...part, rugTextureScalePercent: 160 } : part));
  expect(catalogFurnitureParts({ ...item, rugTextureScalePercent: 100 })).toEqual(original);
  const uniform = { ...item, rugPile: 'uniform' as const };
  expect(catalogFurnitureParts({ ...uniform, rugTextureScalePercent: 160 })).toEqual(catalogFurnitureParts(uniform));
});

it('keeps tabletop geometry and maps across its three stock finishes', () => {
  const table = { id: 'table', catalogItemId: 'built-in:decor:studio-ivory-oak-dining-table',
    position: { x: 1600, y: 1200 }, z: 0, orientation: 90, scale: 1.2 };
  const oiled = 'Oiled oak tabletop';
  const varnished = 'Varnished oak tabletop';
  const smoked = 'Smoked oak tabletop';
  expect(furnitureFinishVariants(table)).toEqual([oiled, varnished, smoked]);
  expect(furnitureModelFit({ ...table, supplierVariant: smoked })).toEqual(furnitureModelFit(table));
  expect(furnitureModelFit({ ...table, supplierVariant: varnished })).toEqual(furnitureModelFit(table));
  const glb = readFileSync(new URL('../../../web/public/furniture/studio-ivory-oak-dining-table.glb', import.meta.url));
  const asset = JSON.parse(glb.toString('utf8', 20, 20 + glb.readUInt32LE(12)));
  const variants = 'KHR_materials_variants';
  const coating = 'KHR_materials_clearcoat';
  expect(asset.extensions[variants].variants).toEqual([{ name: oiled }, { name: varnished }, { name: smoked }]);
  const [top, frame] = asset.meshes[0].primitives;
  const [{ material: base }, { material: sealed }, { material: stained }] = top.extensions[variants].mappings;
  expect(top.extensions[variants].mappings).toEqual([
    { material: base, variants: [0] }, { material: sealed, variants: [1] }, { material: stained, variants: [2] },
  ]);
  expect(frame.extensions?.[variants]).toBeUndefined();
  expect(asset.materials[base].extensions[coating]).toEqual({ clearcoatFactor: .25, clearcoatRoughnessFactor: .23 });
  expect(asset.materials[sealed]).toEqual({ ...asset.materials[base], name: varnished,
    extensions: { ...asset.materials[base].extensions, [coating]: { clearcoatFactor: .9, clearcoatRoughnessFactor: .23 } } });
  const varnishedMap = asset.materials[sealed].pbrMetallicRoughness;
  expect(asset.materials[stained]).toEqual({ ...asset.materials[sealed], name: smoked,
    pbrMetallicRoughness: { ...varnishedMap, baseColorFactor: [.3864, .4332, .84 * .59, 1] } });
});

it.each([
  'studio-channel-lumbar', 'studio-quilted-euro', 'studio-linen-bolster',
  'studio-round-tufted-cushion', 'studio-layered-bed-pillows', 'studio-hanging-linen-shirt',
  'studio-hanging-cardigan',
])('targets one fabric material when dyeing %s', slug => {
  const item = { id: 'prop', catalogItemId: 'built-in:decor:' + slug,
    position: { x: 1500, y: 1200 }, z: 0, orientation: 0, scale: 1 };
  expect(supportsSupplierFabricColor(item)).toBe(true);
  expect(supplierUpholstery(item)).toBeUndefined();
  const upholstery = supplierUpholstery({ ...item, tint: '#baaa94' })!;
  expect(upholstery).toMatchObject({ color: '#baaa94', keepBaseColorTexture: true });
  const glb = readFileSync(new URL('../../../web/public/furniture/' + slug + '.glb', import.meta.url));
  const asset = JSON.parse(glb.toString('utf8', 20, 20 + glb.readUInt32LE(12)));
  expect(asset.materials.filter((material: { name: string }) => material.name.startsWith(upholstery.materialPrefix)))
    .toHaveLength(1);
});

it('binds the optional saddle linen to the seat and retains the original stool dimensions', () => {
  const item = { id: 'stool', catalogItemId: 'built-in:decor:studio-saddle-counter-stool',
    position: { x: 1500, y: 1200 }, z: 0, orientation: 0, scale: 1 };
  const linen = { ...item, supplierVariant: 'Woven oatmeal linen', tint: '#c6b493' };
  expect(furnitureFinishVariants(item)).toContain(linen.supplierVariant);
  expect(furnitureModelUrl(item)).toBe('/furniture/studio-saddle-counter-stool.glb');
  expect(furnitureModelUrl(linen)).toBe('/furniture/studio-saddle-counter-stool-linen.glb');
  expect(furnitureModelFit(linen)).toEqual(furnitureModelFit(item));
  expect(supplierUpholstery(linen)).toMatchObject({ materialPrefix: 'Oatmeal saddle linen', keepBaseColorTexture: true });
  const ebonized = { ...linen, supplierVariant: 'Ebonized oak and linen' };
  expect(furnitureFinishVariants(item)).toContain(ebonized.supplierVariant);
  expect(furnitureModelUrl(ebonized)).toBe('/furniture/studio-saddle-counter-stool-ebonized.glb');
  expect(furnitureModelFit(ebonized)).toEqual(furnitureModelFit(item));
  expect(supplierUpholstery(ebonized)).toEqual(supplierUpholstery(linen));
});

it('offers porcelain scattering only for the audited closed stock ceramic vessels', () => {
  const vase = { id: 'vase', catalogItemId: 'built-in:decor:studio-ceramic-vase-02',
    position: { x: 1250, y: 480 }, z: 900, orientation: 0, scale: 1 };
  expect(supportsPorcelainBody(vase)).toBe(true);
  expect(supportsPorcelainBody({ ...vase, catalogItemId: 'built-in:decor:studio-ceramic-vase-03' })).toBe(true);
  expect(supportsPorcelainBody({ ...vase, catalogItemId: 'built-in:decor:studio-ceramic-vase-04' })).toBe(true);
  expect(supportsPorcelainBody({ ...vase, catalogModel: {
    name: 'Imported vase', defaultWidth: 200, defaultHeight: 300, defaultDepth: 200,
    decorKind: 'art', modelUrl: '/uploads/other.glb',
  } })).toBe(false);
});

it('applies the circular brush only to the conducting stainless basin bowl', () => {
  const basin = { id: 'sink', catalogItemId: 'built-in:decor:acc-inset-sink',
    position: { x: 1250, y: 480 }, z: 900, orientation: 35, scale: 1 };
  const finish = 'Circular brushed stainless steel';
  expect(furnitureFinishVariants(basin)).toEqual([finish]);
  const [bowl, ...hardware] = catalogFurnitureParts(basin);
  expect(bowl).toMatchObject({ metalness: 1, roughness: .22 });
  expect(bowl?.profile).toBeDefined();
  expect(catalogFurnitureParts({ ...basin, supplierVariant: finish })).toEqual([
    { ...bowl, finish: 'circular-brushed-stainless' },
    ...hardware,
  ]);
});

it('keeps the mixer seal and geometry when selecting a metal finish', () => {
  const mixer = { id: 'tap', catalogItemId: 'built-in:decor:studio-arched-mixer',
    position: { x: 1000, y: 700 }, z: 900, orientation: 0, scale: 1 };
  const variants = furnitureFinishVariants(mixer);
  expect(variants).toEqual(['Polished chrome', 'Satin brass']);
  const assetPath = furnitureModelUrl(mixer);
  const bytes = readFileSync(new URL('../../../web/public' + assetPath, import.meta.url));
  const asset = JSON.parse(bytes.toString('utf8', 20, 20 + bytes.readUInt32LE(12)));
  const extension = 'KHR_materials_variants';
  expect(asset.extensions[extension].variants).toEqual(variants.map(name => ({ name })));
  const [seal, metal] = asset.meshes[0].primitives;
  expect(asset.materials[seal.material].name).toBe('Graphite seal');
  expect(seal.extensions?.[extension]).toBeUndefined();
  expect(asset.materials[metal.material].name).toBe('Satin chrome');
  expect(metal.extensions[extension].mappings.map(({ material }: { material: number }) =>
    asset.materials[material].name)).toEqual(variants);
  for (const supplierVariant of variants) {
    expect(furnitureModelUrl({ ...mixer, supplierVariant })).toBe(assetPath);
    expect(furnitureModelFit({ ...mixer, supplierVariant })).toEqual(furnitureModelFit(mixer));
  }
});

it.each([
  ['studio-potted-plant-02', 'Graphite planter', ['potted_plant_02_pot']],
  ['studio-potted-olive-tree', 'Terracotta planter', ['Plain ceramic planter', 'Planter foot']],
] as const)('maps the planter finish for %s without recoloring the soil or foliage', (slug, finish, nodes) => {
  const item = { id: 'plant', catalogItemId: 'built-in:decor:' + slug,
    position: { x: 1500, y: 1200 }, z: 0, orientation: 0, scale: 1 };
  const [supplierVariant] = furnitureFinishVariants(item);
  const edited = { ...item, supplierVariant };
  expect(supplierVariant).toBe(finish);
  expect(furnitureModelFit(edited)).toEqual(furnitureModelFit(item));
  const glb = readFileSync(new URL('../../../web/public' + furnitureModelUrl(edited), import.meta.url));
  const asset = JSON.parse(glb.toString('utf8', 20, 20 + glb.readUInt32LE(12)));
  const extension = 'KHR_materials_variants';
  expect(asset.extensions[extension].variants).toEqual([{ name: supplierVariant }]);

  const mappedNodes = asset.nodes.flatMap((node: { name: string; mesh?: number }) => {
    if (node.mesh === undefined) return [];
    return asset.meshes[node.mesh].primitives.flatMap(
      (primitive: { extensions?: Record<string, { mappings: { material: number; variants: number[] }[] }> }) =>
        (primitive.extensions?.[extension]?.mappings ?? []).map(mapping => ({
          node: node.name, material: asset.materials[mapping.material].name, variants: mapping.variants,
        })),
    );
  });
  expect(mappedNodes).toEqual(nodes.map(node => ({ node, material: supplierVariant, variants: [0] })));
});

it('keeps olive foliage, soil, and the original planter options when weathering the bark', () => {
  const tree = { id: 'olive', catalogItemId: 'built-in:decor:studio-potted-olive-tree',
    position: { x: 0, y: 0 }, z: 0, orientation: 0, scale: 1 };
  const bytes = readFileSync(new URL('../../../web/public'
    + furnitureModelUrl({ ...tree, supplierVariant: 'Weathered bark' }), import.meta.url));
  const asset = JSON.parse(bytes.toString('utf8', 20, 20 + bytes.readUInt32LE(12)));
  const extension = 'KHR_materials_variants';
  const variants = furnitureFinishVariants(tree);
  expect(variants).toEqual(['Terracotta planter', 'Weathered bark', 'Weathered bark and terracotta']);
  expect(asset.extensions[extension].variants).toEqual(variants.map(name => ({ name })));
  const original = asset.materials.find((material: { name: string }) => material.name === 'bark');
  const weathered = asset.materials.find((material: { name: string }) => material.name === 'Weathered olive bark');
  expect(weathered.pbrMetallicRoughness.baseColorTexture).toEqual(original.pbrMetallicRoughness.baseColorTexture);
  for (const [index, supplierVariant] of variants.entries()) {
    expect(furnitureModelFit({ ...tree, supplierVariant })).toEqual(furnitureModelFit(tree));
    for (const mesh of asset.meshes) for (const primitive of mesh.primitives) {
      const mapped = primitive.extensions?.[extension]?.mappings.find(
        (entry: { variants: number[] }) => entry.variants.includes(index));
      const existing = asset.materials[primitive.material].name;
      const expected = existing === 'bark' && index > 0 ? 'Weathered olive bark'
        : existing === 'Matte ivory plant pot' && index !== 1 ? 'Terracotta planter' : existing;
      expect(asset.materials[mapped?.material ?? primitive.material].name).toBe(expected);
    }
  }
});

it('limits the polished coffee table finish to the stone slab', () => {
  const table = { id: 'coffee', catalogItemId: 'built-in:decor:studio-coffee-table-round-01',
    position: { x: 1500, y: 1200 }, z: 0, orientation: 0, scale: 1 };
  const [supplierVariant] = furnitureFinishVariants(table);
  expect(supplierVariant).toBe('Polished stone tabletop');
  const polished = { ...table, supplierVariant };
  expect(furnitureModelUrl(polished)).toBe(furnitureModelUrl(table));
  expect(furnitureModelFit(polished)).toEqual(furnitureModelFit(table));
  const bytes = readFileSync(new URL('../../../web/public' + furnitureModelUrl(table), import.meta.url));
  const asset = JSON.parse(bytes.toString('utf8', 20, 20 + bytes.readUInt32LE(12)));
  const extension = 'KHR_materials_variants';
  expect(asset.extensions[extension].variants).toEqual([{ name: supplierVariant }]);
  const [slab, support] = asset.meshes[0].primitives;
  expect(slab.material).toBe(support.material);
  expect(slab.attributes).toEqual(support.attributes);
  expect(support.extensions?.[extension]).toBeUndefined();
  const slabIndices = asset.accessors[slab.indices];
  const supportIndices = asset.accessors[support.indices];
  expect(slabIndices.bufferView).toBe(supportIndices.bufferView);
  expect(supportIndices.byteOffset).toBe(slabIndices.count * 2);
  const [mapping] = slab.extensions[extension].mappings;
  expect(mapping.variants).toEqual([0]);
  const original = asset.materials[slab.material].pbrMetallicRoughness;
  const finish = asset.materials[mapping.material].pbrMetallicRoughness;
  expect(finish).toEqual({ ...original, roughnessFactor: .46, metallicFactor: 0 });
});

it('applies the abstract artwork only to the framed pigment print', () => {
  const frame = { id: 'art', catalogItemId: 'built-in:decor:studio-framed-magnolias',
    position: { x: 1500, y: 1200 }, z: 1600, orientation: 0, scale: 1 };
  const [supplierVariant] = furnitureFinishVariants(frame);
  expect(supplierVariant).toBe('Abstract curves');
  const variant = { ...frame, supplierVariant };
  expect(furnitureModelUrl(variant)).toBe(furnitureModelUrl(frame));
  expect(furnitureModelFit(variant)).toEqual(furnitureModelFit(frame));
  const bytes = readFileSync(new URL('../../../web/public' + furnitureModelUrl(frame), import.meta.url));
  const asset = JSON.parse(bytes.toString('utf8', 20, 20 + bytes.readUInt32LE(12)));
  const extension = 'KHR_materials_variants';
  expect(asset.extensions[extension].variants).toEqual([{ name: supplierVariant }]);
  const changed = asset.meshes[0].primitives.filter(
    (primitive: { extensions?: Record<string, unknown> }) => primitive.extensions?.[extension],
  );
  expect(changed).toHaveLength(1);
  const pigment = asset.materials[changed[0].material];
  expect(pigment.name).toBe('Pigment print');
  const [mapping] = changed[0].extensions[extension].mappings;
  expect(mapping.variants).toEqual([0]);
  const finished = asset.materials[mapping.material];
  expect(finished.name).toBe(supplierVariant);
  expect(finished.pbrMetallicRoughness.roughnessFactor).toBe(pigment.pbrMetallicRoughness.roughnessFactor);
  expect(finished.pbrMetallicRoughness.baseColorTexture.index).not.toBe(pigment.pbrMetallicRoughness.baseColorTexture.index);
});

it('retains wood grain on a stained tabletop without changing its shape or legs', () => {
  const table = { id: 'table', catalogItemId: 'built-in:decor:dining-6',
    position: { x: 1500, y: 1200 }, z: 0, orientation: 90, scale: 1, tint: '#857568' };
  const flat = catalogFurnitureParts(table);
  const stained = catalogFurnitureParts({ ...table, keepWoodGrain: true });
  expect(stained).toEqual(flat.map((part, index) => index === flat.length - 1
    ? { ...part, finish: 'stained-teak-veneer' } : part));
  const bare = catalogFurnitureParts({ ...table, tint: undefined, keepWoodGrain: true });
  expect(bare.at(-1)?.finish).toBe('wood');
});

it('applies the saved rounded edge to a round top and preserves its footprint', () => {
  const round = { id: 'table', catalogItemId: 'built-in:decor:dining-6-round',
    position: { x: 1500, y: 1200 }, z: 0, orientation: 90, scale: 1, tint: '#857568', keepWoodGrain: true,
    sizeFactors: { width: .8, height: 1, depth: 1.2 } };
  const roundParts = catalogFurnitureParts(round);
  expect(roundParts.at(-1)?.shape).toBe('cylinder');
  expect(catalogFurnitureParts({ ...round, keepWoodGrain: true })).toEqual(roundParts.map((part, index) =>
    index === roundParts.length - 1 ? { ...part, finish: 'stained-teak-veneer' } : part));
});

it.each(['dining-6', 'table-console', 'table-console-long'])('applies the saved table edge to %s and preserves its footprint', slug => {
  const table = { id: 'table', catalogItemId: 'built-in:decor:' + slug,
    position: { x: 1500, y: 1200 }, z: 0, orientation: 90, scale: 1, tint: '#857568', keepWoodGrain: true,
    sizeFactors: { width: .8, height: 1, depth: 1.2 } };
  const square = catalogFurnitureParts(table);
  const eased = catalogFurnitureParts({ ...table, tableEdgeRadiusMm: 11 });
  expect(eased).toEqual(square.map((part, index) => index === square.length - 1
    ? { ...part, cornerRadiusMm: 11 * .8 } : part));
  expect(catalogFurnitureOutline({ ...table, tableEdgeRadiusMm: 11 })).toEqual(catalogFurnitureOutline(table));
  const round = { ...table, catalogItemId: 'built-in:decor:dining-6-round' };
  const roundSquare = catalogFurnitureParts(round);
  const roundedTop = catalogFurnitureParts({ ...round, tableEdgeRadiusMm: 11 }).at(-1)!;
  expect(roundSquare.at(-1)?.mesh).toBeUndefined();
  expect(roundedTop).toMatchObject({ size: roundSquare.at(-1)?.size, cornerRadiusMm: 11 * .8 });
  expect(roundedTop.mesh?.indices.length).toBeGreaterThan(0);
  expect(roundedTop.mesh?.normals?.length).toBe(roundedTop.mesh?.positions.length);
  expect(catalogFurnitureOutline({ ...round, tableEdgeRadiusMm: 11 })).toEqual(catalogFurnitureOutline(round));
});

it.each(['dining-6', 'dining-4-round', 'table-console', 'table-console-long'])('updates only the tabletop sheen for %s', slug => {
  const table = { id: 'table', catalogItemId: 'built-in:decor:' + slug,
    position: { x: 1500, y: 1200 }, z: 0, orientation: 90, scale: 1, tint: '#857568', keepWoodGrain: true };
  const original = catalogFurnitureParts(table);
  const changed = catalogFurnitureParts({ ...table, tabletopRoughness: .23 });
  expect(changed).toEqual(original.map((part, index) => index === original.length - 1
    ? { ...part, roughness: .23, veneerRoughnessOverride: true } : part));
  expect(catalogFurnitureParts({ ...table, tabletopRoughness: 0 }).at(-1)?.roughness).toBe(0);
});

it.each(['dining-6', 'dining-4-round', 'table-console', 'table-console-long'])('keeps tabletop geometry and grain when varnishing %s', slug => {
  const table = { id: 'table', catalogItemId: 'built-in:decor:' + slug,
    position: { x: 1500, y: 1200 }, z: 0, orientation: 90, scale: 1,
    tint: '#857568', keepWoodGrain: true, tabletopRoughness: .3, tableEdgeRadiusMm: 5 };
  const base = catalogFurnitureParts(table);
  for (const [tabletopVarnish, coatRoughness] of [['satin', .32], ['gloss', .14]] as const) {
    expect(catalogFurnitureParts({ ...table, tabletopVarnish })).toEqual(base.map((part, index) =>
      index === base.length - 1 ? { ...part, clearcoat: .9, coatRoughness } : part));
  }
});

it.each([
  ['dining-4-round', 'White Marble', .19],
  ['dining-6-round', 'Beige Travertine', .26],
] as const)('applies stone only to the %s tabletop', (slug, tabletopStone, roughness) => {
  const table = { id: 'table', catalogItemId: 'built-in:decor:' + slug,
    position: { x: 1500, y: 1200 }, z: 0, orientation: 90, scale: 1,
    tint: '#857568', keepWoodGrain: true, tabletopVarnish: 'gloss' as const, tableEdgeRadiusMm: 5 };
  const wood = catalogFurnitureParts(table);
  const stone = catalogFurnitureParts({ ...table, tabletopStone });
  expect(stone.slice(0, -1)).toEqual(wood.slice(0, -1));
  const { clearcoat, coatRoughness, ...woodTop } = wood.at(-1)!;
  expect(clearcoat).toBe(.9);
  expect(coatRoughness).toBe(.14);
  expect(stone.at(-1)).toEqual({ ...woodTop, finish: tabletopStone, color: '#f4efdc', roughness });
  expect(catalogFurnitureParts({ ...table, tabletopStone, tabletopRoughness: .38 }).at(-1)?.roughness).toBe(.38);
});

it('resolves the optional scanned oak variants against the stock chair fit', () => {
  const chair = { id: 'chair', catalogItemId: 'built-in:decor:studio-oak-linen-dining-chair',
    position: { x: 1500, y: 1200 }, z: 0, orientation: 90, scale: 1 };
  const variants = furnitureFinishVariants(chair);
  expect(variants).toEqual(['Scanned oak 1', 'Scanned oak 2']);
  expect(furnitureModelUrl(chair)).toBe('/furniture/studio-oak-linen-dining-chair.glb');
  for (const supplierVariant of variants) {
    const specified = { ...chair, supplierVariant };
    expect(furnitureModelUrl(specified)).toBe('/furniture/studio-oak-linen-dining-chair-scan.glb');
    expect(furnitureModelFit(specified)).toEqual(furnitureModelFit(chair));
  }
});

it('resolves textured linen to a separate fitted shirt asset with PBR maps', () => {
  const shirt = { id: 'shirt', catalogItemId: 'built-in:decor:studio-hanging-linen-shirt',
    position: { x: 1500, y: 1200 }, z: 0, orientation: 0, scale: 1 };
  const supplierVariant = 'Textured linen with pocket';
  expect(furnitureFinishVariants(shirt)).toEqual([supplierVariant]);
  const alternative = { ...shirt, supplierVariant };
  expect(furnitureModelUrl(shirt)).toBe('/furniture/studio-hanging-linen-shirt.glb');
  expect(furnitureModelUrl(alternative)).toBe('/furniture/studio-hanging-linen-shirt-woven.glb');
  expect(furnitureModelFit(alternative)).toEqual(furnitureModelFit(shirt));
  const tint = '#817963';
  expect(supplierUpholstery({ ...shirt, tint })).toMatchObject({ materialPrefix: 'Stone linen', color: tint });
  expect(supplierUpholstery({ ...alternative, tint })).toMatchObject({
    materialPrefix: supplierVariant, color: tint, keepBaseColorTexture: true,
  });
  const glb = readFileSync(new URL('../../../web/public' + furnitureModelUrl(alternative), import.meta.url));
  const asset = JSON.parse(glb.toString('utf8', 20, 20 + glb.readUInt32LE(12)));
  const extension = 'KHR_materials_variants';
  expect(asset.extensions[extension].variants).toEqual([{ name: supplierVariant }]);
  const linenIndex = asset.materials.findIndex((material: { name: string }) => material.name === supplierVariant);
  const linen = asset.materials[linenIndex];
  expect(linen.normalTexture.index).toBeGreaterThanOrEqual(0);
  expect(linen.pbrMetallicRoughness.metallicRoughnessTexture.index).toBeGreaterThanOrEqual(0);
  expect(asset.meshes.flatMap((mesh: { primitives: unknown[] }) => mesh.primitives)).toContainEqual(
    expect.objectContaining({ extensions: { [extension]: { mappings: [{ material: linenIndex, variants: [0] }] } } }),
  );
});

it('applies optional fiber sheen only to the selected garment fabric and preserves saved matte finishes', () => {
  const shirt = { id: 'shirt', catalogItemId: 'built-in:decor:studio-hanging-linen-shirt',
    position: { x: 0, y: 0 }, z: 0, orientation: 0, scale: 1 };
  const skirt = { ...shirt, catalogItemId: 'built-in:decor:studio-hanging-pleated-skirt' };
  const variant = { ...shirt, supplierVariant: 'Textured linen with pocket' };
  expect(defaultFabricSheenPercent(shirt)).toBe(0);
  expect(defaultFabricSheenPercent(skirt)).toBe(0);
  expect(supplierUpholstery(variant)).toBeUndefined();
  const tint = '#718990';
  expect(supplierUpholstery({ ...variant, tint, fabricSheenPercent: 0 })).toEqual({
    materialPrefix: 'Textured linen with pocket', color: tint, keepBaseColorTexture: true,
  });
  expect(supplierUpholstery({ ...variant, tint, fabricSheenPercent: 50 })).toEqual({
    materialPrefix: 'Textured linen with pocket', color: tint, keepBaseColorTexture: true,
    fiberSheen: { color: [.05, .0455, .0375], roughness: .48 },
  });
  expect(supplierUpholstery({ ...shirt, fabricSheenPercent: 100 })).toMatchObject({
    materialPrefix: 'Stone linen', fiberSheen: { color: [.10, .091, .075], roughness: .48 },
  });
  expect(supplierUpholstery({ ...skirt, fabricSheenPercent: 100 })).toMatchObject({
    materialPrefix: 'Olive twill', fiberSheen: { color: [.053, .064, .045], roughness: .58 },
  });
});

it('offers wool twill without changing the hanging coat fit or tint slot', () => {
  const coat = { id: 'coat', catalogItemId: 'built-in:decor:studio-hanging-wool-coat',
    position: { x: 1500, y: 1200 }, z: 550, orientation: 65, scale: .88, tint: '#393c39' };
  const supplierVariant = 'Wool twill';
  const textured = { ...coat, supplierVariant };
  expect(furnitureFinishVariants(coat)).toEqual([supplierVariant]);
  expect(furnitureModelUrl(coat)).toBe('/furniture/studio-hanging-wool-coat.glb');
  expect(furnitureModelUrl(textured)).toBe('/furniture/studio-hanging-wool-coat-twill.glb');
  expect(furnitureModelFit(textured)).toEqual(furnitureModelFit(coat));
  expect(supplierUpholstery(textured)).toMatchObject({ materialPrefix: 'Camel wool', color: coat.tint });
});
it('keeps the sewn loft pillow fitted and tintable', () => {
  const pillow = { id: 'pillow', catalogItemId: 'built-in:decor:studio-leaning-linen-pillow',
    position: { x: 1200, y: 1400 }, orientation: 15, z: 590, scale: .83, tint: '#8f8472' };
  const lofted = { ...pillow, supplierVariant: 'Full loft' };
  expect(furnitureFinishVariants(pillow)).toEqual(['Full loft']);
  expect(furnitureModelUrl(pillow)).toBe('/furniture/studio-leaning-linen-pillow.glb');
  expect(furnitureModelUrl(lofted)).toBe('/furniture/studio-leaning-linen-pillow-full-loft.glb');
  expect(furnitureModelFit(lofted)).toEqual(furnitureModelFit(pillow));
  expect(supplierUpholstery(lofted)).toEqual(supplierUpholstery(pillow));
});

it('resolves the clear calla vase finish with dielectric transmission and identical fit', () => {
  const arrangement = { id: 'calla', catalogItemId: 'built-in:decor:studio-flowers-calla',
    position: { x: 1200, y: 1600 }, orientation: 30, z: 900, scale: 0.8 };
  const variant = { ...arrangement, supplierVariant: 'Clear glass' };
  expect(furnitureFinishVariants(arrangement)).toEqual(['Clear glass']);
  expect(furnitureModelUrl(arrangement)).toBe('/furniture/studio-flowers-calla.glb');
  expect(furnitureModelUrl(variant)).toBe('/furniture/studio-flowers-calla-clear-glass.glb');
  expect(furnitureModelFit(variant)).toEqual(furnitureModelFit(arrangement));
  const glb = readFileSync(new URL('../../../web/public' + furnitureModelUrl(variant), import.meta.url));
  const asset = JSON.parse(glb.toString('utf8', 20, 20 + glb.readUInt32LE(12)));
  const materialIndex = asset.materials.findIndex((material: { name: string }) => material.name === 'Clear glass vase');
  const material = asset.materials[materialIndex];
  expect(material.extensions.KHR_materials_transmission.transmissionFactor).toBe(1);
  expect(material.pbrMetallicRoughness.metallicFactor).toBe(0);
  const extension = 'KHR_materials_variants';
  expect(asset.extensions[extension].variants).toEqual([{ name: 'Clear glass' }]);
  expect(asset.meshes.flatMap((mesh: { primitives: unknown[] }) => mesh.primitives)).toContainEqual(
    expect.objectContaining({ extensions: { [extension]: { mappings: [{ material: materialIndex, variants: [0] }] } } }),
  );
});

it('keeps the six fitted chandelier bulbs at the scaled and rotated mesh positions', () => {
  const lamp = { id: 'light', catalogItemId: 'built-in:decor:lt-chandelier-classic',
    position: { x: 1900, y: 1200 }, z: 1700, orientation: 0, scale: 1.1,
    sizeFactors: { width: 1.2, depth: .85, height: 1 },
  };
  expect(supplierLampOptics(lamp)?.lumens).toBe(0);
  const on = { ...lamp, lamp: { on: true, lumens: 1260, kelvin: 2700 } };
  const optics = supplierLampOptics(on)!;
  expect(optics.centers).toHaveLength(6);
  expect(optics.lumens * 6).toBe(1260);
  const rotated = supplierLampOptics({ ...on, orientation: 90 })!;
  expect(rotated.centers).toHaveLength(optics.centers.length);
  for (const [i, [x, y, z]] of optics.centers.entries()) {
    const [rotatedX, rotatedY, rotatedZ] = rotated.centers[i]!;
    expect(rotatedX).toBeCloseTo(lamp.position.x + z - lamp.position.y);
    expect(rotatedY).toBeCloseTo(y);
    expect(rotatedZ).toBeCloseTo(lamp.position.y - x + lamp.position.x);
  }
});

it('fits the woven pendant bulb and uses the saved lamp output', () => {
  const lamp = { id: 'rattan', catalogItemId: 'built-in:decor:studio-woven-rattan-pendant',
    position: { x: 2000, y: 1700 }, z: 1900, orientation: 45, scale: .8,
    lamp: { on: true, lumens: 190, kelvin: 3500 } };
  expect(furnitureModelUrl(lamp)).toBe('/furniture/studio-woven-rattan-pendant.glb');
  const optics = supplierLampOptics(lamp)!;
  expect(optics).toMatchObject({ material: 'Opal pendant bulb', lumens: 190 });
  expect(optics.centers[0]).toEqual([2000, 1900 + 863 * .8 * .196708, 1700]);
  expect(supplierLampOptics({ ...lamp, lamp: { ...lamp.lamp, on: false } })?.lumens).toBe(0);
});

it('keeps the frosted pendant bulb aligned after scaling and honors its switch', () => {
  const lamp = { id: 'dome', catalogItemId: 'built-in:decor:studio-frosted-dome-pendant',
    position: { x: 1800, y: 2400 }, z: 1700, orientation: 90, scale: 1,
    sizeFactors: { width: 1, depth: 1, height: .5 } };
  expect(furnitureModelUrl(lamp)).toBe('/furniture/studio-frosted-dome-pendant.glb');
  expect(furnitureLampSettings(lamp)).toEqual({ on: true, lumens: 650, kelvin: 3000 });
  const optics = supplierLampOptics(lamp)!;
  expect(optics.material).toBe('modern_ceiling_globe');
  expect(optics.lumens).toBe(650);
  expect(optics.centers[0]).toEqual([1800, 1700 + 476 * .20875, 2400]);
  expect(supplierLampOptics({ ...lamp, lamp: { on: false, lumens: 650, kelvin: 3000 } })?.lumens).toBe(0);
});

it('keeps the ornate chandelier passive until switched on and fits its two candle rings', () => {
  const item = { id: 'ornate', catalogItemId: 'built-in:decor:studio-chandelier-03',
    position: { x: 1600, y: 2000 }, z: 1600, orientation: 90, scale: 1.2 };
  const lamp = furnitureLampSettings(item)!;
  expect(lamp).toEqual({ on: false, lumens: 315, kelvin: 2700 });
  expect(furnitureModelUrl(item)).toBe('/furniture/studio-chandelier-03.glb');
  expect(supplierLampOptics(item)).toBeUndefined();
  expect(supplierLampOptics({ ...item, lamp })?.lumens).toBe(0);

  const on = { ...item, lamp: { ...lamp, on: true } };
  expect(furnitureModelUrl(on)).toBe('/furniture/studio-chandelier-03-candles.glb');
  const optics = supplierLampOptics(on)!;
  expect(optics.material).toBe('Chandelier_03_candle_tip');
  expect(optics.lumens * optics.centers.length).toBe(315);
  const fit = furnitureModelFit(on)!;
  expect(optics.centers.filter(([, height]) => height < 1600 + fit.height * .4)).toHaveLength(12);
  expect(optics.centers.filter(([, height]) => height > 1600 + fit.height * .4)).toHaveLength(6);
  expect(optics.centers[0]![0]).toBeCloseTo(1600 + .117866 * fit.depth);
  expect(optics.centers[0]![2]).toBeCloseTo(2000 + .429975 * fit.width);
});

it.each(['strip', 'linear'])('uses one downward diffuser for a resized catalogue %s', family => {
  const row = DECOR_SEED.find(item => item.id?.startsWith(`built-in:decor:collection-${family}-`))!;
  const item = { id: 'diffuser', catalogItemId: row.id!, position: { x: 900, y: 1350 },
    z: 1510, orientation: 90, scale: 1, sizeFactors: { width: 1.25, depth: 1, height: 1 },
    lamp: { on: true, lumens: 120, kelvin: 2700 } };
  const parts = catalogFurnitureParts(item);
  const emitters = parts.filter(part => part.lightBulb);
  expect(emitters).toHaveLength(1);
  const [face] = emitters;
  expect(face!.lightBulb).toMatchObject({ lumens: 120, downwardArea: true });
  expect(face!.size[0]).toBeCloseTo(row.defaultWidth * 1.25 * .998);
  expect(face!.center[0]).toBe(item.position.x);
  expect(face!.center[2]).toBe(item.position.y);
  const off = catalogFurnitureParts({ ...item, lamp: { ...item.lamp, on: false } });
  expect(off.every(part => !part.lightBulb && !part.emission)).toBe(true);
  expect(off.map(part => [part.center, part.size])).toEqual(parts.map(part => [part.center, part.size]));
});

it.each(['app-fridge-2d', 'app-fridge-2d-l'])('applies enamel to %s doors and keeps the pulls in steel', name => {
  const item = { id: 'fridge', catalogItemId: 'built-in:decor:' + name, position: { x: 500, y: 250 }, z: 0, orientation: 90, scale: 1 };
  const original = catalogFurnitureParts(item);
  const brushed = original.filter(part => part.finish === 'brushed-steel');
  expect(brushed).toHaveLength(4);
  expect(brushed.every(part => part.metalness === 1)).toBe(true);
  expect(furnitureFinishVariants(item)).toContain('Warm white enamel');
  const enamel = catalogFurnitureParts({ ...item, supplierVariant: 'Warm white enamel' });
  expect(enamel.map(part => [part.size, part.center, part.yaw])).toEqual(original.map(part => [part.size, part.center, part.yaw]));
  const doors = enamel.filter(part => part.mesh && part.finish === 'appliance-enamel');
  expect(doors).toHaveLength(2);
  expect(doors.every(part => !part.metalness && part.color === '#ece9df')).toBe(true);
  expect(enamel.filter(part => part.mesh && part.finish === 'brushed-steel' && part.metalness === .92)).toHaveLength(2);
  const black = catalogFurnitureParts({ ...item, supplierVariant: 'Black stainless steel' });
  expect(black.filter(part => part.color === '#595959' && part.metalness === .82)).toHaveLength(2);
});

it.each([
  ['fridge-sage-column', 615, 708, 1824],
  ['fridge-white-enamel', 600, 717, 1850],
] as const)('uses the measured appliance envelope for %s', (slug, width, depth, height) => {
  const catalogItemId = 'built-in:decor:app-' + slug;
  const instance = { id: 'fridge', catalogItemId, position: { x: 0, y: 0 }, z: 0, orientation: 0, scale: 1 };
  expect(DECOR_SEED.find(item => item.id === catalogItemId)).toMatchObject({
    defaultWidth: width, defaultDepth: depth, defaultHeight: height,
  });
  expect(furnitureModelUrl(instance)).toBe('/furniture/' + slug + '.glb');
  expect(furnitureModelFit(instance)).toMatchObject({ width, depth, height, bottom: 0 });
});

it('preserves the air below the mounted shower when it is raised and resized', () => {
  const shower = { id: 'shower', catalogItemId: 'built-in:decor:bath-shower-column',
    position: { x: 400, y: 300 }, z: 50, orientation: 90, scale: 1, sizeFactors: { width: 1, depth: 1, height: 1.1 } };
  const fit = furnitureModelFit(shower)!;
  expect(fit.bottom).toBeCloseTo(50 + 390 * 1.1);
  expect(fit.bottom + fit.height).toBeCloseTo(50 + 2150 * 1.1);
  expect(furnitureModelUrl(shower)).toBe('/furniture/rain-shower.glb');
});

it.each(DECOR_SEED.flatMap(model => model.id?.startsWith('built-in:decor:app-tv-') ? [{ ...model, id: model.id }] : []))(
  'seats $name on its support and keeps its off-screen glass separate from the housing',
  model => {
    const elevation = 640;
    const scale = 1.15;
    const item = { id: 'tv', catalogItemId: model.id, position: { x: 250, y: 800 },
      z: elevation, orientation: 90, scale };
    const [foot, neck, housing, screen] = catalogFurnitureParts(item);
    const bottom = (part: NonNullable<typeof foot>) => part.center[1] - part.size[1] / 2;
    const top = (part: NonNullable<typeof foot>) => part.center[1] + part.size[1] / 2;
    expect(bottom(foot!)).toBeCloseTo(elevation);
    expect(bottom(neck!)).toBeLessThan(top(foot!));
    expect(top(neck!)).toBeGreaterThan(bottom(housing!));
    expect(top(housing!)).toBeCloseTo(elevation + model.defaultHeight * scale);
    expect(screen!.size[0] / screen!.size[1]).toBeCloseTo(16 / 9);
    expect(screen!.center[0]).toBeGreaterThan(housing!.center[0]);
    expect(screen!.metalness).toBeUndefined();
  },
);

it('keeps the packaged sofa mesh for custom tint and upholstery', () => {
  const sofa = { id: 's', catalogItemId: 'built-in:decor:sofa-3seat', position: { x: 0, y: 0 }, z: 0, orientation: 0, scale: 1 };
  const original = '/furniture/velvet-sofa.glb';
  expect(furnitureModelUrl(sofa)).toBe(original);
  expect(supplierUpholstery(sofa)).toBeUndefined();
  expect(furnitureFinishVariants(sofa)).toContain('Champagne');
  const tinted = { ...sofa, tint: '#ffcc00', upholstery: 'leather' as const };
  expect(furnitureModelUrl(tinted)).toBe(original);
  expect(furnitureModelFit(tinted)).toEqual(furnitureModelFit(sofa));
  expect(supplierUpholstery(tinted)).toEqual({
    materialPrefix: 'GlamVelvetSofa_fabric_',
    color: '#ffcc00',
    profile: { roughness: .42, sheen: 0, sheenRoughness: .6, normalScale: .12 },
  });
  const other = { ...tinted, catalogItemId: 'built-in:decor:chair-dining' };
  expect(furnitureModelUrl(other)).toBeUndefined();
  expect(supplierUpholstery(other)).toBeUndefined();
});

it('recolours neutral studio weave without replacing the asset or its base colour texture', () => {
  const tint = '#776339';
  for (const slug of ['studio-sofa-crescent', 'studio-sofa-chester']) {
    const item = { id: slug, catalogItemId: 'built-in:decor:' + slug, position: { x: 0, y: 0 }, z: 0, orientation: 0, scale: 1 };
    expect(supplierUpholstery(item)).toBeUndefined();
    expect(supplierUpholstery({ ...item, tint })).toMatchObject({
      materialPrefix: 'Upholstery weave', color: tint, keepBaseColorTexture: true,
    });
    expect(furnitureModelUrl({ ...item, tint })).toBe('/furniture/' + slug + '.glb');
    expect(supplierUpholstery({
      ...item, tint,
      catalogModel: { name: 'Imported sofa', decorKind: 'sofa', defaultWidth: 2200, defaultDepth: 950, defaultHeight: 800, modelUrl: '/other.glb' },
    })).toBeUndefined();
  }
});

it('recolours only the primary duvet on a catalog bed while preserving the mesh', () => {
  const bed = { id: 'bed', catalogItemId: 'built-in:decor:studio-bed-channel',
    position: { x: 0, y: 0 }, z: 0, orientation: 0, scale: 1 };
  const tinted = { ...bed, tint: '#d1beaa' };
  expect(supportsSupplierFabricColor(bed)).toBe(true);
  expect(supplierUpholstery(bed)).toBeUndefined();
  expect(supplierUpholstery(tinted)).toEqual({
    materialPrefix: 'Washed linen', color: '#d1beaa', keepBaseColorTexture: true,
    sheenTintWhiteShare: 0.45,
  });
  expect(furnitureModelUrl(tinted)).toBe(furnitureModelUrl(bed));
  expect(supplierUpholstery({ ...bed, fabricSheenPercent: 100 })).toBeUndefined();
  expect(supplierUpholstery({ ...bed, fabricSheenPercent: 0 })).toMatchObject({
    materialPrefix: 'Washed linen', sheenScale: 0,
  });
});

it('offers linen finishes on the scanned pillow pair and preserves the original model for older placements', () => {
  const item = { id: 'pair', catalogItemId: 'built-in:decor:acc-cushion-pair', position: { x: 0, y: 0 }, z: 0, orientation: 0, scale: 1 };
  expect(furnitureModelUrl(item)).toBe('/furniture/woven-pillows.glb');
  expect(furnitureFinishVariants(item)).toEqual(['Natural Linen', 'Oat and Sage Linen', 'Oat and Slate Linen']);
  for (const supplierVariant of furnitureFinishVariants(item)) {
    expect(furnitureModelUrl({ ...item, supplierVariant })).toBe('/furniture/woven-pillows-linen.glb');
    expect(builtInFurnitureModelUrl(item.catalogItemId, supplierVariant)).toBe('/furniture/woven-pillows-linen.glb');
  }
  expect(builtInFurnitureModelUrl(item.catalogItemId, '/furniture/other.glb')).toBe('/furniture/woven-pillows.glb');
});

it.each(['bath-pedestal-basin', 'bath-close-coupled-wc'])('retains the ceramic recess for %s on export', sku => {
  const parts = catalogFurnitureParts({ id: 'sanitary', catalogItemId: 'built-in:decor:' + sku,
    position: { x: 14500, y: 5500 }, z: 0, scale: 1, orientation: 90 });
  const bowl = parts.find(p => p.profile);
  expect(bowl?.profile?.at(-1)?.[0]).toBe(0);
  expect(bowl!.profile!.at(-1)![1]).toBeLessThan(.4);
  expect(bowl!.profile!.some(([radius, height]) => radius > .4 && height >= .45)).toBe(true);
});

it.each([
  ['L', 'left', true, false],
  ['L', 'right', false, true],
  ['U', 'left', true, true],
] as const)('preserves the open floor between sectional returns for %s / %s', (kind, chaiseSide, left, right) => {
  const item = { id: 'sofa', catalogItemId: 'built-in:decor:sofa-sectional-' + kind,
    position: { x: 4200, y: 1400 }, z: 0, scale: 1.25, orientation: 90, chaiseSide };
  const path = catalogFurnitureOutline(item);
  expect(path).toHaveLength(kind === 'U' ? 8 : 6);
  const parts = catalogFurnitureParts(item);
  function check(localX: number, occupied: boolean) {
    const p = { x: item.position.x + 600 * item.scale, y: item.position.y - localX * item.scale };
    expect(pointInPolygon(p, path)).toBe(occupied);
    expect(parts.some(part => Math.abs(part.center[0] - p.x) < part.size[2] / 2 &&
      Math.abs(part.center[2] - p.y) < part.size[0] / 2)).toBe(occupied);
  }
  check(-1100, left); check(0, false); check(1100, right);
});

it('scales upholstered corners with the sofa and leaves its four legs uncoloured', () => {
  const parts = catalogFurnitureParts({ id: 'sofa', catalogItemId: 'built-in:decor:sofa-2seat',
    position: { x: 4000, y: 1400 }, z: 0, scale: 1.5, orientation: 90, tint: '#b8553d' });
  const cushions = parts.filter(part => part.cornerRadiusMm);
  expect(cushions).toHaveLength(8);
  expect(cushions.every(part => part.color === '#b8553d' && part.cornerRadiusMm! <= Math.min(...part.size) / 2)).toBe(true);
  expect(parts.filter(part => part.color === '#253038')).toHaveLength(4);
});

it.each(['2d', '2d-l'])('keeps both doors and pulls closed and within a resized %s fridge envelope', size => {
  const fridge = { id: 'fridge', catalogItemId: 'built-in:decor:app-fridge-'+size,
    position: { x: 2200, y: 1700 }, orientation: 90, z: 20, scale: 1.1,
    sizeFactors: { width: .85, height: 1.2, depth: .9 }, tint: '#748278' };
  const allParts = catalogFurnitureParts(fridge);
  const envelope = furnitureSubject(allParts)!;
  // At 90 degrees the door and its 32.5 mm pull projection lie along plan X.
  expect(envelope.width).toBeCloseTo((650 + 32.5) * .9 * 1.1);
  expect(envelope.depth).toBeCloseTo((size === '2d' ? 550 : 600) * .85 * 1.1);
  expect(envelope.bottom).toBeCloseTo(20);
  expect(envelope.top).toBeCloseTo(20 + (size === '2d' ? 1500 : 1700) * 1.2 * 1.1);
  const parts = allParts.filter(part => part.mesh);
  expect(parts).toHaveLength(4);
  for (const { mesh, color } of parts) {
    const { positions, indices, normals } = mesh!;
    expect(color).toBe(fridge.tint);
    expect(normals?.length).toBe(positions.length);
    expect(positions.every(n => Number.isFinite(n) && Math.abs(n) <= .500001)).toBe(true);
    const edges = new Map<string, number>();
    for (let i = 0; i < indices.length; i+=3) {
      for (let j=0; j<3; j++) {
        const a=indices[i+j]!, b=indices[i+(j+1)%3]!;
        expect(a).not.toBe(b);
        const key = a<b ? a+'-'+b : b+'-'+a;
        edges.set(key, (edges.get(key) ?? 0) + (a<b ? 1 : -1));
      }
    }
    expect([...edges.values()].every(winding => winding===0)).toBe(true);
  }
});

it('keeps mattress welting on the rounded edges when a bed is independently resized and tinted', () => {
  const parts = catalogFurnitureParts({ id: 'bed', catalogItemId: 'built-in:decor:bed-king',
    position: { x: 4200, y: 1800 }, z: 75, scale: 1, orientation: 38, tint: '#7d8c9b',
    sizeFactors: { width: 1.1, depth: .9, height: 1.2 } });
  const mattress = parts[1]!;
  expect(mattress).toMatchObject({ finish: 'mattress-ticking', color: '#7d8c9b', yaw: 38 * Math.PI / 180 });
  const [width, height, depth] = mattress.size;
  const { radiusMm, paths } = mattress.welting!;
  expect(paths).toHaveLength(2);
  for (const [index, path] of paths.entries()) {
    expect(path).toHaveLength(36);
    expect(Math.max(...path.map(([x]) => x))).toBeCloseTo(width / 2 + radiusMm / 2);
    expect(Math.max(...path.map(([, , z]) => z))).toBeCloseTo(depth / 2 + radiusMm / 2);
    expect(path.every(([, y]) => y === (index === 0 ? -1 : 1) * (height / 2 - mattress.cornerRadiusMm! - radiusMm))).toBe(true);
  }
});

it('carries a supplier chair through a rotated, independently resized footprint and a saved model', () => {
  const item = { id: 'seat', catalogItemId: 'supplier-42', position: { x: 0, y: 0 }, z: 0, scale: 1, orientation: 90,
    catalogModel: { name: 'Studio chair', decorKind: 'chair' as const, defaultWidth: 500, defaultDepth: 440, defaultHeight: 850 },
    sizeFactors: { width: 1.2, depth: .75, height: 1 } };
  const bounds = furnitureSubject(catalogFurnitureParts(item))!;
  expect(bounds.width).toBeCloseTo(330);
  expect(bounds.depth).toBeCloseTo(600);
  expect(bounds.top).toBeCloseTo(850);
  expect(catalogFurnitureOutline(item)).toHaveLength(4);
  expect(catalogFurnitureParts({ ...item, catalogModel: undefined })).toEqual([]);
});

it('keeps a round tabletop and rug outside the corners of their bounding rectangles', () => {
  for (const slug of ['dining-4-round', 'rug-round-150']) {
    const item = { id: 'r', catalogItemId: 'built-in:decor:' + slug, position: { x: 0, y: 0 }, scale: 1, z: 0, orientation: 0 };
    expect(catalogFurnitureParts(item).at(-1)?.shape).toBe('cylinder');
    const outline = catalogFurnitureOutline(item);
    expect(pointInPolygon({ x: 500, y: 500 }, outline)).toBe(slug === 'rug-round-150');
  }
});

it.each([2, 3, 4, 5])('renders the %i-burner gas hob with its catalogue burner count', count => {
  const parts = catalogFurnitureParts({
    id: 'hob', catalogItemId: 'built-in:decor:app-hob-' + count,
    position: { x: 800, y: 400 }, z: 760, scale: 1, orientation: 90
  });
  const outlines = parts.filter(part => part.shape === 'cylinder' && part.metalness === .5);
  expect(outlines).toHaveLength(count);
  expect(new Set(outlines.map(part => JSON.stringify(part.center))).size).toBe(count);
  expect(parts[0]).toMatchObject({ center: [800, 764, 400], size: [count === 2 ? 350 : count === 5 ? 900 : 600, 8, 510] });
  expect(parts.filter(part => part.shape === 'cylinder' && part.metalness === .15)).toHaveLength(count);
  expect(furnitureSubject(parts)).toMatchObject({ top: 795.5, bottom: 760 });
});

it('places a scaled, rotated table above the floor with all four legs inside its footprint', () => {
  const parts = catalogFurnitureParts({
    id: 'table', catalogItemId: 'built-in:decor:table-side-c',
    position: { x: 1000, y: 2000 }, z: 100, scale: 2, orientation: 90, tint: '#883322'
  });
  expect(parts).toHaveLength(5);
  expect(parts.at(-1)).toMatchObject({ center: [1000, 1255, 2000], color: '#883322' });
  expect(furnitureSubject(parts)).toMatchObject({ x: 1000, z: 2000, width: 1000, depth: 800, top: 1300, bottom: 100 });
});

it('renders the accent armchair with two rounded arms and cushions inside its catalogue envelope', () => {
  const item = { id: 'armchair', catalogItemId: 'built-in:decor:chair-accent',
    position: { x: 1000, y: 1500 }, z: 0, orientation: 90, scale: 1, tint: '#806d56' };
  const parts = catalogFurnitureParts(item);
  const softParts = parts.filter(part => part.upholstery === 'woven');
  expect(softParts).toHaveLength(6);
  expect(softParts.every(part => part.color === item.tint && part.cornerRadiusMm! > 0)).toBe(true);
  const arms = softParts.filter(part => part.center[1] > 450 && part.size[0] < 150);
  expect(arms).toHaveLength(2);
  expect(arms[0]!.center[2]).toBeGreaterThan(item.position.y);
  expect(arms[1]!.center[2]).toBeLessThan(item.position.y);
  const subject = furnitureSubject(parts)!;
  expect(subject.width).toBeCloseTo(800);
  expect(subject.depth).toBeCloseTo(750);
  expect(subject.top).toBeCloseTo(850);
  expect(subject.bottom).toBe(0);
});

it('honours upholstery for the accent chair and ottomans without changing their geometry or timber', () => {
  const base = { id: 'seat', position: { x: 1000, y: 1500 }, z: 0, orientation: 90, scale: 1 };
  for (const id of ['chair-accent', 'chair-ottoman', 'chair-ottoman-storage']) {
    const item = { ...base, catalogItemId: `built-in:decor:${id}` };
    expect(hasEditableUpholstery(item)).toBe(true);
    const woven = catalogFurnitureParts(item);
    expect(catalogFurnitureParts({ ...item, upholstery: 'leather' })).toEqual(woven.map(part =>
      part.upholstery ? { ...part, upholstery: 'leather', roughness: .42 } : part));
    expect(catalogFurnitureParts({ ...item, upholstery: 'velvet' })).toEqual(woven.map(part =>
      part.upholstery ? { ...part, upholstery: 'velvet', roughness: .92, sheen: .8 } : part));
  }
  expect(hasEditableUpholstery({ ...base, catalogItemId: 'built-in:decor:chair-dining' })).toBe(false);
});
it('offers the Cloud sofa linen finish without replacing the original catalogue model', () => {
  const sofa = {
    id: 'cloud-sofa',
    catalogItemId: 'built-in:decor:studio-sofa-cloud',
    position: { x: 1200, y: 800 },
    z: 0,
    orientation: 0,
    scale: 1,
  };
  const linenFinish = 'Scanned oatmeal linen';
  const linenSofa = { ...sofa, supplierVariant: linenFinish };
  expect(furnitureFinishVariants(sofa)).toContain(linenFinish);
  expect(furnitureModelUrl(sofa)).toBe('/furniture/studio-sofa-cloud.glb');
  expect(furnitureModelUrl(linenSofa)).toBe('/furniture/studio-sofa-cloud-scanned-linen.glb');
  expect(furnitureModelFit(linenSofa)).toEqual(furnitureModelFit(sofa));
  const leatherSofa = { ...sofa, supplierVariant: 'Scanned brown leather', tint: '#aabbcc' };
  expect(furnitureFinishVariants(sofa)).toContain(leatherSofa.supplierVariant);
  expect(furnitureModelUrl(leatherSofa)).toBe('/furniture/studio-sofa-cloud-brown-leather.glb');
  expect(furnitureModelFit(leatherSofa)).toEqual(furnitureModelFit(sofa));
  expect(supportsSupplierFabricColor(leatherSofa)).toBe(false);
  expect(supplierUpholstery(leatherSofa)).toBeUndefined();
});

it('keeps the stock glass coffee table fit when selecting the warm smoke finish', () => {
  const table = { id: 'table', catalogItemId: 'built-in:decor:studio-clear-glass-coffee-table',
    position: { x: 800, y: 1200 }, z: 0, orientation: 25, scale: .8 };
  const supplierVariant = 'Warm smoke glass';
  const tinted = { ...table, supplierVariant };
  expect(furnitureFinishVariants(table)).toEqual([supplierVariant]);
  expect(furnitureModelUrl(table)).toBe('/furniture/studio-clear-glass-coffee-table.glb');
  expect(furnitureModelUrl(tinted)).toBe('/furniture/studio-clear-glass-coffee-table-warm-smoke.glb');
  expect(furnitureModelFit(tinted)).toEqual(furnitureModelFit(table));
  const asset = readFileSync(new URL('../../../web/public' + furnitureModelUrl(tinted), import.meta.url));
  const model = JSON.parse(asset.toString('utf8', 20, 20 + asset.readUInt32LE(12)));
  const key = 'KHR_materials_variants';
  expect(model.extensions[key].variants).toEqual([{ name: supplierVariant }]);
  const mappings = model.meshes.flatMap((mesh: {
    primitives: Array<{ extensions?: Record<string, { mappings: Array<{ material: number }> }> }>;
  }) => mesh.primitives.flatMap(primitive => primitive.extensions?.[key]?.mappings ?? []));
  expect(mappings).toHaveLength(1);
  const [{ material }] = mappings;
  expect(model.materials[material].extensions.KHR_materials_volume.thicknessFactor).toBe(.012);
});

it('preserves the Modern arm chair geometry when selecting an upholstery finish', () => {
  const chair = { id: 'chair', catalogItemId: 'built-in:decor:studio-modern-arm-chair-01',
    position: { x: 800, y: 1200 }, z: 0, orientation: 25, scale: .8 };
  const finishes = [
    ['Woven flax upholstery', 'flax', 'Flax chair upholstery'],
    ['Textured wool bouclé', 'boucle', 'Textured wool bouclé upholstery'],
    ['Scanned brown leather', 'brown-leather', 'Scanned brown leather upholstery'],
  ];
  const stockUrl = '/furniture/studio-modern-arm-chair-01.glb';
  expect(furnitureFinishVariants(chair)).toEqual(finishes.map(([name]) => name));
  expect(furnitureModelUrl(chair)).toBe(stockUrl);
  const readModel = (url: string) => {
    const bytes = readFileSync(new URL('../../../web/public' + url, import.meta.url));
    return JSON.parse(bytes.toString('utf8', 20, 20 + bytes.readUInt32LE(12)));
  };
  const stock = readModel(stockUrl);
  for (const [supplierVariant, slug, materialName] of finishes) {
    const configuredChair = { ...chair, supplierVariant };
    const url = `/furniture/studio-modern-arm-chair-01-${slug}.glb`;
    expect(furnitureModelUrl(configuredChair)).toBe(url);
    expect(furnitureModelFit(configuredChair)).toEqual(furnitureModelFit(chair));

    const variant = readModel(url);
    expect(variant.accessors).toEqual(stock.accessors);
    expect(variant.materials.slice(0, stock.materials.length)).toEqual(stock.materials);
    expect(variant.meshes[0].primitives[0]).toEqual(stock.meshes[0].primitives[0]);
    const key = 'KHR_materials_variants';
    expect(variant.extensions[key].variants).toEqual([{ name: supplierVariant }]);
    const [selection] = variant.meshes[0].primitives[1].extensions[key].mappings;
    expect(selection.variants).toEqual([0]);
    const fabric = variant.materials[selection.material];
    expect(fabric.name).toBe(materialName);
    expect(fabric.pbrMetallicRoughness.metallicFactor).toBe(0);
    expect(fabric.normalTexture.scale ?? 1).toBeGreaterThan(0);
    const transform = 'KHR_texture_transform';
    const repeat = fabric.normalTexture.extensions[transform].scale;
    expect(fabric.pbrMetallicRoughness.baseColorTexture.extensions[transform].scale).toEqual(repeat);
    expect(fabric.pbrMetallicRoughness.metallicRoughnessTexture.extensions[transform].scale).toEqual(repeat);
  }
});
