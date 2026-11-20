import type { DesignState } from '@lamna/types';

export const SALES_FUNNEL_STEPS = ['import-pdf', 'first-estimate', 'priced-options', 'signed-proposal'] as const;
export type SalesFunnelStep = (typeof SALES_FUNNEL_STEPS)[number];

/** Default quote knobs for the dealer first-estimate (E10). */
export const SALES_FIRST_ESTIMATE_QUOTE_PARAMS = {
  overheadPct: 0.1,
  marginPct: 0.2,
  taxPct: 0.18,
  region: 'IN',
  currency: 'INR',
} as const;

/** Three priced look options for the dealer funnel (C5). */
export const SALES_OPTION_STYLE_PROMPTS = [
  'warm teak kitchen, daylight, Indian apartment',
  'white laminate contemporary, bright, compact kitchen',
  'two-tone matte navy and oak, evening interior',
] as const;

export function salesFunnelHasPdf(state: DesignState): boolean {
  return (state.rooms ?? []).some((r) => Boolean(r.background?.src));
}

export function salesFunnelImportedRoom(state: DesignState) {
  return (state.rooms ?? []).find((r) => Boolean(r.background?.src)) ?? state.rooms?.[0];
}

export function salesFunnelProgress(input: {
  hasPdfBackground: boolean;
  hasEstimate: boolean;
  optionRenderCount: number;
  packIssued: boolean;
  shareUrl?: string;
}): { step: SalesFunnelStep; complete: boolean } {
  if (!input.hasPdfBackground) {
    return { step: 'import-pdf', complete: false };
  }
  if (!input.hasEstimate) {
    return { step: 'first-estimate', complete: false };
  }
  if (input.optionRenderCount < 3) {
    return { step: 'priced-options', complete: false };
  }
  const complete = Boolean(input.packIssued && input.shareUrl);
  return { step: 'signed-proposal', complete };
}
