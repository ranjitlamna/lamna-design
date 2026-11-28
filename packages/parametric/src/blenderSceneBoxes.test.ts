import { describe, expect, it } from 'vitest';
import type { Module } from '@lamna/types';
import { looseRecordToModule, moduleToBlenderBoxes } from './blenderSceneBoxes.js';

const base: Module = {
  id: 'm1',
  type: 'base',
  x: 0,
  y: 0,
  width: 600,
  height: 720,
  depth: 580,
  thick: 18,
  shelves: 1,
  drawers: 0,
  material: 'White Laminate',
};

describe('moduleToBlenderBoxes', () => {
  it('places a triangular finish on its rotated shutter and retains its door-relative texture coordinates', () => {
    const mod: Module = { ...base, shutterFace: { regions: [{ id: 'triangle', kind: 'inlay', finishId: 'Cherry inlay',
      poly: [{ x: 0, y: 0 }, { x: 0.5, y: 0 }, { x: 0, y: 1 }] }] } };
    const meshAt = (orientation: number) => moduleToBlenderBoxes({ ...mod, orientation })
      .find(box => box.materialName === 'Cherry inlay')!.geometry!;
    const flat = meshAt(0);
    const turned = meshAt(90);
    expect(turned).toMatchObject({ uv: [0, 0, 0.5, 0, 0, 1] });
    expect(turned.index).toHaveLength(3);
    for (let i = 0; i < flat.positions.length; i += 3) {
      expect(turned.positions[i]).toBeCloseTo(-flat.positions[i + 2]!);
      expect(turned.positions[i + 1]).toBeCloseTo(flat.positions[i + 1]!);
      expect(turned.positions[i + 2]).toBeCloseTo(flat.positions[i]!);
    }
  });
  it('keeps the implicit top and recessed plinth out of an L-corner notch', () => {
    const m = { ...base, type: 'corner' as const, width: 1050, depth: 900, orientation:90,
      catalogItemId:'pack:kcorn-base-L-900', faceFinish:{front:'walnut',top:'white'} };
    const boxes = moduleToBlenderBoxes(m);
    const tops = boxes.filter(b => b.materialName === 'countertop');
    expect(tops.map(b => [b.width,b.depth])).toEqual([[1050,580],[580,320]]);
    expect(boxes.filter(b => b.materialName === 'skirting')).toHaveLength(0);
    expect(boxes.some(b => b.materialName === 'walnut')).toBe(true);
    expect(moduleToBlenderBoxes(m,undefined,false).some(b=>b.materialName==='countertop')).toBe(false);
  });

  it('keeps the specified stainless material on the five corner skirting boards for the render worker', () => {
    const m = looseRecordToModule({ ...base, type:'corner', width:1050, depth:900,
      catalogItemId:'pack:kcorn-base-L-900', skirtingSpec:{material:'ss-finish',thicknessMm:12} });
    expect(moduleToBlenderBoxes(m).filter(b=>b.materialName==='ss-finish')).toHaveLength(5);
  });

  it('emits one box per panelsOf solid, not a single AABB', () => {
    const boxes = moduleToBlenderBoxes(base);
    expect(boxes.length).toBeGreaterThan(4);
    const left = boxes.find((b) => Math.abs(b.width - 18) < 0.5 && Math.abs(b.height - 720) < 0.5);
    expect(left).toBeTruthy();
    // 12 mm tile + 100 mm skirting + carcass centre.
    expect(left!.y).toBe(472);
    const shelf = boxes.find((b) => Math.abs(b.height - 18) < 0.5 && Math.abs(b.width - 564) < 2);
    expect(shelf).toBeTruthy();
    expect(shelf!.y).toBeDefined();
  });

  it('keeps the side panels inside the module footprint', () => {
    const boxes = moduleToBlenderBoxes(base);
    const sides = boxes.filter((b) => Math.abs(b.width - 18) < 0.5 && b.height > 400);
    expect(sides.length).toBeGreaterThanOrEqual(2);
    for (const side of sides) {
      expect(side.x).toBeGreaterThanOrEqual(-0.5);
      expect(side.x + side.width).toBeLessThanOrEqual(base.width + 0.5);
      expect(side.z).toBeGreaterThanOrEqual(-0.5);
      expect(side.z + side.depth).toBeLessThanOrEqual(base.depth + 0.5);
    }
  });

  it('retains a floor-sitting rectangular mass when a legacy profile is empty', () => {
    const boxes = moduleToBlenderBoxes({
      ...base,
      type: 'massing',
      massingProfile: { kind: 'polygon', uvPoints: [] },
    });
    expect(boxes).toHaveLength(1);
    expect(boxes[0]!.width).toBe(600);
    expect(boxes[0]!.height).toBe(720);
    expect(boxes[0]!.y).toBeUndefined();
  });
});

describe('rotated assembly stack', () => {
  it('keeps the top and recessed plinth over a cabinet facing the opposite wall', () => {
    const b = moduleToBlenderBoxes({ ...base, orientation: 180, x: 3000, y: 2000, skirtingSpec: { material: 'Black plinth', thicknessMm: 15 } });
    const top = b.find(x => x.materialName === 'countertop')!;
    expect(top.x).toBeCloseTo(2400);
    expect(top.z).toBeCloseTo(1420);
    const skirts = b.filter(x => x.materialName === 'Black plinth');
    expect(skirts).toHaveLength(4);
    expect(skirts.every(x => Math.min(x.width, x.depth) === 15)).toBe(true);
    expect(Math.max(...skirts.map(s => s.z + s.depth))).toBeCloseTo(2000);
    expect(b.some(x => x.materialName === 'skirting')).toBe(false);
  });
});
