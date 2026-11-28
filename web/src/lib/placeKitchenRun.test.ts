import { describe, expect, it } from 'vitest';
import type { Space } from '@lamna/types';
import { placeKitchenRunInRoom, wideRunGapPrompt } from './placeKitchenRun';

const room: Space = {
  id: 'r1',
  name: 'Kitchen',
  walls: [{ id: 'w1', start: { x: 0, y: 0 }, end: { x: 4800, y: 0 }, thickness: 100, height: 2700 }],
  modules: [],
  doors: [],
  windows: [],
};

describe('placeKitchenRunInRoom', () => {
  it('returns full kit modules on horizontal wall', () => {
    const result = placeKitchenRunInRoom(room, undefined);
    expect(result).not.toBeNull();
    expect(result!.modules.length).toBeGreaterThanOrEqual(8);
    expect(result!.summary).toContain('tall');
    expect(result!.summary).toContain('loft');
  });

  it('places run on vertical wall span (rev 13 P0)', () => {
    const vertical: Space = {
      ...room,
      walls: [{ id: 'w1', start: { x: 0, y: 0 }, end: { x: 0, y: 4800 }, thickness: 100, height: 2700 }],
    };
    const result = placeKitchenRunInRoom(vertical, undefined);
    expect(result).not.toBeNull();
    expect(result!.modules.length).toBeGreaterThanOrEqual(8);
  });

  it('returns null without usable wall span', () => {
    const tiny: Space = {
      ...room,
      walls: [{ id: 'w1', start: { x: 0, y: 0 }, end: { x: 0, y: 800 }, thickness: 100, height: 2700 }],
    };
    expect(placeKitchenRunInRoom(tiny, undefined)).toBeNull();
  });

  it('asks before committing a run with 425 mm gaps', () => {
    const modules = Array.from({ length: 15 }, (_, i) => ({ id: `m${i}` }));
    const prompt = wideRunGapPrompt({ modules: modules as never, summary: '', gapMm: 425 });
    expect(prompt).toContain('15');
    expect(prompt).toContain('425');
    expect(wideRunGapPrompt({ modules: [], summary: '', gapMm: 18 })).toBeNull();
  });
});
