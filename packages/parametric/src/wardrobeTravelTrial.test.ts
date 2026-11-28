import { describe, expect, it } from 'vitest';
import type { Module } from '@lamna/types';
import { slidingLeafTravel, slidingWardrobeLayout } from './carcassConstruction.js';
import { moduleToCutlist } from './engine.js';

describe('wardrobe travel trial', () => {
  it('issues a shutter for each leaf and keeps the travel inside the opening', () => {
    const wardrobe: Module = {
      id: 'robe', type: 'base', x: 0, y: 0, width: 2400, height: 2400, depth: 600, thick: 18,
      shelves: 2, drawers: 0, material: 'White',
      catalogItemId: 'built-in:cab:ws-3t-2400x2400x600-3t',
      slidingFront: { systemSku: 'TRACK-TRIAL', doorCount: 3, overlapMm: 20, trackClearanceMm: 4 },
    };
    const layout = slidingWardrobeLayout(wardrobe);
    expect(layout).toBeDefined();
    const issued = moduleToCutlist(wardrobe).filter(row => row.panel.startsWith('Sliding shutter'));
    expect(issued).toHaveLength(layout!.leaves.length);
    issued.forEach((row, index) => {
      expect(row.width).toBeCloseTo(layout!.leaves[index]!.width, 3);
    });
    const travel = slidingLeafTravel(layout!, 0);
    expect(travel.max).toBeGreaterThan(400);
    const leaf = layout!.leaves[0]!;
    expect(leaf.x + travel.max + leaf.width / 2).toBeLessThanOrEqual(layout!.opening / 2 + 1);
  });
});
