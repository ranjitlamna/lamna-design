/**
 * CNC machine-file builders (DXF / CIX / MPR) — shared by frontend download and
 * backend machining ZIP export. Expects persisted `machining_json` panel shape.
 */

export type MachineFormat = 'dxf' | 'cix' | 'mpr' | 'ban' | 'tcn' | 'xxl';

export interface MachiningExportProfile {
  originCorner: 'bottom-left' | 'top-left';
  throughOverdrill: number;
  cixRelease: string;
  mprVersion: string;
  /** PROD-1242: WoodTech postprocessor uses MPR 3.0 + \\TNo\\ tool blocks. */
  mprPostprocessor?: 'woodwop' | 'woodtech';
}

export const DEFAULT_MACHINING_EXPORT_PROFILE: MachiningExportProfile = {
  originCorner: 'bottom-left',
  throughOverdrill: 0,
  cixRelease: '5.0',
  mprVersion: '4.0 Alpha',
};

export interface MachiningHoleOp {
  type: 'hole';
  kind?: string;
  x: number;
  y: number;
  dia: number;
  depth: number;
  through?: boolean;
  face?: 'A' | 'B';
  edge?: 'y0' | 'ymax' | 'x0' | 'xmax';
}

export interface MachiningGrooveOp {
  type: 'groove';
  x1: number;
  y1: number;
  x2: number;
  y2: number;
  width: number;
  depth: number;
  face?: 'A' | 'B';
}

export type MachiningExportOp = MachiningHoleOp | MachiningGrooveOp;

export interface MachiningExportPanel {
  panel: string;
  width: number;
  length: number;
  thickness: number;
  ops: MachiningExportOp[];
}

const isHole = (op: MachiningExportOp): op is MachiningHoleOp => op.type === 'hole';
const num = (n: number) => (Math.round(n * 1000) / 1000).toString();
const GROOVE_AXIS_TOL_MM = 0.05;

/** Homag woodWOP tool mnemonic per hole kind (operator-visible in MPR). */
const MPR_KIND_LABEL: Record<string, string> = {
  shelf: 'SHELF',
  hingeCup: 'HINGE_CUP',
  hingeCupScrew: 'HINGE_SCR',
  hingePlate: 'HINGE_PLT',
  dowel: 'DOWEL',
  camBolt: 'CAM_BOLT',
  camDisc: 'CAM_DISC',
  runnerScrew: 'RUNNER',
  handle: 'HANDLE',
  confirmat: 'CONFIRMAT',
  pilot: 'PILOT',
  hanger: 'HANGER',
  frontFixing: 'FRONT_FIX',
  service: 'SERVICE',
};

function kindLabel(kind: string | undefined): string {
  if (!kind) return 'HOLE';
  return MPR_KIND_LABEL[kind] ?? kind.toUpperCase();
}

function isVerticalGroove(g: MachiningGrooveOp): boolean {
  return Math.abs(g.x1 - g.x2) <= GROOVE_AXIS_TOL_MM;
}

function isHorizontalGroove(g: MachiningGrooveOp): boolean {
  return Math.abs(g.y1 - g.y2) <= GROOVE_AXIS_TOL_MM;
}

function isAxisAlignedGroove(g: MachiningGrooveOp): boolean {
  return isHorizontalGroove(g) || isVerticalGroove(g);
}

/** woodWOP route macro for non-axis-aligned grooves (PROD-1210 depth). */
function mprRouteGroove(g: MachiningGrooveOp, seq: number): string {
  return [
    `<${seq} \\Lr\\>`,
    `MN="ROUTE"`,
    `XA="${num(g.x1)}"`,
    `YA="${num(g.y1)}"`,
    `XE="${num(g.x2)}"`,
    `YE="${num(g.y2)}"`,
    `NTI="${num(g.depth)}"`,
    `NBR="${num(g.width)}"`,
    `AB="${g.face === 'B' ? 1 : 0}"`,
    '',
  ].join('\n');
}

/** bSolid ROUT macro for angled grooves (PROD-1211 depth). */
function cixRoute(g: MachiningGrooveOp): string {
  const side = g.face === 'B' ? 1 : 0;
  return [
    'BEGIN MACRO',
    '\tNAME=ROUT',
    `\tPARAM,NAME=DESC,VALUE="ROUTE"`,
    `\tPARAM,NAME=SIDE,VALUE=${side}`,
    `\tPARAM,NAME=XE,VALUE=${num(g.x1)}`,
    `\tPARAM,NAME=YE,VALUE=${num(g.y1)}`,
    `\tPARAM,NAME=ZE,VALUE=${num(g.x2)}`,
    `\tPARAM,NAME=WE,VALUE=${num(g.y2)}`,
    `\tPARAM,NAME=DP,VALUE=${num(g.depth)}`,
    `\tPARAM,NAME=TNO,VALUE=${num(g.width)}`,
    'END MACRO',
  ].join('\n');
}

