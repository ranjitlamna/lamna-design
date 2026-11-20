import type { DesignState } from '@lamna/types';
import { generateCutlistFromState, priceCutlist } from '@lamna/parametric';

/** Org-agnostic preview rates (₹/m²) when LamnaPlus project is not linked — P1.7 */
export const PREVIEW_BOQ_RATES = {
  materials: {
    'mdf-18': 850,
    'bwr-18': 1200,
    'hdhmr-18': 950,
    default: 850,
  },
  edges: { '2-0.8': 18, default: 18 },
  defaultRate: 850,
  defaultEdgeRate: 18,
};

export function previewBoqTotalInr(state: DesignState): number {
  const rows = generateCutlistFromState(state);
  const summary = priceCutlist(rows, { rates: PREVIEW_BOQ_RATES, currency: 'INR' });
  return summary.total;
}

export function previewBoqAreaSqm(state: DesignState): number {
  const rows = generateCutlistFromState(state);
  let area = 0;
  for (const r of rows) {
    area += ((r.length * r.width) / 1_000_000) * (r.copies ?? 1) * (r.qty ?? 1);
  }
  return area;
}
