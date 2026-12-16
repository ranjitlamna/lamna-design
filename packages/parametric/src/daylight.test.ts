import { describe, expect, it } from 'vitest';
import { blenderSunFromDesignState, sunThroughWindow } from './daylight.js';

describe('blenderSunFromDesignState', () => {
  it('returns null when design has no sun or world geo', () => {
    expect(blenderSunFromDesignState({ rooms: [] })).toBeNull();
    expect(blenderSunFromDesignState(null)).toBeNull();
  });

  it('merges world lat/lon into sun for Blender azimuth/elevation', () => {
    const cfg = blenderSunFromDesignState({
      sun: { hour: 12, dayOfYear: 80, enabled: true },
      world: { lat: 40.7, lon: -74, northRotationDeg: 0 },
    });
    expect(cfg).not.toBeNull();
    expect(cfg!.azimuthDeg).toBeGreaterThanOrEqual(0);
    expect(cfg!.azimuthDeg).toBeLessThanOrEqual(360);
    expect(cfg!.elevationDeg).toBeGreaterThan(0);
    expect(cfg!.strength).toBeGreaterThan(0);
  });

  it('respects sun.enabled false', () => {
    expect(
      blenderSunFromDesignState({
        sun: { enabled: false, lat: 12, lon: 77 },
      })
    ).toMatchObject({ strength: 0 });
  });

  it('retains a zero-strength sun below the horizon so the renderer will not use a midday fallback', () => {
    expect(blenderSunFromDesignState({ sun: { hour: 0, enabled: true } })).toMatchObject({ strength: 0 });
  });
});

describe('sunThroughWindow', () => {
  const corners = [{ x: 0, y: 0 }, { x: 5000, y: 0 }, { x: 5000, y: 4000 }, { x: 0, y: 4000 }];
  const walls = corners.map((start, i) => ({
    id: 'wall-' + i, start, end: corners[(i + 1) % corners.length]!, height: 2700, thickness: 150,
  }));
  const windows = [{ id: 'win', wallId: 'wall-0', position: 1400, width: 1200, height: 1200, sillHeight: 900 }];

  it('casts sunlight from outside the selected opening into the room even when its wall is reversed', () => {
    expect(sunThroughWindow({ walls, windows }, 'win')).toEqual({ azimuthDeg: 180, elevationDeg: 28 });
    const reversed = walls.map(w => ({ ...w, start: w.end, end: w.start }));
    expect(sunThroughWindow({ walls: reversed, windows: [{ ...windows[0]!, position: 2400 }] }, 'win'))
      .toEqual({ azimuthDeg: 180, elevationDeg: 28 });
    expect(sunThroughWindow({ walls, windows: [{ ...windows[0]!, wallId: 'wall-1' }] }, 'win'))
      .toEqual({ azimuthDeg: 90, elevationDeg: 23 });
  });

  it('skips suggestions when the window is hidden or the room has no closed boundary', () => {
    expect(sunThroughWindow({ walls, windows: [{ ...windows[0]!, hidden: true }] }, 'win')).toBeUndefined();
    expect(sunThroughWindow({ walls: walls.slice(0, -1), windows }, 'win')).toBeUndefined();
  });

  it('aims from the window centre to a specific interior point', () => {
    const point = { x: 3000, y: 2000, height: 750 };
    const aim = sunThroughWindow({ walls, windows }, 'win', point)!;
    expect(aim.azimuthDeg).toBeCloseTo(180 + Math.atan2(1000, 2000) * 180 / Math.PI);
    expect(aim.elevationDeg).toBeCloseTo(Math.atan2(750, Math.hypot(1000, 2000)) * 180 / Math.PI);
    expect(sunThroughWindow({ walls, windows }, 'win', { ...point, y: -400 })).toBeUndefined();
    expect(sunThroughWindow({ walls, windows }, 'win', { ...point, height: 2000 })).toBeUndefined();
    expect(sunThroughWindow({ walls, windows }, 'win', { x: 4900, y: 160, height: 700 })).toBeUndefined();
  });

  it.each([0, 350])('aims through clear glazing beside crossing bars with arch rise %s', archRise => {
    const room = { walls, windows: [{ ...windows[0]!, glazingColumns: 2, glazingRows: 2,
      glazingBarWidth: 40, ...(archRise ? { archRise } : {}) }] };
    const point = { x: 2000, y: 2000, height: 750 };
    const aim = sunThroughWindow(room, 'win', point);
    expect(aim).toBeDefined();
    const azimuth = aim!.azimuthDeg * Math.PI / 180;
    const elevation = aim!.elevationDeg * Math.PI / 180;
    // Both applied bar faces sit within 15 mm of the pane centre.
    for (const y of [-15, 0, 15]) {
      const travel = (y - point.y) / Math.cos(azimuth);
      const x = point.x + Math.sin(azimuth) * travel;
      const h = point.height + Math.tan(elevation) * travel;
      expect(Math.abs(x - 2000)).toBeGreaterThan(20);
      expect(Math.abs(h - 1500)).toBeGreaterThan(20);
      expect(x).toBeGreaterThan(1425);
      expect(x).toBeLessThan(2575);
      expect(h).toBeGreaterThan(925);
      expect(h).toBeLessThan(2075);
    }
  });

  it('keeps the centre aim when the central pane has no glazing bar', () => {
    const point = { x: 2000, y: 2000, height: 750 };
    const divided = [{ ...windows[0]!, glazingColumns: 3, glazingRows: 3 }];
    expect(sunThroughWindow({ walls, windows: divided }, 'win', point))
      .toEqual(sunThroughWindow({ walls, windows }, 'win', point));
  });
});
