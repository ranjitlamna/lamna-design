import { describe, expect, it } from 'vitest';
import { catalogModuleViewport } from './catalogViewport';

describe('catalogModuleViewport (M6)', () => {
  it('uses panelsOf for catalog carcass even when a GLB URL exists', () => {
    expect(
      catalogModuleViewport({
        moduleType: 'base',
        exploded: 0,
        modelUrl: 'https://cdn.example.com/base.glb',
      })
    ).toBe('panelsOf');
  });

  it('keeps GLB only when displayOnlyModel is set and not exploded', () => {
    expect(
      catalogModuleViewport({
        moduleType: 'base',
        exploded: 0,
        modelUrl: 'https://cdn.example.com/base.glb',
        displayOnlyModel: true,
      })
    ).toBe('glb');
    expect(
      catalogModuleViewport({
        moduleType: 'base',
        exploded: 1,
        modelUrl: 'https://cdn.example.com/base.glb',
        displayOnlyModel: true,
      })
    ).toBe('panelsOf');
  });

  it('keeps massing on the massing path (not a fake 5-panel carcass)', () => {
    expect(
      catalogModuleViewport({
        moduleType: 'massing',
        exploded: 0,
        modelUrl: 'https://cdn.example.com/blob.glb',
      })
    ).toBe('massing');
  });

  it('uses import mesh when CSG soup is stored on the module', () => {
    expect(
      catalogModuleViewport({
        moduleType: 'base',
        exploded: 0,
        modelUrl: 'https://cdn.example.com/base.glb',
        hasImportMesh: true,
      })
    ).toBe('importMesh');
  });
});
