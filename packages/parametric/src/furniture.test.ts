import { expect, it } from 'vitest';
import { catalogFurnitureOutline, catalogFurnitureParts, furnitureSubject } from './furniture.js';
import { pointInPolygon } from './placementWarnings.js';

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
  expect(parts[0]).toMatchObject({ center: [800, 805, 400], size: [count === 2 ? 350 : count === 5 ? 900 : 600, 90, 510] });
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
