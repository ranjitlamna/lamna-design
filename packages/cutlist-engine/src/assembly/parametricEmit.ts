import { planLeafRows, slidingDepthBudget } from './bayContent.js';
import type {
  AssemblyRole,
  AssemblySide,
  DraftPart,
  ExpoInput,
  ModuleZoneInput,
  ParametricInput,
  SectionContent,
  ZoneDividerRect,
  ZoneLeaf,
  ZoneRect,
} from './types.js';

export const DEFAULT_DRAWER_BANK_HEIGHT = 280;
export const SLIDING_DOOR_OVERLAP = 25;
const MAX_PANEL_DIM = 1210;
const DRAWER_BOX_SIDE_THICKNESS = 15;
const DRAWER_BOX_BOTTOM_THICKNESS = 8;
const DRAWER_FRONT_OVER_BOX = 50;
const DRAWER_BOX_MIN_SIDE_HEIGHT = 60;

export function backPanelClearance(backThick: number): number {
  return backThick === 8 ? 20 : backThick;
}

export function hwToken(mod: ParametricInput, key: string, fallback = 0): number {
  const v = mod.hardwareTokens?.[key];
  return Number.isFinite(v as number) ? Number(v) : fallback;
}

export function applyDims(mod: ParametricInput, dims?: { W?: number; H?: number; D?: number }): ParametricInput {
  const next = { ...mod };
  if (dims?.W != null) next.width = dims.W;
  if (dims?.H != null) next.height = dims.H;
  if (dims?.D != null) next.depth = dims.D;
  return next;
}

export function carcassWidth(mod: ParametricInput): number {
  return mod.moduleType === 'l_shape' && mod.width1 != null ? mod.width1 : mod.width;
}

export function carcassGeometry(mod: ParametricInput, w: number) {
  const t = mod.thick;
  const g = mod.general ?? {};
  const hasBack = g.hasBackPanel !== false;
  const backThick = g.backPanelThickness ?? t;
  const screwedBack = hasBack && g.backFixing === 'screwed';
  const over = g.topJoint === 'over';
  const depthCut = screwedBack ? backThick : 0;
  const budget = slidingDepthBudget(mod);
  // Hinged sides lose thickness + 2 mm at the front. Sliding keeps that 100 mm
  // in front of the carcass for the track and shutters, so the side is the box depth.
  const sideWidth = (budget.track > 0 ? budget.box : mod.depth) - (budget.track > 0 ? 0 : t + 2) - depthCut;
  return {
    over,
    screwedBack,
    legs: g.base === 'legs',
    depthCut,
    sideWidth,
    sideLength: over ? mod.height - t : mod.height,
    tbWidth: sideWidth,
    topLength: over ? w : w - 2 * t,
    bottomLength: w - 2 * t,
  };
}

function resolveDrawerBankHeight(mod: ParametricInput, interiorHeight: number): number {
  const d = mod.drawers;
  if (!d?.has || (d.count ?? 0) <= 0) return 0;
  const explicit = d.bankHeight ?? d.drawerHeights?.[0];
  if (explicit != null && explicit > 0) {
    return Math.min(explicit, Math.max(80, interiorHeight - 80));
  }
  if (d.layout === 'side_by_side') {
    return Math.min(DEFAULT_DRAWER_BANK_HEIGHT, Math.max(80, Math.floor(interiorHeight * 0.18)));
  }
  if (
    d.drawerHeights &&
    d.drawerHeights.length === d.count &&
    d.drawerHeights.every((x) => x != null && x > 0)
  ) {
    return d.drawerHeights.reduce((s, h) => s + (h ?? 0), 0) + ((d.count ?? 0) - 1) * 4;
  }
  return Math.min(
    DEFAULT_DRAWER_BANK_HEIGHT,
    Math.max(80, Math.floor((interiorHeight - ((d.count ?? 0) - 1) * 4) / (d.count ?? 1))),
  );
}

