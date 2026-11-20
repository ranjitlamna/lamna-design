import { describe, expect, it } from 'vitest';
import type { CutlistRow } from '@lamna/types';
import { buildSawLayoutAppendix } from './cnc-bundle.service.js';

const row: CutlistRow = {
  panel: 'side-L',
  copies: 2,
  thick: 18,
  width: 580,
  length: 720,
  material: 'BWR Ply',
  f: '',
  b: '',
  l: '',
  r: '',
  info: '',
};

describe('buildSawLayoutAppendix', () => {
  it('returns empty string for no rows', () => {
    expect(buildSawLayoutAppendix([])).toBe('');
  });

  it('appends guillotine cut list header and cut lines', () => {
    const text = buildSawLayoutAppendix([row]);
    expect(text).toContain('--- LAMNA-SAW-LAYOUT (beam-saw maxrects-guillotine@1) ---');
    expect(text).toContain('Algorithm: maxrects-guillotine@1');
    expect(text).toMatch(/cut 1/);
  });
});
