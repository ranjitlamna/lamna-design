/**
 * Nested-sheet CNC export — one program per full sheet (PROD-1235).
 */
import type { TrueShapeBoardCutHints } from './trueShapeCutHints.js';
import {
  buildPanelDxf,
  transformPanelForProfile,
  type MachiningExportPanel,
  type MachiningExportProfile,
  DEFAULT_MACHINING_EXPORT_PROFILE,
} from './machiningFileExport.js';

export interface NestedSheetPlacement {
  panel: string;
  posX: number;
  posY: number;
  width: number;
  length: number;
  thickness: number;
  rotation?: number;
  ops?: MachiningExportPanel['ops'];
}

export interface NestedSheetBoard {
  boardCode: string;
  boardWidth: number;
  boardLength: number;
  thickness: number;
  placements: NestedSheetPlacement[];
}

function translateOps(
  panel: MachiningExportPanel,
  offsetX: number,
  offsetY: number,
  profile: MachiningExportProfile,
): MachiningExportPanel {
  const base = transformPanelForProfile(panel, profile);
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

function dxfLayerTable(layers: string[]): string[] {
  const out: string[] = ['0', 'SECTION', '2', 'TABLES', '0', 'TABLE', '2', 'LAYER', '70', String(layers.length)];
  for (const name of layers) {
    out.push('0', 'LAYER', '2', name, '70', '0', '62', '7', '6', 'CONTINUOUS');
  }
  out.push('0', 'ENDTAB', '0', 'ENDSEC');
  return out;
}

function dxfLine(layer: string, x1: number, y1: number, x2: number, y2: number): string[] {
  return ['0', 'LINE', '8', layer, '10', String(x1), '20', String(y1), '11', String(x2), '21', String(y2)];
}

function dxfCircle(layer: string, x: number, y: number, r: number): string[] {
  return ['0', 'CIRCLE', '8', layer, '10', String(x), '20', String(y), '40', String(r)];
}

/** Single DXF with all panel outlines + machining ops positioned on the nested sheet. */
export function buildNestedSheetDxf(
  board: NestedSheetBoard,
  profile: MachiningExportProfile = DEFAULT_MACHINING_EXPORT_PROFILE,
  cutHints?: TrueShapeBoardCutHints,
): string {
  const entities: string[] = [];
  const layers = new Set<string>(['SHEET', 'OUTLINE']);

  entities.push(...dxfLine('SHEET', 0, 0, board.boardLength, 0));
  entities.push(...dxfLine('SHEET', board.boardLength, 0, board.boardLength, board.boardWidth));
  entities.push(...dxfLine('SHEET', board.boardLength, board.boardWidth, 0, board.boardWidth));
  entities.push(...dxfLine('SHEET', 0, board.boardWidth, 0, 0));

  for (const pl of board.placements) {
    const ox = pl.posX;
    const oy = pl.posY;
    entities.push(...dxfLine('OUTLINE', ox, oy, ox + pl.length, oy));
    entities.push(...dxfLine('OUTLINE', ox + pl.length, oy, ox + pl.length, oy + pl.width));
    entities.push(...dxfLine('OUTLINE', ox + pl.length, oy + pl.width, ox, oy + pl.width));
    entities.push(...dxfLine('OUTLINE', ox, oy + pl.width, ox, oy));

    if (pl.ops?.length) {
      const panel: MachiningExportPanel = {
        panel: pl.panel,
        width: pl.width,
        length: pl.length,
        thickness: pl.thickness,
        ops: pl.ops,
      };
      const shifted = translateOps(panel, ox, oy, profile);
      for (const op of shifted.ops) {
        if (op.type === 'hole') {
          const layer = op.kind ? `HOLE_${op.kind.toUpperCase()}` : 'HOLES';
          layers.add(layer);
          entities.push(...dxfCircle(layer, op.x, op.y, op.dia / 2));
        } else {
          layers.add('GROOVES');
          entities.push(...dxfLine('GROOVES', op.x1, op.y1, op.x2, op.y2));
        }
      }
    }
  }

  if (cutHints) {
    layers.add('COMMON_LINE');
    layers.add('TABS');
    for (const line of cutHints.commonLines) {
      if (line.axis === 'y') {
        entities.push(
          ...dxfLine('COMMON_LINE', line.positionMm, line.spanStartMm, line.positionMm, line.spanEndMm),
        );
      } else {
        entities.push(
          ...dxfLine('COMMON_LINE', line.spanStartMm, line.positionMm, line.spanEndMm, line.positionMm),
        );
      }
    }
    for (const tab of cutHints.tabs) {
      if (tab.axis === 'y') {
        entities.push(...dxfLine('TABS', tab.positionMm, tab.atMm, tab.positionMm, tab.atMm + tab.widthMm));
      } else {
        entities.push(...dxfLine('TABS', tab.atMm, tab.positionMm, tab.atMm + tab.widthMm, tab.positionMm));
      }
    }
  }

  return [
    '0',
    'SECTION',
    '2',
    'HEADER',
    '9',
    '$ACADVER',
    '1',
    'AC1015',
    '0',
    'ENDSEC',
    ...dxfLayerTable([...layers]),
    '0',
    'SECTION',
    '2',
    'ENTITIES',
    ...entities,
    '0',
    'ENDSEC',
    '0',
    'EOF',
  ].join('\n');
}

export function nestedSheetDxfFilename(boardCode: string): string {
  const safe = boardCode.replace(/[^a-z0-9_-]+/gi, '_') || 'sheet';
  return `${safe}_nested.dxf`;
}
