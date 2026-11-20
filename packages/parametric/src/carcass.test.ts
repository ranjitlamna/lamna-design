import { describe, expect, it } from 'vitest';
import { buildStandardCarcass, carcassStats } from './carcass.js';

describe('buildStandardCarcass', () => {
  const base = { width: 600, height: 720, depth: 580, thick: 18, material: 'MDF18' };

  it('emits the carcass plus a shutter for a plain box (no shelves, no drawers)', () => {
    const panels = buildStandardCarcass(base);
    expect(panels).toHaveLength(6);
    expect(panels.map((p) => p.type).sort()).toEqual(['back', 'bottom', 'left', 'right', 'shutter', 'top']);
    const back = panels.find((p) => p.type === 'back');
    expect(back?.thick).toBe(8);
    expect(back?.width).toBe(600 - 36);
    expect(back?.length).toBe(720 - 36);
  });

  it('cuts a 500 mm shelf in a 560 mm carcass', () => {
    const panels = buildStandardCarcass({ ...base, depth: 560, shelves: 1 });
    const shelf = panels.find((p) => p.type === 'shelf');
    expect(shelf?.length).toBe(500);
    expect(shelf?.width).toBe(600 - 36 - 1);
  });

  it('adds a shelf row with the requested copy count', () => {
    const panels = buildStandardCarcass({ ...base, shelves: 3 });
    const shelf = panels.find((p) => p.type === 'shelf');
    expect(shelf).toBeDefined();
    expect(shelf!.copies).toBe(3);
  });

  it('adds drawer fronts banded on all four edges', () => {
    const panels = buildStandardCarcass({ ...base, drawers: 2, drawerHeight: 140 });
    const drawer = panels.find((p) => p.type === 'drawer_front');
    expect(drawer).toBeDefined();
    expect(drawer!.copies).toBe(2);
    expect(drawer!.f).toContain('front');
    expect(drawer!.l).toContain('left');
    expect(panels.find((p) => p.type === 'drawer_side')?.copies).toBe(4);
    expect(panels.find((p) => p.type === 'drawer_bottom')?.thick).toBe(8);
  });

  it('throws when drawers overflow the interior height', () => {
    expect(() =>
      buildStandardCarcass({ ...base, drawers: 6, drawerHeight: 200 })
    ).toThrow(/exceed interior height/i);
  });

  it('throws on physically impossible inputs', () => {
    expect(() => buildStandardCarcass({ ...base, width: 30 })).toThrow(/width must exceed/i);
    expect(() => buildStandardCarcass({ ...base, depth: 10 })).toThrow(/depth must exceed/i);
  });

  it('carcassStats sums copies and area', () => {
    const panels = buildStandardCarcass({ ...base, shelves: 2 });
    const s = carcassStats(panels);
    expect(s.count).toBeGreaterThanOrEqual(panels.length);
    expect(s.areaSqm).toBeGreaterThan(0);
  });
});
