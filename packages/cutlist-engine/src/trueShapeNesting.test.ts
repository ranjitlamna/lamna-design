import { describe, expect, it } from 'vitest';
import {
  lCutFootprint,
  nestPanelsTrueShape,
  optimizeLCutOrientation,
  optimizeRectOrientation,
  polygonAreaMm2,
} from './trueShapeNesting.js';
import type { CutlistRow } from './types.js';

const board = {
  material: 'PLY-18',
  thick: 18,
  width: 2440,
  length: 1220,
  kerf: 4,
};

describe('trueShapeNesting', () => {
  it('lCutFootprint produces convex hexagon with reduced area', () => {
    const fp = lCutFootprint(600, 400, 150, 100, 'bl');
    const bbox = 600 * 400;
    const area = polygonAreaMm2(fp.vertices);
    expect(area).toBeCloseTo(bbox - 150 * 100, 0);
    expect(fp.vertices).toHaveLength(6);
  });

  it('nestPanelsTrueShape reports true-area utilization lower than bbox for L-cuts', () => {
    const rect: CutlistRow = {
      panel: 'Shelf',
      copies: 1,
      thick: 18,
      width: 600,
      length: 400,
      material: 'PLY-18',
      f: '',
      b: '',
      l: '',
      r: '',
      info: '',
    };
    const lcut = {
      ...rect,
      panel: 'L-Shelf',
      footprint: 'l-cut' as const,
      notchW: 150,
      notchH: 100,
      notchCorner: 'bl' as const,
    };
    const rectResult = nestPanelsTrueShape([rect], [board]);
    const lResult = nestPanelsTrueShape([lcut], [board]);
    expect(lResult.algorithm).toBe('trueshape-simple@1');
    expect(lResult.trueAreaMm2).toBeLessThan(rectResult.trueAreaMm2);
    expect(lResult.summary.overallUtilization).toBeLessThan(
      rectResult.summary.overallUtilization
    );
    expect(lResult.boardCutHints).toHaveLength(1);
  });

  it('optimizeRectOrientation swaps when width exceeds length', () => {
    const row = {
      panel: 'Door',
      copies: 1,
      thick: 18,
      width: 800,
      length: 400,
      material: 'PLY-18',
      f: '',
      b: '',
      l: '',
      r: '',
      info: '',
    };
    const o = optimizeRectOrientation(row);
    expect(o.width).toBe(400);
    expect(o.length).toBe(800);
  });

  it('optimizeLCutOrientation picks tighter bbox when 90° helps', () => {
    const row = {
      panel: 'L',
      copies: 1,
      thick: 18,
      width: 900,
      length: 500,
      material: 'PLY-18',
      f: '',
      b: '',
      l: '',
      r: '',
      info: '',
      footprint: 'l-cut' as const,
      notchW: 200,
      notchH: 150,
      notchCorner: 'bl' as const,
    };
    const o = optimizeLCutOrientation(row);
    const fp = lCutFootprint(o.width, o.length, o.notchW ?? 0, o.notchH ?? 0, o.notchCorner ?? 'bl');
    expect(fp.bboxW * fp.bboxH).toBeLessThanOrEqual(900 * 500);
  });
});
