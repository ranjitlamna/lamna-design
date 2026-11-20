/**
 * LamnaPlus material catalog sync — ensure Design cutlist material names resolve
 * to Plus composite Material rows (laminate + core). Creates missing laminates
 * in LaminateMaster via Plus POST /materials (findOrCreateLaminateForCutlistMaterial).
 */
import type { CutlistRow } from '@lamna/types';
import {
  createMaterial,
  listMaterialsForProject,
  type LpMaterial,
} from './lamnaplus-cutlist.service.js';

export function normalizeMaterialName(name: string): string {
  return name.trim().toLowerCase();
}

/** Plus catalog is `laminate wood` (`mdf-18 MDF`). Design rows often store just `mdf-18`. */
export function resolveLpMaterial<T>(index: Map<string, T>, designName: string): T | undefined {
  const n = normalizeMaterialName(designName);
  if (!n) return undefined;
  const exact = index.get(n);
  if (exact) return exact;
  for (const [key, mat] of index) {
    if (
      key.startsWith(`${n} `) ||
      key.startsWith(`${n}/`) ||
      n.startsWith(`${key} `) ||
      n.startsWith(`${key}/`)
    ) {
      return mat;
    }
  }
  return undefined;
}

export function buildMaterialIndex(materials: LpMaterial[]): Map<string, LpMaterial> {
  const index = new Map<string, LpMaterial>();
  for (const m of materials) {
    index.set(normalizeMaterialName(m.name), m);
  }
  return index;
}

export interface ParsedDesignMaterial {
  laminateName: string;
  innerLaminateName?: string;
  woodType: string;
  thicknessMm: number;
}

/** Best-effort parse of a Design module material string into Plus composite fields. */
export function parseDesignMaterialName(
  raw: string,
  fallbackThicknessMm = 18
): ParsedDesignMaterial {
  const trimmed = raw.trim();
  // "Outer / Inner BWP" or "Outer / Inner BWP 18"
  const slash = trimmed.split(/\s*\/\s*/);
  const laminateName = slash[0]?.trim() || trimmed || 'Laminate';
  const tail = slash.length > 1 ? slash.slice(1).join(' / ').trim() : '';
  const woodMatch = trimmed.match(
    /\b(BWP|BWR|HDHMR|RELWOOD|WPC|COMM|MDF|PB|PLY|BLOCKBOARD|PARTICLE)\b/i
  );
  const woodType = woodMatch ? woodMatch[1]!.toUpperCase() : 'BWP';
  const thickMatch = trimmed.match(/(\d{2})(?:\s*mm)?\s*$/i);
  const thicknessMm = thickMatch ? Number(thickMatch[1]) : fallbackThicknessMm;
  let innerLaminateName: string | undefined;
  if (tail) {
    const withoutWood = tail.replace(/\b(BWP|HDHMR|MDF|PB|PLY|BLOCKBOARD|PARTICLE)\b/gi, '').replace(/\d{2}\s*mm?/gi, '').trim();
    if (withoutWood) innerLaminateName = withoutWood.split(/\s+/)[0];
  }
  return { laminateName, innerLaminateName, woodType, thicknessMm };
}

/** Canonical Design catalog name for a composite material (matches parse heuristics). */
export function formatDesignMaterialName(parsed: ParsedDesignMaterial): string {
  const inner = parsed.innerLaminateName ? ` / ${parsed.innerLaminateName}` : '';
  return `${parsed.laminateName}${inner} ${parsed.woodType} ${parsed.thicknessMm}`.replace(/\s+/g, ' ').trim();
}

export const DESIGN_WOOD_TYPES = ['BWP', 'HDHMR', 'MDF', 'PLY', 'PB', 'BLOCKBOARD', 'PARTICLE'] as const;
export type DesignWoodType = (typeof DESIGN_WOOD_TYPES)[number];

/** Plus `POST /materials` wood_type allow-list (not Design catalog labels). */
const PLUS_WOOD_TYPES = ['BWP', 'HDHMR', 'RELWOOD', 'MDF', 'BOARD', 'WPC', 'BWR', 'COMM'] as const;

export function toPlusWoodType(wood: string): string {
  const u = wood.trim().toUpperCase();
  if ((PLUS_WOOD_TYPES as readonly string[]).includes(u)) return u;
  if (u === 'PLY') return 'BWR';
  if (u === 'PB' || u === 'PARTICLE' || u === 'BLOCKBOARD') return 'BOARD';
  return 'BWP';
}

export interface EnsureMaterialsResult {
  index: Map<string, LpMaterial>;
  created: string[];
  stillMissing: string[];
}

/**
 * For each unique material name on cutlist rows, ensure a Plus project Material
 * exists. Creates laminate master + composite material when absent.
 */
export async function ensureMaterialsForCutlist(
  token: string,
  projectId: number,
  rows: CutlistRow[],
  opts: { defaultThicknessMm?: number; dryRun?: boolean } = {}
): Promise<EnsureMaterialsResult> {
  const existing = await listMaterialsForProject(token, projectId);
  const index = buildMaterialIndex(existing);
  const created: string[] = [];
  const stillMissing: string[] = [];

  const uniqueNames = [...new Set(rows.map((r) => r.material.trim()).filter(Boolean))];

  for (const name of uniqueNames) {
    const existingMat = resolveLpMaterial(index, name);
    if (existingMat) {
      index.set(normalizeMaterialName(name), existingMat);
      continue;
    }
    if (opts.dryRun) {
      stillMissing.push(name);
      continue;
    }
    const parsed = parseDesignMaterialName(name, opts.defaultThicknessMm ?? 18);
    try {
      const mat = await createMaterial(token, {
        project_id: projectId,
        laminate_name: parsed.laminateName,
        wood_type: toPlusWoodType(parsed.woodType),
        laminate_thickness: parsed.thicknessMm,
        hasGrain: 'yes',
        side_layering: parsed.innerLaminateName ? 'OSL' : undefined,
      });
      index.set(normalizeMaterialName(name), mat);
      index.set(normalizeMaterialName(mat.name), mat);
      created.push(name);
    } catch {
      stillMissing.push(name);
    }
  }

  return { index, created, stillMissing };
}