export function computeLegacyInteriorLayout(mod: ParametricInput) {
  const t = mod.thick;
  const sh = mod.skirtingHeight || 0;
  const carcassHeight = mod.height - sh;
  const interiorHeight = carcassHeight - 2 * t;
  const drawerBankHeight = resolveDrawerBankHeight(mod, interiorHeight);
  const hasVp = !!(mod.verticalPartitions?.has && (mod.verticalPartitions.count ?? 0) > 0);
  const vpFull = mod.verticalPartitions?.fullWidth !== false;
  let vpHeight = 0;
  if (hasVp) {
    if (vpFull) {
      vpHeight = interiorHeight;
    } else {
      const custom = mod.verticalPartitions!.customSize ?? interiorHeight;
      const maxAboveDrawers = Math.max(1, interiorHeight - drawerBankHeight);
      vpHeight = Math.min(custom, maxAboveDrawers);
    }
  }
  const totalAdj = mod.adjustableShelves?.has ? (mod.adjustableShelves.count ?? 0) : 0;
  const zonedShelves = hasVp && !vpFull && drawerBankHeight > 0 && totalAdj > 0;
  const vpZoneCount =
    mod.adjustableShelves?.vpZoneCount ??
    (zonedShelves ? Math.max(0, Math.min(totalAdj, totalAdj - 1)) : 0);
  const midShelf = mod.adjustableShelves?.midAboveDrawers ?? (zonedShelves && totalAdj > vpZoneCount);
  return { carcassHeight, interiorHeight, drawerBankHeight, vpHeight, vpZoneCount, midShelf, zonedShelves };
}

export function computeZoneGeometry(
  zone: ModuleZoneInput,
  rect: ZoneRect,
  t: number,
  path = 'Z1',
): { leaves: ZoneLeaf[]; dividers: ZoneDividerRect[] } {
  if (zone.kind === 'content') {
    return { leaves: [{ rect, content: zone.content, path }], dividers: [] };
  }
  const leaves: ZoneLeaf[] = [];
  const dividers: ZoneDividerRect[] = [];
  const n = zone.children.length;
  if (n === 0) return { leaves, dividers };

  const axisLen = zone.dir === 'cols' ? rect.w : rect.h;
  const avail = Math.max(0, axisLen - (n - 1) * t);
  const fixedTotal = zone.children.reduce((s, c) => s + (c.fixedSize ?? 0), 0);
  const weightTotal =
    zone.children.filter((c) => c.fixedSize == null).reduce((s, c) => s + (c.weight ?? 1), 0) || 1;
  const flexAvail = Math.max(0, avail - fixedTotal);
  const sizes = zone.children.map((c) =>
    c.fixedSize != null ? c.fixedSize : (flexAvail * (c.weight ?? 1)) / weightTotal,
  );

  if (zone.dir === 'cols') {
    let cx = rect.x;
    zone.children.forEach((c, i) => {
      const cw = sizes[i] ?? 0;
      const g = computeZoneGeometry(c.zone, { x: cx, y: rect.y, w: cw, h: rect.h }, t, `${path}.${i + 1}`);
      leaves.push(...g.leaves);
      dividers.push(...g.dividers);
      cx += cw;
      if (i < n - 1) {
        dividers.push({ rect: { x: cx, y: rect.y, w: t, h: rect.h }, dir: 'cols' });
        cx += t;
      }
    });
  } else {
    let cy = rect.y;
    zone.children.forEach((c, i) => {
      const chh = sizes[i] ?? 0;
      const g = computeZoneGeometry(c.zone, { x: rect.x, y: cy, w: rect.w, h: chh }, t, `${path}.${i + 1}`);
      leaves.push(...g.leaves);
      dividers.push(...g.dividers);
      cy += chh;
      if (i < n - 1) {
        dividers.push({ rect: { x: rect.x, y: cy, w: rect.w, h: t }, dir: 'rows' });
        cy += t;
      }
    });
  }
  return { leaves, dividers };
}

export function moduleInteriorRect(mod: ParametricInput): ZoneRect {
  const t = mod.thick;
  const w = carcassWidth(mod);
  const carcassHeight = mod.height - (mod.skirtingHeight || 0);
  return { x: 0, y: 0, w: w - 2 * t, h: carcassHeight - 2 * t };
}

