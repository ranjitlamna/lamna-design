import type { CutlistRow } from '@lamna/types';

/** Header fields compatible with `PostprocessorOptions` (standalone to avoid circular imports). */
export type CncFormatOpts = {
  author?: string;
  project?: string;
  kerf?: number;
  defaultThickness?: number;
  /** When true, emit extra `<Machining>` geometry (SCM-style CAM hints). */
  pgmxFull?: boolean;
};

// Machining DSL (bore/dado/system32) moved to `@lamna/cutlist-engine`
// (ADR-0001 / Phase 0.2); imported for local use and re-exported for API
// stability.
import {
  parseMachiningOps,
  type PanelBore,
  type PanelDado,
  type PanelSystem32,
  type ParsedMachining,
} from '@lamna/cutlist-engine';
export { parseMachiningOps };
export type { PanelBore, PanelDado, PanelSystem32, ParsedMachining };

/** Formats supported by `POST /cnc/bundle` (server) and listed for operators. */
export const CNC_BUNDLE_FORMATS = [
  'cix',
  'mpr',
  'pgmx',
  'csv',
  'xxl',
  'felder',
  'gcode',
] as const;
export type CncBundleFormat = (typeof CNC_BUNDLE_FORMATS)[number];

export function isCncBundleFormat(s: string): s is CncBundleFormat {
  return (CNC_BUNDLE_FORMATS as readonly string[]).includes(s);
}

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
    `  <Panel code="${escXml(safePanel)}" material="${escXml(row.material)}" copies="${row.copies}">`,
    `    <Stock L="${L.toFixed(3)}" W="${W.toFixed(3)}" T="${T.toFixed(3)}" />`,
    `    <Edges F="${escXml(row.f)}" B="${escXml(row.b)}" L="${escXml(row.l)}" R="${escXml(row.r)}" />`,
    `    <Note>${escXml((row.info || '').slice(0, 500))}</Note>`,
  ];
  if (opts.pgmxFull) {
    const ops = parseMachiningOps(row.info);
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
      lines.push(
        `        <Line x1="0" y1="0" x2="${L.toFixed(3)}" y2="0" z="0"/>`,
        `        <Line x1="${L.toFixed(3)}" y1="0" x2="${L.toFixed(3)}" y2="${W.toFixed(3)}" z="0"/>`,
        `        <Line x1="${L.toFixed(3)}" y1="${W.toFixed(3)}" x2="0" y2="${W.toFixed(3)}" z="0"/>`,
        `        <Line x1="0" y1="${W.toFixed(3)}" x2="0" y2="0" z="0"/>`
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

    const inset = Math.min(32, L / 4, W / 4);
    // Default 4-corner connector dowels (legacy demo behaviour) when info had no explicit bores.
    if (ops.bores.length === 0) {
      lines.push(
        `      <Drills face="F" depth="${T.toFixed(3)}">`,
        `        <Hole x="${inset.toFixed(3)}" y="${inset.toFixed(3)}" dia="5"/>`,
        `        <Hole x="${(L - inset).toFixed(3)}" y="${inset.toFixed(3)}" dia="5"/>`,
        `        <Hole x="${(L - inset).toFixed(3)}" y="${(W - inset).toFixed(3)}" dia="5"/>`,
        `        <Hole x="${inset.toFixed(3)}" y="${(W - inset).toFixed(3)}" dia="5"/>`,
        `      </Drills>`
      );
    } else {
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
        `      <Groove face="${d.face}" depth="${d.depth.toFixed(3)}">`,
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
