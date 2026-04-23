import { describe, expect, it } from 'vitest';
import type { CatalogItem, Module } from '@lamna/types';
import { applyCatalogModuleDefaults, catalogDropModuleStyle } from './catalogPlacement.js';

const baseMod = (): Module => ({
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
  material: 'mdf-18',
});

describe('applyCatalogModuleDefaults', () => {
  it('merges face finish and edge bands from catalog item', () => {
    const item = {
      type: 'base',
      name: 'X',
      defaultWidth: 600,
      defaultHeight: 720,
      defaultDepth: 580,
      defaultThick: 18,
      defaultShelves: 0,
      defaultDrawers: 0,
      defaultFaceFinish: { front: 'melamine-white' },
      defaultEdgeBands: { front: 'pvc-2mm' },
    } as CatalogItem;
    const m = applyCatalogModuleDefaults(item, baseMod());
    expect(m.faceFinish?.front).toBe('melamine-white');
    expect(m.edgeBands?.front).toBe('pvc-2mm');
  });

  it('is a no-op when catalog has no defaults', () => {
    const item = {
      type: 'base',
      name: 'X',
      defaultWidth: 600,
      defaultHeight: 720,
      defaultDepth: 580,
      defaultThick: 18,
      defaultShelves: 0,
      defaultDrawers: 0,
    } as CatalogItem;
    const m = applyCatalogModuleDefaults(item, baseMod());
    expect(m.faceFinish).toBeUndefined();
    expect(m.edgeBands).toBeUndefined();
  });

  it('seeds customParameterValues from moduleParameters when missing', () => {
    const item = {
      type: 'custom',
      name: 'Param SKU',
      defaultWidth: 600,
      defaultHeight: 720,
      defaultDepth: 580,
      defaultThick: 18,
      defaultShelves: 0,
      defaultDrawers: 0,
      moduleParameters: [{ name: 'clearance', min: 0, max: 100, default: 40, unit: 'mm' }],
    } as CatalogItem;
    const m = applyCatalogModuleDefaults(item, baseMod());
    expect(m.customParameterValues?.clearance).toBe(40);
  });
});

describe('catalogDropModuleStyle', () => {
  it('prefers K&W style over catalog defaultDoorStyle', () => {
    const item = { defaultDoorStyle: 'glass' } as CatalogItem;
    const kw = { moduleId: 'm1', doorStyle: 'shaker' as const };
    expect(catalogDropModuleStyle(item, 'm1', kw)).toEqual(kw);
  });

  it('falls back to catalog defaultDoorStyle', () => {
    const item = { defaultDoorStyle: 'raised' } as CatalogItem;
    expect(catalogDropModuleStyle(item, 'm9', undefined)).toEqual({
      moduleId: 'm9',
      doorStyle: 'raised',
    });
  });
});
