import type { CutlistRow, DesignState, Module, ModuleStyle, Space, SweepSolid, Wall, WardrobeInternal } from '@lamna/types';
import polygonClipping from 'polygon-clipping';
import { wardrobeBoard } from './wardrobeBoard.js';
import { applySheetSchedule, issuedStockName } from './boardStock.js';
import { DEFAULT_PANEL_KEYWORDS } from './edge.js';
import { finishedSnapshotRows, panelSolidToCutlistRow, panelsOf } from './panelsOf.js';
import { cutlistDatum, moduleFittingPlacements, sensysPlatePreviews } from './manufacturerFittings.js';
import { shutterFaceSubpanelRows } from './shutterFace.js';
import {
  contouredCutlistRow,
  type ContourOutlineMm,
  type PanelShape,
  type ShapedCutlistRow,
} from './panelShape.js';
import { pathLengthMm, resolveBoundSweep } from './boundSweep.js';
import { applyMachineKeepOutsToRows } from './machineKeepOut.js';
import { modulesInWorkscope, productionRoom, resolveActiveWorkscope, roomsInWorkscope } from './workscope.js';
import { applySavedConstructionMethods } from './constructionMethods.js';
import { applyMfgRules, type EnrichedCutlistRow } from './mfgRules.js';
import { fillersToCutlist } from './scribeFiller.js';
import { applyHardwareMachiningToModuleRows } from './hardwareMachining.js';
import { isSlidingWardrobe } from './carcassConstruction.js';
import { hafeleBrazilRunnerDepth, runnerArticle } from './builtInSupplyCatalog.js';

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
  const runnerRefs = mod.catalogAccessoryRefs?.filter(ref => ref.role === 'runner' || ref.role === 'slide');
  const ref = runnerRefs?.length === 1 ? runnerRefs[0] : undefined;
  const runner = ref && runnerArticle({ catalogItemId: ref.catalogItemId, sku: ref.hardwareSku, brand: ref.hardwareVariant?.brand });
  const alternateDepth = runner && hafeleBrazilRunnerDepth(runner.sku);
  const identify = (row: CutlistRow) => {
    row.moduleId = mod.id;
    if (runner && /^Drawer \d+ (Left|Right) Side$/.test(row.panel)) {
      const reference = runner.brand === 'Blum' ? 'Blum TANDEM 560H planning DQD1XA; drilling template T65.1000.02'
        : runner.brand === 'Ebco' ? 'Ebco Sleek telescopic drawer slide 45 kg installation sheet'
        : runner.sku === '433.03.005' ? 'Häfele Matrix Runner UM A25 installation sheet'
        : 'Häfele Matrix Runner UM A data sheet 20-1079';
      const depthNote = alternateDepth
        ? `Häfele ${runner.sku} cabinet minimum depth UK ${runner.depth} mm / Brazil ${alternateDepth} mm. Verify the supplied installation sheet before cutting.`
        : undefined;
      row.info = [row.info, `${runner.sku} drilling reference: ${reference}.`, depthNote].filter(Boolean).join(' | ');
    }
    const reference = mod.finishReferences?.find(ref => ref.material === (row.finishMaterial ?? row.material));
    const manufacturer = reference?.manufacturer?.trim();
    const code = reference?.catalogueCode?.trim();
    if (manufacturer && code) row.finishCatalogue = { manufacturer, code, ...(reference?.laminateMasterId && { laminateMasterId: reference.laminateMasterId }) };
  };
  // Baked snapshot rows keep grain / shape / info for Plus identity.
  if (mod.type === 'custom' && !mod.customPanelsRaw?.length && mod.customPanels?.length) {
    const customRows = stampOrderQty(
      applyHardwareMachiningToModuleRows(
        finishedSnapshotRows(mod),
        mod,
        style
      ),
      mod
    );
    for (const row of customRows) identify(row);
    return customRows;
  }
  const solids = panelsOf(mod, keywords, { style });
  const placements = moduleFittingPlacements(mod.catalogAccessoryRefs, solids);
  const plates = sensysPlatePreviews(mod.catalogAccessoryRefs, solids, placements);
  const rows = solids.map(solid => {
    const row = panelSolidToCutlistRow(solid);
    const datum = placements.filter(p => p.panelId === solid.id).map(cutlistDatum);
    if (datum.length) row.shutterDatum = datum;
    const plate = plates.find(placement => placement.panelId === solid.id);
    if (plate) {
      row.info = [row.info, `Hettich ${plate.sku} D${plate.height} plate: 37 mm front-edge hole line, 32 mm fixing spacing. Verify shutter overlay and mounting height before drilling.`].filter(Boolean).join(' | ');
    }
    return row;
  });
  for (const s of solids) {
    if (s.shutterFace?.panels.length) {
      rows.push(...shutterFaceSubpanelRows(s, s.shutterFace));
    }
  }
  const stamped = stampOrderQty(applyHardwareMachiningToModuleRows(rows, mod, style), mod);
  for (const row of stamped) identify(row);
  return stamped;
}

