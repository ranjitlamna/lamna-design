/**
 * Magi-Cut PTX import (PROD-1240) — parse competitor / CutListEvo exports
 * into lamnaplus layout-run shape.
 */
import type { GuillotineCut } from './guillotineNesting.js';
import type { PtxExportInput, PtxLayoutBoard, PtxPartReq, PtxPlacedPart } from './ptxExport.js';

export interface ParsedPtxDocument {
  jobName: string;
  jobCode: string;
  parts: PtxPartReq[];
  boards: PtxLayoutBoard[];
  kerfMm: number;
  stockTrimMm: number;
  source: 'ptx-import';
}

function parsePtxField(raw: string): string | number {
  const t = raw.trim();
  if (t.startsWith('"') && t.endsWith('"')) return t.slice(1, -1).replace(/""/g, '"');
  const n = Number(t);
  return Number.isFinite(n) ? n : t;
}

/** Split one PTX CSV line respecting quoted fields. */
export function splitPtxLine(line: string): string[] {
  const out: string[] = [];
  let cur = '';
  let inQuote = false;
  for (let i = 0; i < line.length; i++) {
    const ch = line[i]!;
    if (ch === '"') {
      if (inQuote && line[i + 1] === '"') {
        cur += '"';
        i += 1;
      } else {
        inQuote = !inQuote;
      }
      continue;
    }
    if (ch === ',' && !inQuote) {
      out.push(cur);
      cur = '';
      continue;
    }
    cur += ch;
  }
  out.push(cur);
  return out;
}

function ptxStageFromCut(func: number, comment: string): 1 | 2 | 3 {
  const c = comment.toUpperCase();
  if (c.includes('RIP') || func === 1) return 1;
  if (c.includes('HEAD') || func === 3) return 3;
  return 2;
}

function ptxAxisFromStage(stage: 1 | 2 | 3): 'x' | 'y' {
  return stage === 1 ? 'y' : 'x';
}

/**
 * Parse a PTX document exported by lamnaplus, CutListEvo, or Magi-Cut.
 * Supports PARTS_REQ, PARTS_INF, MATERIALS, BOARDS, PATTERNS, PARTS, CUTS.
 */
