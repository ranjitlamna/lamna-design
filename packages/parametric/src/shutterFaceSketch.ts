import type { Module, Point2D, ShutterFaceDesign, ShutterFaceRegion } from '@lamna/types';
import type { PanelSolid } from './panelsOf.js';
import { isShutterFaceRole, mergeShutterSplit } from './shutterFace.js';

export interface ShutterSketchPlaneLocal {
  o: [number, number, number];
  n: [number, number, number];
  u: [number, number, number];
  v: [number, number, number];
  widthMm: number;
  lengthMm: number;
}

function cross(
  a: [number, number, number],
  b: [number, number, number]
): [number, number, number] {
  return [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
}

function norm(a: [number, number, number]): [number, number, number] {
  const l = Math.hypot(a[0], a[1], a[2]) || 1;
  return [a[0] / l, a[1] / l, a[2] / l];
}

/**
 * Plane on the outward face of a shutter/front solid, origin at the
 * bottom-left corner so sketch UV millimetres map onto shutter 0–1 UV.
 */
export function shutterSketchPlaneLocal(solid: PanelSolid): ShutterSketchPlaneLocal {
  const n = norm(solid.thicknessAxis);
  const up: [number, number, number] = Math.abs(n[1]) > 0.9 ? [0, 0, 1] : [0, 1, 0];
  const u = norm(cross(up, n));
  const v = norm(cross(n, u));
  const halfThick =
    Math.abs(n[0]) > 0.7 ? solid.boxSize[0] / 2 : Math.abs(n[1]) > 0.7 ? solid.boxSize[1] / 2 : solid.boxSize[2] / 2;
  const faceCentre: [number, number, number] = [
    solid.origin[0] + n[0] * halfThick,
    solid.origin[1] + n[1] * halfThick,
    solid.origin[2] + n[2] * halfThick,
  ];
  const widthMm = Math.abs(n[0]) > 0.7 ? solid.boxSize[2] : solid.boxSize[0];
  const lengthMm = Math.abs(n[1]) > 0.7 ? solid.boxSize[2] : solid.boxSize[1];
  const o: [number, number, number] = [
    faceCentre[0] - u[0] * (widthMm / 2) - v[0] * (lengthMm / 2),
    faceCentre[1] - u[1] * (widthMm / 2) - v[1] * (lengthMm / 2),
    faceCentre[2] - u[2] * (widthMm / 2) - v[2] * (lengthMm / 2),
  ];
  return { o, n, u, v, widthMm, lengthMm };
}

export function mmPolylineToShutterUv(
  ptsMm: Point2D[],
  widthMm: number,
  heightMm: number
): Point2D[] {
  const w = Math.max(1, widthMm);
  const h = Math.max(1, heightMm);
  return ptsMm.map((p) => ({
    x: Math.min(1, Math.max(0, p.x / w)),
    y: Math.min(1, Math.max(0, p.y / h)),
  }));
}

export function appendShutterGroove(
  existing: ShutterFaceDesign | undefined,
  opts: { id: string; poly: Point2D[]; grooveWidthMm?: number }
): ShutterFaceDesign {
  const groove: ShutterFaceRegion = {
    id: opts.id,
    kind: 'groove',
    poly: opts.poly,
  };
  if (!existing) {
    return { grooveWidthMm: opts.grooveWidthMm ?? 6, regions: [groove] };
  }
  return {
    ...existing,
    grooveWidthMm: opts.grooveWidthMm ?? existing.grooveWidthMm ?? 6,
    regions: [...existing.regions, groove],
  };
}

export function isShutterSolidFace(
  solid: PanelSolid,
  localNormal: [number, number, number]
): boolean {
  if (!isShutterFaceRole(solid.type, solid.name)) return false;
  const n = localNormal;
  const t = solid.thicknessAxis;
  return Math.abs(n[0] * t[0] + n[1] * t[1] + n[2] * t[2]) > 0.7;
}

export function applyShutterFacePatch(
  mod: Module,
  panelId: string,
  face: ShutterFaceDesign
): Partial<Module> {
  const defId = panelId.split('#')[0] ?? panelId;
  const raw = mod.customPanelsRaw;
  if (!raw?.length) return { shutterFace: face };
  const hasExact = raw.some((p) => p.id === defId);
  return {
    shutterFace: face,
    customPanelsRaw: raw.map((p) => {
      const match = hasExact ? p.id === defId : isShutterFaceRole(p.type, p.name);
      if (!match) return p;
      return { ...p, shutterFace: face };
    }),
  };
}

export function applyShutterGroovePatch(
  mod: Module,
  panelId: string,
  groove: { id: string; poly: Point2D[]; grooveWidthMm?: number }
): Partial<Module> {
  const defId = panelId.split('#')[0] ?? panelId;
  const raw = mod.customPanelsRaw;
  const exact = raw?.find((p) => p.id === defId);
  const face = appendShutterGroove(exact?.shutterFace ?? mod.shutterFace, groove);
  return applyShutterFacePatch(mod, panelId, face);
}

export function applyShutterSplitPatch(
  mod: Module,
  panelId: string,
  split: { kind: 'h-split' | 'v-split'; t: number }
): Partial<Module> {
  const defId = panelId.split('#')[0] ?? panelId;
  const raw = mod.customPanelsRaw;
  const exact = raw?.find((p) => p.id === defId);
  const face = mergeShutterSplit(exact?.shutterFace ?? mod.shutterFace, split.kind, split.t);
  return applyShutterFacePatch(mod, panelId, face);
}