function ensureWidthMax1210(panelName: string, width: number, length: number): [number, number] {
  let w = width;
  let l = length;
  if (w > MAX_PANEL_DIM) [w, l] = [l, w];
  if (w > MAX_PANEL_DIM) {
    throw new Error(`Unsupported panel size for ${panelName}. Both dimensions exceed ${MAX_PANEL_DIM}mm.`);
  }
  return [w, l];
}

export function roleFromPanelName(panelName: string): { role: AssemblyRole; side?: AssemblySide } {
  const n = (panelName || '').toLowerCase();
  if (n.includes('skirting')) return { role: 'skirting' };
  if (n.includes('drawer front') || (n.includes('front') && n.includes('drawer'))) return { role: 'drawerfront' };
  if (n.includes('front') && !n.includes('drawer side') && !n.includes('drawer back')) {
    return { role: 'drawerfront' };
  }
  if (n.includes('shutter') || n.includes('facia') || n.includes('fascia') || (n.includes('door') && !n.includes('drawer'))) {
    return { role: 'door' };
  }
  if (n.includes('left') && !n.includes('right')) return { role: 'side', side: 'left' };
  if (n.includes('right') && !n.includes('left')) return { role: 'side', side: 'right' };
  if (n.includes('loft')) return { role: 'shelf' };
  if (n.includes('top')) return { role: 'topbottom', side: 'top' };
  if (n.includes('bottom') && !n.includes('drawer')) return { role: 'topbottom', side: 'bottom' };
  if (n.includes('back') && !n.includes('drawer')) return { role: 'back', side: 'back' };
  if (n.includes('shelf')) return { role: 'shelf' };
  if (/\bvp\b/.test(n) || n.includes('divider') || n.includes('partition')) return { role: 'partition' };
  if (n.includes('hanging')) return { role: 'hanging' };
  if (n.includes('drawer')) return { role: 'drawerbox' };
  return { role: 'panel' };
}

export function assignMaterialByRole(
  role: string,
  ctx: {
    internal: string;
    shutter: string;
    expose: string;
    skirting: string;
    expo: Required<ExpoInput>;
    side?: AssemblySide;
  },
): string {
  const r = role.toLowerCase();
  if (r === 'door' || r === 'drawerfront' || r === 'shutter') return ctx.shutter ?? '';
  if (r === 'skirting') return ctx.skirting ?? '';
  if (r === 'side' && ctx.side === 'left' && ctx.expo.leftExpo) return ctx.expose ?? '';
  if (r === 'side' && ctx.side === 'right' && ctx.expo.rightExpo) return ctx.expose ?? '';
  if (r === 'topbottom' && ctx.side === 'top' && ctx.expo.topExpo) return ctx.expose ?? '';
  if (r === 'topbottom' && ctx.side === 'bottom' && ctx.expo.bottomExpo) return ctx.expose ?? '';
  if ((r === 'back' || ctx.side === 'back') && ctx.expo.backExpo) return ctx.expose ?? '';
  return ctx.internal ?? '';
}

function expoOf(mod: ParametricInput): Required<ExpoInput> {
  return {
    leftExpo: !!mod.expo?.leftExpo,
    rightExpo: !!mod.expo?.rightExpo,
    topExpo: !!mod.expo?.topExpo,
    bottomExpo: !!mod.expo?.bottomExpo,
    backExpo: !!mod.expo?.backExpo,
  };
}

function materialFor(mod: ParametricInput, panel: string): string {
  if (!(mod.internalLaminate || mod.expo)) return mod.material || 'White Laminate';
  const { role, side } = roleFromPanelName(panel);
  return assignMaterialByRole(role, {
    internal: mod.internalLaminate || mod.material || 'White Laminate',
    shutter: mod.shutterLaminate || mod.material || 'White Laminate',
    expose: mod.exposeLaminate || mod.material || 'White Laminate',
    skirting: mod.skirtingLaminate || mod.material || 'White Laminate',
    expo: expoOf(mod),
    side,
  });
}

