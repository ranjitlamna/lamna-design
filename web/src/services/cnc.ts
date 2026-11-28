import type { CutlistRow } from '@lamna/types';
import type { CncBundleFormat } from '@lamna/parametric';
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
 * Calls `POST /cnc/bundle` (server-authoritative CAM pack). Respects
 * `CNC_EXPORT_FORMATS` on the server; in dev the API enables a small default
 * set when the env var is unset.
 */
export async function downloadServerCncBundle(
  _rows: CutlistRow[],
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
