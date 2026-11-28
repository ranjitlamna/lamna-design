import { describe, expect, it } from 'vitest';
import type { DesignState } from '@lamna/types';
import { newlyPlacedCatalogIds } from './catalog-placement.js';

const item = 'cat-retired';

function state(modules: Array<{ id: string; catalogItemId?: string }>): DesignState {
  return {
    designName: 'Placement',
    rooms: [{
      id: 'room-1',
      name: 'Kitchen',
      walls: [],
      doors: [],
      windows: [],
      modules: modules.map((mod) => ({
        id: mod.id,
        type: 'base' as const,
        x: 0,
        y: 0,
        width: 600,
        height: 720,
        depth: 580,
        thick: 18,
        material: 'White',
        shelves: 1,
        drawers: 0,
        ...(mod.catalogItemId ? { catalogItemId: mod.catalogItemId } : {}),
      })),
    }],
  };
}

describe('newly placed catalog ids', () => {
  it('allows a module that was already placed and refuses a new, duplicated, or swapped id', () => {
    const previous = state([{ id: 'kept', catalogItemId: item }]);
    expect(newlyPlacedCatalogIds(previous, previous)).toEqual([]);
    expect(newlyPlacedCatalogIds(previous, state([
      { id: 'kept', catalogItemId: item },
      { id: 'placed', catalogItemId: item },
    ]))).toEqual([item]);
    expect(newlyPlacedCatalogIds(previous, state([
      { id: 'kept', catalogItemId: item },
      { id: 'copy-a', catalogItemId: item },
      { id: 'copy-b', catalogItemId: item },
    ]))).toEqual([item]);
    expect(newlyPlacedCatalogIds(previous, state([
      { id: 'kept', catalogItemId: 'cat-other' },
    ]))).toEqual(['cat-other']);
  });
});
