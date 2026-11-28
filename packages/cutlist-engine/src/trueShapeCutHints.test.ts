import { describe, expect, it } from 'vitest';
import {
  buildTrueShapeBoardCutHints,
  findCommonLineSegments,
} from './trueShapeCutHints.js';
import type { PlacedRect } from './nesting.js';

describe('trueShapeCutHints', () => {
  it('detects vertical common line between adjacent panels', () => {
    const placed: PlacedRect[] = [
      { panelId: 'a::0', panel: 'A', x: 0, y: 0, w: 400, h: 600, rotated: false },
      { panelId: 'b::0', panel: 'B', x: 400, y: 0, w: 500, h: 600, rotated: false },
    ];
    const lines = findCommonLineSegments(placed);
    expect(lines).toHaveLength(1);
    expect(lines[0]?.axis).toBe('y');
    expect(lines[0]?.positionMm).toBe(400);
    expect(lines[0]?.sharedLengthMm).toBe(600);
  });

  it('suggests bridge tab on common line and stay-down for small part', () => {
    const placed: PlacedRect[] = [
      { panelId: 'big::0', panel: 'Big', x: 0, y: 0, w: 800, h: 600, rotated: false },
      { panelId: 'small::0', panel: 'Small', x: 800, y: 0, w: 200, h: 150, rotated: false },
    ];
    const hints = buildTrueShapeBoardCutHints(placed, { width: 1220, length: 2440 }, {
      smallPartMaxSideMm: 300,
    });
    expect(hints.commonLines.length).toBeGreaterThan(0);
    expect(hints.tabs.some((t) => t.purpose === 'bridge')).toBe(true);
    expect(hints.tabs.some((t) => t.purpose === 'stay-down')).toBe(true);
  });
});
