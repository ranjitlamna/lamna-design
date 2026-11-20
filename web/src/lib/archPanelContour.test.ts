import { describe, expect, it } from 'vitest';
import { archPanelContourFromUv } from './archPanelContour';

describe('TASK-ARCH-PANELS contour', () => {
  it('builds a contour from a UV loop', () => {
    const shape = archPanelContourFromUv([
      { x: 100, y: 50 },
      { x: 700, y: 50 },
      { x: 700, y: 400 },
      { x: 100, y: 400 },
    ]);
    expect(shape?.kind).toBe('contour');
    expect(shape?.outlineMm.length).toBeGreaterThanOrEqual(3);
  });
});
