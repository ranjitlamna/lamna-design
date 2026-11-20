import type { CutlistRow } from '@lamna/types';

export interface QuoteAreaLine {
  material: string;
  areaSqm: number;
}

export interface QuoteBoqExtra {
  label: string;
  amount: number;
}

export interface QuoteBoqRow {
  material: string;
  quoteAreaSqm: number;
  boqAreaSqm: number;
  deltaSqm: number;
}

export interface QuoteBoqReport {
  rows: QuoteBoqRow[];
  missingOnQuote: string[];
  missingOnBoq: string[];
  extras: QuoteBoqExtra[];
  withinTolerance: boolean;
}

function cutlistAreaByMaterial(rows: CutlistRow[]): Map<string, { label: string; area: number }> {
  const m = new Map<string, { label: string; area: number }>();
  for (const r of rows) {
    const label = r.material.trim() || 'unknown';
    const key = label.toLowerCase();
    const area = (r.width * r.length * (r.copies ?? 1)) / 1_000_000;
    const cur = m.get(key);
    if (cur) cur.area += area;
    else m.set(key, { label, area });
  }
  return m;
}

function tolerant(quote: number, boq: number): boolean {
  const delta = Math.abs(quote - boq);
  const band = Math.max(0.02, Math.max(quote, boq) * 0.02);
  return delta <= band;
}

/** Compare quote material areas to cutlist BOQ (C3). Known extras are listed, not compared. */
export function reconcileQuoteVsBoq(
  quoteLines: QuoteAreaLine[],
  cutlist: CutlistRow[],
  extras: QuoteBoqExtra[] = []
): QuoteBoqReport {
  const boq = cutlistAreaByMaterial(cutlist);
  const quote = new Map<string, { label: string; area: number }>();
  for (const l of quoteLines) {
    const label = l.material.trim() || 'unknown';
    const key = label.toLowerCase();
    const cur = quote.get(key);
    if (cur) cur.area += l.areaSqm;
    else quote.set(key, { label, area: l.areaSqm });
  }

  const rows: QuoteBoqRow[] = [];
  const missingOnQuote: string[] = [];
  const missingOnBoq: string[] = [];
  const keys = new Set([...quote.keys(), ...boq.keys()]);
  for (const key of keys) {
    const q = quote.get(key);
    const b = boq.get(key);
    if (q && !b) {
      missingOnBoq.push(q.label);
      rows.push({ material: q.label, quoteAreaSqm: q.area, boqAreaSqm: 0, deltaSqm: q.area });
      continue;
    }
    if (b && !q) {
      missingOnQuote.push(b.label);
      rows.push({ material: b.label, quoteAreaSqm: 0, boqAreaSqm: b.area, deltaSqm: -b.area });
      continue;
    }
    if (q && b) {
      rows.push({
        material: q.label,
        quoteAreaSqm: q.area,
        boqAreaSqm: b.area,
        deltaSqm: q.area - b.area,
      });
    }
  }

  const withinTolerance =
    missingOnQuote.length === 0 &&
    missingOnBoq.length === 0 &&
    rows.every((r) => tolerant(r.quoteAreaSqm, r.boqAreaSqm));

  return { rows, missingOnQuote, missingOnBoq, extras, withinTolerance };
}