/** Only pool physical panels that can use the same machining and order quantity. */
export function aggregateRows<T extends CutlistRow>(rows: T[]): T[] {
  const parts = new Map<string, T>();
  for (const row of rows) {
    const key = JSON.stringify([row.panel, row.width, row.length, row.thick, row.material, row.stockCore, row.finishMaterial,
      row.f, row.b, row.l, row.r, row.edgeBandCodes, row.qty ?? 1, row.kind ?? 'panel', row.grain ?? 'none',
      row.cncRotation, row.shape, row.footprint, row.contourVertices, row.shutterDatum, row.finishCatalogue, row.info]);
    const existing = parts.get(key);
    if (existing) existing.copies += row.copies;
    else parts.set(key, { ...row });
  }
  return [...parts.values()];
}

export type GenerateCutlistContext = {
  preserveOwners?: boolean;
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
    let modRows = moduleToCutlist(mod, keywords, style);
    const holes = deriveModuleCutHoles(mod, modules, sweepSolids);
    if (holes.length && mod.backJoint) {
      const backs = panelsOf(mod, keywords, { style }).filter(s => s.role === 'back');
      if (backs.length >= 2) {
        modRows = modRows.flatMap(row => {
          const back = backs.find(s => s.name === row.panel);
          if (!back) return [row];
          const left = (mod.width - back.width) / 2 + back.origin[0];
          const bottom = (mod.height - back.length) / 2 + back.origin[1];
          return cutSplitBack(row, holes, left, bottom);
        });
      } else attachHolesToBackPanel(modRows, holes);
    } else if (holes.length) attachHolesToBackPanel(modRows, holes);
    for (const op of mod.csgOps ?? []) {
      if (op.op === 'subtract') cutterIds.add(op.toolRef.entityId);
    }
    rows.push(...modRows);
  }
  for (const sweep of sweepSolids) {
    // Solids consumed as boolean cutters are tooling geometry, not parts.
    if (cutterIds.has(sweep.id)) continue;
    const row = sweepSolidToCutlistRow(sweep, { modules, walls: ctx.walls ?? [], moduleStyles: ctx.moduleStyles });
    if (row) rows.push(row);
  }
  return ctx.preserveOwners ? rows : aggregateRows(rows);
}

/** A cutter crossing the joint produces edge notches in two blanks, never duplicate through-holes. */
function cutSplitBack(row: CutlistRow, holes: ContourOutlineMm[], left: number, bottom: number): CutlistRow[] {
  const { width, length } = row;
  const outline: ContourOutlineMm = [[0, 0], [width, 0], [width, length], [0, length]];
  const cuts = holes.map(ring => ring.map(([x, y]): [number, number] => [x - left, y - bottom]))
    .filter(ring => Math.min(...ring.map(p => p[0])) < width && Math.max(...ring.map(p => p[0])) > 0
      && Math.min(...ring.map(p => p[1])) < length && Math.max(...ring.map(p => p[1])) > 0);
  if (!cuts.length) return [row];
  const pieces = polygonClipping.difference([outline], ...cuts.map(ring => [ring]));
  return pieces.map((rings, i): ShapedCutlistRow => {
    const edge = rings[0]!.slice(0, -1);
    const x0 = Math.min(...edge.map(p => p[0])), y0 = Math.min(...edge.map(p => p[1]));
    const local = (ring: ContourOutlineMm): ContourOutlineMm => ring.map(([x, y]) => [x - x0, y - y0]);
    const vertices = local(edge);
    return { ...row, panel: pieces.length === 1 ? row.panel : row.panel + ' section ' + (i + 1),
      width: Math.max(...vertices.map(p => p[0])), length: Math.max(...vertices.map(p => p[1])),
      footprint: 'contour', contourVertices: vertices,
      shape: { kind: 'contour', outlineMm: vertices, holesMm: rings.slice(1).map(ring => local(ring.slice(0, -1))) },
      info: row.info + '; back cutout origin ' + (left + x0) + ',' + (bottom + y0) + ' mm from cabinet lower left' };
  });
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
  keywords: Record<string, string> = DEFAULT_PANEL_KEYWORDS,
  preserveOwners = false
): CutlistRow[] {
  const scope = resolveActiveWorkscope(state);
  const rooms = roomsInWorkscope(state, scope);
  return applySheetSchedule(applyMachineKeepOutsToRows(generateCutlistForRooms(rooms, keywords, preserveOwners), state.machineProfiles), state.stockSelections);
}

