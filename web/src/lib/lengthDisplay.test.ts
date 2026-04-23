import { describe, expect, it } from 'vitest';
import { formatLengthMm, formatLengthMmCompact } from './lengthDisplay';

describe('formatLengthMm', () => {
  it('formats mm', () => {
    expect(formatLengthMm(2400, 'mm')).toMatch(/2,?400 mm/);
  });
  it('formats cm', () => {
    expect(formatLengthMm(1234, 'cm')).toMatch(/^123\.4 cm$/);
  });
  it('formats m', () => {
    expect(formatLengthMm(5000, 'm')).toBe('5 m');
  });
  it('formats ft-in', () => {
    const s = formatLengthMm(304.8, 'ft-in'); // 1 ft in mm approx
    expect(s).toContain('\u2032');
  });
});

describe('formatLengthMmCompact', () => {
  it('shortens scale-style labels', () => {
    expect(formatLengthMmCompact(1000, 'm')).toBe('1 m');
  });
});
