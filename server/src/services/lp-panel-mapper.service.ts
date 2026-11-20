import type { CutlistRow } from '@lamna/types';
import { parseMachiningOps, parsedMachiningToOps } from '@lamna/parametric';
import type { LpEdgeBandingSide, LpMaterial, LpPanelInput } from './lamnaplus-cutlist.service.js';
import { resolveLpMaterial } from './lp-material-sync.service.js';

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

export interface LpPanelProvenance {
  designId: string;
  moduleId?: string;
  revision?: number;
  importGroupId?: string;
  hardware?: Array<{ sku: string; qty: number; panel?: string; category?: string }>;
}

export function cutlistRowsToLpPanels(
  rows: CutlistRow[],
  matIndex: Map<string, LpMaterial>,
  opts: {
    edgeNotationToMasterId?: Map<string, number>;
    missing?: Set<string>;
    provenance?: LpPanelProvenance;
  } = {}
): LpPanelInput[] {
  const panels: LpPanelInput[] = [];
  for (const row of rows) {
    const mat = resolveLpMaterial(matIndex, row.material);
    if (!mat) {
      opts.missing?.add(row.material);
      continue;
    }
    const defaultEb = mat.edgeBandingMasterId ?? null;
    const parsed = parseMachiningOps(row.info);
    const ops = parsedMachiningToOps(parsed, row.length);
    const panel: LpPanelInput = {
      panel_type: row.panel,
      num_copies: row.copies * (row.qty ?? 1),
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
    };
    if (ops.length) {
      panel.machining = {
        panel: row.panel,
        width: row.width,
        length: row.length,
        thickness: row.thick,
        ops,
      };
      panel.machining_status = 'ready';
    }
    if (opts.provenance) {
      const group =
        opts.provenance.importGroupId ??
        `lamna-design:${opts.provenance.designId}${opts.provenance.moduleId ? `:${opts.provenance.moduleId}` : ''}`;
      panel.importGroupId = group;
      panel.importIntent = {
        source: 'lamna-design',
        designId: opts.provenance.designId,
        moduleId: opts.provenance.moduleId,
        revision: opts.provenance.revision,
        panelKey: row.panel,
        ...(opts.provenance.hardware?.length ? { hardware: opts.provenance.hardware } : {}),
      };
    }
    panels.push(panel);
  }
  return panels;
}

/** Fill Plus machining_json from DSL in `description` when the client omitted it (live-sync). */
export function ensureLpPanelMachining(panel: LpPanelInput): LpPanelInput {
  if (panel.machining?.ops?.length) return panel;
  const parsed = parseMachiningOps(panel.description);
  const ops = parsedMachiningToOps(parsed, panel.panel.length);
  if (!ops.length) return panel;
  return {
    ...panel,
    machining: {
      panel: panel.panel_type,
      width: panel.panel.width,
      length: panel.panel.length,
      thickness: panel.panel.thickness,
      ops,
    },
    machining_status: panel.machining_status ?? 'ready',
  };
}
