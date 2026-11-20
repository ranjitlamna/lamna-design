import { describe, expect, it } from 'vitest';
import type { CutlistRow } from '@lamna/types';
import {
  edgeBandPerEdge,
  getLabelTemplate,
  LABEL_TEMPLATE_PRESETS,
  nestBoardLabel,
  sawGroupedQty,
} from './stationPresets.js';

const row = (over: Partial<CutlistRow> = {}): CutlistRow => ({
  panel: 'Side L',
  copies: 2,
  thick: 18,
  width: 560,
  length: 720,
  material: 'PLY-18',
  f: 'pvc-2mm',
  b: '0',
  l: 'pvc-1mm',
  r: '',
  info: '',
  ...over,
});

describe('C6 station presets (Plus B15 + saw/edgeband views)', () => {
  it('matches Plus CUT-EASE-B15 L12 / L30 / C70 sizes', () => {
    expect(LABEL_TEMPLATE_PRESETS.L12).toMatchObject({ widthMm: 100, heightMm: 44, columns: 2, rows: 6 });
    expect(LABEL_TEMPLATE_PRESETS.L30).toMatchObject({ widthMm: 67, heightMm: 27, columns: 3, rows: 10 });
    expect(LABEL_TEMPLATE_PRESETS.C70).toMatchObject({ widthMm: 70, heightMm: 40, columns: 2, rows: 2 });
    expect(getLabelTemplate('nope').id).toBe('L30');
    expect(getLabelTemplate('C70').id).toBe('C70');
  });

  it('groups saw qty by L×W×T×material', () => {
    const groups = sawGroupedQty([
      row(),
      row({ panel: 'Shelf', copies: 1, length: 720, width: 560 }),
      row({ panel: 'Top', copies: 1, length: 800, width: 400, f: '', l: '' }),
    ]);
    const side = groups.find((g) => g.length === 720 && g.width === 560);
    expect(side?.qty).toBe(3);
    const top = groups.find((g) => g.length === 800 && g.width === 400);
    expect(top?.qty).toBe(1);
  });

  it('counts edge bander band-per-edge (skip empty/0)', () => {
    const edges = edgeBandPerEdge([row(), row({ panel: 'Shelf', copies: 1, f: 'pvc-2mm', l: '' })]);
    expect(edges.f.find((e) => e.code === 'pvc-2mm')?.panelQty).toBe(3);
    expect(edges.l.find((e) => e.code === 'pvc-1mm')?.panelQty).toBe(2);
    expect(edges.b).toEqual([]);
    expect(edges.r).toEqual([]);
  });

  it('formats nest view from boardId not Board i+1', () => {
    const label = nestBoardLabel(
      {
        boardId: 'A2',
        board: { material: 'MDF', thick: 18 },
        utilization: 0.812,
        placed: [{}, {}],
      },
      0
    );
    expect(label).toMatch(/^A2 ·/);
    expect(label).not.toMatch(/^Board /);
  });
});
