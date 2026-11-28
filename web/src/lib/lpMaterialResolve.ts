import { matchesStockCore, matchesStockFinish } from '@lamna/parametric';
import type { StockCore } from '@lamna/types';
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
export function resolveLpMaterial<T>(
  index: Map<string, T>,
  designName: string,
  thicknessMm?: number,
  stockCore?: StockCore,
): T | undefined {
  const n = normalizeMaterialName(designName);
  if (!n) return undefined;
  const accept = (mat: T) => {
    if (!matchesStockCore(mat, stockCore) || catalogBoardSize(mat) === null) return false;
    if (thicknessMm == null) return true;
    const thickness = catalogThickness(mat);
    return thickness != null && thickness === thicknessMm;
  };
  const hits = new Set<T>();
  for (const [indexKey, mat] of index) {
    const label = indexKey.split('\u0000')[0]!;
    if (matchesStockFinish(n, label, mat) && accept(mat)) hits.add(mat);
  }
  return hits.size === 1 ? [...hits][0] : undefined;
}
