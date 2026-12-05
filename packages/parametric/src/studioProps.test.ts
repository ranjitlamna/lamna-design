import { existsSync, readFileSync } from 'node:fs';
import { expect, it } from 'vitest';
import { BUILTIN_CATALOG_TAXONOMY } from './builtInCatalog.js';
import { DECOR_SEED } from './decorCatalog.js';
import { catalogThumbWebPath } from './catalogThumbSlug.js';
import { builtInFurnitureModelUrl } from './furniture.js';
import { studioProps } from './studioProps.js';
import { floralModels } from './floralModels.js';
import { placeCatalogDecor } from './decorPlacement.js';
import type { Space } from '@lamna/types';

it('ships a loadable model and catalogue preview for every studio prop in a visible category', () => {
  const publicRoot = new URL('../../../web/public/', import.meta.url);
  const leaves = BUILTIN_CATALOG_TAXONOMY.flatMap(group => group.sections.flatMap(s => s.categories.map(c => c.slug)));
  expect(new Set(studioProps.map(prop => prop.id)).size).toBe(studioProps.length);
  for (const prop of studioProps) {
    expect(leaves, prop.name).toContain(prop.category);
    expect(DECOR_SEED.find(item => item.id === prop.id)?.name).toBe(prop.name);
    expect(Math.min(prop.width, prop.depth, prop.height)).toBeGreaterThan(0);
    const glb = readFileSync(new URL('.' + builtInFurnitureModelUrl(prop.id), publicRoot));
    expect(glb.toString('ascii', 0, 4), prop.name).toBe('glTF');
    expect(glb.readUInt32LE(8), prop.name).toBe(glb.length);
    expect(existsSync(new URL('.' + catalogThumbWebPath(prop.id), publicRoot)), prop.name).toBe(true);
  }
});

it('places flower arrangements on the supporting table at their catalogue dimensions', () => {
  const flowers = DECOR_SEED.filter(item => item.category === 'decor-flowers');
  const originalMaterials = new Set(floralModels.map(([slug]) => 'built-in:decor:'+slug));
  originalMaterials.delete('built-in:decor:studio-flowers-orchid');
  expect(flowers.length).toBeGreaterThanOrEqual(12);
  const room = { id:'studio', name:'Studio', walls:[], modules:[], decor:[] } as Space;
  const point={x:1800,y:2100};
  const table=placeCatalogDecor(DECOR_SEED.find(item=>item.id==='built-in:decor:table-coffee-rect')!,room,point,'table');
  for (const entry of flowers) {
    const placed=placeCatalogDecor(entry,{...room,decor:[table]},point,'arrangement');
    expect(placed.z).toBe(400);
    expect(placed.catalogModel?.defaultHeight).toBe(entry.defaultHeight);
    const model=builtInFurnitureModelUrl(placed.catalogItemId);
    expect(model).toMatch(/^\/furniture\/studio-flowers-.*\.glb$/);
    const glb=readFileSync(new URL('../../../web/public'+model,import.meta.url));
    const document=JSON.parse(glb.toString('utf8',20,20+glb.readUInt32LE(12)));
    const textured=document.materials.filter((material:{pbrMetallicRoughness?:{baseColorTexture?:unknown}})=>
      material.pbrMetallicRoughness?.baseColorTexture);
    // A scan can use a single photographic atlas for its entire plant.
    expect(textured.length,entry.name).toBeGreaterThanOrEqual(originalMaterials.has(placed.catalogItemId) ? 3 : 1);
    expect(document.images.every((image:{bufferView?:number})=>Number.isInteger(image.bufferView))).toBe(true);
  }
});
