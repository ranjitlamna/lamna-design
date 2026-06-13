import type { CutlistRow } from '@lamna/types';
import type { LpEdgeBandingSide, LpMaterial, LpPanelInput } from './lamnaplus-cutlist.service.js';
import { normalizeMaterialName } from './lp-material-sync.service.js';

/** Edge codes: `C1*0.8*22` (notation × thickness × width). */
function parseEdgeCode(code: string): { thickness?: number; width?: number } | null {
  if (!code || code === '0') return null;
  const parts = code.split('*');
  return {
    thickness: parts[1] ? Number(parts[1]) : undefined,
    width: parts[2] ? Number(parts[2]) : undefined,
  };
}

function edgeSide(
  raw: string,
  defaultEbMasterId: number | null,
  edgeNotationToMasterId?: Map<string, number>
): LpEdgeBandingSide | undefined {
  if (!raw || raw === '0') return undefined;
  const parsed = parseEdgeCode(raw);
  const notation = raw.split('*')[0]?.trim();
  const masterId =
    (notation && edgeNotationToMasterId?.get(notation.toLowerCase())) ?? defaultEbMasterId;
  if (!masterId) return undefined;
  return {
    edge_banding_master_id: masterId,
    thickness: parsed?.thickness ?? 0.8,
    width: parsed?.width ?? 22,
    uom: 'mm',
  };
}

export function cutlistRowsToLpPanels(
  rows: CutlistRow[],
  matIndex: Map<string, LpMaterial>,
  opts: {
    edgeNotationToMasterId?: Map<string, number>;
    missing?: Set<string>;
  } = {}
): LpPanelInput[] {
  const panels: LpPanelInput[] = [];
  for (const row of rows) {
    const mat = matIndex.get(normalizeMaterialName(row.material));
    if (!mat) {
      opts.missing?.add(row.material);
      continue;
    }
    const defaultEb = mat.edgeBandingMasterId ?? null;
    panels.push({
      panel_type: row.panel,
      num_copies: row.copies,
      description: row.info || undefined,
      panel: {
        material_id: mat.id,
        length: row.length,
        width: row.width,
        thickness: row.thick,
        uom: 'mm',
      },
      top_edge_banding: edgeSide(row.f, defaultEb, opts.edgeNotationToMasterId),
      bottom_edge_banding: edgeSide(row.b, defaultEb, opts.edgeNotationToMasterId),
      left_edge_banding: edgeSide(row.l, defaultEb, opts.edgeNotationToMasterId),
      right_edge_banding: edgeSide(row.r, defaultEb, opts.edgeNotationToMasterId),
    });
  }
  return panels;
}
