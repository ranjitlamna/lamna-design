import { describe, expect, it } from 'vitest';
import { intrinsicSvgSizePx } from './dwg-tracing.service.js';

describe('intrinsicSvgSizePx', () => {
  it('reads width/height from viewBox', () => {
    const svg = '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 1200 800"></svg>';
    expect(intrinsicSvgSizePx(svg)).toEqual({ w: 1200, h: 800 });
  });

  it('reads comma-separated viewBox', () => {
    const svg = "<svg viewBox='10,20,300,400'/>";
    expect(intrinsicSvgSizePx(svg)).toEqual({ w: 300, h: 400 });
  });

  it('falls back to width/height attributes', () => {
    const svg = '<svg width="640" height="480"></svg>';
    expect(intrinsicSvgSizePx(svg)).toEqual({ w: 640, h: 480 });
  });

  it('returns undefined when not parseable', () => {
    expect(intrinsicSvgSizePx('<svg></svg>')).toBeUndefined();
  });
});