function carcassNames(): Set<string> {
  return new Set(['Left Panel', 'Right Panel', 'Top Panel', 'Bottom Panel', 'Back Panel']);
}

export function emitDraftParts(mod: ParametricInput): DraftPart[] {
  const t = mod.thick;
  const isLShape = mod.moduleType === 'l_shape' && mod.width1 != null && mod.width2 != null;
  const w = carcassWidth(mod);
  const h = mod.height;
  const d = mod.depth;
  const skirting = mod.skirtingHeight || 0;
  const drafts: DraftPart[] = [];
  const carcass = carcassNames();

  const addRow = (panel: string, width: number, length: number, copies = 1, thickOverride?: number) => {
    const [finalW, finalL] = ensureWidthMax1210(panel, width, length);
    const { role, side } = roleFromPanelName(panel);
    drafts.push({
      name: panel,
      role,
      side,
      cutW: Math.round(finalW),
      cutL: Math.round(finalL),
      thick: thickOverride ?? t,
      copies,
      material: materialFor(mod, panel),
      carcass: carcass.has(panel),
    });
  };

  const sh = skirting;
  const carcassHeight = h - sh;
  const geo = carcassGeometry(mod, w);
  addRow('Left Panel', geo.sideWidth, geo.sideLength);
  addRow('Right Panel', geo.sideWidth, geo.sideLength);
  const tpr = hwToken(mod, 'TPR');
  const bpr = hwToken(mod, 'BPR');
  addRow('Top Panel', Math.max(1, geo.tbWidth - tpr), geo.topLength);
  addRow('Bottom Panel', Math.max(1, geo.tbWidth - bpr), geo.bottomLength);

  const hasBackPanel = mod.general?.hasBackPanel !== false;
  if (hasBackPanel) {
    const backThick = mod.general?.backPanelThickness ?? t;
    let backW: number;
    let backL: number;
    if (geo.screwedBack) {
      backW = w;
      backL = h - sh;
    } else if (backThick === 8) {
      backW = w - 2 * t + 14;
      backL = h - sh - 2 * t + 14;
    } else if (backThick === 14) {
      backW = w - 2 * t + 20;
      backL = h - sh - 2 * t + 20;
    } else {
      backW = w - 2 * t;
      backL = h - sh - 2 * t;
    }
    addRow('Back Panel', backW, backL, 1, backThick);
  }

  if (mod.layout) {
    emitLayout(mod, addRow, w, d, t, carcassHeight);
    emitWardrobeExtras(mod, addRow, w, h, d, t, sh, isLShape, hasBackPanel);
    emitShutters(mod, addRow, w, h, sh);
    return drafts;
  }

  if (mod.sections && mod.sections.length > 0) {
    emitSections(mod, addRow, w, d, t, carcassHeight);
    emitWardrobeExtras(mod, addRow, w, h, d, t, sh, isLShape, hasBackPanel);
    emitShutters(mod, addRow, w, h, sh);
    return drafts;
  }

  const layout = computeLegacyInteriorLayout(mod);
  const interiorHeight = layout.interiorHeight;

  if (mod.verticalPartitions?.has && (mod.verticalPartitions.count ?? 0) > 0) {
    const vpHeight = mod.verticalPartitions.fullWidth ? interiorHeight : layout.vpHeight;
    const backThick = mod.general?.backPanelThickness ?? t;
    const clearance = backPanelClearance(backThick);
    const mode = mod.verticalPartitions.depthMode ?? 'full';
    const slide = slidingDepthBudget(mod);
    const vpDepth = slide.track > 0
      ? slide.clear
      : (mode === 'reduced' ? d - t - clearance : mode === 'offset' ? d - t - 40 - clearance : d - t) - geo.depthCut;
    for (let i = 0; i < (mod.verticalPartitions.count ?? 0); i++) {
      addRow(`VP ${i + 1}`, vpDepth, vpHeight);
    }
  }

  if (mod.fixedShelves?.has && (mod.fixedShelves.count ?? 0) > 0) {
    const slideShelves = slidingDepthBudget(mod);
    const fsW = slideShelves.track > 0 ? slideShelves.clear : geo.sideWidth - 60;
    const fsL = mod.fixedShelves.fullWidth ? w - 2 * t : (mod.fixedShelves.customSize ?? w - 2 * t);
    for (let i = 0; i < (mod.fixedShelves.count ?? 0); i++) {
      addRow(`Fixed Shelf ${i + 1}`, fsW, fsL);
    }
  }

  if (mod.adjustableShelves?.has && (mod.adjustableShelves.count ?? 0) > 0) {
    const slideAdj = slidingDepthBudget(mod);
    const asW = slideAdj.track > 0 ? slideAdj.clear : geo.sideWidth - 60;
    const asL = mod.adjustableShelves.fullWidth ? w - 2 * t - 1 : (mod.adjustableShelves.customSize ?? w - 2 * t - 1);
    for (let i = 0; i < (mod.adjustableShelves.count ?? 0); i++) {
      addRow(`Adjustable Shelf ${i + 1}`, asW, asL);
    }
  }

  if (mod.drawers?.has && (mod.drawers.count ?? 0) > 0) {
    const count = mod.drawers.count ?? 0;
    const drawerWidth = w - 2 * t;
    const availableHeight = interiorHeight;
    const bankHeight = layout.drawerBankHeight || availableHeight;
    const heights = mod.drawers.drawerHeights;
    const hasCustomHeights = heights && heights.length === count && heights.every((x) => x != null && x > 0);
    const hhr = hwToken(mod, 'HHR');
    const hhrm = hwToken(mod, 'HHRM', hhr);
    const hwr = hwToken(mod, 'HWR');
    const isMiddle = (i: number) => count >= 3 && i > 0 && i < count - 1;
    const boxes: { cavityWidth: number; boxHeight: number }[] = [];
    if (mod.drawers.layout === 'top_bottom') {
      const evenHeight = Math.max(80, Math.floor((availableHeight - (count - 1) * 4) / count));
      for (let i = 0; i < count; i++) {
        const dh = hasCustomHeights ? Math.max(80, heights![i] ?? 80) : evenHeight;
        addRow(`Drawer Front ${i + 1}`, drawerWidth - hwr, dh - (isMiddle(i) ? hhrm : hhr));
        boxes.push({ cavityWidth: drawerWidth, boxHeight: dh });
      }
    } else {
      const drawerFrontWidth = Math.max(80, Math.floor((drawerWidth - (count - 1) * 4) / count));
      const rowHeight = Math.min(bankHeight, availableHeight);
      for (let i = 0; i < count; i++) {
        addRow(`Drawer Front ${i + 1}`, drawerFrontWidth - hwr, rowHeight - hhr);
        boxes.push({ cavityWidth: drawerFrontWidth, boxHeight: rowHeight });
      }
    }
    addDrawerBoxes(mod, addRow, boxes);
  }

  emitShutters(mod, addRow, w, h, sh);
  emitWardrobeExtras(mod, addRow, w, h, d, t, skirting, isLShape, hasBackPanel);
  return drafts;
}

