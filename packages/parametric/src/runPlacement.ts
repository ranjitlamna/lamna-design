/**
 * Equal-gap cabinet run placement along a wall span (Track 8.1 / R7-P1.1).
 *
 * Given a usable wall length and an ordered list of module widths, returns
 * leading-edge offsets so gaps between modules (and optionally ends) are equal.
 */
export interface RunPlacementInput {
  /** Usable wall span in mm (typically interior face to interior face). */
  spanLengthMm: number;
  /** Module widths left-to-right along the wall. */
  moduleWidthsMm: number[];
  /** Inset from each wall end before the first/last module (mm). Default 0. */
  endInsetMm?: number;
  /**
   * When true (default), first module starts at `endInsetMm` and the last
   * module ends at `spanLengthMm - endInsetMm`; leftover space is split only
   * between modules. When false, gaps are also inserted at both ends (n+1 gaps).
   */
  cornerFlush?: boolean;
}

export interface RunPlacementResult {
  /** Leading-edge offset from span start for each module (mm). */
  offsetsMm: number[];
  /** Equal gap between adjacent modules (mm). Zero when only one module. */
  gapMm: number;
  /** Unused span at the end (mm). Zero when layout fits exactly. */
  remainderMm: number;
}

export function computeRunPlacement(input: RunPlacementInput): RunPlacementResult {
  const {
    spanLengthMm,
    moduleWidthsMm,
    endInsetMm = 0,
    cornerFlush = true,
  } = input;
  const n = moduleWidthsMm.length;
  if (n === 0) {
    return { offsetsMm: [], gapMm: 0, remainderMm: Math.max(0, spanLengthMm) };
  }

  const totalWidth = moduleWidthsMm.reduce((sum, w) => sum + w, 0);
  const usable = Math.max(0, spanLengthMm - 2 * endInsetMm);

  if (totalWidth > usable + 0.01) {
    let cursor = endInsetMm;
    const offsetsMm = moduleWidthsMm.map((w) => {
      const off = cursor;
      cursor += w;
      return off;
    });
    return {
      offsetsMm,
      gapMm: 0,
      remainderMm: Math.max(0, spanLengthMm - cursor - endInsetMm),
    };
  }

  let gapMm = 0;
  if (n > 1) {
    const slack = usable - totalWidth;
    const gapCount = cornerFlush ? n - 1 : n + 1;
    gapMm = slack / gapCount;
  }

  const offsetsMm: number[] = [];
  let cursor = cornerFlush ? endInsetMm : endInsetMm + gapMm;
  for (let i = 0; i < n; i++) {
    offsetsMm.push(cursor);
    cursor += moduleWidthsMm[i]!;
    if (i < n - 1) cursor += gapMm;
  }

  const lastEnd = offsetsMm[n - 1]! + moduleWidthsMm[n - 1]!;
  const remainderMm = Math.max(0, spanLengthMm - endInsetMm - lastEnd);

  return { offsetsMm, gapMm, remainderMm };
}

/** True when every interior gap matches within tolerance (mm). */
export function gapsAreEqual(offsetsMm: number[], widthsMm: number[], tol = 0.5): boolean {
  if (offsetsMm.length < 2) return true;
  const gaps: number[] = [];
  for (let i = 0; i < offsetsMm.length - 1; i++) {
    const endPrev = offsetsMm[i]! + widthsMm[i]!;
    gaps.push(offsetsMm[i + 1]! - endPrev);
  }
  const first = gaps[0] ?? 0;
  return gaps.every((g) => Math.abs(g - first) <= tol);
}
