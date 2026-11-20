import type { CutlistRow, DesignState, Module, ModuleStyle, Space, SweepSolid, Wall, WardrobeInternal } from '@lamna/types';
import { aggregateRows } from '@lamna/cutlist-engine';
import { DEFAULT_PANEL_KEYWORDS } from './edge.js';
import { panelSolidToCutlistRow, panelsOf } from './panelsOf.js';
import { shutterFaceExtraDadoRows, shutterFaceSubpanelRows } from './shutterFace.js';
import {
  contouredCutlistRow,
  type ContourOutlineMm,
  type PanelShape,
  type ShapedCutlistRow,
} from './panelShape.js';
import { pathLengthMm, resolveBoundSweep } from './boundSweep.js';
import { applyMachineKeepOutsToRows } from './machineKeepOut.js';
import { resolveActiveWorkscope, roomsInWorkscope } from './workscope.js';
import { fillersToCutlist } from './scribeFiller.js';
import { applyHardwareMachiningToModuleRows } from './hardwareMachining.js';

/**
 * Generate cutlist rows for a single module. Pure & deterministic.
 * Rows come from {@link panelsOf} so 3D / elevations share the same panel list.
 *
 * The merge key for {@link aggregateRows} includes edge fields so that
 * panels with different edge-banding spec stay separate.
 */
function stampOrderQty(rows: CutlistRow[], mod: Module): CutlistRow[] {
  const qty = mod.orderQuantity ?? 1;
  if (qty <= 1) return rows;
  return rows.map((r) => ({ ...r, qty }));
}

export function moduleToCutlist(
  mod: Module,
  keywords: Record<string, string> = DEFAULT_PANEL_KEYWORDS,
  style?: ModuleStyle
): CutlistRow[] {
  // Baked snapshot rows keep grain / shape / info for Plus identity.
  if (mod.type === 'custom' && !mod.customPanelsRaw?.length && mod.customPanels?.length) {
    return stampOrderQty(
      applyHardwareMachiningToModuleRows(
        mod.customPanels.map((p) => ({ ...p })),
        mod,
        style
      ),
      mod
    );
  }
  const solids = panelsOf(mod, keywords, { style });
  const rows = solids.map(panelSolidToCutlistRow);
  for (const s of solids) {
    if (s.shutterFace?.panels.length) {
      rows.push(...shutterFaceSubpanelRows(s, s.shutterFace));
    }
    if (s.shutterFace?.grooves.length) {
      rows.push(...shutterFaceExtraDadoRows(s, s.shutterFace, s.width, s.length));
    }
  }
  return stampOrderQty(applyHardwareMachiningToModuleRows(rows, mod, style), mod);
}

// Implementation moved to `@lamna/cutlist-engine` (ADR-0001 / Phase 0.2);
// re-exported via the import at the top of this file for API stability.
export { aggregateRows };

export type GenerateCutlistContext = {
  walls?: Wall[];
  moduleStyles?: ModuleStyle[];
};