type AddRow = (panel: string, width: number, length: number, copies?: number, thickOverride?: number) => void;

function emitShutters(mod: ParametricInput, addRow: AddRow, w: number, h: number, sh: number): void {
  if (mod.general?.hasShutter === false) return;
  const blind = mod.moduleType === 'blind_corner';
  const stile = blind ? Math.max(0, Math.round(mod.depth || 0)) : 0;
  const returnDepth = mod.moduleType === 'l_shape' && mod.depth2 != null && mod.depth2 > 0 ? mod.depth2 : 0;
  const opening = Math.max(1, w - stile - returnDepth);
  const shutterCount = blind ? 1 : Math.max(1, mod.general?.numberOfShutters ?? 1);
  const sliding = !blind && mod.general?.shutterMechanism === 'sliding';
  const hwr = hwToken(mod, 'HWR');
  const hhr = hwToken(mod, 'HHR');
  const shr = hwToken(mod, 'SHR');
  let shutterW: number;
  let shutterL: number;
  if (sliding) {
    const overlap = SLIDING_DOOR_OVERLAP;
    shutterW = (w + overlap * (shutterCount - 1)) / shutterCount;
    shutterL = (sh === 0 ? h : h - sh) - shr;
  } else {
    shutterW = (shutterCount === 1 ? opening - 2 : opening / shutterCount - 2) - hwr;
    shutterL = (sh === 0 ? h - 2 : h - sh - 4) - hhr;
  }
  for (let i = 0; i < shutterCount; i++) {
    addRow(`Shutter ${i + 1}`, Math.max(1, shutterW), Math.max(1, shutterL));
  }
  if (blind) addRow('Blind Stile', stile, Math.max(1, shutterL));
}