export function sanitizeMachiningFileName(name: string): string {
  return name.replace(/[^a-z0-9_-]+/gi, '_').replace(/^_+|_+$/g, '') || 'panel';
}

export function transformPanelForProfile(
  p: MachiningExportPanel,
  profile: MachiningExportProfile
): MachiningExportPanel {
  const flip = profile.originCorner === 'top-left';
  const fy = (y: number) => (flip ? p.length - y : y);
  const ops: MachiningExportOp[] = p.ops.map((op) => {
    if (op.type === 'hole') {
      const h: MachiningHoleOp = { ...op, y: fy(op.y) };
      if (flip && h.edge === 'y0') h.edge = 'ymax';
      else if (flip && h.edge === 'ymax') h.edge = 'y0';
      if (h.through) {
        h.through = false;
        h.depth = p.thickness + profile.throughOverdrill;
      }
      return h;
    }
    return { ...op, y1: fy(op.y1), y2: fy(op.y2) };
  });
  return { ...p, ops };
}

function holeLayer(h: MachiningHoleOp): string {
  if (h.edge) return `EDGEBORE_${h.kind ?? 'hole'}_D${num(h.dia)}_T${num(h.depth)}_${h.edge.toUpperCase()}`;
  return `BORE_${h.kind ?? 'hole'}_D${num(h.dia)}_T${num(h.through ? 0 : h.depth)}_F${h.face ?? 'A'}`;
}

const CIX_SIDE: Record<string, number> = { y0: 3, ymax: 4, x0: 5, xmax: 6 };
const MPR_BO: Record<string, number> = { y0: 1, ymax: 2, x0: 3, xmax: 4 };

function grooveLayer(g: MachiningGrooveOp): string {
  return `GROOVE_W${num(g.width)}_T${num(g.depth)}_F${g.face ?? 'A'}`;
}

function dxfLayerTable(layers: string[]): string[] {
  const out = ['0', 'SECTION', '2', 'TABLES', '0', 'TABLE', '2', 'LAYER', '70', String(layers.length)];
  for (const name of layers) {
    out.push('0', 'LAYER', '2', name, '70', '0', '62', '7', '6', 'CONTINUOUS');
  }
  out.push('0', 'ENDTAB', '0', 'ENDSEC');
  return out;
}

function dxfCircle(layer: string, x: number, y: number, r: number): string[] {
  return ['0', 'CIRCLE', '8', layer, '10', num(x), '20', num(y), '30', '0', '40', num(r)];
}

function dxfLine(layer: string, x1: number, y1: number, x2: number, y2: number): string[] {
  return ['0', 'LINE', '8', layer, '10', num(x1), '20', num(y1), '30', '0', '11', num(x2), '21', num(y2), '31', '0'];
}

export function buildPanelDxf(p: MachiningExportPanel): string {
  const layers = new Set<string>(['OUTLINE']);
  const entities: string[] = [];
  entities.push(...dxfLine('OUTLINE', 0, 0, p.width, 0));
  entities.push(...dxfLine('OUTLINE', p.width, 0, p.width, p.length));
  entities.push(...dxfLine('OUTLINE', p.width, p.length, 0, p.length));
  entities.push(...dxfLine('OUTLINE', 0, p.length, 0, 0));
  for (const op of p.ops) {
    if (isHole(op)) {
      const layer = holeLayer(op);
      layers.add(layer);
      entities.push(...dxfCircle(layer, op.x, op.y, op.dia / 2));
    } else {
      const layer = grooveLayer(op);
      layers.add(layer);
      entities.push(...dxfLine(layer, op.x1, op.y1, op.x2, op.y2));
    }
  }
  const lines = [
    '0', 'SECTION', '2', 'HEADER',
    '9', '$INSUNITS', '70', '4',
    '9', '$MEASUREMENT', '70', '1',
    '0', 'ENDSEC',
    ...dxfLayerTable([...layers]),
    '0', 'SECTION', '2', 'ENTITIES',
    ...entities,
    '0', 'ENDSEC',
    '0', 'EOF',
  ];
  return lines.join('\n');
}

