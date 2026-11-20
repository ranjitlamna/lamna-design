import { describe, expect, it } from 'vitest';
import { isPdfFile } from './pdfFirstPage';

describe('isPdfFile (D2)', () => {
  it('detects PDF by mime or extension', () => {
    expect(isPdfFile({ type: 'application/pdf', name: 'plan.pdf' })).toBe(true);
    expect(isPdfFile({ type: 'image/png', name: 'plan.PDF' })).toBe(true);
    expect(isPdfFile({ type: 'image/png', name: 'scan.png' })).toBe(false);
  });
});
