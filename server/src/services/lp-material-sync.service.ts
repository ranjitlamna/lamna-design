/**
 * LamnaPlus material catalog sync — ensure Design cutlist material names resolve
 * to Plus composite Material rows (laminate + core). Creates missing laminates
 * in LaminateMaster via Plus POST /materials (findOrCreateLaminateForCutlistMaterial).
 */
import { FALLBACK_BOARD_SIZE, issuedStockName, matchesStockCore, matchesStockFinish, namedBoardCore, resolveRowStock, unresolvedStockDescription } from '@lamna/parametric';
import type { CutlistRow, StockCore } from '@lamna/types';
import { prisma } from '../db.js';
import {
  createMaterial,
  listMaterialsForProject,
  type LpMaterial,
} from './lamnaplus-cutlist.service.js';

export function normalizeMaterialName(name: string): string {
  return name.trim().toLowerCase();
}

function catalogThickness(mat: unknown): number | null {
  if (!mat || typeof mat !== 'object' || !('thickness' in mat)) return null;
  const thickness = (mat as { thickness?: unknown }).thickness;
  return typeof thickness === 'number' && Number.isFinite(thickness) ? thickness : null;
}

/** `undefined` means the catalog row did not say. `null` means it said there is no sheet. */
function catalogBoardSize(mat: unknown): string | null | undefined {
  if (!mat || typeof mat !== 'object' || !('boardSize' in mat)) return undefined;
  const value = (mat as { boardSize?: unknown }).boardSize;
  if (typeof value !== 'string') return null;
  const token = value.trim();
  return token.length > 0 ? token : null;
}

/**
 * Plus catalog is `laminate wood` (`mdf-18 MDF`). Design rows often store just `mdf-18`.
 * A requested thickness never binds to a different thickness, and never binds to a
 * catalog row that has no thickness of its own.
 */
function materialCandidates<T>(index: Map<string, T>, designName: string): T[] {
  const name = normalizeMaterialName(designName);
  if (!name) return [];
  const matches = new Set<T>();
  for (const [key, material] of index) {
    const label = key.split('\u0000')[0]!;
    if (matchesStockFinish(name, label, material)) matches.add(material);
  }
  return [...matches];
}

export function resolveLpMaterial<T>(index: Map<string, T>, designName: string, thicknessMm?: number, stockCore?: StockCore): T | undefined {
  const matches = materialCandidates(index, designName).filter(material =>
    matchesStockCore(material, stockCore) && catalogBoardSize(material) !== null &&
    (thicknessMm == null || catalogThickness(material) === thicknessMm)
  );
  return matches.length === 1 ? matches[0] : undefined;
}

export function buildMaterialIndex(materials: LpMaterial[]): Map<string, LpMaterial> {
  return new Map(materials.map(m => [normalizeMaterialName(m.name) + '\u0000' + m.id, m]));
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
    /\b(BWP|BWR|HDHMR|RELWOOD|WPC|COMM|MDF|PB|PLY|BLOCKBOARD|BOARD|PARTICLE)\b/i
  );
  const woodType = woodMatch ? woodMatch[1]!.toUpperCase() : 'BWP';
  const suffix = (tail || trimmed).match(/(?:^|[\s-])(BWP|BWR|HDHMR|RELWOOD|WPC|COMM|MDF|PB|PLY|BLOCKBOARD|BOARD|PARTICLE)(?:[\s-]+(\d+(?:\.\d+)?)(?:\s*mm)?)?$/i);
  const gauge = suffix?.[2] ?? (!tail ? trimmed.match(/\b(\d+(?:\.\d+)?)\s*mm$/i)?.[1] : undefined);
  const innerLaminateName = (suffix ? tail.slice(0, suffix.index) : tail).trim() || undefined;
  return { laminateName, innerLaminateName, woodType: tail ? suffix?.[1]?.toUpperCase() ?? woodType : woodType, thicknessMm: gauge ? Number(gauge) : fallbackThicknessMm };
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

/** Plus stores one sheet as `1220X2440` (width X length, millimetres). */
export function plusBoardSizeToken(boardSizesJson: string | null | undefined): string | null {
  if (!boardSizesJson) return null;
  let parsed: unknown;
  try {
    parsed = JSON.parse(boardSizesJson);
  } catch {
    return null;
  }
  if (!Array.isArray(parsed) || parsed.length !== 1) return null;
  const row = parsed[0];
  if (!row || typeof row !== 'object') return null;
  const length = Number((row as { length?: unknown }).length);
  const width = Number((row as { width?: unknown }).width);
  if (!Number.isFinite(length) || !Number.isFinite(width) || length <= 0 || width <= 0) return null;
  return `${Math.round(width)}X${Math.round(length)}`;
}

