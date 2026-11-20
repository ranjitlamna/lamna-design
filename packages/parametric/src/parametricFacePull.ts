import type { Module, PanelDefinition } from '@lamna/types';
import { MODULE_DIM_MIN_MM } from './kwSnap.js';
import { panelsOf, type PanelSolid } from './panelsOf.js';
import type { PanelRole } from './explodedView.js';
import { nextBackOffsetMm } from './carcassConstruction.js';

export type FaceKey = 'right' | 'left' | 'front' | 'back' | 'top' | 'bottom';
export type FacePullCommitMode = 'parametric' | 'csg';

const INTERIOR_THICK_ROLES = new Set<PanelRole>([
  'shelf',
  'divider',
  'drawer-bottom',
  'drawer-side',
]);

export function classifyLocalFaceNormal(n: [number, number, number]): FaceKey {
  const ax = Math.abs(n[0]);
  const ay = Math.abs(n[1]);
  const az = Math.abs(n[2]);
  if (ax >= ay && ax >= az) return n[0] >= 0 ? 'right' : 'left';
  if (ay >= ax && ay >= az) return n[1] >= 0 ? 'top' : 'bottom';
  return n[2] >= 0 ? 'front' : 'back';
}

export type FacePullModeOpts = {
  moduleType: Module['type'];
  hasImportMesh: boolean;
  shiftKey: boolean;
};

export function facePullCommitMode(opts: FacePullModeOpts): FacePullCommitMode {
  if (opts.hasImportMesh) return 'csg';
  if (opts.moduleType === 'massing' && opts.shiftKey) return 'csg';
  return 'parametric';
}

/** Shift on catalog/custom does not CSG — UI should toast “Use Massing for freeform”. */
export function facePullShiftIgnored(opts: FacePullModeOpts): boolean {
  return opts.shiftKey && !opts.hasImportMesh && opts.moduleType !== 'massing';
}

export function applyParametricFacePull(
  start: Pick<Module, 'x' | 'y' | 'width' | 'height' | 'depth'>,
  face: FaceKey,
  step: number
): Partial<Module> {
  const min = MODULE_DIM_MIN_MM;
  switch (face) {
    case 'right':
      return { width: Math.max(min, start.width + step) };
    case 'left':
      return { width: Math.max(min, start.width + step), x: start.x - step };
    case 'front':
      return { depth: Math.max(min, start.depth + step) };
    case 'back':
      return { depth: Math.max(min, start.depth + step), y: start.y - step };
    case 'top':
      return { height: Math.max(min, start.height + step) };
    case 'bottom':
      return { height: Math.max(min, start.height + step) };
  }
}

function aabbContains(
  origin: [number, number, number],
  boxSize: [number, number, number],
  p: [number, number, number],
  eps: number
): boolean {
  for (let i = 0; i < 3; i++) {
    const half = boxSize[i]! / 2;
    const v = p[i]!;
    const c = origin[i]!;
    if (v < c - half - eps || v > c + half + eps) return false;
  }
  return true;
}

function faceAbsDist(
  origin: [number, number, number],
  boxSize: [number, number, number],
  p: [number, number, number],
  n: [number, number, number]
): number {
  const ax = Math.abs(n[0]);
  const ay = Math.abs(n[1]);
  const az = Math.abs(n[2]);
  if (ax >= ay && ax >= az) {
    const faceX = origin[0] + Math.sign(n[0] || 1) * (boxSize[0] / 2);
    return Math.abs(p[0] - faceX);
  }
  if (ay >= ax && ay >= az) {
    const faceY = origin[1] + Math.sign(n[1] || 1) * (boxSize[1] / 2);
    return Math.abs(p[1] - faceY);
  }
  const faceZ = origin[2] + Math.sign(n[2] || 1) * (boxSize[2] / 2);
  return Math.abs(p[2] - faceZ);
}

export function pickPanelSolidAtHit(
  solids: PanelSolid[],
  localPointMm: [number, number, number],
  localNormal: [number, number, number],
  epsMm = 8
): PanelSolid | null {
  let best: PanelSolid | null = null;
  let bestDist = epsMm;
  for (const s of solids) {
    if (!aabbContains(s.origin, s.boxSize, localPointMm, epsMm)) continue;
    const d = faceAbsDist(s.origin, s.boxSize, localPointMm, localNormal);
    if (d <= bestDist) {
      best = s;
      bestDist = d;
    }
  }
  return best;
}

function dot3(a: [number, number, number], b: [number, number, number]): number {
  return a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
}

function defIdFromSolidId(id: string): string {
  return id.split('#')[0] ?? id;
}

function patchPanelThick(mod: Module, solidId: string, deltaMm: number): Partial<Module> | null {
  const raw = mod.customPanelsRaw;
  if (!raw?.length) return null;
  const defId = defIdFromSolidId(solidId);
  let found = false;
  const next: PanelDefinition[] = raw.map((p) => {
    if (p.id !== defId) return p;
    found = true;
    const thick = Math.max(6, Math.min(80, Math.round(p.thick + deltaMm)));
    const { thickExpr: _drop, ...rest } = p;
    return { ...rest, thick };
  });
  if (!found) return null;
  return { customPanelsRaw: next };
}

/**
 * Face-drag commit that stays on DesignState (W/H/D or panel `thick`).
 * Never writes `importMeshGeometry`.
 */
export function commitParametricFacePull(
  mod: Module,
  localNormal: [number, number, number],
  deltaMm: number,
  localHitMm?: [number, number, number]
): Partial<Module> {
  if (localHitMm && mod.customPanelsRaw?.length) {
    const solid = pickPanelSolidAtHit(panelsOf(mod), localHitMm, localNormal);
    if (
      solid &&
      INTERIOR_THICK_ROLES.has(solid.role) &&
      Math.abs(dot3(localNormal, solid.thicknessAxis)) > 0.75
    ) {
      const thickPatch = patchPanelThick(mod, solid.id, deltaMm);
      if (thickPatch) return thickPatch;
    }
  }
  const standardCarcass = !mod.customPanelsRaw?.length && !(mod.type === 'custom' && mod.customPanels?.length);
  if (localHitMm && standardCarcass && Math.abs(localNormal[2]) > 0.75) {
    const back = panelsOf(mod).find((s) => s.name === 'Back Panel');
    if (back && aabbContains(back.origin, back.boxSize, localHitMm, 1)) {
      return { backOffsetMm: nextBackOffsetMm(mod, localNormal[2], deltaMm) };
    }
  }
  const face = classifyLocalFaceNormal(localNormal);
  return applyParametricFacePull(mod, face, deltaMm);
}