function cixBore(h: MachiningHoleOp): string {
  const kind = kindLabel(h.kind);
  if (h.edge) {
    return [
      'BEGIN MACRO',
      '\tNAME=BH',
      `\tPARAM,NAME=DESC,VALUE="${kind}"`,
      `\tPARAM,NAME=SIDE,VALUE=${CIX_SIDE[h.edge]}`,
      `\tPARAM,NAME=X,VALUE=${num(h.x)}`,
      `\tPARAM,NAME=Y,VALUE=${num(h.y)}`,
      `\tPARAM,NAME=DP,VALUE=${num(h.depth)}`,
      `\tPARAM,NAME=DIA,VALUE=${num(h.dia)}`,
      'END MACRO',
    ].join('\n');
  }
  return [
    'BEGIN MACRO',
    '\tNAME=BG',
    `\tPARAM,NAME=DESC,VALUE="${kind}"`,
    `\tPARAM,NAME=SIDE,VALUE=${h.face === 'B' ? 1 : 0}`,
    `\tPARAM,NAME=CRN,VALUE="1"`,
    `\tPARAM,NAME=X,VALUE=${num(h.x)}`,
    `\tPARAM,NAME=Y,VALUE=${num(h.y)}`,
    `\tPARAM,NAME=DP,VALUE=${num(h.through ? 0 : h.depth)}`,
    `\tPARAM,NAME=DIA,VALUE=${num(h.dia)}`,
    `\tPARAM,NAME=THR,VALUE=${h.through ? 1 : 0}`,
    'END MACRO',
  ].join('\n');
}

function cixGroove(g: MachiningGrooveOp): string {
  const side = g.face === 'B' ? 1 : 0;
  if (isVerticalGroove(g)) {
    return [
      'BEGIN MACRO',
      '\tNAME=ROUTG',
      `\tPARAM,NAME=DESC,VALUE="GROOVE"`,
      `\tPARAM,NAME=X,VALUE=${num((g.x1 + g.x2) / 2)}`,
      `\tPARAM,NAME=Y1,VALUE=${num(Math.min(g.y1, g.y2))}`,
      `\tPARAM,NAME=Y2,VALUE=${num(Math.max(g.y1, g.y2))}`,
      `\tPARAM,NAME=DP,VALUE=${num(g.depth)}`,
      `\tPARAM,NAME=WIDTH,VALUE=${num(g.width)}`,
      `\tPARAM,NAME=SIDE,VALUE=${side}`,
      'END MACRO',
    ].join('\n');
  }
  if (isHorizontalGroove(g)) {
    return [
      'BEGIN MACRO',
      '\tNAME=ROUTG',
      `\tPARAM,NAME=DESC,VALUE="GROOVE_H"`,
      `\tPARAM,NAME=Y,VALUE=${num((g.y1 + g.y2) / 2)}`,
      `\tPARAM,NAME=X1,VALUE=${num(Math.min(g.x1, g.x2))}`,
      `\tPARAM,NAME=X2,VALUE=${num(Math.max(g.x1, g.x2))}`,
      `\tPARAM,NAME=DP,VALUE=${num(g.depth)}`,
      `\tPARAM,NAME=WIDTH,VALUE=${num(g.width)}`,
      `\tPARAM,NAME=SIDE,VALUE=${side}`,
      'END MACRO',
    ].join('\n');
  }
  return [
    'BEGIN MACRO',
    '\tNAME=ROUT',
    `\tPARAM,NAME=DESC,VALUE="GROOVE_ANG"`,
    `\tPARAM,NAME=X1,VALUE=${num(g.x1)}`,
    `\tPARAM,NAME=Y1,VALUE=${num(g.y1)}`,
    `\tPARAM,NAME=X2,VALUE=${num(g.x2)}`,
    `\tPARAM,NAME=Y2,VALUE=${num(g.y2)}`,
    `\tPARAM,NAME=DP,VALUE=${num(g.depth)}`,
    `\tPARAM,NAME=WIDTH,VALUE=${num(g.width)}`,
    `\tPARAM,NAME=SIDE,VALUE=${side}`,
    'END MACRO',
  ].join('\n');
}

export function buildPanelCix(p: MachiningExportPanel, release = '5.0'): string {
  const out: string[] = [
    'BEGIN ID CID_MACHINING',
    `\tREL=${release}`,
    'END ID',
    'BEGIN MAINDATA',
    `\tLPX=${num(p.width)}`,
    `\tLPY=${num(p.length)}`,
    `\tLPZ=${num(p.thickness)}`,
    `\tORLST="1"`,
    `\tSIMMETRY=1`,
    `\tTLCHK=0`,
    `\tUNIQUE=0`,
    `\tMATERIAL="${p.panel}"`,
    'END MAINDATA',
  ];
  for (const op of p.ops) out.push(isHole(op) ? cixBore(op) : cixGrooveOrPocket(op, p));
  return out.join('\n');
}

