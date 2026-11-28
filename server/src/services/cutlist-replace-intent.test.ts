import { describe, expect, it } from 'vitest';
import { ReplaceRevisionSchema, releaseLineId, stampReplaceImportIntent } from './cutlist-replace-intent.js';

describe('cutlist replace intent', () => {
  it('rejects a missing or draft revision', () => {
    expect(ReplaceRevisionSchema.safeParse(undefined).success).toBe(false);
    expect(ReplaceRevisionSchema.safeParse(0).success).toBe(false);
    expect(ReplaceRevisionSchema.safeParse(3).success).toBe(true);
  });

  it('keeps the issued revision when the panel intent tries to clear it', () => {
    const intent = stampReplaceImportIntent(
      { designId: 'd1', moduleId: 'm1', revision: 11 },
      { panel_type: 'Left Panel', importIntent: { revision: 3, note: 'retry' } }
    );
    expect(intent.revision).toBe(11);
    expect(intent.releaseLineId).toBe(releaseLineId('d1', 11, 'm1', 'Left Panel'));
    expect(intent.note).toBe('retry');
    expect(intent.panelKey).toBe('Left Panel');
  });
});
