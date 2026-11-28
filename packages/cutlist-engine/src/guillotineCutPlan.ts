import type { BoardSpec, PlacedRect, RemnantHint } from './nesting.js';
import type { GuillotineCut, GuillotineMachine } from './guillotineNesting.js';

type Box = { x: number; y: number; w: number; h: number };
type Blank = Box & { id: string };
const EPS = 0.00001;
const same = (a: number, b: number) => Math.abs(a - b) <= EPS;
const sameBox = (a: Box, b: Box) => same(a.x, b.x) && same(a.y, b.y) && same(a.w, b.w) && same(a.h, b.h);
const overlaps = (a: Box, b: Box) => a.x < b.x + b.w - EPS && a.x + a.w > b.x + EPS
  && a.y < b.y + b.h - EPS && a.y + a.h > b.y + EPS;

function blanksFor(board: BoardSpec, placed: PlacedRect[]): Blank[] {
  if (![board.length, board.width].every(v => Number.isFinite(v) && v > 0)
    || !Number.isFinite(board.kerf ?? 4) || (board.kerf ?? 4) < 0) throw Error('Invalid stock or blade dimensions.');
  const ids = new Set<string>();
  const blanks: Blank[] = [];
  for (const p of placed) {
    const w = p.cutLengthMm, h = p.cutWidthMm;
    if (w == null || h == null || ![p.x, p.y, w, h].every(Number.isFinite) || !(w > 0 && h > 0)
      || p.x < -EPS || p.y < -EPS || p.x + w > board.length + EPS || p.y + h > board.width + EPS)
      throw Error('Missing or invalid physical blank dimensions. Re-run nesting.');
    if (!p.panelId || ids.has(p.panelId)) throw Error('Duplicate or missing blank identity.');
    ids.add(p.panelId);
    const blank = { id: p.panelId, x: p.x, y: p.y, w, h };
    if (blanks.some(other => overlaps(other, blank))) throw Error('Finished blanks overlap on the sheet.');
    blanks.push(blank);
  }
  return blanks;
}

/** Replay each blade centreline against the actual surviving stock, including the whole kerf. */
function replay(board: BoardSpec, placed: PlacedRect[], cuts: GuillotineCut[], machine: GuillotineMachine, assign: boolean) {
  const blanks = blanksFor(board, placed);
  const kerf = board.kerf ?? 4;
  const stock = { x: 0, y: 0, w: board.length, h: board.width };
  const sections: Box[] = [stock];
  const released = new Set<string>();
  if (blanks.length === 1 && sameBox(blanks[0]!, stock)) released.add(blanks[0]!.id);
  for (const [i, c] of cuts.entries()) {
    const horizontal = c.axis === 'y';
    const fail = (why: string): never => { throw Error('Cut ' + (i + 1) + ': ' + why); };
    if (c.cutNumber !== i + 1 || ![c.positionMm, c.startMm, c.lengthMm].every(Number.isFinite)
      || c.lengthMm <= 0 || !Array.isArray(c.releasesPanelIds)) fail('incomplete stroke.');
    if (!((horizontal && c.stage === 1 && same(c.lengthMm, stock.w))
      || (c.axis === 'x' && c.stage === 2)
      || (c.axis === 'x' && c.stage === 3 && machine === 'panel-saw' && same(c.lengthMm, stock.h))))
      fail('unsupported saw stage or span.');
    const low = c.positionMm - kerf / 2, high = c.positionMm + kerf / 2;
    const matches = sections.filter(s => {
      const a = horizontal ? s.y : s.x, b = a + (horizontal ? s.h : s.w);
      return same(c.startMm!, horizontal ? s.x : s.y) && same(c.lengthMm, horizontal ? s.w : s.h)
        && high > a + EPS && low < b - EPS && (low > a + EPS || high < b - EPS);
    });
    if (matches.length !== 1) fail('stroke does not span exactly one remaining stock section.');
    const s = matches[0]!;
    const blade = horizontal ? { x: s.x, y: low, w: s.w, h: kerf } : { x: low, y: s.y, w: kerf, h: s.h };
    if (blanks.some(b => overlaps(b, blade))) fail('blade enters a finished blank.');
    const children = horizontal
      ? [{ ...s, h: low - s.y }, { ...s, y: high, h: s.y + s.h - high }]
      : [{ ...s, w: low - s.x }, { ...s, x: high, w: s.x + s.w - high }];
    const kept = children.filter(child => child.w > EPS && child.h > EPS);
    sections.splice(sections.indexOf(s), 1, ...kept);
    const ids = blanks.filter(b => kept.some(child => sameBox(child, b))).map(b => b.id).sort();
    if (assign) c.releasesPanelIds = ids;
    else if (ids.length !== c.releasesPanelIds.length || [...c.releasesPanelIds].sort().some((id, j) => id !== ids[j]))
      fail('release list differs from the separated blanks.');
    ids.forEach(id => released.add(id));
  }
  if (blanks.some(b => !released.has(b.id) || !sections.some(s => sameBox(s, b))))
    throw Error('Some blanks cannot be removed at their specified dimensions.');
  const minArea = Math.max(50_000, stock.w * stock.h * 0.015);
  return sections.filter(s => s.w * s.h >= minArea && !blanks.some(b => sameBox(b, s)))
    .map(s => ({ ...s, areaMm2: s.w * s.h })).sort((a, b) => b.areaMm2 - a.areaMm2).slice(0, 8);
}

