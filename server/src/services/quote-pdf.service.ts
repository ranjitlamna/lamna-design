import { PDFDocument, StandardFonts, rgb } from 'pdf-lib';
import { formatSalesChannelQuoteFooterLine } from '@lamna/parametric';
import type { QuoteResponse } from './quote.service.js';

const A4 = { w: 595.28, h: 841.89 };
const MARGIN = 48;
const COL = {
  label: MARGIN,
  area: MARGIN + 250,
  rate: MARGIN + 320,
  matSub: MARGIN + 380,
  edgeSub: MARGIN + 445,
  subtotal: A4.w - MARGIN,
};

const fmtMoney = (cur: string, n: number) =>
  `${cur === 'INR' ? '₹' : cur + ' '}${n.toLocaleString('en-IN', { maximumFractionDigits: 2 })}`;

const wrap = (s: string, max: number) => (s.length > max ? s.slice(0, max - 1) + '…' : s);

/**
 * Render a one-page customer-facing quote PDF for the given quote response.
 * Layout is optimised for A4; callers should set the response Content-Type.
 */
export async function renderQuotePdf(quote: QuoteResponse, opts?: { brand?: string; orgName?: string }): Promise<Uint8Array> {
  const pdf = await PDFDocument.create();
  const page = pdf.addPage([A4.w, A4.h]);
  const helv = await pdf.embedFont(StandardFonts.Helvetica);
  const helvBold = await pdf.embedFont(StandardFonts.HelveticaBold);

  const text = (s: string, x: number, y: number, size = 10, bold = false, color = rgb(0.13, 0.16, 0.21)) =>
    page.drawText(s, { x, y, size, font: bold ? helvBold : helv, color });

  // Header band
  page.drawRectangle({ x: 0, y: A4.h - 96, width: A4.w, height: 96, color: rgb(0.07, 0.09, 0.16) });
  text(opts?.brand ?? 'Lamna Design', MARGIN, A4.h - 48, 22, true, rgb(1, 1, 1));
  text('Quotation', A4.w - MARGIN - 90, A4.h - 48, 16, true, rgb(0.85, 0.88, 1));
  text(opts?.orgName ?? '', MARGIN, A4.h - 72, 11, false, rgb(0.78, 0.82, 0.95));

  let y = A4.h - 130;

  // Design + meta block
  text('Design', MARGIN, y, 9, false, rgb(0.45, 0.5, 0.6));
  text(quote.designName, MARGIN, y - 14, 14, true);
  text('Generated', A4.w - MARGIN - 160, y, 9, false, rgb(0.45, 0.5, 0.6));
  text(new Date(quote.generatedAt).toLocaleString(), A4.w - MARGIN - 160, y - 14, 11);

  y -= 40;
  if (quote.salesChannel) {
    text(
      formatSalesChannelQuoteFooterLine(quote.salesChannel),
      MARGIN,
      y,
      9,
      false,
      rgb(0.35, 0.4, 0.5)
    );
    y -= 16;
  }
  text(`Rooms: ${quote.rooms.length} · Modules: ${quote.rooms.reduce((s, r) => s + r.moduleCount, 0)}`, MARGIN, y, 10, false, rgb(0.4, 0.45, 0.55));

  // Table header
  y -= 30;
  page.drawLine({ start: { x: MARGIN, y: y + 10 }, end: { x: A4.w - MARGIN, y: y + 10 }, thickness: 0.5, color: rgb(0.8, 0.83, 0.9) });
  text('Material · Thickness', COL.label, y, 9, true);
  text('Area (m²)', COL.area, y, 9, true);
  text('Rate', COL.rate, y, 9, true);
  text('Material', COL.matSub, y, 9, true);
  text('Edge', COL.edgeSub, y, 9, true);
  const subHeader = 'Subtotal';
  text(subHeader, COL.subtotal - helvBold.widthOfTextAtSize(subHeader, 9), y, 9, true);
  y -= 6;
  page.drawLine({ start: { x: MARGIN, y }, end: { x: A4.w - MARGIN, y }, thickness: 0.5, color: rgb(0.8, 0.83, 0.9) });

  // Rows
  y -= 16;
  const cur = quote.summary.currency;
  const lines = quote.summary.lines.length
    ? quote.summary.lines
    : [{ label: 'No priced panels', material: '—', thickness: 0, areaSqm: 0, ratePerSqm: 0, materialSubtotal: 0, edgeMetres: 0, edgeSubtotal: 0, subtotal: 0 }];
  for (const l of lines) {
    if (y < 200) {
      // overflow protection — break onto a new page
      const next = pdf.addPage([A4.w, A4.h]);
      page.drawText('(continued on next page)', { x: MARGIN, y: 80, size: 9, font: helv, color: rgb(0.5, 0.5, 0.6) });
      next.drawText('Quotation (continued)', { x: MARGIN, y: A4.h - 60, size: 14, font: helvBold });
      y = A4.h - 100;
    }
    text(wrap(l.label, 38), COL.label, y, 10);
    text(l.areaSqm.toFixed(2), COL.area, y, 10);
    text(fmtMoney(cur, l.ratePerSqm), COL.rate, y, 10);
    text(fmtMoney(cur, l.materialSubtotal), COL.matSub, y, 10);
    text(fmtMoney(cur, l.edgeSubtotal), COL.edgeSub, y, 10);
    const sub = fmtMoney(cur, l.subtotal);
    text(sub, COL.subtotal - helv.widthOfTextAtSize(sub, 10), y, 10);
    y -= 18;
  }

  // Totals box
  y -= 10;
  page.drawLine({ start: { x: MARGIN, y }, end: { x: A4.w - MARGIN, y }, thickness: 0.5, color: rgb(0.8, 0.83, 0.9) });
  y -= 18;
  const right = A4.w - MARGIN;
  const label = (s: string, val: string, bold = false) => {
    text(s, A4.w - MARGIN - 240, y, 10, bold);
    const w = (bold ? helvBold : helv).widthOfTextAtSize(val, 10);
    text(val, right - w, y, 10, bold);
    y -= 16;
  };
  label('Materials + edge subtotal', fmtMoney(cur, quote.summary.rawSubtotal));
  if (quote.summary.overheadPct > 0)
    label(`Shop overhead (${(quote.summary.overheadPct * 100).toFixed(0)}%)`, fmtMoney(cur, quote.summary.overheadAmount));
  if (quote.summary.marginPct > 0)
    label(`Margin (${(quote.summary.marginPct * 100).toFixed(0)}%)`, fmtMoney(cur, quote.summary.marginAmount));
  for (const ad of quote.summary.addons ?? []) {
    const tag = ad.category ? `${ad.category} · ${ad.label}` : ad.label;
    label(tag, fmtMoney(cur, ad.amount));
  }
  if (quote.summary.taxPct > 0)
    label(`${quote.summary.taxLabel} (${(quote.summary.taxPct * 100).toFixed(0)}%)`, fmtMoney(cur, quote.summary.taxAmount));

  y -= 4;
  page.drawRectangle({ x: A4.w - MARGIN - 240, y: y - 4, width: 240, height: 24, color: rgb(0.07, 0.09, 0.16) });
  text('Total', A4.w - MARGIN - 230, y + 4, 12, true, rgb(1, 1, 1));
  const tot = fmtMoney(cur, quote.summary.total);
  page.drawText(tot, {
    x: right - helvBold.widthOfTextAtSize(tot, 12) - 8,
    y: y + 4,
    size: 12,
    font: helvBold,
    color: rgb(1, 1, 1),
  });

  // Multi-currency footer (Phase 11 — r6). Prints alternative totals when the
  // quote summary carries an FX-derived `conversions` array.
  if (quote.summary.conversions && quote.summary.conversions.length > 0) {
    y -= 24;
    text('Equivalent totals', MARGIN, y, 9, true, rgb(0.4, 0.45, 0.55));
    y -= 14;
    for (const c of quote.summary.conversions) {
      const lbl = `${c.currency} (1 ${cur} ≈ ${c.fxRate.toFixed(4)} ${c.currency})`;
      text(lbl, MARGIN, y, 8, false, rgb(0.5, 0.55, 0.65));
      const amount = fmtMoney(c.currency, c.total);
      text(amount, right - helvBold.widthOfTextAtSize(amount, 9), y, 9, true);
      y -= 12;
    }
    const stamp = quote.summary.conversions[0]?.asOf;
    if (stamp) {
      text(`FX as of ${stamp}`, MARGIN, y, 7, false, rgb(0.55, 0.6, 0.7));
    }
  }

  // Footer
  text(
    'Quotation valid for 30 days. Prices indicative; subject to site measurement. Generated by Lamna Design.',
    MARGIN,
    52,
    8,
    false,
    rgb(0.55, 0.6, 0.7)
  );

  return pdf.save();
}
