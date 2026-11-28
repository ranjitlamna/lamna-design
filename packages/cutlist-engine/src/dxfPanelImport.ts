/**
 * Richer DXF panel outline import (PROD-1241+).
 * Supports LWPOLYLINE, POLYLINE/VERTEX, LINE rectangles, CIRCLE, SOLID, INSERT blocks, layer TEXT labels.
 */
import type { CadImportPanelRow, CadImportResult } from './cadImport.js';

type DxfPair = { code: number; value: string };

interface LineSeg {
  layer: string;
  x1: number;
  y1: number;
  x2: number;
  y2: number;
}

interface BlockDef {
  name: string;
  width: number;
  length: number;
}

const ROUND = (n: number) => Math.round(n * 1000) / 1000;

function parseDxfPairs(text: string): DxfPair[] {
  const lines = text.replace(/\r/g, '').split('\n');
  const pairs: DxfPair[] = [];
  for (let i = 0; i < lines.length - 1; i += 2) {
    const code = Number(lines[i]?.trim());
    if (!Number.isFinite(code)) continue;
    pairs.push({ code, value: (lines[i + 1] ?? '').trim() });
  }
  return pairs;
}

function sectionBounds(pairs: DxfPair[], name: string): { start: number; end: number } | null {
  const upper = name.toUpperCase();
  let start = -1;
  for (let i = 0; i < pairs.length; i++) {
    if (pairs[i]!.code === 0 && pairs[i]!.value.toUpperCase() === 'SECTION') {
      const next = pairs[i + 1];
      if (next?.code === 2 && next.value.toUpperCase() === upper) start = i + 2;
    }
    if (start >= 0 && pairs[i]!.code === 0 && pairs[i]!.value.toUpperCase() === 'ENDSEC') {
      return { start, end: i };
    }
  }
  return null;
}

function parseBlockDefs(pairs: DxfPair[]): Map<string, BlockDef> {
  const blocks = sectionBounds(pairs, 'BLOCKS');
  const out = new Map<string, BlockDef>();
  if (!blocks) return out;

  let i = blocks.start;
  while (i < blocks.end) {
    if (pairs[i]?.code === 0 && pairs[i]?.value.toUpperCase() === 'BLOCK') {
      let name = '';
      const xs: number[] = [];
      const ys: number[] = [];
      i += 1;
      while (i < blocks.end && !(pairs[i]?.code === 0 && pairs[i]?.value.toUpperCase() === 'ENDBLK')) {
        const p = pairs[i]!;
        if (p.code === 2 && !name) name = p.value;
        if (p.code === 10) xs.push(Number(p.value));
        if (p.code === 20) ys.push(Number(p.value));
        i += 1;
      }
      if (name && xs.length && ys.length) {
        out.set(name, {
          name,
          width: ROUND(Math.max(...xs) - Math.min(...xs)),
          length: ROUND(Math.max(...ys) - Math.min(...ys)),
        });
      }
    }
    i += 1;
  }
  return out;
}

function parseLayerLabels(pairs: DxfPair[], entities: { start: number; end: number }): Map<string, string> {
  const labels = new Map<string, string>();
  let layer = '';
  for (let i = entities.start; i < entities.end; i++) {
    const p = pairs[i]!;
    if (p.code === 0) {
      const t = p.value.toUpperCase();
      if (t === 'TEXT' || t === 'MTEXT') {
        layer = '';
        let text = '';
        i += 1;
        while (i < entities.end && pairs[i]!.code !== 0) {
          const q = pairs[i]!;
          if (q.code === 8) layer = q.value;
          if (q.code === 1) text = q.value;
          i += 1;
        }
        if (layer && text) labels.set(layer, text.replace(/\\P/g, ' ').trim());
        continue;
      }
    }
  }
  return labels;
}

function bboxFromPoints(xs: number[], ys: number[]): { width: number; length: number } | null {
  if (xs.length < 2 || ys.length < 2) return null;
  const width = ROUND(Math.max(...xs) - Math.min(...xs));
  const length = ROUND(Math.max(...ys) - Math.min(...ys));
  if (width <= 1 || length <= 1) return null;
  return { width, length };
}

