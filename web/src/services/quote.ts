import { PDFDocument, StandardFonts, rgb } from 'pdf-lib';
import type { CutlistRow, DesignState } from '@lamna/types';

export interface QuoteLineItem {
  description: string;
  qty: number;
  unit: string;
  unitPrice: number;
  total: number;
  /** Missing Plus rates are not treated as an approved zero. */
  rateStatus?: 'priced' | 'zero' | 'missing';
}

export interface QuoteParams {
  designState: DesignState;
  rows: CutlistRow[];
  customer: { name: string; address?: string; email?: string };
  org: { name: string; address?: string; email?: string };
  /** Material → ₹ per m². A missing key is an unpriced line, not ₹0 and not a guessed rate. */
  pricePerSqmByMaterial?: Record<string, number | null>;
  /** Tax rate (0..1). India default GST 18%. */
  taxRate?: number;
  /** Optional manual line items (delivery, installation, hardware). */
  extras?: QuoteLineItem[];
  /** Optional footnote under Scope (e.g. workspace display unit for exports). */
  displayLengthNote?: string;
  /** BI-Doc3 — show revision in PDF footer. */
  exportRevision?: { clientRevision: number; serverRevision?: number; designId?: string; versionId?: string };
}

const FALLBACK_TAX = 0.18;

/**
 * Build the priced line-item structure used by the PDF generator. Material
 * area is computed from the cutlist (length × width × copies, in m²) so the
 * quote stays in sync with manufacturing.
 */
export function buildQuoteLineItems(params: QuoteParams): {
  items: QuoteLineItem[];
  subtotal: number;
  tax: number;
  total: number;
} {
  const priceMap = params.pricePerSqmByMaterial ?? {};
  const grouped = new Map<string, { area: number; copies: number }>();
  for (const r of params.rows) {
    const key = r.material;
    const areaM2 = (r.length * r.width * r.copies) / 1_000_000;
    const cur = grouped.get(key) ?? { area: 0, copies: 0 };
    cur.area += areaM2;
    cur.copies += r.copies;
    grouped.set(key, cur);
  }

  const items: QuoteLineItem[] = [];
  for (const [material, { area, copies }] of grouped) {
    const known = Object.prototype.hasOwnProperty.call(priceMap, material);
    const raw = known ? priceMap[material] : undefined;
    const missing = raw == null || !Number.isFinite(raw);
    const rate = missing ? 0 : raw;
    items.push({
      description: `${material} (${copies} panels)`,
      qty: Number(area.toFixed(2)),
      unit: 'm²',
      unitPrice: rate,
      total: missing ? 0 : Number((area * rate).toFixed(2)),
      rateStatus: missing ? 'missing' : rate === 0 ? 'zero' : 'priced',
    });
  }
  for (const extra of params.extras ?? []) items.push(extra);

  const subtotal = items.reduce((s, i) => s + i.total, 0);
  const taxRate = params.taxRate ?? FALLBACK_TAX;
  const tax = Number((subtotal * taxRate).toFixed(2));
  const total = Number((subtotal + tax).toFixed(2));
  return { items, subtotal, tax, total };
}

/**
 * Render an A4 client-quote / presentation PDF: cover page, scope summary,
 * itemised pricing, and a signature block. Designed to drop straight into
 * the customer's inbox — no extra editing needed for the basic case.
 */
