import { describe, expect, it } from 'vitest';
import { blenderSunFromDesignState } from './daylight.js';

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
    ).toBeNull();
  });
});