function mprBore(h: MachiningHoleOp, thickness: number, seq: number): string {
  const label = kindLabel(h.kind);
  if (h.edge) {
    return [
      `<${seq} \\BohrHoriz\\>`,
      `MN="${label}"`,
      `XA="${num(h.x)}"`,
      `YA="${num(h.y)}"`,
      `BM="${num(h.dia)}"`,
      `DU="${num(h.dia)}"`,
      `TI="${num(h.depth)}"`,
      `BO="${MPR_BO[h.edge]}"`,
      '',
    ].join('\n');
  }
  return [
    `<${seq} \\BohrVert\\>`,
    `MN="${label}"`,
    `XA="${num(h.x)}"`,
    `YA="${num(h.y)}"`,
    `BM="${num(h.dia)}"`,
    `DU="${num(h.dia)}"`,
    `TI="${num(h.through ? thickness : h.depth)}"`,
    `AB="${h.face === 'B' ? 1 : 0}"`,
    '',
  ].join('\n');
}

function mprGroove(g: MachiningGrooveOp, seq: number): string {
  if (!isAxisAlignedGroove(g)) return mprRouteGroove(g, seq);
  return [
    `<${seq} \\Nut\\>`,
    `MN="GROOVE"`,
    `XA="${num(g.x1)}"`,
    `YA="${num(g.y1)}"`,
    `XE="${num(g.x2)}"`,
    `YE="${num(g.y2)}"`,
    `NTI="${num(g.depth)}"`,
    `NBR="${num(g.width)}"`,
    `AB="${g.face === 'B' ? 1 : 0}"`,
    '',
  ].join('\n');
}

interface MprToolRow {
  name: string;
  dia: number;
}

/** Collect unique tool definitions for woodWOP \\Kr\\ catalog (PROD-1210). */
function collectMprTools(ops: MachiningExportOp[]): MprToolRow[] {
  const seen = new Map<string, MprToolRow>();
  for (const op of ops) {
    if (isHole(op)) {
      const name = kindLabel(op.kind);
      const key = `hole:${name}:${op.dia}`;
      if (!seen.has(key)) seen.set(key, { name, dia: op.dia });
    } else {
      const key = `groove:${op.width}`;
      if (!seen.has(key)) seen.set(key, { name: 'GROOVE', dia: op.width });
    }
  }
  return [...seen.values()];
}

function mprToolCatalog(tools: MprToolRow[], startSeq = 105): string[] {
  const lines: string[] = ['[002', ''];
  let seq = startSeq;
  for (const tool of tools) {
    lines.push(
      `<${seq} \\Kr\\>`,
      `NM="${tool.name}"`,
      `DU="${num(tool.dia)}"`,
      `BM="${num(tool.dia)}"`,
      `AN="0"`,
      '',
    );
    seq += 1;
  }
  lines.push(']', '');
  return lines;
}

function cixPocket(g: MachiningGrooveOp): string {
  const side = g.face === 'B' ? 1 : 0;
  const x1 = Math.min(g.x1, g.x2);
  const y1 = Math.min(g.y1, g.y2);
  const x2 = Math.max(g.x1, g.x2);
  const y2 = Math.max(g.y1, g.y2);
  return [
    'BEGIN MACRO',
    '\tNAME=POCKET',
    `\tPARAM,NAME=DESC,VALUE="POCKET"`,
    `\tPARAM,NAME=SIDE,VALUE=${side}`,
    `\tPARAM,NAME=X1,VALUE=${num(x1)}`,
    `\tPARAM,NAME=Y1,VALUE=${num(y1)}`,
    `\tPARAM,NAME=X2,VALUE=${num(x2)}`,
    `\tPARAM,NAME=Y2,VALUE=${num(y2)}`,
    `\tPARAM,NAME=DP,VALUE=${num(g.depth)}`,
    'END MACRO',
  ].join('\n');
}

