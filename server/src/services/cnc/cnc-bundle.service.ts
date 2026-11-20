import type { CutlistRow } from '@lamna/types';
import {
  POSTPROCESSORS,
  buildMachineCamCsv,
  CNC_BUNDLE_FORMATS,
  nestPanelsGuillotine,
  guillotineCutListText,
  type CncBundleFormat,
  isCncBundleFormat,
  type CncVendor,
} from '@lamna/parametric';
import { env } from '../../config/env.js';

const FORMAT_TO_VENDOR: Record<Exclude<CncBundleFormat, 'csv'>, CncVendor> = {
  cix: 'biesse',
  mpr: 'homag',
  pgmx: 'pgmx',
  xxl: 'scm',
  felder: 'felder',
  gcode: 'gcode',
  ban: 'kdt',
  tcn: 'tpa',
};

/**
 * Formats the org is allowed to request from `POST /cnc/bundle`.
 * - Empty in **production** → CNC bundle disabled (return []).
 * - Empty in **development** → sensible dev default (see below).
 * - `*` → all formats in `CNC_BUNDLE_FORMATS`.
 * - Otherwise comma-separated subset, e.g. `mpr,cix,csv`.
 */
export function parseCncExportFormats(): CncBundleFormat[] {
  const raw = env.CNC_EXPORT_FORMATS?.trim();
  if (!raw) {
    return env.isProd ? [] : ['cix', 'mpr', 'pgmx', 'csv'];
  }
  if (raw === '*') return [...CNC_BUNDLE_FORMATS];
  const out: CncBundleFormat[] = [];
  for (const part of raw.split(',')) {
    const p = part.trim().toLowerCase();
    if (isCncBundleFormat(p) && !out.includes(p)) out.push(p);
  }
  return out;
}

export function normalizeBundleFormats(
  requested: CncBundleFormat[] | undefined,
  allowed: CncBundleFormat[]
): CncBundleFormat[] {
  const want = requested?.length ? requested : allowed;
  const uniq = [...new Set(want)];
  return uniq.filter((f) => allowed.includes(f));
}

/**
 * Concatenated text archive (same `--- FILE: ---` convention as the web CNC
 * helpers) so operators can split per program on the shop floor.
 */
export function buildCncBundleText(
  rows: CutlistRow[],
  formats: CncBundleFormat[],
  opts: {
    project?: string;
    author?: string;
    kerf?: number;
    pgmxFull?: boolean;
    /** BI-Doc3 — design revision / version for shop-floor traceability. */
    designId?: string;
    designRevision?: number;
    designVersionId?: string;
  } = {}
): string {
  const postOpts = {
    project: opts.project,
    author: opts.author,
    kerf: opts.kerf,
    ...(opts.pgmxFull ? { pgmxFull: true } : {}),
  };
  const parts: string[] = [];
  if (opts.designId != null || opts.designRevision != null || opts.designVersionId != null) {
    const rotations = [
      ...new Set(rows.flatMap((r) => (r.cncRotation == null ? [] : [r.cncRotation]))),
    ];
    const bits = [
      opts.designId ? `designId=${opts.designId}` : null,
      opts.designRevision != null ? `clientRevision=${opts.designRevision}` : null,
      opts.designVersionId ? `versionId=${opts.designVersionId}` : null,
      rotations.length ? `cncRotation=${rotations.join(',')}` : null,
    ].filter(Boolean);
    parts.push('--- LAMNA-META ---', bits.join(' '), '');
  }

  if (formats.includes('csv')) {
    const { filename, contents } = buildMachineCamCsv(rows, postOpts);
    parts.push(`--- FILE: ${filename} ---`);
    parts.push(contents);
    parts.push('');
  }

  for (const fmt of formats) {
    if (fmt === 'csv') continue;
    const vendor = FORMAT_TO_VENDOR[fmt];
    const post = POSTPROCESSORS[vendor];
    rows.forEach((row, idx) => {
      const { filename, contents } = post.generate(row, idx + 1, postOpts);
      parts.push(`--- FILE: ${fmt}/${filename} ---`);
      parts.push(contents);
      parts.push('');
    });
  }

  return parts.join('\n').trimEnd() + '\n';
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
