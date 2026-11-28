/**
 * Nesting router G-code export (PROD-1250) — NcStudio/Syntec/LNC-style RS274 programs.
 * Per-sheet `.nc` from nested layout + translated machining ops + part outline cuts.
 */
import type { NestedSheetBoard } from './nestedSheetExport.js';
import {
  transformPanelForProfile,
  type MachiningExportPanel,
  type MachiningExportProfile,
  type MachiningGrooveOp,
  type MachiningHoleOp,
  DEFAULT_MACHINING_EXPORT_PROFILE,
} from './machiningFileExport.js';

export interface GcodeToolSpec {
  number: number;
  diameter: number;
}

export interface GcodeNestProfile {
  safeZ: number;
  cutDepth: number;
  spindleRpm: number;
  rapidFeed: number;
  cutFeed: number;
  plungeFeed: number;
  workOffset: string;
  /** Z=0 on spoilboard surface (true) or part top face (false). */
  zZeroOnSpoilboard: boolean;
  spoilboardThickness: number;
  tools: {
    cut: GcodeToolSpec;
    groove: GcodeToolSpec;
    drillSmall: GcodeToolSpec;
    drillLarge: GcodeToolSpec;
  };
}

export const DEFAULT_GCODE_NEST_PROFILE: GcodeNestProfile = {
  safeZ: 30,
  cutDepth: 18.5,
  spindleRpm: 18000,
  rapidFeed: 15000,
  cutFeed: 8000,
  plungeFeed: 3000,
  workOffset: 'G54',
  zZeroOnSpoilboard: false,
  spoilboardThickness: 0,
  tools: {
    cut: { number: 1, diameter: 6 },
    groove: { number: 2, diameter: 5 },
    drillSmall: { number: 3, diameter: 10 },
    drillLarge: { number: 4, diameter: 15 },
  },
};

const num = (n: number) => (Math.round(n * 1000) / 1000).toFixed(3);

function isHole(op: MachiningExportPanel['ops'][number]): op is MachiningHoleOp {
  return op.type === 'hole';
}

function isGroove(op: MachiningExportPanel['ops'][number]): op is MachiningGrooveOp {
  return op.type === 'groove';
}

function zTop(profile: GcodeNestProfile, thickness: number): number {
  return profile.zZeroOnSpoilboard ? profile.spoilboardThickness + thickness : 0;
}

function zCut(profile: GcodeNestProfile, depth: number, thickness: number): number {
  const top = zTop(profile, thickness);
  return top - depth;
}

function pickDrillTool(profile: GcodeNestProfile, dia: number): GcodeToolSpec {
  return dia <= 12 ? profile.tools.drillSmall : profile.tools.drillLarge;
}

function toolChangeLines(profile: GcodeNestProfile, tool: GcodeToolSpec): string[] {
  return [
    `T${tool.number}`,
    `M03 S${profile.spindleRpm}`,
    `G43 H${tool.number}`,
    profile.workOffset,
  ];
}

function toolStopLine(): string[] {
  return ['M05'];
}

function translatePanelOps(
  panel: MachiningExportPanel,
  offsetX: number,
  offsetY: number,
  machProfile: MachiningExportProfile,
): MachiningExportPanel {
  const base = transformPanelForProfile(panel, machProfile);
  const ops = base.ops.map((op) => {
    if (op.type === 'hole') {
      return { ...op, x: op.x + offsetX, y: op.y + offsetY };
    }
    return {
      ...op,
      x1: op.x1 + offsetX,
      y1: op.y1 + offsetY,
      x2: op.x2 + offsetX,
      y2: op.y2 + offsetY,
    };
  });
  return { ...base, ops };
}

function emitDrill(
  lines: string[],
  profile: GcodeNestProfile,
  x: number,
  y: number,
  dia: number,
  depth: number,
  thickness: number,
  currentTool: number | null,
): number {
  const tool = pickDrillTool(profile, dia);
  // Holes wider than the largest drill get helically milled with the cut tool.
  if (dia > profile.tools.drillLarge.diameter) {
    return emitMilledHole(lines, profile, x, y, dia, depth, thickness, currentTool);
  }
  if (currentTool !== tool.number) {
    if (currentTool != null) lines.push(...toolStopLine());
    lines.push(...toolChangeLines(profile, tool));
    currentTool = tool.number;
  }
  const zSafe = profile.safeZ;
  const zBottom = zCut(profile, depth, thickness);
  lines.push(`G0 X${num(x)} Y${num(y)}`);
  lines.push(`G0 Z${num(zSafe)}`);
  lines.push(`G1 Z${num(zBottom)} F${profile.plungeFeed}`);
  lines.push(`G0 Z${num(zSafe)}`);
  return currentTool;
}

function emitMilledHole(
  lines: string[],
  profile: GcodeNestProfile,
  x: number,
  y: number,
  dia: number,
  depth: number,
  thickness: number,
  currentTool: number | null,
): number {
  const tool = profile.tools.cut;
  if (currentTool !== tool.number) {
    if (currentTool != null) lines.push(...toolStopLine());
    lines.push(...toolChangeLines(profile, tool));
    currentTool = tool.number;
  }
  const zSafe = profile.safeZ;
  const zBottom = zCut(profile, depth, thickness);
  const pathR = dia / 2 - tool.diameter / 2;
  const startX = x - pathR;
  lines.push(`; MILLHOLE D=${num(dia)} at ${num(x)},${num(y)}`);
  lines.push(`G0 X${num(startX)} Y${num(y)}`);
  lines.push(`G0 Z${num(zSafe)}`);
  lines.push(`G1 Z${num(zBottom)} F${profile.plungeFeed}`);
  lines.push(`G2 X${num(startX)} Y${num(y)} I${num(pathR)} J0.000 F${profile.cutFeed}`);
  lines.push(`G0 Z${num(zSafe)}`);
  return currentTool;
}

