import type { DecorInstance, Module, Space, WardrobeInternal } from '@lamna/types';
import { describe, expect, it } from 'vitest';
import { moduleToBlenderBoxes } from './blenderSceneBoxes.js';
import { furnitureModelFit, furnitureModelUrl } from './furniture.js';
import { wardrobeGarmentPlacement } from './wardrobeGarmentPlacement.js';
import { wardrobeHookGeometry } from './wardrobeHookGeometry.js';
import { modulePlanCenter } from './worktop.js';

const cabinet: Module = {
  id: 'wardrobe', type: 'base', x: 1000, y: 800, width: 740, depth: 620,
  height: 2280, thick: 18, drawers: 0, shelves: 0, material: 'Walnut',
};
const rail: WardrobeInternal = {
  id: 'rail', moduleId: cabinet.id, kind: 'hanger-rod', anchor: 'shutter',
  u: 0, v: 0, width: 740, height: 2000, rodHeightFromBottomMm: 1400, rodDiameterMm: 25,
};
const space = (module: Module, insert: WardrobeInternal) =>
  ({ modules: [module], wardrobeInternals: [insert] }) as Space;
const coat: DecorInstance = {
  id: 'coat', catalogItemId: 'built-in:decor:studio-hanging-wool-coat',
  position: modulePlanCenter(cabinet), z: 850, orientation: 52, scale: .61,
};

describe('wardrobe garment placement', () => {
  it.each([[0, 25], [90, 25], [180, 20]])('seats a scaled coat on the exported rail at %s degrees and %s mm diameter', (rotation, diameter) => {
    const module = { ...cabinet, orientation: rotation };
    const insert = { ...rail, rodDiameterMm: diameter };
    const angle = rotation * Math.PI / 180;
    const center = modulePlanCenter(module);
    const item = {
      ...coat, orientation: coat.orientation - rotation,
      position: { x: center.x - 60 * Math.sin(angle), y: center.y + 60 * Math.cos(angle) },
    };
    const result = wardrobeGarmentPlacement(space(module, insert), item)!;
    expect(result).toBeDefined();
    const deltaAlong = (result.position.x - item.position.x) * Math.cos(angle) +
      (result.position.y - item.position.y) * Math.sin(angle);
    expect(deltaAlong).toBeCloseTo(0, 7);
    const box = moduleToBlenderBoxes(module, undefined, true, [insert]).find(part => part.wardrobeRail)!;
    const railX = box.x + box.width / 2, railY = box.z + box.depth / 2;
    const fit = furnitureModelFit(item)!;
    const yaw = item.orientation * Math.PI / 180;
    const clearances = wardrobeHookGeometry[furnitureModelUrl(item)!]!.map(([x, y, z]) => {
      const px = result.position.x + x * fit.width * Math.cos(yaw) + y * fit.depth * Math.sin(yaw);
      const py = result.position.y - x * fit.width * Math.sin(yaw) + y * fit.depth * Math.cos(yaw);
      const radial = -(px - railX) * Math.sin(angle) + (py - railY) * Math.cos(angle);
      return Math.hypot(radial, result.z + z * fit.height - box.y!) - diameter / 2;
    });
    expect(Math.min(...clearances)).toBeGreaterThanOrEqual(0);
    expect(Math.min(...clearances)).toBeLessThan(.25);
    expect(wardrobeGarmentPlacement(space(module, insert), { ...item, ...result })).toEqual(result);
  });

  it('leaves unrelated furniture, hidden cabinets, and hooks beyond a rail end alone', () => {
    expect(wardrobeGarmentPlacement(space(cabinet, rail), { ...coat, catalogItemId: 'built-in:decor:acc-throw' })).toBeUndefined();
    expect(wardrobeGarmentPlacement(space({ ...cabinet, hidden: true }, rail), coat)).toBeUndefined();
    expect(wardrobeGarmentPlacement(space(cabinet, { ...rail, width: 20 }), coat)).toBeUndefined();
    expect(wardrobeGarmentPlacement(space(cabinet, { ...rail, rodDiameterMm: 30 }), coat)).toBeUndefined();
  });

  it.each(['studio-hanging-linen-shirt', 'studio-hanging-cardigan'])('finds the measured hook on %s', catalogId => {
    const garment = { ...coat, catalogItemId: 'built-in:decor:' + catalogId, orientation: 71, scale: .8 };
    expect(wardrobeGarmentPlacement(space(cabinet, rail), garment)?.z).toBeGreaterThan(800);
  });

  it('seats the longer pleated skirt lower on the same rail', () => {
    const garment = {
      ...coat, catalogItemId: 'built-in:decor:studio-hanging-pleated-skirt', orientation: 71, scale: .8,
    };
    const placement = wardrobeGarmentPlacement(space(cabinet, rail), garment);
    expect(placement?.z).toBeCloseTo(755.82, 1);
    expect(placement?.position.x).toBe(garment.position.x);
  });

  it('keeps the linen shirt on the same rail when selecting its textured finish', () => {
    const room = space(cabinet, rail);
    const shirt = { ...coat, catalogItemId: 'built-in:decor:studio-hanging-linen-shirt', orientation: 71, scale: .8 };
    const placement = wardrobeGarmentPlacement(room, shirt);
    expect(placement).toBeDefined();
    expect(wardrobeGarmentPlacement(room, { ...shirt, supplierVariant: 'Textured linen with pocket' })).toEqual(placement);
  });

  it('rejects a fit through a built-in shelf and keeps the clear rail available when the shelf is removed', () => {
    expect(wardrobeGarmentPlacement(space({ ...cabinet, shelves: 1 }, rail), coat)).toBeUndefined();
    expect(wardrobeGarmentPlacement(space(cabinet, rail), coat)).toBeDefined();
  });

  it('accounts for adjustable shelves in a rotated wardrobe and accepts a shelf placed below the garment', () => {
    const module = { ...cabinet, orientation: 90 };
    const garment = { ...coat, position: modulePlanCenter(module), orientation: coat.orientation - 90 };
    const shelf: WardrobeInternal = {
      id: 'shelf', moduleId: cabinet.id, kind: 'horizontal-partition',
      anchor: 'shutter', u: 0, v: 1000, width: 700, height: 18,
    };
    const room = space(module, rail);
    expect(wardrobeGarmentPlacement({ ...room, wardrobeInternals: [rail, shelf] }, garment)).toBeUndefined();
    expect(wardrobeGarmentPlacement({
      ...room, wardrobeInternals: [rail, { ...shelf, v: 500 }],
    }, garment)).toEqual(wardrobeGarmentPlacement(room, garment));
    expect(wardrobeGarmentPlacement({
      ...room, wardrobeInternals: [rail, { ...shelf, width: 65 }],
    }, garment)).toEqual(wardrobeGarmentPlacement(room, garment));
  });

  it('finds a rail for a newly placed garment at floor level', () => {
    const room = space(cabinet, rail);
    expect(wardrobeGarmentPlacement(room, { ...coat, z: 0 }))
      .toEqual(wardrobeGarmentPlacement(room, coat));
  });
});