/** Catalog grain wins. A name that says grain or veneer is the only other yes. */
export function plusHasGrain(name: string, grainDirection?: string | null): 'yes' | 'no' {
  if (grainDirection === 'none') return 'no';
  if (grainDirection === 'length' || grainDirection === 'width') return 'yes';
  return /grain|veneer/i.test(name) ? 'yes' : 'no';
}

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
  opts: { defaultThicknessMm?: number; dryRun?: boolean; orgId?: string } = {}
): Promise<EnsureMaterialsResult> {
  const existing = await listMaterialsForProject(token, projectId);
  const index = buildMaterialIndex(existing);
  const created: string[] = [];
  const stillMissing: string[] = [];
  const catalog = opts.orgId
    ? await prisma.material.findMany({
        where: { orgId: opts.orgId },
        select: { name: true, boardSizes: true, grainDirection: true },
      })
    : [];

  const requirements = new Map<string, { name: string; thick: number; stockCore?: StockCore }>();
  const planned = new Set<string>();
  for (const row of rows) {
    const { outer, inner, core } = row.panelMaterials ?? {};
    const woodType = core ? namedBoardCore(core) : row.stockCore;
    if (!row.stockSelection && outer && woodType && !resolveRowStock(index, row, projectId, resolveLpMaterial)) {
      const key = JSON.stringify([outer.id, inner?.id, woodType, row.thick]);
      if (planned.has(key)) continue;
      planned.add(key);
      if (!opts.dryRun) {
        try {
          const mat = await createMaterial(token, {
            project_id: projectId, catalogue_laminate_id: outer.id, laminate_name: outer.name, require_unique_spec: true,
            inner_laminate_id: inner?.id, wood_type: woodType, coreThicknessMm: row.thick,
            boardSize: [FALLBACK_BOARD_SIZE.width, FALLBACK_BOARD_SIZE.length].join('X'),
            hasGrain: 'yes',
          });
          index.set(normalizeMaterialName(mat.name) + '\u0000' + mat.id, mat);
          if (resolveRowStock(index, row, projectId, resolveLpMaterial)) {
            created.push(mat.name);
            continue;
          }
        } catch {
          // Keep the unresolved specification visible to the caller.
        }
      }
      stillMissing.push(unresolvedStockDescription(row));
      continue;
    }
    if (row.stockSelection || row.finishCatalogue || row.panelMaterials?.outer || row.panelMaterials?.inner) {
      if (!resolveRowStock(index, row, projectId, resolveLpMaterial)) stillMissing.push(unresolvedStockDescription(row));
      continue;
    }
    const name = (row.finishMaterial ?? row.material).trim();
    if (name && row.thick > 0) requirements.set(JSON.stringify([name, row.thick, row.stockCore]), { name, thick: row.thick, stockCore: row.stockCore });
  }

  for (const { name, thick, stockCore } of requirements.values()) {
    const label = issuedStockName({ material: name, stockCore });
    if (resolveLpMaterial(index, name, thick, stockCore)) continue;
    const candidates = materialCandidates(index, name);
    if (opts.dryRun || candidates.some(m => m.thickness == null || m.thickness === thick)) {
      stillMissing.push(`${label} (${thick} mm: select a unique stocked board)`);
      continue;
    }
    const recognized = /\b(BWP|BWR|HDHMR|RELWOOD|WPC|COMM|MDF|PB|PLY|BLOCKBOARD|PARTICLE)\b/i.test(name);
    if (!recognized && !stockCore) {
      stillMissing.push(label);
      continue;
    }
    const catalogHits = catalog.filter((row) => normalizeMaterialName(row.name) === normalizeMaterialName(name));
    if (catalogHits.length !== 1) {
      stillMissing.push(`${name} (${catalogHits.length > 1 ? 'ambiguous catalog' : 'no board size'})`);
      continue;
    }
    const boardSize = plusBoardSizeToken(catalogHits[0]?.boardSizes);
    if (!boardSize) {
      stillMissing.push(`${name} (no board size)`);
      continue;
    }
    const parsed = parseDesignMaterialName(name, thick ?? opts.defaultThicknessMm ?? 18);
    try {
      const mat = await createMaterial(token, {
        project_id: projectId,
        laminate_name: parsed.laminateName,
        wood_type: stockCore ?? toPlusWoodType(parsed.woodType),
        coreThicknessMm: thick,
        hasGrain: plusHasGrain(name, catalogHits[0]?.grainDirection),
        boardSize,
        inner_laminate_name: parsed.innerLaminateName,
      });
      index.set(normalizeMaterialName(name) + '\u0000' + mat.id, mat);
      created.push(name);
    } catch {
      stillMissing.push(name);
    }
  }

  return { index, created, stillMissing };
}