export function parsePtxDocument(text: string): ParsedPtxDocument {
  const partsByIndex = new Map<number, PtxPartReq>();
  const partDescriptions = new Map<number, string>();
  const materials = new Map<number, { name: string; thick: number; kerf: number; trim: number }>();
  const boardsByIndex = new Map<number, { length: number; width: number; code: string }>();
  const patterns: Array<{ patternIndex: number; matIndex: number; boardIndex: number }> = [];
  const placements = new Map<number, PtxPlacedPart[]>();
  const cutsByPattern = new Map<number, GuillotineCut[]>();

  let jobName = 'Imported job';
  let jobCode = 'IMPORT';

  for (const rawLine of text.split(/\r?\n/)) {
    const line = rawLine.trim();
    if (!line) continue;
    const cols = splitPtxLine(line);
    const record = cols[0]?.trim();
    if (!record) continue;

    if (record === 'JOBS') {
      jobCode = String(parsePtxField(cols[2] ?? '')) || jobCode;
      jobName = String(parsePtxField(cols[3] ?? '')) || jobName;
    } else if (record === 'PARTS_REQ') {
      const idx = Number(parsePtxField(cols[2] ?? '0'));
      partsByIndex.set(idx, {
        partIndex: idx,
        code: String(parsePtxField(cols[3] ?? `P${idx}`)),
        length: Number(parsePtxField(cols[5] ?? '0')),
        width: Number(parsePtxField(cols[6] ?? '0')),
        qty: Number(parsePtxField(cols[7] ?? '1')),
        grain: Number(parsePtxField(cols[10] ?? '0')) as 0 | 1 | 2,
      });
    } else if (record === 'PARTS_INF') {
      const idx = Number(parsePtxField(cols[2] ?? '0'));
      partDescriptions.set(idx, String(parsePtxField(cols[3] ?? '')));
    } else if (record === 'MATERIALS') {
      const matIdx = Number(parsePtxField(cols[2] ?? '0'));
      materials.set(matIdx, {
        name: String(parsePtxField(cols[4] ?? 'Material')),
        thick: Number(parsePtxField(cols[5] ?? '18')),
        kerf: Number(parsePtxField(cols[7] ?? '4.8')),
        trim: Number(parsePtxField(cols[13] ?? '5')),
      });
    } else if (record === 'BOARDS') {
      const boardIdx = Number(parsePtxField(cols[2] ?? '0'));
      boardsByIndex.set(boardIdx, {
        length: Number(parsePtxField(cols[5] ?? '2440')),
        width: Number(parsePtxField(cols[6] ?? '1220')),
        code: String(parsePtxField(cols[10] ?? `BRD${boardIdx}`)),
      });
    } else if (record === 'PATTERNS') {
      patterns.push({
        patternIndex: Number(parsePtxField(cols[2] ?? '0')),
        matIndex: Number(parsePtxField(cols[3] ?? '1')),
        boardIndex: Number(parsePtxField(cols[2] ?? '0')),
      });
    } else if (record === 'PARTS') {
      const patternIndex = Number(parsePtxField(cols[2] ?? '0'));
      const list = placements.get(patternIndex) ?? [];
      list.push({
        partIndex: Number(parsePtxField(cols[4] ?? '0')),
        x: Number(parsePtxField(cols[5] ?? '0')),
        y: Number(parsePtxField(cols[6] ?? '0')),
        width: Number(parsePtxField(cols[7] ?? '0')),
        length: Number(parsePtxField(cols[8] ?? '0')),
      });
      placements.set(patternIndex, list);
    } else if (record === 'CUTS') {
      const patternIndex = Number(parsePtxField(cols[2] ?? '0'));
      const comment = String(parsePtxField(cols[10] ?? cols[9] ?? ''));
      if (comment.toUpperCase() === 'MAIN') continue;
      const func = Number(parsePtxField(cols[5] ?? '0'));
      const stage = ptxStageFromCut(func, comment);
      const cutNumber = Number(parsePtxField(cols[4] ?? cols[3] ?? '1'));
      const partIndex = Number(parsePtxField(cols[8] ?? '0'));
      const dim = Number(parsePtxField(cols[6] ?? '0'));
      const list = cutsByPattern.get(patternIndex) ?? [];
      list.push({
        cutNumber,
        stage,
        axis: ptxAxisFromStage(stage),
        positionMm: dim,
        lengthMm: dim,
        releasesPanelIds: partIndex > 0 ? [String(partIndex)] : [],
      });
      cutsByPattern.set(patternIndex, list);
    }
  }

  for (const [idx, desc] of partDescriptions) {
    const p = partsByIndex.get(idx);
    if (p && desc) partsByIndex.set(idx, { ...p, description: desc });
  }

  const firstMat = materials.values().next().value;
  const kerfMm = firstMat?.kerf ?? 4.8;
  const stockTrimMm = firstMat?.trim ?? 5;

  const boards: PtxLayoutBoard[] = patterns.map((pat, i) => {
    const mat = materials.get(pat.matIndex) ?? firstMat ?? { name: 'Material', thick: 18, kerf: kerfMm, trim: stockTrimMm };
    const brd = boardsByIndex.get(pat.boardIndex) ?? boardsByIndex.get(i + 1) ?? {
      length: 2440,
      width: 1220,
      code: `A${i + 1}`,
    };
    const patternIndex = pat.patternIndex || i + 1;
    return {
      boardNumber: i + 1,
      materialIndex: pat.matIndex,
      boardIndex: pat.boardIndex || i + 1,
      materialName: mat.name,
      width: brd.width,
      length: brd.length,
      thickness: mat.thick,
      parts: placements.get(patternIndex) ?? [],
      cuts: cutsByPattern.get(patternIndex) ?? [],
    };
  });

  return {
    jobName,
    jobCode,
    parts: [...partsByIndex.values()].sort((a, b) => a.partIndex - b.partIndex),
    boards,
    kerfMm,
    stockTrimMm,
    source: 'ptx-import',
  };
}

/** Round-trip check: parse(build(doc)) preserves part and board counts. */
export function ptxImportToExportInput(parsed: ParsedPtxDocument): PtxExportInput {
  return {
    jobName: parsed.jobName,
    jobCode: parsed.jobCode,
    parts: parsed.parts,
    boards: parsed.boards,
    options: { kerfMm: parsed.kerfMm, stockTrimMm: parsed.stockTrimMm },
  };
}
