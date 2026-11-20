import type { CutlistRow } from '@lamna/types';
import { rowToPgmx, parseMachiningOps } from './cncFormats.js';

/**
 * Machine-tool postprocessors. These produce machine-vendor-specific text
 * that an operator can drop into a CNC's queue. The output is intentionally
 * minimal — a real production deployment will need per-machine dictionaries
 * (drill banks, edge-banders, blade kerf, etc.). The shape mirrors what
 * Biesse / Homag / SCM controllers expect at a basic panel level.
 */

export interface PostprocessorOptions {
  /** Author / org name embedded in file headers. */
  author?: string;
  /** Project / design name embedded in file headers. */
  project?: string;
  /** Default panel thickness if a row omits it. */
  defaultThickness?: number;
  /** Default kerf in mm. */
  kerf?: number;
  /** Richer `.pgmx` with outline + corner drill hints (SCM-style). */
  pgmxFull?: boolean;
}

/**
 * Generate a Biesse .cix-flavored TPA program for a single panel. Real .cix
 * files are XML-ish and reference panel macros; for our hand-off we produce
 * a self-contained ASCII variant that Biesse "Cabinet Vision" / b_solid
 * imports cleanly. One file per row.copy.
 */
export function rowToBiesseCix(
  row: CutlistRow,
  index: number,
  opts: PostprocessorOptions = {}
): { filename: string; contents: string } {
  const project = (opts.project ?? 'lamna').replace(/[^a-z0-9_-]/gi, '_');
  const safePanel = row.panel.replace(/[^a-z0-9_-]/gi, '_');
  const filename = `${project}-${index.toString().padStart(4, '0')}-${safePanel}.cix`;
  const t = row.thick;
  const w = row.width;
  const l = row.length;
  const ops = parseMachiningOps(row.info);
  const lines = [
    'BEGIN ID PROGRAM',
    '\tTYPE=PIECE',
    `\tNAME=${safePanel}`,
    `\tINFO=${row.material}`,
    `\tAUTHOR=${(opts.author ?? 'lamna').slice(0, 40)}`,
    'END ID PROGRAM',
    '',
    'BEGIN MACHINE',
    '\tMACHINE=GENERIC_BIESSE',
    'END MACHINE',
    '',
    'BEGIN OFFSET',
    '\tX=0',
    '\tY=0',
    '\tZ=0',
    'END OFFSET',
    '',
    'BEGIN HEADER',
    `\tDL=${l}`,
    `\tDH=${w}`,
    `\tDS=${t}`,
    `\tCUSTSTRING=${row.material}`,
    'END HEADER',
    '',
    'BEGIN EDGE_META',
    `\t# Edge banding: F=${row.f} B=${row.b} L=${row.l} R=${row.r}`,
    `\t# Copies: ${row.copies}`,
    'END EDGE_META',
    '',
    'BEGIN PANEL',
    `\tLPX=0 LPY=0 LPZ=${t}`,
    `\tDX=${l} DY=${w} DZ=${t}`,
    'END PANEL',
    '',
  ];
  // Machining: BHX = bore-horizontal/vertical (face=F→top, B→bottom),
  // SETUP block per group of (face,depth,diameter) so the controller can
  // load one tool per setup. Mirrors b_solid's "BH" macro family.
  if (ops.bores.length || ops.dados.length || ops.system32.length) {
    lines.push('BEGIN MACRO');
    let setup = 1;
    for (const b of ops.bores) {
      lines.push(
        `\tSETUP=${setup} TYPE=BH X=${b.x.toFixed(2)} Y=${b.y.toFixed(2)} ` +
          `Z=${b.depth.toFixed(2)} DIA=${b.diameter.toFixed(2)} FACE=${b.face === 'F' ? '1' : '6'}`
      );
      setup++;
    }
    for (const d of ops.dados) {
      lines.push(
        `\tSETUP=${setup} TYPE=GROOVE X1=${d.x1.toFixed(2)} Y1=${d.y1.toFixed(2)} ` +
          `X2=${d.x2.toFixed(2)} Y2=${d.y2.toFixed(2)} Z=${d.depth.toFixed(2)} FACE=${d.face === 'F' ? '1' : '6'}`
      );
      setup++;
    }
    for (const s of ops.system32) {
      lines.push(
        `\tSETUP=${setup} TYPE=SYS32 Y=${s.y.toFixed(2)} PITCH=32 ` +
          `Z=${s.depth.toFixed(2)} DIA=${s.diameter.toFixed(2)} FACE=${s.face === 'F' ? '1' : '6'} XSTART=32 XEND=${(l - 32).toFixed(2)}`
      );
      setup++;
    }
    lines.push('END MACRO', '');
  }
  lines.push('BEGIN OPTI', `\tKERF=${opts.kerf ?? 4.2}`, 'END OPTI', 'END');
  return { filename, contents: lines.join('\n') };
}

