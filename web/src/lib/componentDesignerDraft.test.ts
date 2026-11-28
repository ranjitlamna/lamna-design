import { describe, expect, it } from 'vitest';
import { buildCarcassParamEnv, panelsOf, resolveAllPanels } from '@lamna/parametric';
import {
  draftToCustomModule,
  solidIdToDraftIndex,
  type ComponentDesignerDraft,
} from './componentDesignerDraft';

const draft: ComponentDesignerDraft = {
  name: 'Wardrobe',
  width: 900,
  height: 2100,
  depth: 600,
  thick: 18,
  shelves: 2,
  drawers: 0,
  drawerHeight: 150,
  material: 'BWR Ply',
  parameters: [],
  panels: [
    {
      id: 'p-left',
      type: 'left',
      name: 'Left Panel',
      copies: 1,
      thick: 18,
      width: 600,
      length: 2100,
      material: 'BWR Ply',
      f: '',
      b: '',
      l: '',
      r: '',
    },
    {
      id: 'p-shelf',
      type: 'shelf',
      name: 'Shelf',
      copies: 2,
      thick: 18,
      width: 864,
      length: 582,
      material: 'BWR Ply',
      f: '',
      b: '',
      l: '',
      r: '',
    },
  ],
};

describe('draftToCustomModule', () => {
  it('stamps customPanelsRaw so panelsOf matches resolved draft (no GLB)', () => {
    const mod = draftToCustomModule(draft, { mid: 1100 }, 'cd-1');
    expect(mod.type).toBe('custom');
    expect(mod.customPanelsRaw).toEqual(draft.panels);
    expect(mod.customParameterValues).toEqual({ drawerHeight: draft.drawerHeight, mid: 1100 });

    const env = buildCarcassParamEnv({
      width: draft.width,
      height: draft.height,
      depth: draft.depth,
      thick: draft.thick,
      shelves: draft.shelves,
      drawers: draft.drawers,
      drawerHeight: draft.drawerHeight,
    });
    const resolved = resolveAllPanels(draft.panels, env);
    const expected = resolved.reduce((n, p) => n + (p.copies || 1), 0);
    expect(panelsOf(mod)).toHaveLength(expected);
  });

  it('maps solid id back to draft row, including copy suffix', () => {
    expect(solidIdToDraftIndex('p-shelf#1', draft.panels)).toBe(1);
    expect(solidIdToDraftIndex('p-left', draft.panels)).toBe(0);
    expect(solidIdToDraftIndex('missing', draft.panels)).toBe(-1);
  });
});
