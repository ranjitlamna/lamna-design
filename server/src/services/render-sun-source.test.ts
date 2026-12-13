import { describe, expect, it } from 'vitest';
import { resolveRenderSun } from './render-sun-source.js';

const daylight = { timeOfDay: 'dusk', exposure: 1.4 } as const;
const custom = { azimuthDeg: 95, elevationDeg: 39, strength: .26 };

describe('native direct sun selection', () => {
  it('exports zero direct sunlight for a saved diffuse room with no submitted sun', () => {
    expect(resolveRenderSun(daylight, undefined, 'diffuse')).toEqual({
      ...daylight, sun: { azimuthDeg: 0, elevationDeg: 0, strength: 0 },
    });
    expect(resolveRenderSun(undefined, undefined, 'diffuse')?.sun?.strength).toBe(0);
  });

  it('honours an explicit project setting or a submitted custom sun over a saved diffuse setting', () => {
    expect(resolveRenderSun(daylight, 'project', 'diffuse')).toBe(daylight);
    const submitted = { ...daylight, sun: custom };
    expect(resolveRenderSun(submitted, undefined, 'diffuse')).toBe(submitted);
    expect(resolveRenderSun(daylight, undefined, undefined)).toBe(daylight);
  });

  it('turns off a submitted sun when diffuse was explicitly selected', () => {
    expect(resolveRenderSun({ ...daylight, sun: custom }, 'diffuse', 'custom')?.sun)
      .toEqual({ ...custom, strength: 0 });
    const zero = { ...daylight, sun: { ...custom, strength: 0 } };
    expect(resolveRenderSun(zero, 'diffuse', 'custom')).toBe(zero);
  });

  it('preserves the existing no-sun night preset', () => {
    const night = { timeOfDay: 'night', exposure: 2 } as const;
    expect(resolveRenderSun(night, 'diffuse', 'diffuse')).toBe(night);
  });
});
