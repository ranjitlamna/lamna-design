/**
 * Finished size is the size after tape. The saw blank adds the tape gauge on
 * each banded edge. `22` in `ABS*2*22` is the roll width, not the gauge.
 * A plain millimetre gauge and `CODE*gauge*width` are the same thickness.
 */
export type EdgeTape =
  | { ok: true; gaugeMm: number; notation?: string; widthMm?: number }
  | { ok: false; reason: string };

const NONE = /^(?:0(?:\.0+)?|nil|none|bare)$/i;
const GAUGE = /^(?:\d+(?:\.\d+)?)$/;

export function parseEdgeTape(token: string | undefined): EdgeTape {
  const raw = (token ?? '').trim();
  if (!raw || NONE.test(raw)) return { ok: true, gaugeMm: 0 };
  if (GAUGE.test(raw)) {
    const gaugeMm = Number(raw);
    if (gaugeMm > 20) return { ok: false, reason: `edge tape ${raw} is thicker than 20 mm` };
    return { ok: true, gaugeMm };
  }
  // Design's material catalog stores roll gauges such as pvc-2mm.
  const catalog = /^(pvc|abs)-(\d+(?:\.\d+)?)mm$/i.exec(raw);
  if (catalog) {
    const gaugeMm = Number(catalog[2]);
    if (gaugeMm > 0 && gaugeMm <= 20) return { ok: true, gaugeMm, notation: catalog[1] };
  }
  const parts = raw.split('*');
  if (parts.length === 3) {
    const notation = parts[0]!.trim();
    const gaugeMm = Number(parts[1]);
    const widthMm = Number(parts[2]);
    if (
      notation &&
      GAUGE.test(parts[1]!.trim()) &&
      GAUGE.test(parts[2]!.trim()) &&
      gaugeMm <= 20 &&
      widthMm > 0 &&
      widthMm <= 80
    ) {
      return { ok: true, gaugeMm, notation, widthMm };
    }
  }
  return {
    ok: false,
    reason: `edge tape ${raw} is not a known notation. Use a millimetre gauge or CODE*gauge*width.`,
  };
}

/** Gauge in millimetres. Unknown notation contributes nothing and must be rejected by the caller. */
export function knownEdgeTapeGaugeMm(token: string | undefined): number {
  const parsed = parseEdgeTape(token);
  return parsed.ok ? parsed.gaugeMm : 0;
}

function scanHyphenSides(raw: string): string[] {
  const sides: string[] = [];
  let rest = raw;
  while (sides.length < 4 && rest.length > 0) {
    const plain = rest.match(/^(\d+(?:\.\d+)?)(?:-|$)/);
    if (plain?.[1]) {
      sides.push(plain[1]);
      rest = rest.slice(plain[1].length);
      if (rest.startsWith('-')) rest = rest.slice(1);
      continue;
    }
    const named = rest.match(/^([^*]+)\*(\d+(?:\.\d+)?)\*(\d+(?:\.\d+)?)(?:-|$)/);
    if (named) {
      const token = `${named[1]}*${named[2]}*${named[3]}`;
      sides.push(token);
      rest = rest.slice(token.length);
      if (rest.startsWith('-')) rest = rest.slice(1);
      continue;
    }
    break;
  }
  if (rest.length > 0) sides.push(rest);
  return sides;
}

/**
 * Four edge fields. `|` is the stored separator because a supplier code may contain `-`.
 * A hyphen string is still read when every side is a gauge or `CODE*gauge*width`.
 * A bad count or an unknown side throws. It does not become a zero reduction.
 */
export function edgeBandingSides(edgeBanding: string): [string, string, string, string] {
  const raw = edgeBanding.trim();
  const sides = raw.includes('|') ? raw.split('|') : scanHyphenSides(raw);
  if (sides.length !== 4 || sides.some((side) => !side.trim())) {
    throw new Error(`edge banding ${raw} does not have four sides`);
  }
  for (const side of sides) {
    const parsed = parseEdgeTape(side);
    if (!parsed.ok) throw new Error(parsed.reason);
  }
  return [sides[0]!, sides[1]!, sides[2]!, sides[3]!];
}
