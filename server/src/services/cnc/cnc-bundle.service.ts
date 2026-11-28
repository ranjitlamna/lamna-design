import type { CutlistRow } from '@lamna/types';
import {
  nestPanelsGuillotine,
  guillotineCutListText,
} from '@lamna/parametric';
import { env } from '../../config/env.js';



/**
 * Formats the org is allowed to request from `POST /cnc/bundle`.
 * - Empty in **production** → CNC bundle disabled (return []).
 * - Empty in **development** → sensible dev default (see below).
 * - `*` → all formats in `CNC_BUNDLE_FORMATS`.
 * - Otherwise comma-separated subset, e.g. `mpr,cix,csv`.
 */
export function parseCncExportFormats(supported: readonly string[]): string[] {
  const raw=env.CNC_EXPORT_FORMATS?.trim();
  if (raw==='*') return [...supported];
  const names=raw ? raw.toLowerCase().split(',').map(value=>value.trim()) : env.isProd ? [] : ['cix','mpr','pgmx','csv'];
  return [...new Set(names)].filter(value=>supported.includes(value));
}

/** Beam-saw guillotine cut list appendix for shop floor (B4 / B1.3). */
export function buildSawLayoutAppendix(rows: CutlistRow[]): string {
  if (rows.length === 0) return '';
  const keys = new Map<string, { material: string; thick: number }>();
  for (const r of rows) {
    const key = `${r.material}|${r.thick}`;
    if (!keys.has(key)) keys.set(key, { material: r.material, thick: r.thick });
  }
  const boards = [...keys.values()].map((k) => ({
    material: k.material,
    thick: k.thick,
    width: 1220,
    length: 2440,
    kerf: 4,
  }));
  const nest = nestPanelsGuillotine(rows, boards, { machine: 'beam-saw' });
  const lines = guillotineCutListText(nest).split('\n');
  return [`--- LAMNA-SAW-LAYOUT (${nest.machine} ${nest.algorithm}) ---`, ...lines, ''].join('\n');
}
