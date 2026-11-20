import { describe, expect, it } from 'vitest';
import type { CutlistRow } from '@lamna/types';
import { cutlistFinishLabel } from './cutlistFinish';

const row = (material: string): CutlistRow => ({
  panel: 'Left Panel',
  copies: 1,
  thick: 18,
  width: 720,
  length: 580,
  material,
  f: '1',
  b: '0',
  l: '0',
  r: '0',
  info: '',
});

describe('cutlistFinishLabel (P4)', () => {
  it('shows the face-aware material string as Finish', () => {
    expect(cutlistFinishLabel(row('Walnut Veneer'))).toBe('Walnut Veneer');
  });
});
