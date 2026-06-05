import type { Module } from '@lamna/types';

export interface StylepackSpec {
  id: string;
  name: string;
  /** Hex palette hints for the UI. */
  palette: string[];
  /** Suggested K&W / module tokens for a placed row. */
  bodyMaterial: string;
  faceFinish: Partial<Record<'front' | 'back' | 'left' | 'right' | 'top' | 'bottom', string>>;
  /**
   * Default dimensions for a decor / open-bay run along the long wall
   * (consumed by the web `decorAutoplace` helper).
   */
  defaultWidth: number;
  defaultDepth: number;
  defaultHeight: number;
  openBayCount: number;
}

/**
 * ≥4 curated “stylepacks” for one-click room styling (BI-W7). Web applies
 * these via `buildDecorRowAlongLongestWall` + per-module face/material patches.
 */
export const DEFAULT_STYLEPACKS: StylepackSpec[] = [
  {
    id: 'boho',
    name: 'Boho',
    palette: ['#8B5A2B', '#C4A574', '#F4E4BC', '#5D3A1A'],
    bodyMaterial: 'mdf-18',
    faceFinish: { front: 'laminate-walnut' },
    defaultWidth: 480,
    defaultDepth: 360,
    defaultHeight: 1700,
    openBayCount: 4,
  },
  {
    id: 'mid-century',
    name: 'Mid-century',
    palette: ['#D97757', '#2A3A4A', '#C9B8A0', '#111827'],
    bodyMaterial: 'oak-veneer',
    faceFinish: { front: 'veneer-walnut' },
    defaultWidth: 520,
    defaultDepth: 400,
    defaultHeight: 1750,
    openBayCount: 3,
  },
  {
    id: 'indian-contemporary',
    name: 'Indian Contemporary',
    palette: ['#0F766E', '#B45309', '#F5F0E6', '#1E1B16'],
    bodyMaterial: 'bwr-ply-18',
    faceFinish: { front: 'laminate-ivory' },
    defaultWidth: 500,
    defaultDepth: 380,
    defaultHeight: 2000,
    openBayCount: 4,
  },
  {
    id: 'scandi-calm',
    name: 'Scandi calm',
    palette: ['#E8EDF0', '#94A3B8', '#F1F5F9', '#334155'],
    bodyMaterial: 'white-melamine',
    faceFinish: { front: 'laminate-ash' },
    defaultWidth: 440,
    defaultDepth: 340,
    defaultHeight: 1600,
    openBayCount: 3,
  },
  {
    id: 'japandi',
    name: 'Japandi',
    palette: ['#1C1C1A', '#C8B7A0', '#F5F2E9', '#6B7280'],
    bodyMaterial: 'natural-oak',
    faceFinish: { front: 'oiled-oak' },
    defaultWidth: 460,
    defaultDepth: 360,
    defaultHeight: 1680,
    openBayCount: 3,
  },
];

export function getStylepack(id: string): StylepackSpec | undefined {
  return DEFAULT_STYLEPACKS.find((p) => p.id === id);
}

/** Per-instance patches to merge onto autoplace `open` modules. */
export function stylepackModulePatch(spec: StylepackSpec): Pick<Module, 'material' | 'faceFinish'> {
  return { material: spec.bodyMaterial, faceFinish: { ...spec.faceFinish } };
}