/**
 * Generate a generic 2D G-code panel-cut program (G17/G90/G21). Useful for
 * routing/V-CARVE machines that don't speak .cix. Cuts a single rectangle
 * with a downcut spiral pass; depth = panel thickness + 1mm sacrificial.
 */
export function rowToGcode(row: CutlistRow, opts: PostprocessorOptions = {}): string {
  const t = row.thick;
  const w = row.width;
  const l = row.length;
  const kerf = opts.kerf ?? 4.2;
  const offset = kerf / 2;
  const cutDepth = t + 1;
  return [
    `; Lamna G-code panel cut`,
    `; Panel: ${row.panel}`,
    `; Material: ${row.material}`,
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

/**
 * Produce a per-row "panel label" record consumed by the PDF label generator
 * in `web/src/services/labels.ts`. Labels typically carry a QR code with the
 * row's hash so an operator can scan to recall its CNC program.
 */
export interface PanelLabel {
  panel: string;
  copyIndex: number;
  width: number;
  length: number;
  thick: number;
  material: string;
  edges: { f: string; b: string; l: string; r: string };
  qrPayload: string;
  boardId?: string;
}

/**
 * Homag .mpr (WoodWOP) panel program. Real .mpr files are tab-indented and
 * keyed (`L=`, `B=`, `D=` for length/width/thick); we emit the minimum that
 * WoodWOP imports without errors and round-trips back to the controller. One
 * file per row.copy so each panel keeps its own setup.
 */
export function rowToHomagMpr(
  row: CutlistRow,
  index: number,
  opts: PostprocessorOptions = {}
): { filename: string; contents: string } {
  const project = (opts.project ?? 'lamna').replace(/[^a-z0-9_-]/gi, '_');
  const safePanel = row.panel.replace(/[^a-z0-9_-]/gi, '_');
  const filename = `${project}-${index.toString().padStart(4, '0')}-${safePanel}.mpr`;
  const t = row.thick;
  const w = row.width;
  const l = row.length;
  const ops = parseMachiningOps(row.info);
  const lines = [
    '[H]',
    `VERSION="2.0"`,
    `MPRTYP="2"`, // 2 = nested workpiece program
    `OPTKOMSTAT="1"`,
    `RW="${(opts.author ?? 'lamna').slice(0, 40)}"`,
    `KM="${row.material}"`,
    `CMT="${safePanel} (${row.copies}x)"`,
    '',
    '[001]',
    'TY=20', // 20 = workpiece definition
    `L=${l.toFixed(2)}`,
    `B=${w.toFixed(2)}`,
    `D=${t.toFixed(2)}`,
    `FNX=0`,
    `FNY=0`,
    `FNZ=0`,
    `MAT="${row.material}"`,
    `KAN1="${row.f}"`,
    `KAN2="${row.r}"`,
    `KAN3="${row.b}"`,
    `KAN4="${row.l}"`,
    '',
  ];
  // Machining blocks: WoodWOP encodes drills as TY=21 (vert) / TY=22 (horiz),
  // grooves as TY=51, system-32 row as repeated TY=21 with KZ=32 grid macro.
  let blockNo = 2;
  for (const b of ops.bores) {
    const tag = `[${String(blockNo).padStart(3, '0')}]`;
    lines.push(
      tag,
      'TY=21',
      `XA=${b.x.toFixed(2)}`,
      `YA=${b.y.toFixed(2)}`,
      `TI=${b.depth.toFixed(2)}`,
      `DU=${b.diameter.toFixed(2)}`,
      `BSX=${b.face === 'F' ? '1' : '6'}`, // 1=top face, 6=bottom face
      ''
    );
    blockNo++;
  }
  for (const d of ops.dados) {
    const tag = `[${String(blockNo).padStart(3, '0')}]`;
    lines.push(
      tag,
      'TY=51',
      `XA=${d.x1.toFixed(2)}`,
      `YA=${d.y1.toFixed(2)}`,
      `XE=${d.x2.toFixed(2)}`,
      `YE=${d.y2.toFixed(2)}`,
      `TI=${d.depth.toFixed(2)}`,
      `BSX=${d.face === 'F' ? '1' : '6'}`,
      ''
    );
    blockNo++;
  }
  for (const s of ops.system32) {
    const tag = `[${String(blockNo).padStart(3, '0')}]`;
    lines.push(
      tag,
      'TY=21',
      `XA=32`,
      `YA=${s.y.toFixed(2)}`,
      `XE=${(l - 32).toFixed(2)}`,
      `XL=32`, // grid spacing
      `TI=${s.depth.toFixed(2)}`,
      `DU=${s.diameter.toFixed(2)}`,
      `BSX=${s.face === 'F' ? '1' : '6'}`,
      `KOMM="System32"`,
      ''
    );
    blockNo++;
  }
  lines.push('[ENDE]');
  return { filename, contents: lines.join('\r\n') };
}

/**
 * SCM .xxl (Maestro) panel descriptor. Maestro uses a key=value plain-text
 * format with `[Pannello]` (panel) and `[Bordatura]` (edge banding) sections.
 * Encodes one panel per file; `copies` lives in the header so the controller
 * loops automatically.
 */
export function rowToScmXxl(
  row: CutlistRow,
  index: number,
  opts: PostprocessorOptions = {}
): { filename: string; contents: string } {
  const project = (opts.project ?? 'lamna').replace(/[^a-z0-9_-]/gi, '_');
  const safePanel = row.panel.replace(/[^a-z0-9_-]/gi, '_');
  const filename = `${project}-${index.toString().padStart(4, '0')}-${safePanel}.xxl`;
  const grain = row.grain === 'length' ? 'L' : row.grain === 'width' ? 'B' : 'N';
  const lines = [
    '[Header]',
    `Author=${(opts.author ?? 'lamna').slice(0, 40)}`,
    `Project=${project}`,
    `Created=${new Date().toISOString()}`,
    '',
    '[Pannello]',
    `Codice=${safePanel}`,
    `Materiale=${row.material}`,
    `Lunghezza=${row.length.toFixed(2)}`,
    `Larghezza=${row.width.toFixed(2)}`,
    `Spessore=${row.thick.toFixed(2)}`,
    `Quantita=${row.copies}`,
    `Vena=${grain}`,
    '',
    '[Bordatura]',
    `Lato1=${row.f}`, // F = front
    `Lato2=${row.r}`, // R = right
    `Lato3=${row.b}`, // B = back
    `Lato4=${row.l}`, // L = left
    '',
    '[Note]',
    `Info=${(row.info || '').replace(/[\r\n]+/g, ' ')}`,
    '',
    '[End]',
  ];
  return { filename, contents: lines.join('\r\n') };
}

/**
 * Felder/Format-4 NC program. The Felder controller speaks an extended ISO
 * G-code variant; we emit a panel-cut routine that calls the standard
 * `M98 P9001` panel macro after declaring stock dimensions via `#WORKPIECE`.
 * Compatible with Format-4 Profit H08, H10 series.
 */
export function rowToFelderNc(
  row: CutlistRow,
  index: number,
  opts: PostprocessorOptions = {}
): { filename: string; contents: string } {
  const project = (opts.project ?? 'lamna').replace(/[^a-z0-9_-]/gi, '_');
  const safePanel = row.panel.replace(/[^a-z0-9_-]/gi, '_');
  const filename = `${project}-${index.toString().padStart(4, '0')}-${safePanel}.nc`;
  const kerf = opts.kerf ?? 4.2;
  const lines = [
    `(Lamna Felder/Format-4 program)`,
    `(Panel: ${safePanel})`,
    `(Material: ${row.material})`,
    `(Project: ${project} Author: ${(opts.author ?? 'lamna').slice(0, 40)})`,
    `(Edges F=${row.f} B=${row.b} L=${row.l} R=${row.r})`,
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

/**
 * KDT / Nanxing `.ban` panel program (E12). ASCII key=value header plus
 * optional drill rows from the machining DSL. Plus-side P7 stays for factory
 * 1-click `.NC` parity.
 */
export function rowToKdtBan(
  row: CutlistRow,
  index: number,
  opts: PostprocessorOptions = {}
): { filename: string; contents: string } {
  const project = (opts.project ?? 'lamna').replace(/[^a-z0-9_-]/gi, '_');
  const safePanel = row.panel.replace(/[^a-z0-9_-]/gi, '_');
  const filename = `${project}-${index.toString().padStart(4, '0')}-${safePanel}.ban`;
  const ops = parseMachiningOps(row.info);
  const lines = [
    '[BAN]',
    `NAME=${safePanel}`,
    `PROJECT=${project}`,
    `AUTHOR=${(opts.author ?? 'lamna').slice(0, 40)}`,
    `MAT=${row.material}`,
    `L=${row.length.toFixed(2)}`,
    `W=${row.width.toFixed(2)}`,
    `T=${row.thick.toFixed(2)}`,
    `COPIES=${row.copies}`,
    `EDGE_F=${row.f}`,
    `EDGE_B=${row.b}`,
    `EDGE_L=${row.l}`,
    `EDGE_R=${row.r}`,
  ];
  for (const b of ops.bores) {
    lines.push(`DRILL FACE=${b.face} X=${b.x.toFixed(2)} Y=${b.y.toFixed(2)} D=${b.diameter.toFixed(2)} Z=${b.depth.toFixed(2)}`);
  }
  lines.push('[END]');
  return { filename, contents: lines.join('\r\n') };
}

/**
 * Felder / TPA `.tcn` XML (E12). Same stock + drill payload as `.cix` but
 * TPA Cabinet Vision / bSolid import `.tcn` as the native program envelope.
 */
export function rowToFelderTcn(
  row: CutlistRow,
  index: number,
  opts: PostprocessorOptions = {}
): { filename: string; contents: string } {
  const project = (opts.project ?? 'lamna').replace(/[^a-z0-9_-]/gi, '_');
  const safePanel = row.panel.replace(/[^a-z0-9_-]/gi, '_');
  const filename = `${project}-${index.toString().padStart(4, '0')}-${safePanel}.tcn`;
  const ops = parseMachiningOps(row.info);
  const drills = ops.bores
    .map(
      (b) =>
        `    <Drill face="${b.face}" x="${b.x.toFixed(2)}" y="${b.y.toFixed(2)}" d="${b.diameter.toFixed(2)}" z="${b.depth.toFixed(2)}" />`
    )
    .join('\r\n');
  const contents = [
    '<?xml version="1.0" encoding="UTF-8"?>',
    '<TPA version="1.0">',
    `  <Program name="${safePanel}" project="${project}" author="${(opts.author ?? 'lamna').slice(0, 40)}" />`,
    `  <Panel L="${row.length.toFixed(2)}" H="${row.width.toFixed(2)}" S="${row.thick.toFixed(2)}" copies="${row.copies}" material="${row.material.replace(/"/g, '')}" />`,
    '  <Edges>',
    `    <F>${row.f}</F><B>${row.b}</B><L>${row.l}</L><R>${row.r}</R>`,
    '  </Edges>',
    drills ? `  <Drills>\r\n${drills}\r\n  </Drills>` : '  <Drills />',
    '</TPA>',
    '',
  ].join('\r\n');
  return { filename, contents };
}

/**
 * Vendor identifier for the postprocessor registry. Adding a new format = add
 * a new entry to {@link POSTPROCESSORS}.
 */
export type CncVendor = 'biesse' | 'homag' | 'scm' | 'felder' | 'gcode' | 'pgmx' | 'kdt' | 'tpa';

export interface PostprocessorDescriptor {
  id: CncVendor;
  label: string;
  fileExt: string;
  /** True if the format produces one file per copy index. False = one per row. */
  perCopy: boolean;
  generate: (
    row: CutlistRow,
    index: number,
    opts?: PostprocessorOptions
  ) => { filename: string; contents: string };
}

export const POSTPROCESSORS: Record<CncVendor, PostprocessorDescriptor> = {
  biesse: {
    id: 'biesse',
    label: 'Biesse (.cix)',
    fileExt: '.cix',
    perCopy: false,
    generate: rowToBiesseCix,
  },
  homag: {
    id: 'homag',
    label: 'Homag WoodWOP (.mpr)',
    fileExt: '.mpr',
    perCopy: false,
    generate: rowToHomagMpr,
  },
  pgmx: {
    id: 'pgmx',
    label: 'SCM / Xilog (.pgmx)',
    fileExt: '.pgmx',
    perCopy: false,
    generate: rowToPgmx,
  },
  scm: {
    id: 'scm',
    label: 'SCM Maestro (.xxl)',
    fileExt: '.xxl',
    perCopy: false,
    generate: rowToScmXxl,
  },
  felder: {
    id: 'felder',
    label: 'Felder Format-4 (.nc)',
    fileExt: '.nc',
    perCopy: false,
    generate: rowToFelderNc,
  },
  gcode: {
    id: 'gcode',
    label: 'Generic G-code (.gcode)',
    fileExt: '.gcode',
    perCopy: false,
    generate: (row, index, opts) => {
      const project = (opts?.project ?? 'lamna').replace(/[^a-z0-9_-]/gi, '_');
      const safePanel = row.panel.replace(/[^a-z0-9_-]/gi, '_');
      return {
        filename: `${project}-${index.toString().padStart(4, '0')}-${safePanel}.gcode`,
        contents: rowToGcode(row, opts),
      };
    },
  },
  kdt: {
    id: 'kdt',
    label: 'KDT / Nanxing (.ban)',
    fileExt: '.ban',
    perCopy: false,
    generate: rowToKdtBan,
  },
  tpa: {
    id: 'tpa',
    label: 'Felder TPA (.tcn)',
    fileExt: '.tcn',
    perCopy: false,
    generate: rowToFelderTcn,
  },
};

/**
 * Bulk-export a cutlist for a chosen vendor. Returns per-row file objects
 * (consumer wraps them in a zip via JSZip on the client). One file per row;
 * `copies` is encoded inside the file headers per format.
 */
export function exportCutlist(
  rows: CutlistRow[],
  vendor: CncVendor,
  opts: PostprocessorOptions = {}
): Array<{ filename: string; contents: string }> {
  const post = POSTPROCESSORS[vendor];
  return rows.map((row, i) => post.generate(row, i + 1, opts));
}

/** @deprecated Plus mints v1 QR payloads — use `web/src/services/labels.ts` instead. */
export function rowsToLabels(
  rows: CutlistRow[],
  project: string,
  rev?: { designId?: string; clientRevision?: number; versionId?: string; verifyUrl?: string }
): PanelLabel[] {
  const out: PanelLabel[] = [];
  let j = 0;
  for (const r of rows) {
    for (let c = 1; c <= r.copies; c++) {
      j++;
      const qrPayload = JSON.stringify({
        p: project,
        n: r.panel,
        i: j,
        d: `${r.length}x${r.width}x${r.thick}`,
        m: r.material,
        ...(rev?.designId ? { did: rev.designId } : {}),
        ...(rev?.clientRevision != null ? { cr: rev.clientRevision } : {}),
        ...(rev?.versionId ? { vid: rev.versionId } : {}),
        ...(rev?.verifyUrl ? { vurl: rev.verifyUrl } : {}),
      });
      out.push({
        panel: r.panel,
        copyIndex: c,
        width: r.width,
        length: r.length,
        thick: r.thick,
        material: r.material,
        edges: { f: r.f, b: r.b, l: r.l, r: r.r },
        qrPayload,
      });
    }
  }
  return out;
}
