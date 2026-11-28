/**
 * Book-match / veneer stacking hints (PROD-1232).
 * Pairs consecutive grain-match sequences for mirrored sheet stacking.
 */
import type { CutlistRow } from './types.js';
import { decodeOptimizerRowInfo } from './optimizerRowMeta.js';

export interface BookMatchPair {
  group: string;
  pairIndex: number;
  panelA: string;
  panelB: string;
  seqA: number;
  seqB: number;
}

export interface BookMatchStackMeta {
  enabled: boolean;
  pairs: BookMatchPair[];
  /** Sheet indices (0-based) that should be Y-flipped for the B-side veneer. */
  mirrorSheetIndices: number[];
}

function grainMeta(row: CutlistRow): { group?: string; seq?: number } {
  const d = decodeOptimizerRowInfo(row.info);
  return { group: d.grainMatchGroup, seq: d.grainMatchSeq };
}

/** Detect 2-panel book-match pairs from grain-match metadata on rows. */
export function detectBookMatchPairs(rows: CutlistRow[]): BookMatchPair[] {
  const byGroup = new Map<string, Array<{ panel: string; seq: number }>>();
  for (const row of rows) {
    const { group, seq } = grainMeta(row);
    if (!group || seq == null) continue;
    const list = byGroup.get(group) ?? [];
    list.push({ panel: row.panel, seq });
    byGroup.set(group, list);
  }
  const pairs: BookMatchPair[] = [];
  for (const [group, list] of byGroup) {
    const ordered = [...list].sort((a, b) => a.seq - b.seq);
    for (let i = 0; i + 1 < ordered.length; i += 2) {
      const a = ordered[i]!;
      const b = ordered[i + 1]!;
      pairs.push({
        group,
        pairIndex: i / 2,
        panelA: a.panel,
        panelB: b.panel,
        seqA: a.seq,
        seqB: b.seq,
      });
    }
  }
  return pairs;
}

/**
 * When book-match stacking is enabled, odd-indexed sheets in a material group
 * are flagged for Y-mirror (paired veneer B-face).
 */
export function buildBookMatchStackMeta(
  rows: CutlistRow[],
  sheetCountByMaterial: Map<string, number>,
  enabled: boolean,
): BookMatchStackMeta {
  const pairs = enabled ? detectBookMatchPairs(rows) : [];
  const mirrorSheetIndices: number[] = [];
  if (enabled) {
    let cursor = 0;
    for (const count of sheetCountByMaterial.values()) {
      for (let i = 0; i < count; i++) {
        if (i % 2 === 1) mirrorSheetIndices.push(cursor + i);
      }
      cursor += count;
    }
  }
  return { enabled, pairs, mirrorSheetIndices };
}
