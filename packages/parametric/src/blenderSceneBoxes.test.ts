import { describe, expect, it } from 'vitest';
import type { Module } from '@lamna/types';
import { moduleToBlenderBoxes } from './blenderSceneBoxes.js';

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

  it('keeps massing as a single floor-sitting AABB', () => {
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
