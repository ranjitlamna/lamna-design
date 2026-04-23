import { describe, expect, it } from 'vitest';
import { buildStandardCarcass, carcassStats } from './carcass.js';

describe('buildStandardCarcass', () => {
  const base = { width: 600, height: 720, depth: 580, thick: 18, material: 'MDF18' };

  it('emits 5 panels for a plain box (no shelves, no drawers)', () => {
    const panels = buildStandardCarcass(base);
    expect(panels).toHaveLength(5);
    expect(panels.map((p) => p.type).sort()).toEqual(['back', 'bottom', 'left', 'right', 'top']);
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
