import { parseDxf } from './dxf/parse.js';

/**
 * Sorted unique layer names from ASCII DXF text (e.g. exported from a DWG).
 * Used by tracing UIs that already have DXF sidecar text.
 */
export function layerNamesFromDxfText(dxfText: string): string[] {
  const { layers } = parseDxf(dxfText);
  return [...new Set(layers)].sort((a, b) => a.localeCompare(b));
}
