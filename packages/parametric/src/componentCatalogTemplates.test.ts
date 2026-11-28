import { describe, expect, it } from 'vitest';
import { BUILTIN_CATALOG } from './builtInCatalog.js';
import { componentCatalogTemplates } from './componentCatalogTemplates.js';
import { applyCatalogModuleDefaults } from './catalogPlacement.js';
import { panelsOf } from './panelsOf.js';
import type { Module } from '@lamna/types';

describe('component catalogue templates', () => {
  const visible = componentCatalogTemplates(BUILTIN_CATALOG);
  const shelf = visible.filter(item => item.category === 'kitchen-base' && item.subCategory === 'Shelf units');

  it('shows three shelf-unit configurations and retains distinct fitted options', () => {
    expect(shelf.map(item => [item.name, item.defaultWidth, item.defaultHeight, item.defaultDepth])).toEqual([
      ['1 shutter, 1 shelf', 600, 720, 580],
      ['2 shutters, 1 shelf', 900, 720, 580],
      ['Blind corner, 1 shelf', 900, 720, 580],
    ]);
    expect(visible.filter(item => item.id?.startsWith('built-in:cab:kbase-3dr-'))).toHaveLength(1);
    expect(visible.filter(item => item.id?.startsWith('built-in:cab:kpull-cargo-'))).toHaveLength(3);
    expect(BUILTIN_CATALOG.some(item => item.id === 'built-in:cab:kbase-1d-300x720x580-1d')).toBe(true);
  });

  it('keeps the chosen shutter count after resizing across the automatic width threshold', () => {
    const base: Module = {
      id: 'cab', x: 0, y: 0, type: 'base', width: 600, height: 720, depth: 580, thick: 18,
      shelves: 1, drawers: 0, material: 'White Laminate',
    };
    const first = applyCatalogModuleDefaults(shelf[0]!, base);
    const second = applyCatalogModuleDefaults(shelf[1]!, base);
    expect(panelsOf({ ...first, width: 900 }).filter(panel => panel.role === 'shutter')).toHaveLength(1);
    expect(panelsOf({ ...second, width: 700 }).filter(panel => panel.role === 'shutter')).toHaveLength(2);
    expect(panelsOf({ ...base, width: 900 }).filter(panel => panel.role === 'shutter')).toHaveLength(2);
  });
});
