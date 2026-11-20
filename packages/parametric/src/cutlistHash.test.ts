import { describe, expect, it } from 'vitest';
import { canonicalizeCutlistRows } from './cutlistHash.js';

const left = {
  panel: 'Left Panel',
  copies: 1,
  thick: 18,
  width: 580,
  length: 720,
  material: 'White Laminate',
  f: '',
  b: '',
  l: '',
  r: '',
};
const shelf = {
  panel: 'Shelf 1',
  copies: 1,
  thick: 18,
  width: 564,
  length: 562,
  material: 'White Laminate',
  f: '',
  b: '',
  l: '',
  r: '',
};

describe('canonicalizeCutlistRows', () => {
  it('is stable under row reorder', () => {
    expect(canonicalizeCutlistRows([shelf, left])).toBe(canonicalizeCutlistRows([left, shelf]));
  });

  it('changes when a dimension changes', () => {
    expect(canonicalizeCutlistRows([left])).not.toBe(canonicalizeCutlistRows([{ ...left, width: 600 }]));
  });
});
