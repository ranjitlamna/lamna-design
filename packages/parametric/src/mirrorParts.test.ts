import { expect, it } from 'vitest';
import { catalogFurnitureParts, furnitureModelUrl, supportsBackSilveredMirror } from './furniture.js';
import { DECOR_SEED } from './decorCatalog.js';

it.each(['round', 'rect', 'arch'])('renders the catalogue %s as a framed planar mirror', kind => {
  const catalogItemId = `built-in:decor:art-mirror-${kind}`;
  const catalog = DECOR_SEED.find(entry => entry.id === catalogItemId)!;
  const item = { id: 'mirror', catalogItemId, position: { x: 2000, y: 900 }, z: 120,
    scale: .8, orientation: 90, sizeFactors: { width: 1.2, height: .7, depth: 1 }, tint: '#9b7050' };
  const [frame, pane, ...rest] = catalogFurnitureParts(item);
  expect(rest).toEqual([]);
  expect(frame).toMatchObject({ yaw: Math.PI / 2, color: item.tint });
  expect(frame!.center[0]).toBe(2000);
  expect(frame!.center[1]).toBeCloseTo(120 + 1500 * .8 * .7);
  expect(frame!.center[2]).toBe(900);
  expect(frame!.size).toEqual([catalog.defaultWidth * (.8 * 1.2), catalog.defaultHeight * (.8 * .7), catalog.defaultDepth * .8]);
  expect(frame!.planarMirror).toBeUndefined();
  expect(pane).toMatchObject({ center: frame!.center, color: '#f2f2f2', metalness: 1, roughness: .008, planarMirror: true });
  expect(pane!.mesh!.positions.every((v, i) => i % 3 !== 2 || v === .4)).toBe(true);
  expect(frame!.mesh!.positions.every(v => Math.abs(v) <= .500001)).toBe(true);
  const pos = pane!.mesh!.positions;
  for (let i = 0; i < pos.length; i += 9) {
    const [x, y, , u, v, , a, b] = pos.slice(i, i + 9) as [number, number, number, number, number, number, number, number, number];
    expect((u - x) * (b - y) - (v - y) * (a - x)).toBeGreaterThan(0);
  }
  const outline = pane!.mesh!.indices.length / 3;
  expect(outline).toBe(kind === 'rect' ? 4 : kind === 'round' ? 64 : 35);
});

it('does not replace the supplier vanity mirror or turn picture frames into mirrors', () => {
  const base = { id: 'other', position: { x: 0, y: 0 }, z: 0, scale: 1, orientation: 0 };
  expect(furnitureModelUrl({ ...base, catalogItemId: 'built-in:decor:art-vanity-mirror' })).toBe('/furniture/oval-vanity-mirror.glb');
  const frame = catalogFurnitureParts({ ...base, catalogItemId: 'built-in:decor:art-frame-a4' });
  expect(frame).toHaveLength(1);
  expect(frame[0]!.mesh).toBeUndefined();
});

it('limits back-silvered treatment to the stock mirrored glass mesh', () => {
  const oval = { id: 'oval', catalogItemId: 'built-in:decor:art-vanity-mirror', position: { x: 0, y: 0 },
    z: 0, scale: 1, orientation: 0 };
  expect(supportsBackSilveredMirror(oval)).toBe(true);
  expect(supportsBackSilveredMirror({ ...oval, catalogItemId: 'built-in:decor:art-frame-a4' })).toBe(false);
  expect(supportsBackSilveredMirror({ ...oval, catalogModel: { name: 'Custom mirror', decorKind: 'art',
    modelUrl: '/furniture/other-mirror.glb', defaultWidth: 640, defaultHeight: 900, defaultDepth: 30 } })).toBe(false);
});

it.each(['round', 'rect', 'arch'])('builds an enclosed back-silvered pane for the stock %s', kind => {
  const item = { id: 'mirror', catalogItemId: `built-in:decor:art-mirror-${kind}`,
    position: { x: 2000, y: 900 }, z: 120, scale: .8, orientation: 90 };
  expect(supportsBackSilveredMirror(item)).toBe(true);
  for (const depth of [1, .4]) {
    const sized = { ...item, sizeFactors: { width: 1.2, height: .7, depth } };
    const [originalFrame, originalPane] = catalogFurnitureParts(sized);
    const [frame, pane] = catalogFurnitureParts({ ...sized, mirrorConstruction: 'back-silvered' });
    expect(frame).toEqual(originalFrame);
    expect(pane).toMatchObject({ center: originalPane!.center, size: originalPane!.size, planarMirror: true, backSilveredMirror: true });
    const { positions, indices } = pane!.mesh!;
    const depths = positions.filter((_, i) => i % 3 === 2);
    expect(Math.max(...depths)).toBe(.4);
    expect(Math.min(...depths)).toBeGreaterThan(.24);
    expect((.4 - Math.min(...depths)) * pane!.size[2]).toBeCloseTo(Math.min(3, .14 * pane!.size[2]));
    const edges = new Map<string, [number, number]>();
    for (let i = 0; i < indices.length; i += 3) {
      for (let j = 0; j < 3; j++) {
        const a = indices[i + j]!, b = indices[i + (j + 1) % 3]!;
        const key = [Math.min(a, b), Math.max(a, b)].join(',');
        const tally = edges.get(key) ?? [0, 0];
        tally[a < b ? 0 : 1]++;
        edges.set(key, tally);
      }
    }
    for (const tally of edges.values()) expect(tally).toEqual([1, 1]);
  }
});