export function generateCutlist(
  modules: Module[],
  keywords: Record<string, string> = DEFAULT_PANEL_KEYWORDS,
  sweepSolids: SweepSolid[] = [],
  ctx: GenerateCutlistContext = {}
): CutlistRow[] {
  const rows: CutlistRow[] = [];
  const cutterIds = new Set<string>();
  for (const mod of modules) {
    const style = ctx.moduleStyles?.find((s) => s.moduleId === mod.id);
    const modRows = moduleToCutlist(mod, keywords, style);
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
    const row = sweepSolidToCutlistRow(sweep, { modules, walls: ctx.walls ?? [] });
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

export function generateCutlistFromState(
  state: DesignState,
  keywords: Record<string, string> = DEFAULT_PANEL_KEYWORDS
): CutlistRow[] {
  const scope = resolveActiveWorkscope(state);
  const rooms = roomsInWorkscope(state, scope);
  const modules = rooms.flatMap((r) => r.modules ?? []);
  const sweeps = rooms.flatMap((r) => r.sweepSolids ?? []);
  const walls = rooms.flatMap((r) => r.walls ?? []);
  const internals = rooms.flatMap((r) => r.wardrobeInternals ?? []);
  const fillerRows = rooms.flatMap((r) => fillersToCutlist(r.fillers, r.walls ?? []));
  const rows = aggregateRows([
    ...generateCutlist(modules, keywords, sweeps, {
      walls,
      moduleStyles: rooms.flatMap((r) => r.moduleStyles ?? []),
    }),
    ...wardrobeInternalsToCutlist(internals, modules),
    ...shutterSystemsToCutlist(rooms),
    ...fillerRows,
  ]);
  return applyMachineKeepOutsToRows(rows, state.machineProfiles);
}

function profileCutlistRow(sweep: SweepSolid): CutlistRow {
  const running = Math.max(1, Math.round(pathLengthMm(sweep)));
  const thick = sweep.profileSizeMm ?? 18;
  const bind = sweep.bindTo;
  const bindInfo =
    bind?.kind === 'panel'
      ? `bind=panel:${bind.moduleId}:${bind.panelId}`
      : bind?.kind === 'wall'
        ? `bind=wall:${bind.wallId}:${bind.edge}`
        : '';
  return {
    panel: bind?.kind === 'wall' ? `Cornice ${sweep.id.slice(0, 8)}` : `Moulding ${sweep.id.slice(0, 8)}`,
    copies: 1,
    kind: 'profile',
    thick,
    width: thick,
    length: running,
    material: sweep.materialId ?? 'White Laminate',
    f: 'none',
    b: 'none',
    l: 'none',
    r: 'none',
    info: `part.kind=profile runningMm=${running}${bindInfo ? ` ${bindInfo}` : ''}`,
  };
}

/** Emit a contoured cutlist row from a plan-path sweep (F3 curved fronts). Bound sweeps → profile. */
export function sweepSolidToCutlistRow(
  sweep: SweepSolid,
  ctx: { modules?: Module[]; walls?: Wall[] } = {}
): CutlistRow | null {
  if (sweep.hidden) return null;
  if (!sweep.bindTo && sweep.mode === 'lathe') {
    const centre = sweep.latheCenter ?? sweep.path?.[0];
    const edge = sweep.path?.[1];
    const R =
      sweep.latheRadius ??
      (centre && edge ? Math.hypot(edge.x - centre.x, edge.y - centre.y) : 0);
    if (centre && R > 1) {
      const n = Math.max(12, sweep.latheSegments ?? 48);
      const path = Array.from({ length: n }, (_, i) => ({
        x: centre.x + R * Math.cos((2 * Math.PI * i) / n),
        y: centre.y + R * Math.sin((2 * Math.PI * i) / n),
      }));
      return profileCutlistRow({ ...sweep, path, closedPath: true });
    }
  }
  if (sweep.bindTo) {
    const resolved = resolveBoundSweep(sweep, { modules: ctx.modules ?? [], walls: ctx.walls ?? [] });
    if (pathLengthMm(resolved) < 1) return null;
    return profileCutlistRow(resolved);
  }
  if (!sweep.path?.length || sweep.path.length < 2) return null;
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
    case 'shelf':
    case 'drawer':
    case 'divisional-shutter':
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
    case 'drawer':
      return 16;
    case 'divisional-shutter':
      return 18;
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

    if (wi.kind === 'vertical-divider' || wi.kind === 'horizontal-partition' || wi.kind === 'shelf') {
      const mat = wi.insertMaterial ?? wardrobeInsertMaterial(wi.kind);
      rows.push({
        panel:
          wi.kind === 'vertical-divider'
            ? 'Wardrobe vertical divider'
            : wi.kind === 'shelf'
              ? 'Wardrobe shelf'
              : 'Wardrobe horizontal partition',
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

    if (wi.kind === 'drawer') {
      rows.push({
        panel: 'Wardrobe drawer box',
        copies: 1,
        thick: wardrobeInsertThick(wi.kind),
        width: Math.round(wi.width),
        length: Math.round(wi.height),
        material: wi.insertMaterial ?? wardrobeInsertMaterial(wi.kind),
        f: 'pvc-2mm',
        b: 'none',
        l: 'pvc-2mm',
        r: 'pvc-2mm',
        info: baseInfo,
      });
      continue;
    }

    if (wi.kind === 'divisional-shutter') {
      rows.push({
        panel: 'Wardrobe divisional shutter',
        copies: 1,
        thick: 18,
        width: Math.round(wi.width),
        length: Math.round(wi.height),
        material: wi.insertMaterial ?? wardrobeInsertMaterial(wi.kind),
        f: 'pvc-2mm',
        b: 'none',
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

/** Cutlist track / hinge-set rows from per-leaf shutter system SKUs (K2). */
export function shutterSystemsToCutlist(rooms: Space[]): CutlistRow[] {
  const rows: CutlistRow[] = [];
  for (const r of rooms) {
    for (const st of r.moduleStyles ?? []) {
      for (const leaf of st.leaves ?? []) {
        const sku = leaf.shutterSystemSku?.trim();
        if (!sku) continue;
        const sliding = /slid/i.test(sku);
        rows.push({
          panel: sliding ? `Sliding track / profile (${sku})` : `Hinge system set (${sku})`,
          copies: 1,
          kind: 'profile',
          thick: sliding ? 2 : 1,
          width: sliding ? 35 : 1,
          length: sliding ? 2400 : 1,
          material: sku,
          f: 'none',
          b: 'none',
          l: 'none',
          r: 'none',
          info: `shutter-system sku=${sku} module=${st.moduleId}`,
        });
      }
    }
  }
  return rows;
}
