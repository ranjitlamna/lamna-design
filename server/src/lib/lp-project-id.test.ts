import { describe, expect, it } from 'vitest';
import { parsePlusProjectId, resolveEffectiveLpProjectId } from './lp-project-id.js';

describe('parsePlusProjectId', () => {
  it('accepts positive integers', () => {
    expect(parsePlusProjectId('17')).toBe(17);
  });

  it('rejects cuids', () => {
    expect(parsePlusProjectId('cmo82ozfh0001159co0yrd84t')).toBeNull();
  });
});

describe('resolveEffectiveLpProjectId', () => {
  it('prefers explicit design link then project then numeric projectId', () => {
    expect(
      resolveEffectiveLpProjectId({
        designLpProjectId: '43',
        projectLpProjectId: '17',
        designProjectId: '17',
      })
    ).toBe(43);
    expect(
      resolveEffectiveLpProjectId({
        designLpProjectId: null,
        projectLpProjectId: null,
        designProjectId: '17',
      })
    ).toBe(17);
  });
});
