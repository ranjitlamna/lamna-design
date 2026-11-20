import { describe, expect, it } from 'vitest';
import type { Module } from '@lamna/types';
import { moduleToCustomModuleDraft, snapshotCutlistSignature } from './moduleCatalogSnapshot';

const mod: Module = {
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
  faceFinish: { front: 'Walnut Veneer' },
};

describe('moduleCatalogSnapshot (K1)', () => {
  it('drafts a CustomModule with carcass panels and instance dims', () => {
    const draft = moduleToCustomModuleDraft(mod, 'My base 600');
    expect(draft.name).toBe('My base 600');
    expect(draft.defaultWidth).toBe(600);
    expect(draft.panels.length).toBeGreaterThan(3);
    expect(draft.panels.some((p) => p.name === 'Left Panel')).toBe(true);
  });

  it('cutlist signature is stable for the same module', () => {
    expect(snapshotCutlistSignature(mod)).toBe(snapshotCutlistSignature({ ...mod }));
  });
});
