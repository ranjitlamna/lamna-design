import { describe, expect, it } from 'vitest';
import { formatLengthMm, formatLengthMmCompact, parseMeasurementLengthMm } from './lengthDisplay';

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

describe('parseMeasurementLengthMm', () => {
  it.each([
    ['305', 305],
    ['30.5 cm', 305],
    ['1 ft', 304.8],
    ['1′ 2.5″', 368.3],
    ['5 in', 127],
    ['12/16 in', 19.05],
    ['2 ft 3 1/2 in', 698.5],
  ] as const)('converts %s to model millimetres', (input, expected) => {
    expect(parseMeasurementLengthMm(input)).toBeCloseTo(expected);
  });

  it.each(['', '0 mm', '1 yard', '-2 ft', '1/0 in', '1 ft in', '1 ft 2'])(
    'rejects %j',
    input => expect(parseMeasurementLengthMm(input)).toBeNull()
  );
});
