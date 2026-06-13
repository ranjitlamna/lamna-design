import type { CutlistRow, Module, SweepSolid, WardrobeInternal } from '@lamna/types';
import { aggregateRows } from '@lamna/cutlist-engine';
import { DEFAULT_PANEL_KEYWORDS, getEdgeForPanel } from './edge.js';
import { buildCarcassParamEnv, resolveAllPanels } from './customModuleExpr.js';
import { panelsToCutlistRows } from './cutlist.js';
import {
  contouredCutlistRow,
  type ContourOutlineMm,
  type PanelShape,
  type ShapedCutlistRow,
} from './panelShape.js';

type FaceKey = 'front' | 'back' | 'left' | 'right' | 'top' | 'bottom';

/** Map cutlist panel label → carcass face for per-face material override. */
function panelNameToFaceKey(panel: string): FaceKey | null {
  const lower = panel.toLowerCase();
  if (lower.includes('drawer front')) return 'front';
  if (lower.includes('left panel')) return 'left';
  if (lower.includes('right panel')) return 'right';
  if (lower.includes('top panel')) return 'top';
  if (lower.includes('bottom panel')) return 'bottom';
  if (lower.includes('back panel')) return 'back';
  return null;
}

function materialForPanel(mod: Module, panel: string): string {
  const face = panelNameToFaceKey(panel);
  if (face && mod.faceFinish?.[face]) return mod.faceFinish[face]!;
  return mod.material || 'White Laminate';
}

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
  const rows: CutlistRow[] = [];

  const addRow = (panel: string, width: number, length: number, copies = 1) => {
    const panelEdge = getEdgeForPanel(panel, keywords);
    rows.push({
      panel,
      copies,
      thick: t,
      width: Math.round(width),
      length: Math.round(length),
      material: materialForPanel(mod, panel),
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

// Implementation moved to `@lamna/cutlist-engine` (ADR-0001 / Phase 0.2);
// re-exported via the import at the top of this file for API stability.
export { aggregateRows };

export function generateCutlist(
  modules: Module[],
  keywords: Record<string, string> = DEFAULT_PANEL_KEYWORDS,
  sweepSolids: SweepSolid[] = []
): CutlistRow[] {
  const rows: CutlistRow[] = [];
  const cutterIds = new Set<string>();
  for (const mod of modules) {
    const modRows = moduleToCutlist(mod, keywords);
    const holes = deriveModuleCutHoles(mod, modules, sweepSolids);
    if (holes.length) attachHolesToBackPanel(modRows, holes);
    for (const op of mod.csgOps ?? []) {
      if (op.op === 'subtract') cutterIds.add(op.toolRef.entityId);
    }
    rows.push(...modRows);
  }
  for (const sweep of sweepSolids) {
    // Solids consumed as boolean cutters are tooling geometry, not parts.
    if (cutterIds.has(sweep.id)) continue;
    const row = sweepSolidToCutlistRow(sweep);
    if (row) rows.push(row);
  }
  // `aggregateRows` keys on dims/material/edges only — a holed panel must
  // never merge with (or into) a plain panel of the same size, so shaped
  // rows aggregate separately with the hole geometry folded into the key.
  const plain: CutlistRow[] = [];
  const holed: ShapedCutlistRow[] = [];
  for (const r of rows) {
    const s = r as ShapedCutlistRow;
    if (s.shape?.holesMm?.length) holed.push(s);
    else plain.push(r);
  }
  if (!holed.length) return aggregateRows(rows);
  const holedAgg = new Map<string, ShapedCutlistRow>();
  for (const r of holed) {
    const key = `${r.panel}|${r.thick}|${r.width}|${r.length}|${r.material}|${r.f}|${r.b}|${r.l}|${r.r}|${JSON.stringify(r.shape)}`;
    const existing = holedAgg.get(key);
    if (existing) existing.copies += r.copies;
    else holedAgg.set(key, { ...r });
  }
  return [...aggregateRows(plain), ...holedAgg.values()];
}

/**
 * Project a module's `subtract` CSG cutters into panel-local holes (jaali /
 * fretwork → production data).
 *
 * Geometry note: sweep-solid cutters are vertical prisms over a plan path at
 * `elevation … elevation + profileSizeMm`. Where such a prism crosses a
 * vertical panel, the panel-face hole is exactly the rectangle
 * (horizontal overlap) × (elevation range) — so rectangular holes here are
 * not an approximation for prism cutters. Module cutters use their bbox the
 * same way. Holes are expressed in the back/front panel's local mm
 * (u along width, v along height from panel bottom).
 */
export function deriveModuleCutHoles(
  mod: Module,
  allModules: Module[],
  sweepSolids: SweepSolid[]
): ContourOutlineMm[] {
  if (!mod.csgOps?.length) return [];
  const holes: ContourOutlineMm[] = [];
  const modMinX = mod.x;
  const modMaxX = mod.x + mod.width;
  for (const op of mod.csgOps) {
    if (op.op !== 'subtract') continue;
    let cMinX = Infinity;
    let cMaxX = -Infinity;
    let v0 = 0;
    let v1 = 0;
    if (op.toolRef.kind === 'sweep-solid') {
      const sw = sweepSolids.find((s) => s.id === op.toolRef.entityId);
      if (!sw?.path?.length) continue;
      const ox = sw.offsetX ?? 0;
      for (const p of sw.path) {
        cMinX = Math.min(cMinX, p.x + ox);
        cMaxX = Math.max(cMaxX, p.x + ox);
      }
      v0 = sw.elevation ?? 0;
      v1 = v0 + (sw.profileSizeMm ?? 50);
    } else {
      const tool = allModules.find((m) => m.id === op.toolRef.entityId);
      if (!tool) continue;
      cMinX = tool.x;
      cMaxX = tool.x + tool.width;
      v0 = 0;
      v1 = tool.height;
    }
    const u0 = Math.max(cMinX, modMinX) - modMinX;
    const u1 = Math.min(cMaxX, modMaxX) - modMinX;
    const vv0 = Math.max(0, Math.min(v0, mod.height));
    const vv1 = Math.max(0, Math.min(v1, mod.height));
    if (u1 - u0 < 1 || vv1 - vv0 < 1) continue; // no real overlap
    holes.push([
      [u0, vv0],
      [u1, vv0],
      [u1, vv1],
      [u0, vv1],
    ]);
  }
  return holes;
}

/** Attach derived holes to the module's Back Panel row(s) as PanelShape data. */
function attachHolesToBackPanel(rows: CutlistRow[], holes: ContourOutlineMm[]): void {
  for (const row of rows) {
    if (!row.panel.toLowerCase().includes('back panel')) continue;
    const shaped = row as ShapedCutlistRow;
    const shape: PanelShape =
      shaped.shape?.kind === 'contour'
        ? { ...shaped.shape, holesMm: [...(shaped.shape.holesMm ?? []), ...holes] }
        : { kind: 'rect', holesMm: [...(shaped.shape?.holesMm ?? []), ...holes] };
    shaped.shape = shape;
    // Make holes part of the merge identity + visible to operators.
    row.info = `${row.info ? `${row.info} ` : ''}jaali:${holes.length} cutouts`;
  }
}

/** Emit a contoured cutlist row from a plan-path sweep (F3 curved fronts). */
export function sweepSolidToCutlistRow(sweep: SweepSolid): ShapedCutlistRow | null {
  if (sweep.hidden || !sweep.path?.length || sweep.path.length < 2) return null;
  const ox = sweep.offsetX ?? 0;
  const oy = sweep.offsetY ?? 0;
  let outline: [number, number][] = sweep.path.map((p) => [p.x + ox, p.y + oy]);
  if (sweep.closedPath && outline.length >= 3) {
    const [fx, fy] = outline[0]!;
    const [lx, ly] = outline[outline.length - 1]!;
    if (fx !== lx || fy !== ly) outline = [...outline, [fx, fy]];
  }
  const thick = sweep.profileSizeMm ?? 18;
  const material = sweep.materialId ?? 'White Laminate';
  return contouredCutlistRow(`Sweep ${sweep.id.slice(0, 8)}`, outline, thick, material);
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