function pushRow(
  rows: CadImportPanelRow[],
  seen: Set<string>,
  params: {
    panel: string;
    layer: string;
    width: number;
    length: number;
    thick: number;
    material: string;
    info: string;
    labels: Map<string, string>;
  },
): boolean {
  const label = params.labels.get(params.layer);
  const panel = label || params.panel || params.layer;
  const key = `${panel}|${params.width}|${params.length}|${params.layer}`;
  if (seen.has(key)) return false;
  seen.add(key);
  rows.push({
    panel,
    copies: 1,
    thick: params.thick,
    width: params.width,
    length: params.length,
    material: params.material,
    info: params.info,
    source: 'dxf',
  });
  return true;
}

function rectanglesFromLines(lines: LineSeg[]): { width: number; length: number }[] {
  const rects: { width: number; length: number }[] = [];
  const tol = 0.5;
  for (let a = 0; a < lines.length; a++) {
    for (let b = a + 1; b < lines.length; b++) {
      for (let c = b + 1; c < lines.length; c++) {
        for (let d = c + 1; d < lines.length; d++) {
          const segs = [lines[a]!, lines[b]!, lines[c]!, lines[d]!];
          const xs = new Set<number>();
          const ys = new Set<number>();
          let ok = true;
          for (const s of segs) {
            const horiz = Math.abs(s.y1 - s.y2) < tol;
            const vert = Math.abs(s.x1 - s.x2) < tol;
            if (!horiz && !vert) {
              ok = false;
              break;
            }
            xs.add(ROUND(s.x1));
            xs.add(ROUND(s.x2));
            ys.add(ROUND(s.y1));
            ys.add(ROUND(s.y2));
          }
          if (!ok || xs.size !== 2 || ys.size !== 2) continue;
          const width = ROUND(Math.max(...xs) - Math.min(...xs));
          const length = ROUND(Math.max(...ys) - Math.min(...ys));
          if (width > 1 && length > 1) rects.push({ width, length });
        }
      }
    }
  }
  return rects;
}