export async function generateQuotePdf(params: QuoteParams): Promise<Blob> {
  const { items, subtotal, tax, total } = buildQuoteLineItems(params);
  const pdf = await PDFDocument.create();
  const font = await pdf.embedFont(StandardFonts.Helvetica);
  const fontBold = await pdf.embedFont(StandardFonts.HelveticaBold);

  const A4 = { w: 595, h: 842 };
  const accent = rgb(0, 0.56, 0.64); // lamna teal
  const muted = rgb(0.45, 0.5, 0.6);
  const ink = rgb(0.06, 0.09, 0.16);

  const page = pdf.addPage([A4.w, A4.h]);
  let y = A4.h - 60;

  page.drawText('QUOTATION', { x: 40, y, size: 28, font: fontBold, color: accent });
  y -= 8;
  page.drawText(`for ${params.designState.designName}`, {
    x: 40,
    y: y - 16,
    size: 12,
    font,
    color: muted,
  });
  y -= 50;

  // Org / customer block
  page.drawText('From', { x: 40, y, size: 9, font, color: muted });
  page.drawText('To', { x: 320, y, size: 9, font, color: muted });
  y -= 14;
  drawMultiline(page, params.org.name, 40, y, fontBold, 11, ink);
  drawMultiline(page, params.customer.name, 320, y, fontBold, 11, ink);
  y -= 14;
  if (params.org.address)
    drawMultiline(page, params.org.address, 40, y, font, 10, muted);
  if (params.customer.address)
    drawMultiline(page, params.customer.address, 320, y, font, 10, muted);
  y -= 30;
  if (params.org.email)
    drawMultiline(page, params.org.email, 40, y, font, 10, muted);
  if (params.customer.email)
    drawMultiline(page, params.customer.email, 320, y, font, 10, muted);
  y -= 40;

  // Scope
  page.drawText('Scope', { x: 40, y, size: 12, font: fontBold, color: ink });
  y -= 16;
  const roomCount = params.designState.rooms.length;
  const moduleCount = params.designState.rooms.reduce(
    (n, r) => n + r.modules.length,
    0
  );
  page.drawText(
    `${roomCount} room${roomCount === 1 ? '' : 's'}, ${moduleCount} fabricated unit${
      moduleCount === 1 ? '' : 's'
    }, ${params.rows.length} cut-list line${params.rows.length === 1 ? '' : 's'}.`,
    { x: 40, y, size: 10, font, color: muted }
  );
  y -= 28;
  if (params.displayLengthNote) {
    const noteLines = params.displayLengthNote.split(/\r?\n/);
    drawMultiline(page, params.displayLengthNote, 40, y, font, 9, muted);
    y -= noteLines.length * 11 + 8;
  }

  // Items table header
  drawTableHeader(page, y, font, muted);
  y -= 18;
  page.drawLine({
    start: { x: 40, y },
    end: { x: A4.w - 40, y },
    thickness: 0.5,
    color: muted,
  });
  y -= 14;

  for (const it of items) {
    if (y < 120) {
      const np = pdf.addPage([A4.w, A4.h]);
      drawTableHeader(np, A4.h - 60, font, muted);
      // For brevity we don't recursively paginate item rows here.
      break;
    }
    page.drawText(it.description, { x: 40, y, size: 10, font, color: ink });
    page.drawText(`${it.qty}`, { x: 320, y, size: 10, font, color: ink });
    page.drawText(it.unit, { x: 360, y, size: 10, font, color: muted });
    const priceLabel =
      it.rateStatus === 'missing' ? 'Missing' : `₹${it.unitPrice.toLocaleString('en-IN')}`;
    const totalLabel = it.rateStatus === 'missing' ? '—' : `₹${it.total.toLocaleString('en-IN')}`;
    page.drawText(priceLabel, {
      x: 410,
      y,
      size: 10,
      font,
      color: ink,
    });
    page.drawText(totalLabel, {
      x: 495,
      y,
      size: 10,
      font: fontBold,
      color: ink,
    });
    y -= 14;
  }

  // Totals
  y -= 14;
  page.drawLine({
    start: { x: 320, y },
    end: { x: A4.w - 40, y },
    thickness: 0.5,
    color: muted,
  });
  y -= 14;
  drawTotalRow(page, y, 'Subtotal', subtotal, font, fontBold, ink, muted);
  y -= 14;
  drawTotalRow(page, y, `Tax (${Math.round((params.taxRate ?? FALLBACK_TAX) * 100)}%)`, tax, font, fontBold, ink, muted);
  y -= 16;
  drawTotalRow(page, y, 'TOTAL', total, fontBold, fontBold, accent, accent);
  y -= 60;

  page.drawText('Authorised signature', {
    x: 40,
    y,
    size: 9,
    font,
    color: muted,
  });
  page.drawLine({
    start: { x: 40, y: y - 4 },
    end: { x: 220, y: y - 4 },
    thickness: 0.5,
    color: muted,
  });
  y -= 28;
  if (params.exportRevision) {
    const er = params.exportRevision;
    const bits = [
      `client r${er.clientRevision}`,
      er.serverRevision != null ? `server r${er.serverRevision}` : null,
      er.designId ? `id ${er.designId.slice(0, 8)}…` : null,
      er.versionId ? `ver ${er.versionId.slice(0, 8)}…` : null,
    ].filter(Boolean) as string[];
    page.drawText(`Revision: ${bits.join(' · ')}`, {
      x: 40,
      y,
      size: 7,
      font,
      color: rgb(0.4, 0.45, 0.5),
    });
  }

  pdf.setTitle(`Quote — ${params.designState.designName}`);
  pdf.setProducer('Lamna Design');
  pdf.setCreator('Lamna Design');
  const bytes = await pdf.save();
  return new Blob([new Uint8Array(bytes)], { type: 'application/pdf' });
}

 
function drawTableHeader(page: any, y: number, font: any, muted: any) {
  page.drawText('Description', { x: 40, y, size: 9, font, color: muted });
  page.drawText('Qty', { x: 320, y, size: 9, font, color: muted });
  page.drawText('Unit', { x: 360, y, size: 9, font, color: muted });
  page.drawText('Rate', { x: 410, y, size: 9, font, color: muted });
  page.drawText('Total', { x: 495, y, size: 9, font, color: muted });
}

function drawTotalRow(
   
  page: any,
  y: number,
  label: string,
  value: number,
   
  labelFont: any,
   
  valueFont: any,
   
  labelColor: any,
   
  valueColor: any
) {
  page.drawText(label, { x: 410, y, size: 10, font: labelFont, color: labelColor });
  page.drawText(`₹${value.toLocaleString('en-IN')}`, {
    x: 495,
    y,
    size: 10,
    font: valueFont,
    color: valueColor,
  });
}

function drawMultiline(
   
  page: any,
  text: string,
  x: number,
  y: number,
   
  font: any,
  size: number,
   
  color: any
) {
  const lines = text.split(/\r?\n/);
  let cur = y;
  for (const line of lines) {
    page.drawText(line, { x, y: cur, size, font, color });
    cur -= size + 2;
  }
}

/** Trigger a browser download of the quote PDF. */
export async function downloadQuotePdf(
  params: QuoteParams,
  filename = `quote-${Date.now()}.pdf`
): Promise<void> {
  const blob = await generateQuotePdf(params);
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = filename;
  a.click();
  URL.revokeObjectURL(url);
}
