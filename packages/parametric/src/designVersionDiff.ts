import type { CutlistRow, DesignState, Module } from '@lamna/types';
import { generateCutlist } from './engine.js';
import { priceCutlist, type QuoteOptions } from './pricing.js';

const DIFF_QUOTE_OPTS: QuoteOptions = {
  rates: { materials: { default: 4500 }, edges: {}, defaultRate: 4500, defaultEdgeRate: 25 },
  currency: 'INR',
  taxPct: 0,
  overheadPct: 0,
  marginPct: 0,
  region: 'NONE',
};

function flatModules(state: DesignState): Module[] {
  const out: Module[] = [];
  for (const r of state.rooms) out.push(...r.modules);
  return out;
}

function moduleSig(m: Module): string {
  return JSON.stringify({
    t: m.type,
    x: Math.round(m.x),
    y: Math.round(m.y),
    w: m.width,
    h: m.height,
    d: m.depth,
    mat: m.material,
    shelves: m.shelves,
    drawers: m.drawers,
    ori: m.orientation ?? 0,
  });
}

function rowKey(r: CutlistRow): string {
  return `${r.panel}|${r.thick}|${r.width}|${r.length}|${r.material}|${r.copies ?? 1}`;
}

function rowCounts(rows: CutlistRow[]): Map<string, number> {
  const m = new Map<string, number>();
  for (const r of rows) {
    const k = rowKey(r);
    m.set(k, (m.get(k) ?? 0) + (r.copies || 1));
  }
  return m;
}

export interface DesignVersionDiffResult {
  modulesAdded: string[];
  modulesRemoved: string[];
  modulesChanged: string[];
  cutlistRowsAdded: number;
  cutlistRowsRemoved: number;
  quoteTotalA: number;
  quoteTotalB: number;
  quoteTotalDelta: number;
  summary: string;
}

/** T-W8b — structural + cutlist + quote delta between two design states. */
export function compareDesignStates(a: DesignState, b: DesignState): DesignVersionDiffResult {
  const ma = new Map(flatModules(a).map((m) => [m.id, m]));
  const mb = new Map(flatModules(b).map((m) => [m.id, m]));
  const modulesAdded = [...mb.keys()].filter((id) => !ma.has(id));
  const modulesRemoved = [...ma.keys()].filter((id) => !mb.has(id));
  const modulesChanged: string[] = [];
  for (const [id, m] of ma) {
    const n = mb.get(id);
    if (n && moduleSig(m) !== moduleSig(n)) modulesChanged.push(id);
  }

  const rowsA = generateCutlist([...ma.values()]);
  const rowsB = generateCutlist([...mb.values()]);
  const ca = rowCounts(rowsA);
  const cb = rowCounts(rowsB);
  let cutlistRowsAdded = 0;
  let cutlistRowsRemoved = 0;
  for (const [k, v] of cb) {
    const prev = ca.get(k) ?? 0;
    if (v > prev) cutlistRowsAdded += v - prev;
  }
  for (const [k, v] of ca) {
    const next = cb.get(k) ?? 0;
    if (v > next) cutlistRowsRemoved += v - next;
  }

  const qa = priceCutlist(rowsA, DIFF_QUOTE_OPTS);
  const qb = priceCutlist(rowsB, DIFF_QUOTE_OPTS);
  const quoteTotalDelta = Math.round((qb.total - qa.total) * 100) / 100;
  const parts: string[] = [];
  if (modulesAdded.length) parts.push(`${modulesAdded.length} module(s) added`);
  if (modulesRemoved.length) parts.push(`${modulesRemoved.length} module(s) removed`);
  if (modulesChanged.length) parts.push(`${modulesChanged.length} module(s) changed`);
  parts.push(`Cutlist rows +${cutlistRowsAdded} / −${cutlistRowsRemoved}`);
  parts.push(`Quote total Δ ${quoteTotalDelta >= 0 ? '+' : ''}${quoteTotalDelta}`);
  const summary = parts.join(' · ');
  return {
    modulesAdded,
    modulesRemoved,
    modulesChanged,
    cutlistRowsAdded,
    cutlistRowsRemoved,
    quoteTotalA: qa.total,
    quoteTotalB: qb.total,
    quoteTotalDelta,
    summary,
  };
}
