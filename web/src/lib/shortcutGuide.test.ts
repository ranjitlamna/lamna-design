import { describe, expect, it } from 'vitest';
import { SHORTCUT_GUIDE_FILENAME, buildShortcutGuidePdf, shortcutGuidePdfBytes } from './shortcutGuide';

describe('shortcutGuide', () => {
  it('downloads a pdf', () => {
    expect(SHORTCUT_GUIDE_FILENAME).toBe('lamna-keyboard-shortcuts.pdf');
    const bytes = new Uint8Array(shortcutGuidePdfBytes());
    expect(String.fromCharCode(...bytes.slice(0, 5))).toBe('%PDF-');
    expect(bytes.byteLength).toBeGreaterThan(2000);
  });

  it('covers both profiles across more than one page', () => {
    const doc = buildShortcutGuidePdf();
    expect(doc.getNumberOfPages()).toBeGreaterThan(1);
    const raw = doc.output();
    expect(raw).toContain('Lamna keys');
    expect(raw).toContain('SketchUp keys');
    expect(raw).toContain('Space \\(hold\\)');
    expect(raw).toContain('Open the Materials panel');
  });
});
