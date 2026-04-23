import type { CutlistRow, Module, WardrobeInternal } from '@lamna/types';
import { DEFAULT_PANEL_KEYWORDS, getEdgeForPanel } from './edge.js';
import { buildCarcassParamEnv, resolveAllPanels } from './customModuleExpr.js';
import { panelsToCutlistRows } from './cutlist.js';

/**
 * Generate cutlist rows for a single module. Pure & deterministic.
 *
 * The merge key for {@link aggregateRows} includes edge fields so that
 * panels with different edge-banding spec stay separate.
 */
export function moduleToCutlist(
  mod: Module,
  keywords: Record<string, string> = DEFAULT_PANEL_KEYWORDS
): CutlistRow[] {
  if (mod.type === 'custom') {
    // T-W4c: re-resolve raw panel graph with current SKU param values.
    if (mod.customPanelsRaw?.length) {
      const baseEnv = buildCarcassParamEnv({
        width: mod.width,
        height: mod.height,
        depth: mod.depth,
        thick: mod.thick,
        shelves: mod.shelves,
        drawers: mod.drawers,
        drawerHeight: 150,
      });
      // Fold raw param overrides directly so expressions referencing
      // param names resolve even without the schema defs on hand.
      const env: Record<string, number> = { ...baseEnv, ...(mod.customParameterValues ?? {}) };
      const resolved = resolveAllPanels(mod.customPanelsRaw, env);
      return panelsToCutlistRows(resolved);
    }
    if (mod.customPanels?.length) {
      return mod.customPanels.map((p) => ({ ...p }));
    }
  }
  const t = mod.thick;
  const w = mod.width;
  const h = mod.height;
  const d = mod.depth;
  const material = mod.material || 'White Laminate';
  const rows: CutlistRow[] = [];

  const addRow = (panel: string, width: number, length: number, copies = 1) => {
    const panelEdge = getEdgeForPanel(panel, keywords);
    rows.push({
      panel,
      copies,
      thick: t,
      width: Math.round(width),
      length: Math.round(length),
      material,
      f: panelEdge,
      b: panelEdge,
      l: panelEdge,
      r: panelEdge,
      info: '',
    });
  };

  switch (mod.type) {
    case 'base':
    case 'open':
      addRow('Left Panel', d, h);
      addRow('Right Panel', d, h);
      addRow('Top Panel', w - 2 * t, d);
      addRow('Bottom Panel', w - 2 * t, d);
      addRow('Back Panel', w - 2 * t, h - 2 * t);
      for (let i = 0; i < mod.shelves; i++) addRow(`Shelf ${i + 1}`, w - 2 * t, d - t);
      if (mod.drawers > 0) {
        const drawerHeight = Math.max(100, (h - 2 * t) / mod.drawers - 4);
        for (let i = 0; i < mod.drawers; i++)
          addRow(`Drawer Front ${i + 1}`, w - 2 * t, drawerHeight);
      }
      break;
    case 'wall':
      addRow('Left Panel', d, h);
      addRow('Right Panel', d, h);
      addRow('Top Panel', w - 2 * t, d);
      addRow('Bottom Panel', w - 2 * t, d);
      addRow('Back Panel', w - 2 * t, h - 2 * t);
      for (let i = 0; i < mod.shelves; i++) addRow(`Shelf ${i + 1}`, w - 2 * t, d - t);
      break;
    case 'corner':
      addRow('Left Panel', d, h);
      addRow('Right Panel', d, h);
      addRow('Top Panel', w - 2 * t, d);
      addRow('Bottom Panel', w - 2 * t, d);
      addRow('Back Panel', w - 2 * t, h - 2 * t);
      for (let i = 0; i < mod.shelves; i++) addRow(`Shelf ${i + 1}`, w - 2 * t, d - t);
      if (mod.drawers > 0) {
        for (let i = 0; i < mod.drawers; i++)
          addRow(`Drawer Front ${i + 1}`, w - 2 * t, 150);
      }
      break;
    default:
      addRow('Left Panel', d, h);
      addRow('Right Panel', d, h);
      addRow('Top Panel', w - 2 * t, d);
      addRow('Bottom Panel', w - 2 * t, d);
      addRow('Back Panel', w - 2 * t, h - 2 * t);
  }

  return rows;
}

/**
 * Aggregate identical cutlist rows. The key includes panel name, dimensions,
 * material, and *all four* edge-band specs so that panels with different
 * edge requirements are not silently merged.
 */
export function aggregateRows(rows: CutlistRow[]): CutlistRow[] {
  const map = new Map<string, CutlistRow>();
  for (const r of rows) {
    const key = `${r.panel}|${r.thick}|${r.width}|${r.length}|${r.material}|${r.f}|${r.b}|${r.l}|${r.r}`;
    const existing = map.get(key);
    if (existing) existing.copies += r.copies;
    else map.set(key, { ...r });
  }
  return Array.from(map.values());
}

export function generateCutlist(
  modules: Module[],
  keywords: Record<string, string> = DEFAULT_PANEL_KEYWORDS
): CutlistRow[] {
  const rows: CutlistRow[] = [];
  for (const mod of modules) rows.push(...moduleToCutlist(mod, keywords));
  return aggregateRows(rows);
}

