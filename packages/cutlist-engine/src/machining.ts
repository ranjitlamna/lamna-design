/**
 * Machining DSL (Cutlist Data Contract v1 §2).
 *
 * The canonical row carries machining ops embedded in its `info` string as
 * comma/semicolon-separated tokens (`bore`, `dado`/`groove`, `system32`).
 * lamnaplus persists the richer structured form in `Cutlist.machining_json`;
 * the converters below bridge the two representations.
 */

/**
 * Parsed bore/dado ops derived from a cutlist row `info` string.
 *
 * Recognised mini-DSL (case-insensitive, comma- or `;`-separated):
 *  - `bore F x=32 y=8 d=5 z=12.5`          → drill on face F (front), Ø5 mm bore at (32,8) 12.5 mm deep
 *  - `bore B x=32 y=8 d=5 z=12.5`          → drill on face B (back)
 *  - `dado F x1=0 y1=20 x2=580 y2=20 z=10` → groove on face F, 10 mm deep
 *  - `system32 F y=37 d=5 z=13`            → System-32 row of Ø5 holes spaced 32 mm along X
 *
 * Anything not matching this shape is ignored. The same string can carry
 * any number of ops; other tokens are kept intact.
 */
export interface PanelBore {
  face: 'F' | 'B';
  x: number;
  y: number;
  diameter: number;
  depth: number;
}
export interface PanelDado {
  face: 'F' | 'B';
  x1: number;
  y1: number;
  x2: number;
  y2: number;
  depth: number;
  width?: number;
}
export interface PanelSystem32 {
  face: 'F' | 'B';
  /** Row offset from the long edge in mm (typical: 37 mm). */
  y: number;
  diameter: number;
  depth: number;
}
export interface ParsedMachining {
  bores: PanelBore[];
  dados: PanelDado[];
  system32: PanelSystem32[];
}

/** Parse an `info` string for embedded bore/dado/System-32 ops. Pure & total. */
export function parseMachiningOps(info: string | undefined): ParsedMachining {
  const out: ParsedMachining = { bores: [], dados: [], system32: [] };
  if (!info) return out;
  const tokens = info.split(/[,;]/);
  for (const raw of tokens) {
    const t = raw.trim();
    if (!t) continue;
    const lower = t.toLowerCase();
    const face = / [fb] /i.test(` ${t} `)
      ? ((t.match(/\b([FB])\b/i)?.[1]?.toUpperCase() as 'F' | 'B' | undefined) ?? 'F')
      : 'F';
    const num = (key: string): number | null => {
      const m = lower.match(new RegExp(`\\b${key}\\s*=\\s*(-?\\d+(?:\\.\\d+)?)`));
      return m && m[1] != null ? Number(m[1]) : null;
    };
    if (lower.startsWith('bore')) {
      const x = num('x');
      const y = num('y');
      const d = num('d') ?? 5;
      const z = num('z') ?? 12.5;
      if (x != null && y != null) out.bores.push({ face, x, y, diameter: d, depth: z });
    } else if (lower.startsWith('dado') || lower.startsWith('groove')) {
      const x1 = num('x1');
      const y1 = num('y1');
      const x2 = num('x2');
      const y2 = num('y2');
      const z = num('z') ?? 10;
      const width = num('w');
      if (x1 != null && y1 != null && x2 != null && y2 != null)
        out.dados.push({ face, x1, y1, x2, y2, depth: z, ...(width != null && width > 0 ? { width } : {}) });
    } else if (lower.startsWith('system32') || lower.startsWith('sys32')) {
      const y = num('y') ?? 37;
      const d = num('d') ?? 5;
      const z = num('z') ?? 13;
      out.system32.push({ face, y, diameter: d, depth: z });
    }
  }
  return out;
}

// ── Structured form (lamnaplus `machining_json`) ────────────────────────────
//
// Mirrors lamnaplus `machiningTypes.ts` (HoleOp / GrooveOp). Face 'A' = the
// face up on the machine bed (canonical DSL face 'F'); 'B' = canonical 'B'.

export interface StructuredHoleOp {
  type: 'hole';
  kind?: string;
  x: number;
  y: number;
  dia: number;
  depth: number;
  through?: boolean;
  face?: 'A' | 'B';
  /** Set ⇒ horizontal edge bore (not representable in the DSL; preserved JSON-side only). */
  edge?: 'y0' | 'ymax' | 'x0' | 'xmax';
}

export interface StructuredGrooveOp {
  type: 'groove';
  kind?: string;
  x1: number;
  y1: number;
  x2: number;
  y2: number;
  width?: number;
  depth: number;
  stopped?: boolean;
  face?: 'A' | 'B';
}

export type StructuredMachiningOp = StructuredHoleOp | StructuredGrooveOp;

const dslFace = (f: 'A' | 'B' | undefined): 'F' | 'B' => (f === 'B' ? 'B' : 'F');

/**
 * Serialise structured ops (lamnaplus `machining_json`) into canonical DSL
 * tokens for a row `info` string.
 *
 * LOSSY by design: horizontal edge bores (`edge` set),
 * `stopped` flags and op `kind`s have no DSL form — callers keep the
 * structured JSON as source of truth and use the DSL for interchange with
 * DSL-only consumers (CNC postprocessors, CSV). Returns '' for no ops.
 */
export function machiningOpsToInfo(ops: StructuredMachiningOp[]): string {
  const tokens: string[] = [];
  for (const op of ops) {
    if (op.type === 'hole') {
      if (op.edge) continue; // edge bores: JSON-only
      tokens.push(
        `bore ${dslFace(op.face)} x=${op.x} y=${op.y} d=${op.dia} z=${op.depth}`
      );
    } else if (op.type === 'groove') {
      tokens.push(
        `dado ${dslFace(op.face)} x1=${op.x1} y1=${op.y1} x2=${op.x2} y2=${op.y2} z=${op.depth}${op.width != null ? ` w=${op.width}` : ''}`
      );
    }
  }
  return tokens.join(', ');
}

/**
 * Lift parsed DSL ops into the structured form used by lamnaplus
 * `machining_json`. System-32 rows expand to `kind: 'shelf'` hole ops along
 * +X at 32 mm pitch within `panelLengthMm` (when provided; otherwise the row
 * is emitted as a single annotated hole at x=32).
 */
export function parsedMachiningToOps(
  parsed: ParsedMachining,
  panelLengthMm?: number
): StructuredMachiningOp[] {
  const out: StructuredMachiningOp[] = [];
  const structFace = (f: 'F' | 'B'): 'A' | 'B' => (f === 'B' ? 'B' : 'A');
  for (const b of parsed.bores) {
    out.push({ type: 'hole', x: b.x, y: b.y, dia: b.diameter, depth: b.depth, face: structFace(b.face) });
  }
  for (const d of parsed.dados) {
    out.push({
      type: 'groove',
      x1: d.x1,
      y1: d.y1,
      x2: d.x2,
      y2: d.y2,
      depth: d.depth,
      ...(d.width !== undefined ? { width: d.width } : {}),
      face: structFace(d.face),
    });
  }
  for (const s of parsed.system32) {
    const pitch = 32;
    const from = pitch;
    const to = panelLengthMm && panelLengthMm > pitch * 2 ? panelLengthMm - pitch : pitch;
    for (let x = from; x <= to; x += pitch) {
      out.push({
        type: 'hole',
        kind: 'shelf',
        x,
        y: s.y,
        dia: s.diameter,
        depth: s.depth,
        face: structFace(s.face),
      });
    }
  }
  return out;
}