function emitGroove(
  lines: string[],
  profile: GcodeNestProfile,
  g: MachiningGrooveOp,
  thickness: number,
  currentTool: number | null,
): number {
  const tool = profile.tools.groove;
  if (currentTool !== tool.number) {
    if (currentTool != null) lines.push(...toolStopLine());
    lines.push(...toolChangeLines(profile, tool));
    currentTool = tool.number;
  }
  const zSafe = profile.safeZ;
  const zBottom = zCut(profile, g.depth, thickness);
  lines.push(`G0 X${num(g.x1)} Y${num(g.y1)}`);
  lines.push(`G0 Z${num(zSafe)}`);
  lines.push(`G1 Z${num(zBottom)} F${profile.plungeFeed}`);
  lines.push(`G1 X${num(g.x2)} Y${num(g.y2)} F${profile.cutFeed}`);
  lines.push(`G0 Z${num(zSafe)}`);
  return currentTool;
}

function emitOutlineCut(
  lines: string[],
  profile: GcodeNestProfile,
  x: number,
  y: number,
  length: number,
  width: number,
  thickness: number,
  currentTool: number | null,
): number {
  const tool = profile.tools.cut;
  if (currentTool !== tool.number) {
    if (currentTool != null) lines.push(...toolStopLine());
    lines.push(...toolChangeLines(profile, tool));
    currentTool = tool.number;
  }
  const zSafe = profile.safeZ;
  const zBottom = zCut(profile, profile.cutDepth, thickness);
  const x2 = x + length;
  const y2 = y + width;
  lines.push(`; OUTLINE ${num(x)},${num(y)} ${num(length)}x${num(width)}`);
  lines.push(`G0 X${num(x)} Y${num(y)}`);
  lines.push(`G0 Z${num(zSafe)}`);
  lines.push(`G1 Z${num(zBottom)} F${profile.plungeFeed}`);
  lines.push(`G1 X${num(x2)} Y${num(y)} F${profile.cutFeed}`);
  lines.push(`G1 X${num(x2)} Y${num(y2)}`);
  lines.push(`G1 X${num(x)} Y${num(y2)}`);
  lines.push(`G1 X${num(x)} Y${num(y)}`);
  lines.push(`G0 Z${num(zSafe)}`);
  return currentTool;
}

/** Build one `.nc` program for a nested sheet (Chinese nesting router convention). */
export function buildNestedSheetGcode(
  board: NestedSheetBoard,
  gcodeProfile: GcodeNestProfile = DEFAULT_GCODE_NEST_PROFILE,
  machProfile: MachiningExportProfile = DEFAULT_MACHINING_EXPORT_PROFILE,
): string {
  const lines: string[] = [
    `(LAMNAPLUS NEST GCODE ${board.boardCode})`,
    `(SHEET ${num(board.boardLength)} x ${num(board.boardWidth)} x ${num(board.thickness)})`,
    'G90',
    gcodeProfile.workOffset,
    'G17',
    'G21',
  ];

  let currentTool: number | null = null;

  for (const pl of board.placements) {
    if (pl.ops?.length) {
      const panel: MachiningExportPanel = {
        panel: pl.panel,
        width: pl.width,
        length: pl.length,
        thickness: pl.thickness || board.thickness,
        ops: pl.ops,
      };
      const translated = translatePanelOps(panel, pl.posX, pl.posY, machProfile);
      const skippedFaceB: string[] = [];
      for (const op of translated.ops) {
        // Blind face-B ops need a panel flip — a single-pass nesting router cannot
        // reach the bottom face. Through-holes are drilled from the top instead.
        if (
          (op.type === 'hole' && !op.edge && op.face === 'B' && !op.through) ||
          (op.type === 'groove' && op.face === 'B')
        ) {
          skippedFaceB.push(
            op.type === 'hole'
              ? `HOLE D${op.dia} at ${num(op.x)},${num(op.y)}`
              : `GROOVE at ${num(op.x1)},${num(op.y1)}`,
          );
          continue;
        }
        if (isHole(op) && !op.edge) {
          const depth = op.through ? board.thickness + 1 : op.depth;
          currentTool = emitDrill(
            lines,
            gcodeProfile,
            op.x,
            op.y,
            op.dia,
            depth,
            board.thickness,
            currentTool,
          );
        } else if (isGroove(op)) {
          currentTool = emitGroove(lines, gcodeProfile, op, board.thickness, currentTool);
        }
      }
      for (const skipped of skippedFaceB) {
        lines.push(`; SKIPPED FACE-B (flip required): ${pl.panel} ${skipped}`);
      }
    }
    currentTool = emitOutlineCut(
      lines,
      gcodeProfile,
      pl.posX,
      pl.posY,
      pl.length,
      pl.width,
      board.thickness,
      currentTool,
    );
  }

  if (currentTool != null) lines.push(...toolStopLine());
  lines.push(`G0 X0.00 Y${num(board.boardWidth)}`);
  lines.push('M30');
  return `${lines.join('\n')}\n`;
}

export function nestedSheetGcodeFilename(boardCode: string): string {
  const safe = boardCode.replace(/[^a-z0-9_-]+/gi, '_') || 'sheet';
  return `${safe}.nc`;
}
