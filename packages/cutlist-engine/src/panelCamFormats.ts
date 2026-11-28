import type { CutlistRow as BaseRow } from './types.js';
import { parseMachiningOps, type PanelBore } from './machining.js';
type CutlistRow = BaseRow & { cncRotation?: number };
export type CncFormatOpts = {
  author?: string;
  project?: string;
  kerf?: number;
  defaultThickness?: number;
  /** When true, emit extra `<Machining>` geometry (SCM-style CAM hints). */
  pgmxFull?: boolean;
};

function escXml(s: string): string {
  return s
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');
}

function escCsv(s: string): string {
  if (/[",\n\r]/.test(s)) return `"${s.replace(/"/g, '""')}"`;
  return s;
}

/**
 * Minimal `.pgmx` envelope for SCM / Xilog-style CAM import tests.
 * (Real controllers embed geometry + macros; this encodes stock + metadata.)
 */
export function rowToPgmx(
  row: CutlistRow,
  index: number,
  opts: CncFormatOpts = {}
): { filename: string; contents: string } {
  const project = (opts.project ?? 'lamna').replace(/[^a-z0-9_-]/gi, '_');
  const safePanel = row.panel.replace(/[^a-z0-9_-]/gi, '_');
  const filename = `${project}-${index.toString().padStart(4, '0')}-${safePanel}.pgmx`;
  const L = row.length;
  const W = row.width;
  const T = row.thick;
  const lines = [
    `<?xml version="1.0" encoding="UTF-8"?>`,
    `<PGMX xmlns="urn:lamna:pgmx:v1" version="1.0">`,
    `  <Meta project="${escXml(project)}" author="${escXml((opts.author ?? 'lamna').slice(0, 40))}" />`,
    `  <Panel code="${escXml(safePanel)}" material="${escXml(row.material)}" copies="${row.copies}" cncRotation="${row.cncRotation ?? 0}">`,
    `    <Stock L="${L.toFixed(3)}" W="${W.toFixed(3)}" T="${T.toFixed(3)}" />`,
    `    <Edges F="${escXml(row.f)}" B="${escXml(row.b)}" L="${escXml(row.l)}" R="${escXml(row.r)}" />`,
    `    <Note>${escXml((row.info || '').slice(0, 500))}</Note>`,
  ];
  if (opts.pgmxFull) {
    const ops = parseMachiningOps(row.info);
    if (/(?:^|;\s*)groove:\d+/.test(row.info ?? '') && ops.dados.some(d => d.depth >= T)) {
      throw new Error(`${row.panel}: blind groove depth must be less than the panel thickness (${T} mm).`);
    }
    const shaped = row as CutlistRow & {
      shape?:
        | { kind: 'rect'; holesMm?: [number, number][][] }
        | { kind: 'contour'; outlineMm: [number, number][]; holesMm?: [number, number][][] };
    };
    lines.push(`    <Machining>`, `      <Outline>`);
    if (shaped.shape?.kind === 'contour' && shaped.shape.outlineMm.length >= 3) {
      const verts = shaped.shape.outlineMm;
      for (let i = 0; i < verts.length; i++) {
        const [x1, y1] = verts[i]!;
        const [x2, y2] = verts[(i + 1) % verts.length]!;
        lines.push(
          `        <Line x1="${x1.toFixed(3)}" y1="${y1.toFixed(3)}" x2="${x2.toFixed(3)}" y2="${y2.toFixed(3)}" z="0"/>`
        );
      }
    } else {
      // Authored shutter routes and hinge cups share the front elevation axes.
      const faceAxes = /(?:^|;\s*)groove:\d+/.test(row.info ?? '');
      const extentX = faceAxes ? W : L;
      const extentY = faceAxes ? L : W;
      lines.push(
        `        <Line x1="0" y1="0" x2="${extentX.toFixed(3)}" y2="0" z="0"/>`,
        `        <Line x1="${extentX.toFixed(3)}" y1="0" x2="${extentX.toFixed(3)}" y2="${extentY.toFixed(3)}" z="0"/>`,
        `        <Line x1="${extentX.toFixed(3)}" y1="${extentY.toFixed(3)}" x2="0" y2="${extentY.toFixed(3)}" z="0"/>`,
        `        <Line x1="0" y1="${extentY.toFixed(3)}" x2="0" y2="0" z="0"/>`
      );
    }
    lines.push(`      </Outline>`);

    // Inner contours (jaali / fretwork cut-outs) — routed through the panel.
    const holes = shaped.shape?.holesMm ?? [];
    for (let h = 0; h < holes.length; h++) {
      const verts = holes[h]!;
      if (verts.length < 3) continue;
      lines.push(`      <InnerContour index="${h + 1}" through="true">`);
      for (let i = 0; i < verts.length; i++) {
        const [x1, y1] = verts[i]!;
        const [x2, y2] = verts[(i + 1) % verts.length]!;
        lines.push(
          `        <Line x1="${x1.toFixed(3)}" y1="${y1.toFixed(3)}" x2="${x2.toFixed(3)}" y2="${y2.toFixed(3)}" z="0"/>`
        );
      }
      lines.push(`      </InnerContour>`);
    }

    if (ops.bores.length > 0) {
      // Group bores by (face, depth, diameter) so the postprocessor can emit
      // one tool change per group instead of one per hole.
      const key = (b: PanelBore) => `${b.face}|${b.depth.toFixed(3)}|${b.diameter.toFixed(3)}`;
      const groups = new Map<string, PanelBore[]>();
      for (const b of ops.bores) {
        const list = groups.get(key(b)) ?? [];
        list.push(b);
        groups.set(key(b), list);
      }
      for (const [k, list] of groups) {
        const [face, depth, diameter] = k.split('|');
        lines.push(`      <Drills face="${face}" depth="${depth}">`);
        for (const b of list)
          lines.push(`        <Hole x="${b.x.toFixed(3)}" y="${b.y.toFixed(3)}" dia="${diameter}"/>`);
        lines.push(`      </Drills>`);
      }
    }

    for (const d of ops.dados) {
      lines.push(
        `      <Groove face="${d.face}" depth="${d.depth.toFixed(3)}"${d.width === undefined ? '' : ` width="${d.width.toFixed(3)}"`}>`,
        `        <Path x1="${d.x1.toFixed(3)}" y1="${d.y1.toFixed(3)}" x2="${d.x2.toFixed(3)}" y2="${d.y2.toFixed(3)}"/>`,
        `      </Groove>`
      );
    }
    for (const s of ops.system32) {
      const start = 32; // first hole 32 mm in from the short edge (System-32 convention)
      lines.push(
        `      <System32 face="${s.face}" y="${s.y.toFixed(3)}" pitch="32" depth="${s.depth.toFixed(3)}" dia="${s.diameter}">`,
        `        <Run xStart="${start}" xEnd="${(L - start).toFixed(3)}"/>`,
        `      </System32>`
      );
    }
    lines.push(`    </Machining>`);
  }
  lines.push(`  </Panel>`, `</PGMX>`);
  return { filename, contents: lines.join('\n') };
}

/**
 * Single-sheet CSV for generic CAM / spreadsheet workflows (one data row
 * per cutlist row; `copies` is a column).
 */
export function buildMachineCamCsv(
  rows: CutlistRow[],
  opts: CncFormatOpts = {}
): { filename: string; contents: string } {
  const project = (opts.project ?? 'lamna').replace(/[^a-z0-9_-]/gi, '_');
  const filename = `${project}-machine-cam.csv`;
  const header = [
    'idx',
    'panel',
    'length_mm',
    'width_mm',
    'thick_mm',
    'copies',
    'material',
    'edge_f',
    'edge_b',
    'edge_l',
    'edge_r',
    'info',
  ];
  const lines = [header.join(',')];
  rows.forEach((r, i) => {
    lines.push(
      [
        i + 1,
        escCsv(r.panel),
        r.length,
        r.width,
        r.thick,
        r.copies,
        escCsv(r.material),
        escCsv(r.f),
        escCsv(r.b),
        escCsv(r.l),
        escCsv(r.r),
        escCsv((r.info || '').slice(0, 200)),
      ].join(',')
    );
  });
  return { filename, contents: lines.join('\n') };
}

// Keep operator-entered labels inside a single controller comment.
function ncComment(value: unknown): string {
  return String(value ?? '').replace(/[\x00-\x1f\x7f()%\u2028\u2029]/g, ' ');
}

export function rowToGcode(row: CutlistRow, opts: CncFormatOpts = {}): string {
  const t = row.thick;
  const w = row.width;
  const l = row.length;
  const kerf = opts.kerf ?? 4.2;
  const offset = kerf / 2;
  const cutDepth = t + 1;
  return [
    `; Lamna rectangular outline only - separate drilling and grooving setup`,
    `; Panel: ${ncComment(row.panel)}`,
    `; Material: ${ncComment(row.material)}`,
    `; Dim: ${l} x ${w} x ${t} (kerf ${kerf}mm)`,
    'G21 G17 G90',
    'G54',
    'M3 S18000',
    `G0 Z5`,
    `G0 X${(-offset).toFixed(3)} Y${(-offset).toFixed(3)}`,
    `G1 Z-${cutDepth.toFixed(3)} F800`,
    `G1 X${(l + offset).toFixed(3)} Y${(-offset).toFixed(3)} F2200`,
    `G1 X${(l + offset).toFixed(3)} Y${(w + offset).toFixed(3)} F2200`,
    `G1 X${(-offset).toFixed(3)} Y${(w + offset).toFixed(3)} F2200`,
    `G1 X${(-offset).toFixed(3)} Y${(-offset).toFixed(3)} F2200`,
    `G0 Z5`,
    'M5',
    'M30',
  ].join('\n');
}

export function rowToFelderNc(
  row: CutlistRow,
  index: number,
  opts: CncFormatOpts = {}
): { filename: string; contents: string } {
  const project = (opts.project ?? 'lamna').replace(/[^a-z0-9_-]/gi, '_');
  const safePanel = row.panel.replace(/[^a-z0-9_-]/gi, '_');
  const filename = `${project}-${index.toString().padStart(4, '0')}-${safePanel}.nc`;
  const kerf = opts.kerf ?? 4.2;
  const lines = [
    `(Lamna Felder/Format-4 program)`,
    `(Panel: ${safePanel})`,
    `(Material: ${ncComment(row.material)})`,
    `(Project: ${project} Author: ${ncComment(opts.author ?? 'lamna').slice(0, 40)})`,
    `(Edges F=${ncComment(row.f)} B=${ncComment(row.b)} L=${ncComment(row.l)} R=${ncComment(row.r)})`,
    `#WORKPIECE[X=${row.length.toFixed(2)} Y=${row.width.toFixed(2)} Z=${row.thick.toFixed(2)}]`,
    `#KERF=${kerf.toFixed(2)}`,
    `#COPIES=${row.copies}`,
    'G21 G17 G90 G54',
    'M3 S20000',
    'G0 Z25.0',
    'G0 X0.0 Y0.0',
    `G1 Z-${(row.thick + 1).toFixed(2)} F600`,
    'M98 P9001 (panel-cut macro: rectangular contour)',
    'G0 Z25.0',
    'M5',
    'M30',
    '%',
  ];
  return { filename, contents: lines.join('\r\n') };
}
