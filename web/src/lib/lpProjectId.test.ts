import { describe, expect, it } from 'vitest';
import { parsePlusProjectId, resolveEffectiveLpProjectId } from './lpProjectId';

describe('parsePlusProjectId', () => {
  it('accepts positive integers', () => {
    expect(parsePlusProjectId(17)).toBe(17);
    expect(parsePlusProjectId('17')).toBe(17);
  });

  it('rejects cuids and junk', () => {
    expect(parsePlusProjectId('cmo82ozfh0001159co0yrd84t')).toBeNull();
    expect(parsePlusProjectId('')).toBeNull();
    expect(parsePlusProjectId(0)).toBeNull();
    expect(parsePlusProjectId(-3)).toBeNull();
    expect(parsePlusProjectId(17.5)).toBeNull();
  });
});

describe('resolveEffectiveLpProjectId', () => {
  it('prefers the explicit design link', () => {
    expect(
      resolveEffectiveLpProjectId({
        designLpProjectId: '43',
        projectLpProjectId: '17',
        designProjectId: '17',
      })
    ).toBe(43);
  });

  it('falls back to project then numeric projectId', () => {
    expect(
      resolveEffectiveLpProjectId({
        designLpProjectId: null,
        projectLpProjectId: '17',
        designProjectId: '99',
      })
    ).toBe(17);
    expect(
      resolveEffectiveLpProjectId({
        designLpProjectId: null,
        projectLpProjectId: null,
        designProjectId: '17',
      })
    ).toBe(17);
  });
});
