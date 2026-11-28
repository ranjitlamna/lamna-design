import { describe, expect, it } from 'vitest';
import type { Space } from '@lamna/types';
import { DEFAULT_PANEL_KEYWORDS } from './edge.js';
import { generateCutlistForRooms } from './engine.js';
import { buildSchedule } from './schedules.js';

function kitchen(width: number): Space {
  const run = width * 3;
  return {
    id: 'kitchen',
    name: 'Kitchen',
    doors: [],
    windows: [],
    walls: [
      { id: 'w1', start: { x: 0, y: 0 }, end: { x: run + 50, y: 0 }, height: 2700, thickness: 150 },
    ],
    modules: [
      { id: 'base', type: 'base', x: 0, y: 0, width, height: 720, depth: 580, thick: 18, shelves: 1, drawers: 0, material: 'White' },
      { id: 'wall', type: 'wall', x: width, y: 0, width, height: 720, depth: 350, thick: 18, shelves: 1, drawers: 0, material: 'White' },
      { id: 'corner', type: 'corner', x: width * 2, y: 0, width, height: 720, depth: 580, thick: 18, shelves: 1, drawers: 0, material: 'White' },
    ],
    fillers: [{ id: 'fil', position: { x: run, y: 0 }, width: 50, depth: 600, bottom: 0, top: 720, orientation: 0, material: 'White' }],
    worktops: [{
      id: 'wt',
      polygon: [{ x: 0, y: 0 }, { x: run, y: 0 }, { x: run, y: 600 }, { x: 0, y: 600 }],
      thickness: 20, topZ: 740, material: 'Quartz', edgeProfile: 'eased', overhang: 20,
    }],
  };
}

describe('full kitchen revision', () => {
  it('changes every cabinet family and keeps the filler when the run is widened', () => {
    const before = generateCutlistForRooms([kitchen(600)], DEFAULT_PANEL_KEYWORDS, true);
    const after = generateCutlistForRooms([kitchen(680)], DEFAULT_PANEL_KEYWORDS, true);
    expect(before.length).toBeGreaterThan(8);
    expect(after.length).toBe(before.length);
    for (const id of ['base', 'wall', 'corner']) {
      const prior = before.filter(row => row.moduleId === id).map(row => row.width).sort((a, b) => a - b);
      const next = after.filter(row => row.moduleId === id).map(row => row.width).sort((a, b) => a - b);
      expect(prior.length).toBeGreaterThan(0);
      expect(next.join(',')).not.toBe(prior.join(','));
    }
    const filler = after.filter(row => row.panel.toLowerCase().includes('filler') || row.moduleId === 'fil');
    expect(filler.length).toBeGreaterThan(0);
    expect(filler.every(row => row.width === 50 || row.length === 50)).toBe(true);
    const tops = buildSchedule({ kind: 'worktop', rooms: [kitchen(680)] });
    expect(tops.length).toBeGreaterThan(0);
    const priorTops = buildSchedule({ kind: 'worktop', rooms: [kitchen(600)] });
    expect(JSON.stringify(tops)).not.toBe(JSON.stringify(priorTops));
  });
});
