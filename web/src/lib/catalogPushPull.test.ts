import { describe, expect, it } from 'vitest';
import { catalogFacePushPullEnabled, panelSolidsToMergedBoxSpecs } from './catalogPushPull';

describe('D9 catalog face push/pull', () => {
  it('enables on panelsOf when massing tool + not exploded', () => {
    expect(
      catalogFacePushPullEnabled({ viewportMode: 'panelsOf', massingTool: true, exploded: 0 })
    ).toBe(true);
  });

  it('stays off when exploded or wrong tool', () => {
    expect(
      catalogFacePushPullEnabled({ viewportMode: 'panelsOf', massingTool: true, exploded: 1 })
    ).toBe(false);
    expect(
      catalogFacePushPullEnabled({ viewportMode: 'panelsOf', massingTool: false, exploded: 0 })
    ).toBe(false);
  });

  it('converts panel solids to merged box specs in metres', () => {
    const specs = panelSolidsToMergedBoxSpecs([
      { origin: [0, 9, 0], boxSize: [600, 18, 580] },
    ]);
    expect(specs).toHaveLength(1);
    expect(specs[0]!.originM[0]).toBe(0);
    expect(specs[0]!.originM[1]).toBeCloseTo(0.009, 10);
    expect(specs[0]!.originM[2]).toBe(0);
    expect(specs[0]!.sizeM[0]).toBeCloseTo(0.6, 10);
    expect(specs[0]!.sizeM[1]).toBeCloseTo(0.018, 10);
    expect(specs[0]!.sizeM[2]).toBeCloseTo(0.58, 10);
  });
});