/** Resolve cabinet-dependent rules before panels from different owners are combined. */
export function ruledCutlistFromState(state: DesignState, rows?: CutlistRow[], preserveOwners = false): EnrichedCutlistRow[] {
  const rules = state.mfgRules ?? [];
  const enabled = rules.some(rule => rule.enabled !== false);
  const source = rows ?? generateCutlistFromState(state, undefined, preserveOwners || enabled || !!state.productionMethods?.methods.length);
  const owners = new Map((enabled ? modulesInWorkscope(state, resolveActiveWorkscope(state)) : []).map(mod => [mod.id, mod]));
  const ruled = applyMfgRules(source, rules, { moduleResolver: row => owners.get(row.moduleId ?? '') });
  if (!state.productionMethods?.methods.length) return ruled;
  const rooms = roomsInWorkscope(state, resolveActiveWorkscope(state));
  return applySheetSchedule(applySavedConstructionMethods(ruled, rooms, state).rows, state.stockSelections);
}

/** The same physical parts feed the issuing room schedules and the factory cutlist. */
export function generateCutlistForRooms(
  rooms: Space[],
  keywords: Record<string, string> = DEFAULT_PANEL_KEYWORDS,
  preserveOwners = false
): CutlistRow[] {
  const rows = rooms.map(productionRoom).flatMap(room => {
    const modules = room.modules ?? [], walls = room.walls ?? [], styles = room.moduleStyles ?? [];
    const parts = [
      ...generateCutlist(modules, keywords, room.sweepSolids ?? [], { walls, preserveOwners: true, moduleStyles: styles }),
      ...wardrobeInternalsToCutlist(room.wardrobeInternals ?? [], modules, keywords, styles),
      ...shutterSystemsToCutlist([room]),
      ...fillersToCutlist(room.fillers, walls),
    ];
    return parts.map(part => ({ ...part, roomId: room.id }));
  });
  return preserveOwners ? rows : aggregateRows(rows);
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
    ...(bind?.kind === 'panel' ? { moduleId: bind.moduleId } : {}),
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
  ctx: { modules?: Module[]; walls?: Wall[]; moduleStyles?: ModuleStyle[] } = {}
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
    const resolved = resolveBoundSweep(sweep, { ...ctx, modules: ctx.modules ?? [], walls: ctx.walls ?? [] });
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
  _keywords: Record<string, string> = DEFAULT_PANEL_KEYWORDS,
  styles: ModuleStyle[] = []
): CutlistRow[] {
  const hosts = new Map(modules.map(mod => [mod.id, mod]));
  const rows: CutlistRow[] = [];
  for (const wi of internals) {
    const host = hosts.get(wi.moduleId);
    if (!host) continue;
    const owner = { moduleId: host.id, ...(host.orderQuantity ? { qty: host.orderQuantity } : {}) };
    const baseInfo = `wardrobe-internal:${wi.id} module=${wi.moduleId} anchor=${wi.anchor}${wi.hardwareSku ? ` hw=${wi.hardwareSku}` : ''}${wi.tint ? ` tint=${wi.tint}` : ''}`;

    if (wi.kind === 'hanger-rod' || wi.kind === 'clothing-rail') {
      const d = Math.round(wi.rodDiameterMm ?? (wi.kind === 'hanger-rod' ? 25 : 20));
      const span = Math.round(wi.width);
      rows.push({
        ...owner,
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
      const board = wardrobeBoard(host, wi, styles.find(s => s.moduleId === host.id));
      if (!board) continue;
      rows.push({
        ...owner,
        panel:
          wi.kind === 'vertical-divider'
            ? 'Wardrobe vertical divider'
            : wi.kind === 'shelf'
              ? 'Wardrobe shelf'
              : 'Wardrobe horizontal partition',
        copies: 1,
        thick: board.thick,
        width: board.cutWidth,
        length: board.cutLength,
        material: issuedStockName(board),
        ...(board.stockCore && { stockCore: board.stockCore, finishMaterial: board.material }),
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
        ...owner,
        panel: 'Wardrobe drawer box',
        copies: 1,
        thick: wardrobeInsertThick(wi.kind),
        width: Math.round(wi.width),
        length: Math.round(wi.height),
        material: issuedStockName({ material: wi.insertMaterial ?? wardrobeInsertMaterial(wi.kind), stockCore: wi.stockCore }),
        ...(wi.stockCore && { stockCore: wi.stockCore, finishMaterial: wi.insertMaterial }),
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
        ...owner,
        panel: 'Wardrobe divisional shutter',
        copies: 1,
        thick: 18,
        width: Math.round(wi.width),
        length: Math.round(wi.height),
        material: issuedStockName({ material: wi.insertMaterial ?? wardrobeInsertMaterial(wi.kind), stockCore: wi.stockCore }),
        ...(wi.stockCore && { stockCore: wi.stockCore, finishMaterial: wi.insertMaterial }),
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
        ...owner,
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
        ...owner,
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
        ...owner,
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
      const host = r.modules?.find(module => module.id === st.moduleId);
      if (host && isSlidingWardrobe(host)) continue;
      for (const leaf of st.leaves ?? []) {
        const sku = leaf.shutterSystemSku?.trim();
        if (!sku) continue;
        const sliding = /slid/i.test(sku);
        rows.push({
          moduleId: st.moduleId,
          ...(host?.orderQuantity ? { qty: host.orderQuantity } : {}),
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
