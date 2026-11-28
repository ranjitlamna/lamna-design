import type { CutlistRow } from '@lamna/types';
import { hingeSetoutNote, resolveRowStock, unresolvedStockDescription, parseMachiningOps, parsedMachiningToOps } from '@lamna/parametric';
import type { LpEdgeBandingSide, LpMaterial, LpPanelInput } from './lamnaplus-cutlist.service.js';
import { resolveLpMaterial } from './lp-material-sync.service.js';

const bareEdge = (value: string | undefined) => !value?.trim() || /^(0|none|bare)$/i.test(value.trim());

function edgeSide(
  raw: string,
  defaultEbMasterId: number | null,
  edgeNotationToMasterId?: Map<string, number>
): LpEdgeBandingSide | undefined {
  if (bareEdge(raw)) return undefined;
  const [code, gauge, width] = raw.trim().split('*');
  const numeric = Number(code);
  const numbered = Number.isFinite(numeric) && numeric > 0;
  const masterId = numbered ? defaultEbMasterId :
    edgeNotationToMasterId ? edgeNotationToMasterId.get(code!.toLowerCase()) : defaultEbMasterId;
  const thickness = numbered ? numeric : Number(gauge ?? 0.8);
  const tapeWidth = Number(width ?? 22);
  if (!masterId || !(thickness > 0 && Number.isFinite(thickness) && tapeWidth > 0 && Number.isFinite(tapeWidth))) return undefined;
  return { edge_banding_master_id: masterId, thickness, width: tapeWidth, uom: 'mm' };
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
    projectId?: number;
    edgeNotationToMasterId?: Map<string, number>;
    missing?: Set<string>;
    provenance?: LpPanelProvenance;
  } = {}
): LpPanelInput[] {
  const panels: LpPanelInput[] = [];
  const unresolvedEdges: string[] = [];
  for (const row of rows) {
    const mat = resolveRowStock(matIndex, row, opts.projectId, resolveLpMaterial);
    if (!mat) {
      opts.missing?.add(unresolvedStockDescription(row));
      continue;
    }
    const defaultEb = mat.edgeBandingMasterId ?? null;
    for (const raw of [row.f, row.b, row.l, row.r]) {
      if (!bareEdge(raw) && !edgeSide(raw, defaultEb, opts.edgeNotationToMasterId)) {
        unresolvedEdges.push(raw);
      }
    }
    const parsed = parseMachiningOps(row.info);
    const ops = parsedMachiningToOps(parsed, row.length);
    const panel: LpPanelInput = {
      panel_type: row.panel,
      num_copies: row.copies * (row.qty ?? 1),
      description: [
        row.info,
        ...(row.shutterDatum ?? []).map(hingeSetoutNote),
        row.panelMaterials?.edgeBandCode ? 'Project edge band: ' + row.panelMaterials.edgeBandCode : undefined,
      ].filter(Boolean).join('; ') || undefined,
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
        ops: ops.map((op) => ({ ...op }) as Record<string, unknown>),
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
        ...(row.grain && { grain: row.grain }),
        ...(opts.provenance.moduleId && opts.provenance.revision != null && {
          releaseLineId: releaseLineId(opts.provenance.designId, opts.provenance.revision, opts.provenance.moduleId, row.panel),
        }),
        ...(row.shutterDatum?.length && {shutterDatum:row.shutterDatum}),
        shape:row.shape, cncRotation:row.cncRotation,
        ...(opts.provenance.hardware?.length ? { hardware: opts.provenance.hardware } : {}),
      };
    }
    panels.push(panel);
  }
  if (unresolvedEdges.length) {
    for (const code of unresolvedEdges) opts.missing?.add(`edge ${code}`);
    return [];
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
      ops: ops.map((op) => ({ ...op }) as Record<string, unknown>),
    },
    machining_status: panel.machining_status ?? 'ready',
  };
}
import { releaseLineId } from './cutlist-replace-intent.js';
