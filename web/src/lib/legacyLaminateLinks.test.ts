import { describe, expect, it } from 'vitest';
import { panelFinishKey, panelsOf } from '@lamna/parametric';
import { SpaceSchema } from '@lamna/types';
import { legacyLaminateLinks } from './legacyLaminateLinks';

const merino = { id: 3, name: 'MERINO 14540 SF' };

function roomWithWardrobe() {
  const room = SpaceSchema.parse({
    id: 'bedroom', name: 'Bedroom', walls: [], modules: [
      { id: 'unit', type: 'base', x: 120, y: 120, width: 1300, depth: 520,
        height: 2320, material: 'Merino  14540 SF', thick: 18,
        hingedShutterCount: 2, shelves: 2, drawers: 0 },
    ],
  });
  const unit = room.modules[0]!;
  const sides = panelsOf(unit);
  const fronts = sides.filter(panel => panel.frontKey).map(panelFinishKey);
  const left = panelFinishKey(sides.find(panel => panel.role === 'side-L')!);
  const right = panelFinishKey(sides.find(panel => panel.role === 'side-R')!);
  unit.panelMaterials = {
    [fronts[0]!]: { outer: merino },
    [left]: { core: 'BWP Plywood', edgeBandCode: 'C1' },
    [right]: { outer: null, core: 'HDHMR' },
  };
  return { room, unit, left, right, fronts };
}

describe('legacyLaminateLinks', () => {
  it('links exact names through the existing catalogue ID and preserves protected finish and stock choices', () => {
    const { room, unit, left, right, fronts } = roomWithWardrobe();
    const [suggestion] = legacyLaminateLinks(room);
    expect(suggestion?.names).toEqual([merino.name]);
    expect(suggestion?.panelMaterials[left]).toEqual({ outer: merino, core: 'BWP Plywood', edgeBandCode: 'C1' });
    expect(suggestion?.panelMaterials[right]).toEqual({ outer: null, core: 'HDHMR' });
    expect(suggestion?.panelMaterials[fronts[0]!]).toEqual({ outer: merino });
    expect(unit.panelMaterials?.[left]?.outer).toBeUndefined();
    unit.panelMaterials = suggestion?.panelMaterials;
    expect(legacyLaminateLinks(room)).toEqual([]);
  });

  it('leaves ambiguous names, inner-only finishes, and unmatched names alone', () => {
    const { room, unit, left, fronts } = roomWithWardrobe();
    unit.panelMaterials![fronts[1]!] = { outer: { ...merino, id: 4 } };
    expect(legacyLaminateLinks(room)).toEqual([]);
    unit.panelMaterials![fronts[1]!] = { outer: merino };
    unit.panelMaterials![left] = { inner: merino };
    const [suggestion] = legacyLaminateLinks(room);
    expect(suggestion?.panelMaterials[left]).toEqual({ inner: merino });
    unit.material = 'Merino 14541 SF';
    expect(legacyLaminateLinks(room)).toEqual([]);
  });
});