function wardrobeInsertMaterial(kind: WardrobeInternal['kind']): string {
  switch (kind) {
    case 'mirror':
    case 'sliding-mirror':
      return 'mirror-4mm';
    case 'glass-shutter':
    case 'tinted-glass':
      return 'clear-glass';
    case 'ventilation-grill':
      return 'aluminium-mesh';
    case 'hanger-rod':
    case 'clothing-rail':
      return 'Chromed closet rod';
    case 'vertical-divider':
    case 'horizontal-partition':
      return 'White Laminate';
    case 'led-strip':
      return 'LED flex strip';
    default:
      return 'White Laminate';
  }
}

function wardrobeInsertThick(kind: WardrobeInternal['kind']): number {
  switch (kind) {
    case 'mirror':
    case 'sliding-mirror':
      return 4;
    case 'glass-shutter':
    case 'tinted-glass':
      return 5;
    case 'ventilation-grill':
      return 2;
    case 'hanger-rod':
      return 25;
    case 'clothing-rail':
      return 20;
    case 'led-strip':
      return 2;
    default:
      return 18;
  }
}

/**
 * BOQ / cutlist lines for {@link WardrobeInternal} kit (mirrors, glass, pull-outs).
 * Merged with carcass rows in {@link buildQuote} / export paths.
 */
export function wardrobeInternalsToCutlist(
  internals: WardrobeInternal[],
  modules: Module[],
  _keywords: Record<string, string> = DEFAULT_PANEL_KEYWORDS
): CutlistRow[] {
  void _keywords;
  const modIds = new Set(modules.map((m) => m.id));
  const rows: CutlistRow[] = [];
  for (const wi of internals) {
    if (!modIds.has(wi.moduleId)) continue;
    const baseInfo = `wardrobe-internal:${wi.id} module=${wi.moduleId} anchor=${wi.anchor}${wi.hardwareSku ? ` hw=${wi.hardwareSku}` : ''}${wi.tint ? ` tint=${wi.tint}` : ''}`;

    if (wi.kind === 'hanger-rod' || wi.kind === 'clothing-rail') {
      const d = Math.round(wi.rodDiameterMm ?? (wi.kind === 'hanger-rod' ? 25 : 20));
      const span = Math.round(wi.width);
      rows.push({
        panel: `${wi.kind === 'hanger-rod' ? 'Hanger rod' : 'Clothing rail'} Ø${d}mm × ${span}mm`,
        copies: 1,
        thick: d,
        width: span,
        length: d,
        material: wardrobeInsertMaterial(wi.kind),
        f: 'none',
        b: 'none',
        l: 'none',
        r: 'none',
        info: `${baseInfo} rodHeight=${wi.rodHeightFromBottomMm ?? ''}`,
      });
      continue;
    }

    if (wi.kind === 'vertical-divider' || wi.kind === 'horizontal-partition') {
      const mat = wi.insertMaterial ?? wardrobeInsertMaterial(wi.kind);
      rows.push({
        panel: wi.kind === 'vertical-divider' ? 'Wardrobe vertical divider' : 'Wardrobe horizontal partition',
        copies: 1,
        thick: 18,
        width: Math.round(wi.width),
        length: Math.round(wi.height),
        material: mat,
        f: 'pvc-2mm',
        b: 'pvc-2mm',
        l: 'pvc-2mm',
        r: 'pvc-2mm',
        info: baseInfo,
      });
      continue;
    }

    if (wi.kind === 'led-strip') {
      const lm = wi.ledLumensPerM ?? 900;
      rows.push({
        panel: `LED strip · ${Math.round(wi.ledKelvin ?? 4000)}K · ${lm} lm/m`,
        copies: 1,
        thick: 2,
        width: Math.round(wi.width),
        length: 14,
        material: wi.insertMaterial ?? 'LED flex PCB',
        f: 'none',
        b: 'none',
        l: 'none',
        r: 'none',
        info: `${baseInfo} linearMm=${Math.round(wi.width)} lmPerM=${lm}`,
      });
      if (wi.ledDriverSku) {
        rows.push({
          panel: `LED driver (${wi.ledDriverSku})`,
          copies: 1,
          thick: 30,
          width: 45,
          length: 120,
          material: 'LED driver',
          f: 'none',
          b: 'none',
          l: 'none',
          r: 'none',
          info: `${baseInfo} driverSku=${wi.ledDriverSku}`,
        });
      }
      continue;
    }

    const label = `Wardrobe insert · ${wi.kind.replace(/-/g, ' ')}`;
    rows.push({
      panel: label.slice(0, 120),
      copies: 1,
      thick: wardrobeInsertThick(wi.kind),
      width: Math.round(wi.width),
      length: Math.round(wi.height),
      material: wardrobeInsertMaterial(wi.kind),
      f: 'none',
      b: 'none',
      l: 'none',
      r: 'none',
      info: baseInfo,
    });
  }
  return rows;
}