function emitWardrobeExtras(
  mod: ParametricInput,
  addRow: AddRow,
  w: number,
  h: number,
  d: number,
  t: number,
  skirting: number,
  isLShape: boolean,
  hasBackPanel: boolean,
): void {
  const sh = skirting;
  const hangingRods = Math.max(0, Math.floor(mod.hangingRods ?? 0));
  for (let i = 0; i < hangingRods; i++) {
    addRow(`Hanging Rail Support ${i + 1}`, 100, 40, 2);
  }
  if (mod.hasLoft) {
    const backThick = mod.general?.backPanelThickness ?? t;
    const clearance = backPanelClearance(backThick);
    const slide = slidingDepthBudget(mod);
    addRow('Loft Bottom', slide.track > 0 ? slide.clear : d - t - clearance, w - 2 * t);
  }
  if (isLShape && mod.width2 != null && mod.width2 > 0) {
    const w2 = mod.width2;
    const legDepth = mod.depth2 != null && mod.depth2 > 0 ? mod.depth2 : d;
    const leg2Top = legDepth - t - 2;
    const leg2Span = w2 - 2 * t;
    addRow('L-Corner Top', leg2Top, leg2Span);
    addRow('L-Corner Bottom', leg2Top, leg2Span);
    if (hasBackPanel) {
      const backThick = mod.general?.backPanelThickness ?? t;
      const adj = backThick === 8 ? 14 : backThick === 14 ? 20 : 0;
      addRow('L-Corner Back', w2 - 2 * t + adj, h - sh - 2 * t + adj, 1, backThick);
    }
    addRow('L-Corner Post', legDepth - t - 2, h);
  }
  if (skirting > 0 && mod.general?.base !== 'legs') {
    const slideSkirt = slidingDepthBudget(mod);
    addRow('Skirting Front', w - 2 * t, skirting);
    addRow('Skirting Left', slideSkirt.track > 0 ? slideSkirt.box : d - t, skirting);
    addRow('Skirting Right', slideSkirt.track > 0 ? slideSkirt.box : d - t, skirting);
  }
}

function emitSections(mod: ParametricInput, addRow: AddRow, w: number, d: number, t: number, carcassHeight: number): void {
  const sections = mod.sections!;
  const n = sections.length;
  const clearWidth = w - 2 * t;
  const dividerW = (n - 1) * t;
  const fixedTotal = sections.reduce((s, sec) => s + (sec.fixedWidth ?? 0), 0);
  const flexSecs = sections.filter((s) => s.fixedWidth == null);
  const fracTotal = flexSecs.reduce((s, sec) => s + (sec.widthFraction ?? 1), 0) || 1;
  const flexAvail = Math.max(0, clearWidth - dividerW - fixedTotal);
  const bayWidths = sections.map((sec) =>
    sec.fixedWidth != null ? sec.fixedWidth : (flexAvail * (sec.widthFraction ?? 1)) / fracTotal,
  );
  const interiorH = carcassHeight - 2 * t;
  for (let i = 0; i < n - 1; i++) {
    const slide = slidingDepthBudget(mod);
    addRow(`Section Divider ${i + 1}`, slide.track > 0 ? slide.clear : d - t, interiorH);
  }
  const hwr = hwToken(mod, 'HWR');
  const hhr = hwToken(mod, 'HHR');
  sections.forEach((sec, idx) => {
    const bayW = Math.round(bayWidths[idx] ?? 0);
    const tag = `S${idx + 1}`;
    emitContent(mod, addRow, sec.content, tag, bayW, interiorH, d, t, carcassHeight, hwr, hhr);
  });
}

