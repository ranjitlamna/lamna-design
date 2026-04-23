import type { CutlistRow } from '@lamna/types';

/**
 * WS-P2-19 — naive sawing / cut sequence: stable sort by panel label then thickness.
 * Replace with true part-link + grain-aware optimizer when MES integration lands.
 */
export function sawingCutSequence(rows: CutlistRow[]): string[] {
  return [...rows]
    .sort((a, b) => {
      const pa = a.panel ?? '';
      const pb = b.panel ?? '';
      if (pa !== pb) return pa.localeCompare(pb);
      return (b.thick ?? 0) - (a.thick ?? 0);
    })
    .map((r, i) => `${String(i + 1).padStart(3, '0')} — ${r.panel} (${r.thick ?? '?'} mm)`);
}