export function parseDxfPanelOutlines(
  text: string,
  defaults: { thick: number; material: string },
): CadImportResult {
  const warnings: string[] = [];
  const pairs = parseDxfPairs(text);
  const entities = sectionBounds(pairs, 'ENTITIES');
  if (!entities) {
    return { source: 'dxf', rows: [], warnings: ['No ENTITIES section found'], skipped: 0 };
  }

  const blockDefs = parseBlockDefs(pairs);
  const layerLabels = parseLayerLabels(pairs, entities);
  const rows: CadImportPanelRow[] = [];
  const seen = new Set<string>();
  let skipped = 0;
  let panelIndex = 0;
  const linesByLayer = new Map<string, LineSeg[]>();

  let i = entities.start;
  while (i < entities.end) {
    const p = pairs[i]!;
    if (p.code !== 0) {
      i += 1;
      continue;
    }
    const type = p.value.toUpperCase();

    if (type === 'LWPOLYLINE' || type === 'POLYLINE') {
      let layer = `DXF-${++panelIndex}`;
      const xs: number[] = [];
      const ys: number[] = [];
      let closed = type === 'POLYLINE';
      i += 1;
      while (i < entities.end && pairs[i]!.code !== 0) {
        const q = pairs[i]!;
        if (q.code === 8) layer = q.value || layer;
        if (q.code === 70) closed = (Number(q.value) & 1) === 1;
        if (q.code === 10) xs.push(Number(q.value));
        if (q.code === 20) ys.push(Number(q.value));
        i += 1;
      }
      if (type === 'POLYLINE') {
        while (i < entities.end && pairs[i]?.value.toUpperCase() === 'VERTEX') {
          i += 1;
          while (i < entities.end && pairs[i]!.code !== 0) {
            const q = pairs[i]!;
            if (q.code === 10) xs.push(Number(q.value));
            if (q.code === 20) ys.push(Number(q.value));
            i += 1;
          }
        }
        if (pairs[i]?.value.toUpperCase() === 'SEQEND') i += 1;
      }
      const box = bboxFromPoints(xs, ys);
      if (box) {
        const ok = pushRow(rows, seen, {
          panel: layer,
          layer,
          width: box.width,
          length: box.length,
          thick: defaults.thick,
          material: defaults.material,
          info: closed ? 'closed polyline' : 'open polyline',
          labels: layerLabels,
        });
        if (!ok) skipped += 1;
      } else skipped += 1;
      continue;
    }

    if (type === 'CIRCLE') {
      let layer = `DXF-${++panelIndex}`;
      let cx = 0;
      let cy = 0;
      let r = 0;
      i += 1;
      while (i < entities.end && pairs[i]!.code !== 0) {
        const q = pairs[i]!;
        if (q.code === 8) layer = q.value || layer;
        if (q.code === 10) cx = Number(q.value);
        if (q.code === 20) cy = Number(q.value);
        if (q.code === 40) r = Number(q.value);
        i += 1;
      }
      const d = ROUND(r * 2);
      if (d > 1) {
        pushRow(rows, seen, {
          panel: layer,
          layer,
          width: d,
          length: d,
          thick: defaults.thick,
          material: defaults.material,
          info: `circle r=${ROUND(r)}`,
          labels: layerLabels,
        });
      } else skipped += 1;
      continue;
    }

    if (type === 'SOLID' || type === '3DFACE') {
      let layer = `DXF-${++panelIndex}`;
      const xs: number[] = [];
      const ys: number[] = [];
      i += 1;
      while (i < entities.end && pairs[i]!.code !== 0) {
        const q = pairs[i]!;
        if (q.code === 8) layer = q.value || layer;
        if (q.code === 10 || q.code === 11 || q.code === 12 || q.code === 13) xs.push(Number(q.value));
        if (q.code === 20 || q.code === 21 || q.code === 22 || q.code === 23) ys.push(Number(q.value));
        i += 1;
      }
      const box = bboxFromPoints(xs, ys);
      if (box) {
        pushRow(rows, seen, {
          panel: layer,
          layer,
          width: box.width,
          length: box.length,
          thick: defaults.thick,
          material: defaults.material,
          info: type.toLowerCase(),
          labels: layerLabels,
        });
      } else skipped += 1;
      continue;
    }

    if (type === 'INSERT') {
      let layer = `DXF-${++panelIndex}`;
      let blockName = '';
      let xScale = 1;
      let yScale = 1;
      i += 1;
      while (i < entities.end && pairs[i]!.code !== 0) {
        const q = pairs[i]!;
        if (q.code === 8) layer = q.value || layer;
        if (q.code === 2) blockName = q.value;
        if (q.code === 41) xScale = Number(q.value) || 1;
        if (q.code === 42) yScale = Number(q.value) || 1;
        i += 1;
      }
      const def = blockDefs.get(blockName);
      const width = ROUND((def?.width || 600) * Math.abs(xScale));
      const length = ROUND((def?.length || 720) * Math.abs(yScale));
      if (width > 1 && length > 1) {
        pushRow(rows, seen, {
          panel: blockName || layer,
          layer,
          width,
          length,
          thick: defaults.thick,
          material: defaults.material,
          info: `insert ${blockName}`,
          labels: layerLabels,
        });
      } else skipped += 1;
      continue;
    }

    if (type === 'LINE') {
      let layer = '0';
      let x1 = 0;
      let y1 = 0;
      let x2 = 0;
      let y2 = 0;
      i += 1;
      while (i < entities.end && pairs[i]!.code !== 0) {
        const q = pairs[i]!;
        if (q.code === 8) layer = q.value || layer;
        if (q.code === 10) x1 = Number(q.value);
        if (q.code === 20) y1 = Number(q.value);
        if (q.code === 11) x2 = Number(q.value);
        if (q.code === 21) y2 = Number(q.value);
        i += 1;
      }
      const list = linesByLayer.get(layer) ?? [];
      list.push({ layer, x1, y1, x2, y2 });
      linesByLayer.set(layer, list);
      continue;
    }

    i += 1;
  }

  for (const [layer, segs] of linesByLayer) {
    const rects = rectanglesFromLines(segs);
    for (const box of rects) {
      const ok = pushRow(rows, seen, {
        panel: layer,
        layer,
        width: box.width,
        length: box.length,
        thick: defaults.thick,
        material: defaults.material,
        info: 'line rectangle',
        labels: layerLabels,
      });
      if (!ok) skipped += 1;
    }
  }

  if (rows.length === 0) {
    warnings.push('No panel outlines found (polylines, circles, solids, inserts, or line rectangles)');
  } else if (layerLabels.size > 0) {
    warnings.push(`Applied ${layerLabels.size} layer label(s) from TEXT/MTEXT`);
  }

  return { source: 'dxf', rows, warnings, skipped };
}
