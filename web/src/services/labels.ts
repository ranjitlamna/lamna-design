import { PDFDocument, StandardFonts, rgb } from 'pdf-lib';
import QRCode from 'qrcode';
import type { CutlistRow, DesignState } from '@lamna/types';
import { generateCutlistFromState, sawingCutSequence, type PanelLabel } from '@lamna/parametric';
import type { DisplayLengthUnit } from '../lib/lengthDisplay';
import { formatLengthMmCompact } from '../lib/lengthDisplay';
import { env } from '../env';
import { designApi } from '../lib/api';

interface MintedLabel {
  panelUuid: string;
  qrPayload: string;
  panelIdentifier: string;
}

/** Thrown when LamnaPlus label minting is required but unavailable. */
export class LabelsPlusRequiredError extends Error {
  constructor(message: string) {
    super(message);
    this.name = 'LabelsPlusRequiredError';
  }
}

/** Cutlist for labels — honours `activeWorkscopeId` (E6). */
export function labelsCutlistFromState(state: DesignState): CutlistRow[] {
  return generateCutlistFromState(state);
}

/**
 * ADR-0001 — LamnaPlus is the sole label/QR system. Panel UUIDs and unified
 * v1 QR payloads are minted in Plus (registered for factory scanning).
 */
async function mintPlusQrPayloads(
  rows: CutlistRow[],
  options: {
    project?: string;
    designId?: string;
    clientRevision?: number;
    versionId?: string;
    panelBoardIds?: Array<string | undefined>;
  }
): Promise<MintedLabel[]> {
  if (!options.designId) {
    throw new LabelsPlusRequiredError(
      'Link this design to a LamnaPlus project before generating labels.'
    );
  }
  const panels: Array<{
    panel: string;
    copyIndex: number;
    lengthMm: number;
    widthMm: number;
    thickMm: number;
    material: string;
    boardId?: string;
  }> = [];
  let j = 0;
  for (const r of rows) {
    for (let c = 1; c <= r.copies; c++) {
      const boardId = options.panelBoardIds?.[j];
      j++;
      panels.push({
        panel: r.panel,
        copyIndex: j,
        lengthMm: r.length,
        widthMm: r.width,
        thickMm: r.thick,
        material: r.material,
        ...(boardId ? { boardId } : {}),
      });
    }
  }
  if (panels.length === 0) {
    throw new LabelsPlusRequiredError('No panels to label.');
  }
  const res = await designApi.post<{ panels: MintedLabel[] }>('/lamnaplus/labels/design-batch', {
    designId: options.designId,
    projectName: options.project,
    clientRevision: options.clientRevision,
    versionId: options.versionId,
    panels,
  });
  const minted = res.data.panels;
  if (!Array.isArray(minted) || minted.length !== panels.length) {
    throw new LabelsPlusRequiredError(
      'LamnaPlus label mint returned an incomplete batch. Release to factory first or retry when Plus is online.'
    );
  }
  return minted;
}

function labelsFromMinted(
  rows: CutlistRow[],
  minted: MintedLabel[],
  panelBoardIds?: Array<string | undefined>
): PanelLabel[] {
  const out: PanelLabel[] = [];
  let j = 0;
  for (const r of rows) {
    for (let c = 1; c <= r.copies; c++) {
      const m = minted[j]!;
      const boardId = panelBoardIds?.[j];
      j++;
      out.push({
        panel: r.panel,
        copyIndex: c,
        length: r.length,
        width: r.width,
        thick: r.thick,
        material: r.material,
        edges: { f: r.f, b: r.b, l: r.l, r: r.r },
        qrPayload: m.qrPayload,
        ...(boardId ? { boardId } : {}),
      });
    }
  }
  return out;
}

/**
 * Render a multi-page A4 PDF of panel labels (4 per page). QR payloads come
 * exclusively from LamnaPlus minting — no local duplicate codec.
 */
