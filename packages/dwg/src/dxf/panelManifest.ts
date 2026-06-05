import { z } from 'zod';
import { PanelDefinitionSchema, type CutlistRow, type Module, type PanelDefinition } from '@lamna/types';

/** DXF TEXT/MTEXT on this layer carries a JSON {@link DxfPanelManifest} body. */
export const DXF_PANEL_MANIFEST_LAYER = /^LAMNA[_-]?PANEL[_-]?MANIFEST$/i;

const DxfPanelManifestModuleSchema = z.object({
  x: z.number(),
  y: z.number(),
  width: z.number().positive(),
  depth: z.number().positive(),
  height: z.number().positive(),
  thick: z.number().positive().max(1000).optional(),
  material: z.string().min(1).max(120).optional(),
});

export const DxfPanelManifestSchema = z.object({
  version: z.literal(1).optional(),
  module: DxfPanelManifestModuleSchema,
  panels: z.array(PanelDefinitionSchema).min(1).max(500),
});

export type DxfPanelManifest = z.infer<typeof DxfPanelManifestSchema>;

export function panelsToCutlistRowsFromDefinitions(panels: PanelDefinition[]): CutlistRow[] {
  const rows: CutlistRow[] = [];
  for (const p of panels) {
    const copies = p.copies ?? 1;
    for (let i = 0; i < copies; i += 1) {
      rows.push({
        panel: p.name,
        copies: 1,
        thick: p.thick,
        width: p.width,
        length: p.length,
        material: p.material,
        f: p.f,
        b: p.b,
        l: p.l,
        r: p.r,
        info: '',
      });
    }
  }
  return rows;
}

function inferShelvesAndDrawers(panels: PanelDefinition[]): { shelves: number; drawers: number } {
  let shelves = 0;
  let drawers = 0;
  for (const p of panels) {
    switch (p.type) {
      case 'shelf':
      case 'shelf_fixed':
      case 'shelf_adjustable':
        shelves += p.copies ?? 1;
        break;
      case 'drawer_front':
        drawers += p.copies ?? 1;
        break;
      default:
        break;
    }
  }
  return { shelves, drawers };
}

/**
 * Build a Lamna `Module` from a validated manifest (type `custom` + `customPanels`).
 */
export function manifestToCustomModule(manifest: DxfPanelManifest, idFactory: () => string): Module {
  const id = idFactory();
  const m = manifest.module;
  const thick = m.thick ?? 18;
  const material = m.material ?? 'mdf-18';
  const { shelves, drawers } = inferShelvesAndDrawers(manifest.panels);
  return {
    id,
    type: 'custom',
    x: m.x,
    y: m.y,
    width: m.width,
    depth: m.depth,
    height: m.height,
    thick,
    shelves,
    drawers,
    material,
    orientation: 0,
    customPanels: panelsToCutlistRowsFromDefinitions(manifest.panels),
  };
}

/** Strip common MTEXT control sequences for a plain JSON payload. */
export function normalizeDxfTextPayload(raw: string): string {
  return raw
    .replace(/\r\n/g, '\n')
    .replace(/\\P/gi, '\n')
    // MTEXT font / colour groups like `{\\fArial|b0|i0|c238|...}` — not JSON `{}`.
    .replace(/\{\\[^}]*\}/g, '')
    .trim();
}

export function tryParseDxfPanelManifestJson(raw: string): DxfPanelManifest | null {
  const trimmed = normalizeDxfTextPayload(raw);
  if (!trimmed.startsWith('{')) return null;
  let parsed: unknown;
  try {
    parsed = JSON.parse(trimmed) as unknown;
  } catch {
    return null;
  }
  const r = DxfPanelManifestSchema.safeParse(parsed);
  return r.success ? r.data : null;
}

export interface DxfTextNote {
  layer: string;
  value: string;
  /** Insertion point in Lamna plan mm when present (from DXF 10/20). */
  x?: number;
  y?: number;
}

/**
 * Reads TEXT/MTEXT notes on {@link DXF_PANEL_MANIFEST_LAYER} and returns the
 * first payload that validates as {@link DxfPanelManifestSchema}.
 */
export function extractPanelManifest(notes: DxfTextNote[]): DxfPanelManifest | null {
  const onLayer = notes.filter((t) => DXF_PANEL_MANIFEST_LAYER.test(t.layer));
  const byLength = [...onLayer].sort((a, b) => b.value.length - a.value.length);
  for (const t of byLength) {
    const m = tryParseDxfPanelManifestJson(t.value);
    if (m) return m;
  }
  if (onLayer.length > 1) {
    const joined = onLayer.map((t) => t.value).join('\n');
    const m = tryParseDxfPanelManifestJson(joined);
    if (m) return m;
  }
  return null;
}