function emitLayout(mod: ParametricInput, addRow: AddRow, w: number, d: number, t: number, carcassHeight: number): void {
  const interiorW = w - 2 * t;
  const interiorH = carcassHeight - 2 * t;
  const geom = computeZoneGeometry(mod.layout!, { x: 0, y: 0, w: interiorW, h: interiorH }, t);
  let colDiv = 0;
  let rowDiv = 0;
  for (const dv of geom.dividers) {
    if (dv.dir === 'cols') {
      colDiv += 1;
      const slide = slidingDepthBudget(mod);
      addRow(`Divider ${colDiv}`, slide.track > 0 ? slide.clear : d - t, Math.round(dv.rect.h));
    } else {
      rowDiv += 1;
      const slide = slidingDepthBudget(mod);
      addRow(`Shelf Divider ${rowDiv}`, slide.track > 0 ? slide.clear : d - t - 2, Math.round(dv.rect.w));
    }
  }
  const hwr = hwToken(mod, 'HWR');
  const hhr = hwToken(mod, 'HHR');
  for (const leaf of geom.leaves) {
    emitContent(
      mod,
      addRow,
      leaf.content,
      leaf.path,
      Math.round(leaf.rect.w),
      Math.round(leaf.rect.h),
      d,
      t,
      carcassHeight,
      hwr,
      hhr,
      true,
    );
  }
}

function emitContent(
  mod: ParametricInput,
  addRow: AddRow,
  c: SectionContent,
  tag: string,
  bayW: number,
  bayH: number,
  d: number,
  t: number,
  carcassHeight: number,
  hwr: number,
  hhr: number,
  layoutLeaf = false,
): void {
  const planned = planLeafRows({
    content: c,
    tag,
    bayW,
    bayH,
    depth: d,
    thick: t,
    carcassHeight,
    hwr,
    hhr,
    layoutLeaf,
    clearDepth: slidingDepthBudget(mod).track > 0 ? slidingDepthBudget(mod).clear : undefined,
  });
  for (const row of planned.rows) addRow(row.panel, row.width, row.length, row.copies);
  if (planned.boxes.length) {
    addDrawerBoxes(
      mod,
      (panel, width, length, copies, thick) => addRow(`${tag} ${panel}`, width, length, copies, thick),
      planned.boxes,
    );
  }
}

function addDrawerBoxes(
  mod: ParametricInput,
  addRow: AddRow,
  boxes: { cavityWidth: number; boxHeight: number; boxDepth?: number }[],
): void {
  const dcs = hwToken(mod, 'DCS');
  if (dcs <= 0) return;
  const ddr = hwToken(mod, 'DDR');
  const dwr = hwToken(mod, 'DWR');
  const dbr = hwToken(mod, 'DBR');
  boxes.forEach((box, i) => {
    const sideLen = Math.max(1, box.boxDepth != null && box.boxDepth > 0 ? box.boxDepth : dcs - ddr);
    const sideH = Math.max(DRAWER_BOX_MIN_SIDE_HEIGHT, box.boxHeight - DRAWER_FRONT_OVER_BOX);
    const bottomW = Math.max(1, box.cavityWidth - dwr);
    const backW = Math.max(1, box.cavityWidth - dbr);
    addRow(`Drawer Side ${i + 1}`, sideLen, sideH, 2, DRAWER_BOX_SIDE_THICKNESS);
    addRow(`Drawer Back ${i + 1}`, backW, sideH, 1, DRAWER_BOX_SIDE_THICKNESS);
    addRow(`Drawer Bottom ${i + 1}`, bottomW, sideLen, 1, DRAWER_BOX_BOTTOM_THICKNESS);
  });
}
