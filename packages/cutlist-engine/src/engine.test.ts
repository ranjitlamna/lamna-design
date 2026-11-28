import { describe, expect, it } from 'vitest';
import {
  aggregateRows,
  cutlistToCsv,
  panelsToCutlistRows,
  resolvePanelDefinitionEdges,
} from './cutlist.js';
import { machiningOpsToInfo, parseMachiningOps, parsedMachiningToOps } from './machining.js';
import { nestPanels } from './nesting.js';
import { sawingCutSequence } from './sawingOrder.js';
import type { CutlistRow } from './types.js';

const row = (over: Partial<CutlistRow> = {}): CutlistRow => ({
  panel: 'Side L',
  copies: 1,
  thick: 18,
  width: 560,
  length: 720,
  material: 'PLY-18',
  f: 'pvc-2mm',
  b: '',
  l: '',
  r: '',
  info: '',
  ...over,
});

describe('cutlist', () => {
  it('aggregates identical rows but never merges different edge specs', () => {
    const rows = [row(), row(), row({ f: '' })];
    const agg = aggregateRows(rows);
    expect(agg).toHaveLength(2);
    expect(agg.find((r) => r.f === 'pvc-2mm')?.copies).toBe(2);
    expect(agg.find((r) => r.f === '')?.copies).toBe(1);
  });

  it('resolves edgeBands overrides (top→f, bottom→b) with none-suppression', () => {
    const e = resolvePanelDefinitionEdges({
      f: 'pvc-2mm',
      b: 'pvc-2mm',
      l: 'pvc-1mm',
      r: 'pvc-1mm',
      edgeBands: { top: 'abs-1mm', bottom: 'none' },
    });
    expect(e).toEqual({ f: 'abs-1mm', b: '', l: 'pvc-1mm', r: 'pvc-1mm' });
  });

  it('expands panel definitions one row per copy', () => {
    const rows = panelsToCutlistRows([
      { name: 'Shelf', width: 500, length: 900, thick: 18, copies: 3, material: 'PLY-18', f: '', b: '', l: '', r: '' },
    ]);
    expect(rows).toHaveLength(3);
    expect(rows.every((r) => r.copies === 1)).toBe(true);
  });

  it('emits stable CSV headers (human profile)', () => {
    const csv = cutlistToCsv([row()]);
    expect(csv.split('\n')[0]).toBe('Panel,Copies,Thick,Width,Length,Material,EdgeF,EdgeB,EdgeL,EdgeR,Grain,Info');
  });
});

describe('machining DSL', () => {
  it('parses bore / dado / system32 tokens', () => {
    const m = parseMachiningOps('bore B x=32 y=8 d=5 z=12.5, dado F x1=0 y1=20 x2=580 y2=20 z=10; sys32 F y=37');
    expect(m.bores).toEqual([{ face: 'B', x: 32, y: 8, diameter: 5, depth: 12.5 }]);
    expect(m.dados).toEqual([{ face: 'F', x1: 0, y1: 20, x2: 580, y2: 20, depth: 10 }]);
    expect(m.system32).toEqual([{ face: 'F', y: 37, diameter: 5, depth: 13 }]);
  });

  it('round-trips structured ops → info → parsed (lossless for holes/grooves)', () => {
    const info = machiningOpsToInfo([
      { type: 'hole', x: 32, y: 8, dia: 5, depth: 12.5, face: 'B' },
      { type: 'groove', x1: 0, y1: 20, x2: 580, y2: 20, depth: 10, face: 'A' },
      { type: 'hole', x: 10, y: 10, dia: 8, depth: 30, edge: 'y0' }, // edge bore: JSON-only
    ]);
    const parsed = parseMachiningOps(info);
    expect(parsed.bores).toHaveLength(1);
    expect(parsed.bores[0]).toEqual({ face: 'B', x: 32, y: 8, diameter: 5, depth: 12.5 });
    expect(parsed.dados).toHaveLength(1);
  });

  it('expands system32 rows into 32mm-pitch shelf holes', () => {
    const ops = parsedMachiningToOps(parseMachiningOps('sys32 F y=37 d=5 z=13'), 320);
    const holes = ops.filter((o) => o.type === 'hole');
    expect(holes.length).toBeGreaterThanOrEqual(2);
    expect(holes.every((h) => h.type === 'hole' && h.y === 37 && h.dia === 5)).toBe(true);
  });
});

