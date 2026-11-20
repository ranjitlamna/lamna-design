import type { CutlistRow } from '@lamna/types';

/** Face-aware finish shown in the cutlist Finish column (P4). CSV `material` unchanged. */
export function cutlistFinishLabel(row: CutlistRow): string {
  return row.material?.trim() || '—';
}
