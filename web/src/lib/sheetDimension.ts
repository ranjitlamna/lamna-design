/** Sheet-space dimension helpers (rev 15 gap — LayOut-style dim leaders). */

export function sheetDimLengthMm(x: number, y: number, endX?: number, endY?: number): number {
  if (endX == null || endY == null) return 0;
  return Math.hypot(endX - x, endY - y);
}

export function formatSheetDimLabel(mm: number): string {
  if (mm >= 1000) return `${(mm / 1000).toFixed(2)} m`;
  return `${Math.round(mm)} mm`;
}

export interface SheetDimSymbol {
  x: number;
  y: number;
  endX?: number;
  endY?: number;
  labelMm?: number;
}

/** Extend dimension end point by delta mm along the existing vector (rev 16 P1). */
export function extendSheetDimension(
  sym: SheetDimSymbol,
  deltaMm: number
): Pick<SheetDimSymbol, 'endX' | 'endY' | 'labelMm'> {
  const ex = sym.endX ?? sym.x;
  const ey = sym.endY ?? sym.y;
  const len = sheetDimLengthMm(sym.x, sym.y, ex, ey) || 1;
  const ux = (ex - sym.x) / len;
  const uy = (ey - sym.y) / len;
  const newLen = Math.max(20, len + deltaMm);
  const endX = sym.x + ux * newLen;
  const endY = sym.y + uy * newLen;
  return { endX, endY, labelMm: Math.round(newLen) };
}

/** Trim dimension to an absolute length mm (rev 16 P1). */
export function trimSheetDimension(
  sym: SheetDimSymbol,
  targetMm: number
): Pick<SheetDimSymbol, 'endX' | 'endY' | 'labelMm'> {
  const clamped = Math.max(20, targetMm);
  const ex = sym.endX ?? sym.x;
  const ey = sym.endY ?? sym.y;
  const len = sheetDimLengthMm(sym.x, sym.y, ex, ey) || 1;
  const ux = (ex - sym.x) / len;
  const uy = (ey - sym.y) / len;
  return {
    endX: sym.x + ux * clamped,
    endY: sym.y + uy * clamped,
    labelMm: Math.round(clamped),
  };
}