describe('nesting (MAXRECTS-BSSF)', () => {
  const board = { material: 'PLY-18', thick: 18, width: 1220, length: 2440, kerf: 4 };

  it('places all panels that fit and reports utilization', () => {
    const res = nestPanels([row({ copies: 4 })], [board]);
    expect(res.unplaced).toHaveLength(0);
    expect(res.summary.placedRectCount).toBe(4);
    expect(res.summary.sheetCount).toBeGreaterThanOrEqual(1);
    expect(res.boards[0]!.utilization).toBeGreaterThan(0);
    expect(res.boards[0]!.boardId).toBe('A1');
  });

  it('respects grain lock (no rotation when grain=length)', () => {
    // 2000x300 with grain along length fits un-rotated; rotating would also fit,
    // but grain-locked panels must keep orientation.
    const res = nestPanels([row({ length: 2000, width: 300, grain: 'length' })], [board]);
    expect(res.boards[0]!.placed[0]!.rotated).toBe(false);
  });

  it('marks panels with no matching board as unplaced', () => {
    const res = nestPanels([row({ material: 'MDF-25', thick: 25 })], [board]);
    expect(res.unplaced).toHaveLength(1);
    expect(res.summary.unplacedPanelCount).toBe(1);
  });

  it('is deterministic', () => {
    const rows = [row({ copies: 7 }), row({ panel: 'Shelf', width: 300, length: 800, copies: 5 })];
    const a = nestPanels(rows, [board]);
    const b = nestPanels(rows, [board]);
    expect(JSON.stringify(a)).toBe(JSON.stringify(b));
  });
});

describe('label QR payload v1', () => {
  it('round-trips a v1 payload', async () => {
    const { buildLabelQrPayloadV1, parseLabelQrInput } = await import('./labelPayload.js');
    const qr = buildLabelQrPayloadV1({
      panelUuid: 'abc-123',
      projectName: 'Villa 9',
      panelName: 'Side L',
      copyIndex: 2,
      lengthMm: 720,
      widthMm: 560,
      thickMm: 18,
      material: 'PLY-18',
      designId: 'd1',
      clientRevision: 7,
    });
    const parsed = parseLabelQrInput(qr);
    expect(parsed.legacy).toBe(false);
    expect(parsed.panelUuid).toBe('abc-123');
    expect(parsed.payload?.d).toBe('720x560x18');
    expect(parsed.payload?.cr).toBe(7);
    expect(parsed.payload?.bid).toBeUndefined();
  });

  it('adds optional bid without bumping v or breaking parse', async () => {
    const { buildLabelQrPayloadV1, parseLabelQrInput } = await import('./labelPayload.js');
    const qr = buildLabelQrPayloadV1({
      panelUuid: 'abc-123',
      projectName: 'Villa 9',
      panelName: 'Side L',
      copyIndex: 2,
      lengthMm: 720,
      widthMm: 560,
      thickMm: 18,
      material: 'PLY-18',
      boardId: 'A3',
    });
    const parsed = parseLabelQrInput(qr);
    expect(parsed.legacy).toBe(false);
    expect(parsed.payload?.v).toBe(1);
    expect(parsed.payload?.bid).toBe('A3');
    expect(parsed.panelUuid).toBe('abc-123');
  });

  it('parses legacy lamnaplus text payloads (projectName\\nuuid)', async () => {
    const { parseLabelQrInput } = await import('./labelPayload.js');
    const parsed = parseLabelQrInput('Villa 9\nuuid-77');
    expect(parsed.legacy).toBe(true);
    expect(parsed.panelUuid).toBe('uuid-77');
  });

  it('parses bare identifiers and legacy design JSON without uuid', async () => {
    const { parseLabelQrInput } = await import('./labelPayload.js');
    expect(parseLabelQrInput('uuid-1').panelUuid).toBe('uuid-1');
    const legacyDesign = parseLabelQrInput(JSON.stringify({ p: 'proj', n: 'Side L', i: 3, d: '1x2x3', m: 'PLY' }));
    expect(legacyDesign.legacy).toBe(true);
    expect(legacyDesign.panelUuid).toBeNull();
    expect(legacyDesign.identifier).toBe('Side L#3');
  });

  it('handles empty/garbage input', async () => {
    const { parseLabelQrInput } = await import('./labelPayload.js');
    expect(parseLabelQrInput('').panelUuid).toBeNull();
    expect(parseLabelQrInput('{not json').panelUuid).toBe('{not json');
  });
});

describe('sawing order', () => {
  it('sorts by panel label then thickness desc', () => {
    const seq = sawingCutSequence([
      row({ panel: 'B-Shelf', thick: 18 }),
      row({ panel: 'A-Side', thick: 12 }),
      row({ panel: 'A-Side', thick: 18 }),
    ]);
    expect(seq[0]).toContain('A-Side (18 mm)');
    expect(seq[1]).toContain('A-Side (12 mm)');
    expect(seq[2]).toContain('B-Shelf (18 mm)');
  });
});
