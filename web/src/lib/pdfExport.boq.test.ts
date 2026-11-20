import { describe, expect, it } from 'vitest';
import type { CutlistRow } from '@lamna/types';
import { buildBoqSchedulePdf } from './pdfExport';

const row = (panel: string, copies = 1): CutlistRow => ({
  panel,
  copies,
  thick: 18,
  width: 600,
  length: 560,
  material: 'mdf-18',
  f: '0',
  b: '0',
  l: '0',
  r: '0',
  info: '',
});

describe('buildBoqSchedulePdf', () => {
  it('returns a non-empty PDF blob', () => {
    const blob = buildBoqSchedulePdf([row('a'), row('b')], 'BOQ test');
    expect(blob.size).toBeGreaterThan(500);
    expect(blob.type).toBe('application/pdf');
  });
});