/** Accepts worker JSON and archived layouts at manufacturing boundaries. */
export function sawLayoutError(value: unknown, machine: GuillotineMachine): string | undefined {
  try {
    const v = value as { board: BoardSpec; placed: PlacedRect[]; cuts: GuillotineCut[] };
    if (!v?.board || !Array.isArray(v.placed) || !v.placed.length || !Array.isArray(v.cuts))
      return 'Missing stock, placements or saw sequence. Re-run nesting.';
    replay(v.board, v.placed, v.cuts, machine, false);
  } catch (e) { return e instanceof Error ? e.message : 'Invalid saw sequence.'; }
  return undefined;
}

/** Separate parallel strips first, then square both ends of each blank within its own strip. */
export function planSawStrips(board: BoardSpec, placed: PlacedRect[], machine: GuillotineMachine):
  { cuts: GuillotineCut[]; remnants: RemnantHint[] } {
  const blanks = blanksFor(board, placed);
  const kerf = board.kerf ?? 4;
  const cuts: GuillotineCut[] = [];
  const strips = new Map<number, Blank[]>();
  for (const b of blanks) {
    const row = strips.get(b.y) ?? [];
    if (row.length && !same(row[0]!.h, b.h)) throw Error('Strip contains different blank heights.');
    row.push(b);
    strips.set(b.y, row);
  }
  function separate(intervals: { begin: number; end: number }[], axis: 'x' | 'y', limit: number, start: number, span: number) {
    let cursor = 0;
    const stroke = (centre: number) => cuts.push({ cutNumber: cuts.length + 1, stage: axis === 'y' ? 1 : 2,
      axis, positionMm: centre, startMm: start, lengthMm: span, releasesPanelIds: [] });
    for (const iv of intervals.sort((a, b) => a.begin - b.begin)) {
      if (iv.begin < cursor - EPS) throw Error('Blanks overlap a required saw kerf.');
      if (iv.begin > cursor + EPS) stroke(iv.begin - kerf / 2);
      if (iv.end < limit - EPS) stroke(iv.end + kerf / 2);
      cursor = iv.end + kerf;
    }
  }
  const rows = [...strips.values()].sort((a, b) => a[0]!.y - b[0]!.y);
  separate(rows.map(r => ({ begin: r[0]!.y, end: r[0]!.y + r[0]!.h })), 'y', board.width, 0, board.length);
  for (const row of rows)
    separate(row.map(b => ({ begin: b.x, end: b.x + b.w })), 'x', board.length, row[0]!.y, row[0]!.h);
  return { cuts, remnants: replay(board, placed, cuts, machine, true) };
}

/** Preserve optimizer-selected orientations and allowances while fitting homogeneous saw strips. */
export function rearrangeSawStrips(board: BoardSpec, source: PlacedRect[], trim: number, padding: number): PlacedRect[][] {
  type Row = { y: number; h: number; end: number; slotHeight: number };
  const sheets: { rows: Row[]; parts: PlacedRect[] }[] = [];
  const queue = [...source].sort((a, b) => b.cutWidthMm! - a.cutWidthMm! || b.w - a.w);
  const kerf = board.kerf ?? 4;
  const leading = trim + kerf + padding;
  const trailing = trim + padding;
  for (const p of queue) {
    let destination: { sheet: typeof sheets[number]; row: Row } | undefined;
    for (const sheet of sheets) {
      const row = sheet.rows.find(r => same(r.h, p.cutWidthMm!) && r.end + p.w <= board.length - trailing + EPS
        && r.slotHeight >= p.h - EPS);
      if (row) { destination = { sheet, row }; break; }
    }
    if (!destination) {
      const bottom = (s: typeof sheets[number]) => s.rows.reduce((v, r) => Math.max(v, r.y + r.slotHeight), leading);
      let sheet = sheets.find(s => bottom(s) + p.h <= board.width - trailing + EPS);
      if (!sheet) { sheet = { rows: [], parts: [] }; sheets.push(sheet); }
      const row = { y: bottom(sheet), h: p.cutWidthMm!, end: leading, slotHeight: Math.max(p.h, p.cutWidthMm! + kerf) + 2 * padding };
      if (row.y + p.h > board.width - trailing + EPS || leading + p.w > board.length - trailing + EPS)
        throw Error('Blank and allowances exceed the usable sheet.');
      sheet.rows.push(row);
      destination = { sheet, row };
    }
    destination.sheet.parts.push({ ...p, x: destination.row.end, y: destination.row.y });
    destination.row.end += Math.max(p.w, p.cutLengthMm! + kerf) + 2 * padding;
  }
  return sheets.map(s => s.parts);
}
