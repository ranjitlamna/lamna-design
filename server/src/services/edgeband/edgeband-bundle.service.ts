import type { CutlistRow } from '@lamna/types';
import {
  edgebandingProgram,
  edgebandingProgramToOemCsv,
  type EdgebandOemFormat,
} from '@lamna/parametric';

type RowWithPremill = CutlistRow & { premillMm?: number };

/**
 * Machine-neutral or OEM edgebander CSV for a work-order cutlist snapshot.
 */
export function buildEdgebandBundleCsv(
  rows: RowWithPremill[],
  opts: { project?: string; designRevision?: number; format?: EdgebandOemFormat } = {}
): string {
  const format = opts.format ?? 'neutral';
  const lines = edgebandingProgram(rows, {
    premillFor: (r) => ('premillMm' in r ? (r as RowWithPremill).premillMm : undefined) ?? 0,
  });
  const header = [
    opts.project ? `# project=${opts.project}` : null,
    opts.designRevision != null ? `# revision=${opts.designRevision}` : null,
    `# format=${format}`,
    `# generated=${new Date().toISOString()}`,
  ]
    .filter(Boolean)
    .join('\n');
  const csv = edgebandingProgramToOemCsv(lines, format);
  return header ? `${header}\n${csv}` : csv;
}
