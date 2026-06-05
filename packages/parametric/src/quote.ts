/**
 * BI-C3 — small helpers for customer-facing quote output (PDF / print).
 * Rule trees (`QuoteRuleNode`, optional `mfgWhen` on groups) are defined in `./pricing.js`.
 */

export function formatSalesChannelQuoteFooterLine(ch: {
  name: string;
  slug: string;
  regionCode: string;
  currencyCode: string;
}): string {
  return `Sales channel: ${ch.name} (${ch.slug}) · ${ch.regionCode} · ${ch.currencyCode}`;
}
