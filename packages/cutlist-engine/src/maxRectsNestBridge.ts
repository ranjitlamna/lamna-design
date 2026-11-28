/**
 * Bridge CutlistRow + BoardSpec into maxRects guillotine packer (lamnaplus frontend legacy).
 * Converts UI board coords (width→x, length→y) to engine nest coords (length→x, width→y).
 */
import {
  packWithMaxRects,
  type OptimizationConfig,
  type PlacedPart as FrontendPlacedPart,
} from './maxRectsGuillotinePack.js';
import { decodeOptimizerRowInfo } from './optimizerRowMeta.js';
import { nestPanelId } from './cutlistRowKey.js';
import { computeRemnantsFromPlacements } from './offcutLibrary.js';
import type { BoardSpec, NestPanel, PlacedRect, RemnantHint } from './nesting.js';
import type { CutlistRow } from './types.js';

export const MAXRECTS_GUILLOTINE_ALGORITHM_ID = 'maxrects-guillotine@1';

export interface MaxRectsNestRuntimeOptions {
  stockTrim?: number;
  partPadding?: number;
  rotation?: boolean;
  packingStrategy?: OptimizationConfig['packingStrategy'];
  grainMatching?: boolean;
  machine?: 'beam-saw' | 'panel-saw';
}

interface ExpandedRowPart {
  nestId: string;
  panelLabel: string;
  partId: number;
}

function edgeBandingFromRow(row: CutlistRow): string {
  return [row.f || '0', row.b || '0', row.l || '0', row.r || '0'].join('|');
}

function expandRows(rows: CutlistRow[]): Array<{ meta: ExpandedRowPart; row: CutlistRow }> {
  const out: Array<{ meta: ExpandedRowPart; row: CutlistRow }> = [];
  let counter = 0;
  for (const row of rows) {
    for (let i = 0; i < row.copies; i++) {
      out.push({
        meta: {
          nestId: nestPanelId(row, i),
          panelLabel: row.panel,
          partId: counter,
        },
        row,
      });
      counter += 1;
    }
  }
  return out;
}

function rowToOptimizerPart(row: CutlistRow, partId: number) {
  const meta = decodeOptimizerRowInfo(row.info);
  return {
    id: partId,
    partNumber: partId,
    description: meta.description || row.panel,
    copies: 1,
    thickness: row.thick,
    width: row.width,
    length: row.length,
    materialName: row.material,
    edgeBanding: edgeBandingFromRow(row),
    // Per-row grain is set by the caller (frontend encodes material grain + exempt panels).
    grainConstraint: row.grain === 'length',
    grainWidthConstraint: row.grain === 'width',
    component: meta.component,
    subAssembly: meta.subAssembly,
    info: meta.info,
    grainMatchGroup: meta.grainMatchGroup,
    grainMatchSeq: meta.grainMatchSeq,
  };
}

function frontendPlacedToEngine(
  fp: FrontendPlacedPart,
  nestId: string,
  panelLabel: string,
): PlacedRect {
  return {
    panelId: nestId,
    panel: panelLabel,
    x: fp.y,
    y: fp.x,
    w: fp.rectLength,
    h: fp.rectWidth,
    cutLengthMm: fp.length,
    cutWidthMm: fp.width,
    rotated: fp.rotated,
  };
}

function expandRowsToNestPanels(rows: CutlistRow[]): NestPanel[] {
  const panels: NestPanel[] = [];
  for (const r of rows) {
    for (let i = 0; i < r.copies; i++) {
      panels.push({
        id: nestPanelId(r, i),
        panel: r.panel,
        width: r.width,
        length: r.length,
        material: r.material,
        thick: r.thick,
        grain: r.grain ?? 'none',
      });
    }
  }
  return panels;
}

export function packCutlistRowsMaxRects(
  rows: CutlistRow[],
  board: BoardSpec,
  opts: MaxRectsNestRuntimeOptions = {},
): {
  sheets: Array<{ placed: PlacedRect[]; utilization: number; remnants: RemnantHint[] }>;
  unplaced: NestPanel[];
} {
  const entries = expandRows(rows);
  const allNestPanels = expandRowsToNestPanels(rows);
  const parts = entries.map((e) => rowToOptimizerPart(e.row, e.meta.partId));
  const metaByPartId = new Map(entries.map((e) => [e.meta.partId, e.meta]));

  const kerf = board.kerf ?? 3.2;
  const material = {
    name: board.material,
    width: board.width,
    length: board.length,
    thickness: board.thick,
    hasGrain: parts.some((p) => p.grainConstraint || p.grainWidthConstraint),
  };

  const config: OptimizationConfig = {
    kerf,
    stockTrim: opts.stockTrim ?? 3,
    partPadding: opts.partPadding ?? 0,
    rotation: opts.rotation ?? true,
    grainConstraint: material.hasGrain,
    packingStrategy: opts.packingStrategy ?? 'low-waste',
    grainMatching: opts.grainMatching ?? false,
    nestMachine: opts.machine,
  };

  const result = packWithMaxRects(parts, material, config);
  const layout = result.layouts[0];
  if (!layout || layout.sheets.length === 0) {
    return { sheets: [], unplaced: allNestPanels };
  }

  const boardArea = board.width * board.length;
  const placedIds = new Set<string>();

  const sheets = layout.sheets.map((sheet) => {
    const placed = sheet.parts.map((fp) => {
      const meta = metaByPartId.get(fp.partNumber) ?? metaByPartId.get(fp.partId);
      const rect = frontendPlacedToEngine(
        fp,
        meta?.nestId ?? `${fp.description}#${fp.partId}`,
        meta?.panelLabel ?? fp.description,
      );
      placedIds.add(rect.panelId);
      return rect;
    });
    const usedArea = placed.reduce((s, r) => s + r.w * r.h, 0);
    const remnants = computeRemnantsFromPlacements(board.length, board.width, placed, {
      trimMm: config.stockTrim,
      kerf,
    });
    return {
      placed,
      utilization: boardArea > 0 ? usedArea / boardArea : 0,
      remnants,
    };
  });

  const unplaced = allNestPanels.filter((p) => !placedIds.has(p.id));

  return { sheets, unplaced };
}