/** Closed rectangular dado/pocket (not full-span groove) uses POCKET macro (PROD-1211). */
function cixGrooveOrPocket(g: MachiningGrooveOp, panel: MachiningExportPanel): string {
  if (!isAxisAlignedGroove(g)) return cixRoute(g);
  const spanX = Math.abs(g.x2 - g.x1);
  const spanY = Math.abs(g.y2 - g.y1);
  const fullSpan =
    (isHorizontalGroove(g) && spanX >= panel.width - GROOVE_AXIS_TOL_MM) ||
    (isVerticalGroove(g) && spanY >= panel.length - GROOVE_AXIS_TOL_MM);
  if (!fullSpan && g.depth >= 3) return cixPocket(g);
  return cixGroove(g);
}

function woodtechToolCatalog(tools: MprToolRow[], startSeq = 105): string[] {
  const lines: string[] = ['[002', ''];
  let seq = startSeq;
  let toolNo = 1;
  for (const tool of tools) {
    lines.push(
      `<${seq} \\TNo\\>`,
      `TN="${toolNo}"`,
      `NM="${tool.name}"`,
      `DU="${num(tool.dia)}"`,
      `BM="${num(tool.dia)}"`,
      '',
    );
    seq += 1;
    toolNo += 1;
  }
  lines.push(']', '');
  return lines;
}

export function buildPanelMprWoodTech(p: MachiningExportPanel, version = '3.0'): string {
  const out: string[] = [
    '[H',
    `VERSION="${version}"`,
    'OP="1"',
    '',
    '[001',
    `KM="lamnaplus"`,
    `BESCH="${p.panel.replace(/"/g, '""')}"`,
    '',
    '<100 \\WerkStck\\>',
    `L="${num(p.width)}"`,
    `B="${num(p.length)}"`,
    `D="${num(p.thickness)}"`,
    '',
  ];
  const tools = collectMprTools(p.ops);
  if (tools.length > 0) out.push(...woodtechToolCatalog(tools));
  let seq = 101;
  for (const op of p.ops) out.push(isHole(op) ? mprBore(op, p.thickness, seq++) : mprGroove(op, seq++));
  out.push(']', '');
  return out.join('\n');
}

export function buildPanelMpr(p: MachiningExportPanel, version = '4.0 Alpha'): string {
  const out: string[] = [
    '[H',
    `VERSION="${version}"`,
    'OP="1"',
    'O2="0"',
    '',
    '[001',
    `KM="lamnaplus"`,
    `BESCH="${p.panel.replace(/"/g, '""')}"`,
    '',
    '<100 \\WerkStck\\>',
    `L="${num(p.width)}"`,
    `B="${num(p.length)}"`,
    `D="${num(p.thickness)}"`,
    '',
  ];
  const tools = collectMprTools(p.ops);
  if (tools.length > 0) out.push(...mprToolCatalog(tools));
  let seq = 101;
  for (const op of p.ops) out.push(isHole(op) ? mprBore(op, p.thickness, seq++) : mprGroove(op, seq++));
  out.push(']', '');
  return out.join('\n');
}

import { buildPanelBan } from './banExport.js';
import { buildPanelTcn } from './tcnExport.js';
import { buildPanelXxl } from './xxlExport.js';

export function buildMachiningPanelFile(
  p: MachiningExportPanel,
  format: MachineFormat,
  profile: MachiningExportProfile = DEFAULT_MACHINING_EXPORT_PROFILE
): string {
  const tp = transformPanelForProfile(p, profile);
  if (format === 'ban') return buildPanelBan(p, profile);
  if (format === 'tcn') return buildPanelTcn(p, profile);
  if (format === 'xxl') return buildPanelXxl(p, profile);
  if (format === 'cix') return buildPanelCix(tp, profile.cixRelease);
  if (format === 'mpr') {
    if (profile.mprPostprocessor === 'woodtech') return buildPanelMprWoodTech(tp, profile.mprVersion || '3.0');
    return buildPanelMpr(tp, profile.mprVersion);
  }
  return buildPanelDxf(tp);
}

export function bundleMachiningZipEntries(
  panels: MachiningExportPanel[],
  format: MachineFormat,
  profile: MachiningExportProfile = DEFAULT_MACHINING_EXPORT_PROFILE
): { name: string; data: string }[] {
  const drilled = panels.filter((p) => Array.isArray(p.ops) && p.ops.length > 0);
  const seen = new Map<string, number>();
  return drilled.map((p) => {
    const base = sanitizeMachiningFileName(p.panel);
    const n = seen.get(base) ?? 0;
    seen.set(base, n + 1);
    const name = n === 0 ? base : `${base}_${n + 1}`;
    return { name: `${name}.${format}`, data: buildMachiningPanelFile(p, format, profile) };
  });
}