export async function generateLabelsPdf(
  rows: CutlistRow[],
  options: {
    project?: string;
    title?: string;
    displayUnit?: DisplayLengthUnit;
    designId?: string;
    clientRevision?: number;
    versionId?: string;
    onQrSource?: (source: 'plus') => void;
    panelBoardIds?: Array<string | undefined>;
  } = {}
): Promise<Blob> {
  const minted = await mintPlusQrPayloads(rows, options);
  options.onQrSource?.('plus');
  const labels = labelsFromMinted(rows, minted, options.panelBoardIds);
  const displayUnit = options.displayUnit ?? 'mm';
  const publicBase = (import.meta.env.VITE_PUBLIC_BASE_URL ?? window.location.origin).replace(/\/$/, '');
  const pageVerify =
    options.designId != null && options.clientRevision != null
      ? `${publicBase}/verify-label/${encodeURIComponent(options.designId)}?atRevision=${options.clientRevision}`
      : undefined;
  const api = env.designApiUrl.replace(/\/$/, '');
  const apiVerify =
    options.designId != null && options.clientRevision != null
      ? `${api}/public/label-verify/${encodeURIComponent(options.designId)}?atRevision=${options.clientRevision}`
      : undefined;
  const pdf = await PDFDocument.create();
  const font = await pdf.embedFont(StandardFonts.Helvetica);
  const fontBold = await pdf.embedFont(StandardFonts.HelveticaBold);

  const A4 = { w: 595, h: 842 };
  const cols = 2;
  const rowsPerPage = 2;
  const cellW = (A4.w - 60) / cols;
  const cellH = (A4.h - 60) / rowsPerPage;

  let page = pdf.addPage([A4.w, A4.h]);
  let i = 0;

  for (const label of labels) {
    const idx = i % (cols * rowsPerPage);
    if (idx === 0 && i > 0) page = pdf.addPage([A4.w, A4.h]);
    const col = idx % cols;
    const row = Math.floor(idx / cols);
    const x = 30 + col * cellW;
    const y = A4.h - 30 - (row + 1) * cellH;

    page.drawRectangle({
      x,
      y,
      width: cellW - 10,
      height: cellH - 10,
      borderColor: rgb(0.7, 0.7, 0.72),
      borderWidth: 0.5,
    });

    const qrPng = await QRCode.toBuffer(label.qrPayload, {
      type: 'png',
      width: 220,
      margin: 1,
    });
    const qrImage = await pdf.embedPng(qrPng);
    const qrSize = 110;
    page.drawImage(qrImage, {
      x: x + cellW - 10 - qrSize - 12,
      y: y + cellH - 10 - qrSize - 12,
      width: qrSize,
      height: qrSize,
    });

    drawLabelText(page, label, font, fontBold, x + 14, y + cellH - 30, displayUnit);
    i++;
  }

  const seq = sawingCutSequence(rows);
  if (seq.length > 0) {
    let ap = pdf.addPage([A4.w, A4.h]);
    ap.drawText('Sawing order (appendix)', {
      x: 40,
      y: A4.h - 48,
      size: 14,
      font: fontBold,
      color: rgb(0.06, 0.09, 0.16),
    });
    let ly = A4.h - 72;
    for (const line of seq) {
      if (ly < 56) {
        ap = pdf.addPage([A4.w, A4.h]);
        ly = A4.h - 48;
      }
      ap.drawText(line, { x: 40, y: ly, size: 9, font, color: rgb(0.12, 0.16, 0.22) });
      ly -= 12;
    }
  }

  if (pageVerify) {
    const vp = pdf.addPage([A4.w, A4.h]);
    vp.drawText('Verify revision (BI-Doc3)', {
      x: 40,
      y: A4.h - 48,
      size: 14,
      font: fontBold,
      color: rgb(0.06, 0.09, 0.16),
    });
    vp.drawText('Scan to open the public check page, or use the JSON in panel QR.', {
      x: 40,
      y: A4.h - 64,
      size: 8,
      font,
      color: rgb(0.3, 0.35, 0.4),
    });
    vp.drawText(pageVerify.length > 120 ? `${pageVerify.slice(0, 120)}…` : pageVerify, {
      x: 40,
      y: A4.h - 80,
      size: 7,
      font,
      color: rgb(0.2, 0.25, 0.35),
    });
    if (apiVerify) {
      vp.drawText(`API (machine): ${apiVerify.length > 90 ? `${apiVerify.slice(0, 90)}…` : apiVerify}`, {
        x: 40,
        y: 110,
        size: 6,
        font,
        color: rgb(0.4, 0.45, 0.5),
      });
    }
    const vqr = await QRCode.toBuffer(pageVerify, { type: 'png', width: 200, margin: 1 });
    const vi = await pdf.embedPng(vqr);
    vp.drawImage(vi, { x: 40, y: 130, width: 140, height: 140 });
  }

  if (options.title) {
    pdf.setTitle(options.title);
  }
  pdf.setProducer('Lamna Design');
  pdf.setCreator('Lamna Design');

  const bytes = await pdf.save();
  return new Blob([new Uint8Array(bytes)], { type: 'application/pdf' });
}

function drawLabelText(
  page: any,
  label: PanelLabel,
  font: any,
  fontBold: any,
  x: number,
  yTop: number,
  displayUnit: DisplayLengthUnit
) {
  let y = yTop;
  page.drawText(label.panel, {
    x,
    y,
    size: 14,
    font: fontBold,
    color: rgb(0.06, 0.09, 0.16),
  });
  y -= 20;
  page.drawText(`#${label.copyIndex}`, {
    x,
    y,
    size: 10,
    font,
    color: rgb(0.45, 0.5, 0.6),
  });
  y -= 16;
  if (label.boardId) {
    page.drawText(label.boardId, {
      x,
      y,
      size: 10,
      font: fontBold,
      color: rgb(0.06, 0.09, 0.16),
    });
    y -= 16;
  }
  y -= 18;
  if (displayUnit === 'mm') {
    page.drawText(`${label.length} × ${label.width} × ${label.thick} mm`, {
      x,
      y,
      size: 11,
      font: fontBold,
    });
    y -= 16;
  } else {
    page.drawText(
      `${formatLengthMmCompact(label.length, displayUnit)} × ${formatLengthMmCompact(label.width, displayUnit)} × ${formatLengthMmCompact(label.thick, displayUnit)}`,
      { x, y, size: 10, font: fontBold, color: rgb(0.06, 0.09, 0.16) }
    );
    y -= 14;
    page.drawText(`Model: ${label.length}×${label.width}×${label.thick} mm`, {
      x,
      y,
      size: 8,
      font,
      color: rgb(0.45, 0.5, 0.6),
    });
    y -= 14;
  }
  page.drawText(label.material, { x, y, size: 10, font });
  y -= 14;
  const e = label.edges;
  page.drawText(`Edge: F=${e.f} B=${e.b} L=${e.l} R=${e.r}`, {
    x,
    y,
    size: 9,
    font,
    color: rgb(0.4, 0.45, 0.55),
  });
}

export async function downloadLabelsPdf(
  rows: CutlistRow[],
  filename = `labels-${Date.now()}.pdf`,
  options: Parameters<typeof generateLabelsPdf>[1] = {}
): Promise<void> {
  const blob = await generateLabelsPdf(rows, options);
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = filename;
  a.click();
  URL.revokeObjectURL(url);
}