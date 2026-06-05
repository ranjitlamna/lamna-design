import type { CutlistRow } from '@lamna/types';
import {
  rowToBiesseCix,
  rowToGcode,
  POSTPROCESSORS,
  type CncBundleFormat,
  type CncVendor,
  type PostprocessorOptions,
} from '@lamna/parametric';
import { useQuery } from '@tanstack/react-query';
import { designApi } from '../lib/api';

/** Server-authoritative list of CAM formats (GET /cnc/formats). */
export function useCncFormats() {
  return useQuery({
    queryKey: ['cnc-formats'],
    queryFn: async () => {
      const res = await designApi.get<{
        enabled: CncBundleFormat[];
        all: CncBundleFormat[];
        labels: Record<string, string>;
      }>('/cnc/formats');
      return res.data;
    },
    staleTime: 60_000,
  });
}

/**
 * Pack all rows into a single text bundle for download. We avoid a real
 * ZIP dependency by emitting a concatenated text archive with `--- FILE: ---`
 * delimiters; CAM operators routinely split this on the shop floor. For
 * production, swap in `jszip` if/when needed.
 */
export function exportCixBundle(
  rows: CutlistRow[],
  opts: PostprocessorOptions = {},
  filename = `lamna-cix-${Date.now()}.txt`
): void {
  const parts: string[] = [];
  let i = 1;
  for (const r of rows) {
    for (let c = 0; c < r.copies; c++) {
      const { filename: fn, contents } = rowToBiesseCix(r, i, opts);
      parts.push(`--- FILE: ${fn} ---`);
      parts.push(contents);
      parts.push('');
      i++;
    }
  }
  download(parts.join('\n'), filename, 'text/plain;charset=utf-8;');
}

/**
 * Concatenated G-code for ALL rows. Each row is preceded by a `(panel: ...)`
 * comment; some controllers ignore comments while others stop on them, so
 * operators may want to split per-panel before running on hardware.
 */
export function exportGcodeBundle(
  rows: CutlistRow[],
  opts: PostprocessorOptions = {},
  filename = `lamna-gcode-${Date.now()}.nc`
): void {
  const parts: string[] = [];
  for (const r of rows) {
    for (let c = 0; c < r.copies; c++) {
      parts.push(`(panel: ${r.panel} copy ${c + 1}/${r.copies})`);
      parts.push(rowToGcode(r, opts));
      parts.push('');
    }
  }
  download(parts.join('\n'), filename, 'text/plain;charset=utf-8;');
}

/**
 * Generic vendor bundle exporter. Picks the registered postprocessor by id
 * (`biesse` / `homag` / `scm` / `felder` / `gcode`) and packs all rows into a
 * single concatenated text archive with `--- FILE: ---` delimiters, mirroring
 * the legacy CIX bundle shape so the shop-floor split workflow stays the same.
 */
export function exportVendorBundle(
  rows: CutlistRow[],
  vendor: CncVendor,
  opts: PostprocessorOptions = {},
  filename?: string
): void {
  const post = POSTPROCESSORS[vendor];
  const parts: string[] = [];
  rows.forEach((r, idx) => {
    const { filename: fn, contents } = post.generate(r, idx + 1, opts);
    parts.push(`--- FILE: ${fn} ---`);
    parts.push(contents);
    parts.push('');
  });
  const fname = filename ?? `lamna-${vendor}-${Date.now()}.txt`;
  download(parts.join('\n'), fname, 'text/plain;charset=utf-8;');
}

export const VENDOR_OPTIONS: Array<{ id: CncVendor; label: string }> = (
  Object.values(POSTPROCESSORS)
).map((p) => ({ id: p.id, label: p.label }));

/**
 * Calls `POST /cnc/bundle` (server-authoritative CAM pack). Respects
 * `CNC_EXPORT_FORMATS` on the server; in dev the API enables a small default
 * set when the env var is unset.
 */
export async function downloadServerCncBundle(
  rows: CutlistRow[],
  opts: {
    project?: string;
    author?: string;
    formats?: CncBundleFormat[];
    filename?: string;
    designId?: string;
    designRevision?: number;
    designVersionId?: string;
  } = {}
): Promise<void> {
  const res = await designApi.post<{ bundle: string; formatsUsed: CncBundleFormat[] }>('/cnc/bundle', {
    rows,
    project: opts.project,
    author: opts.author,
    formats: opts.formats,
    designId: opts.designId,
    designRevision: opts.designRevision,
    designVersionId: opts.designVersionId,
  });
  const fname =
    opts.filename ??
    `lamna-cnc-${(opts.project ?? 'cutlist').replace(/\s+/g, '-')}-${Date.now()}.txt`;
  download(res.data.bundle, fname, 'text/plain;charset=utf-8');
}

function download(content: string, filename: string, mime: string) {
  const blob = new Blob([content], { type: mime });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = filename;
  a.click();
  URL.revokeObjectURL(url);
}
