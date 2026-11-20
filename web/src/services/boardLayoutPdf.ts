import { PDFDocument, StandardFonts, rgb } from 'pdf-lib';
import type { GuillotineBoardLayout } from '@lamna/parametric';
import {
  guillotineCutListForBoard,
  renderGuillotineBoardSvg,
  nestBoardId,
} from '@lamna/parametric';

const A4 = { w: 595.28, h: 841.89 };
const MARGIN = 36;

function parseSvgViewBox(svg: string): { w: number; h: number } {
  const m = svg.match(/viewBox="\s*[\d.]+\s+[\d.]+\s+([\d.]+)\s+([\d.]+)\s*"/);
  if (m) return { w: Number(m[1]), h: Number(m[2]) };
  const wm = svg.match(/\bwidth="([\d.]+)"/);
  const hm = svg.match(/\bheight="([\d.]+)"/);
  return { w: wm ? Number(wm[1]) : 800, h: hm ? Number(hm[1]) : 600 };
}

/** Rasterize SVG markup to PNG bytes (browser only). */
export async function svgMarkupToPngBytes(
  svgMarkup: string,
  pixelWidth: number,
  pixelHeight: number
): Promise<Uint8Array> {
  const wrapped = svgMarkup.trim().startsWith('<svg')
    ? svgMarkup
    : `<svg xmlns="http://www.w3.org/2000/svg">${svgMarkup}</svg>`;
  const blob = new Blob([wrapped], { type: 'image/svg+xml;charset=utf-8' });
  const url = URL.createObjectURL(blob);
  try {
    const img = await new Promise<HTMLImageElement>((resolve, reject) => {
      const el = new Image();
      el.onload = () => resolve(el);
      el.onerror = () => reject(new Error('SVG rasterize failed'));
      el.src = url;
    });
    const canvas = document.createElement('canvas');
    canvas.width = Math.max(1, Math.round(pixelWidth));
    canvas.height = Math.max(1, Math.round(pixelHeight));
    const ctx = canvas.getContext('2d');
    if (!ctx) throw new Error('Canvas 2D unavailable');
    ctx.fillStyle = '#ffffff';
    ctx.fillRect(0, 0, canvas.width, canvas.height);
    ctx.drawImage(img, 0, 0, canvas.width, canvas.height);
    const dataUrl = canvas.toDataURL('image/png');
    const base64 = dataUrl.split(',')[1];
    if (!base64) throw new Error('PNG encode failed');
    const binary = atob(base64);
    const out = new Uint8Array(binary.length);
    for (let i = 0; i < binary.length; i++) out[i] = binary.charCodeAt(i);
    return out;
  } finally {
    URL.revokeObjectURL(url);
  }
}

export interface BoardLayoutPdfOptions {
  title?: string;
  designName?: string;
}

/** One A4 page per guillotine board — diagram PNG + numbered cut list. */
export async function buildBoardLayoutPdf(
  layouts: GuillotineBoardLayout[],
  options: BoardLayoutPdfOptions = {}
): Promise<Blob> {
  if (layouts.length === 0) {
    throw new Error('No board layouts to export.');
  }

  const pdf = await PDFDocument.create();
  const font = await pdf.embedFont(StandardFonts.Helvetica);
  const fontBold = await pdf.embedFont(StandardFonts.HelveticaBold);

  if (options.title) pdf.setTitle(options.title);
  pdf.setProducer('Lamna Design');
  pdf.setCreator('Lamna Design');

  for (let i = 0; i < layouts.length; i++) {
    const layout = layouts[i]!;
    if (!layout.cuts?.length) continue;

    const svg = renderGuillotineBoardSvg(layout);
    const vb = parseSvgViewBox(svg);
    const scale = 2;
    const pngBytes = await svgMarkupToPngBytes(svg, vb.w * scale, vb.h * scale);
    const png = await pdf.embedPng(pngBytes);

    const page = pdf.addPage([A4.w, A4.h]);
    let y = A4.h - MARGIN;

    // Installed cutlist-engine typings predate optional `boardId`; the field is stamped at runtime.
    const boardCode = (layout as { boardId?: string }).boardId?.trim() || nestBoardId(i);
    const header =
      options.designName != null
        ? `${options.designName} — ${boardCode}`
        : boardCode;
    page.drawText(header, {
      x: MARGIN,
      y: y,
      size: 12,
      font: fontBold,
      color: rgb(0.06, 0.09, 0.16),
    });
    y -= 16;

    const sub = `${layout.board.material} · ${layout.board.thick}mm · ${(layout.utilization * 100).toFixed(1)}% util · ${layout.placed.length} panel(s)`;
    page.drawText(sub, {
      x: MARGIN,
      y: y,
      size: 9,
      font,
      color: rgb(0.35, 0.4, 0.45),
    });
    y -= 14;

    const maxImgW = A4.w - MARGIN * 2;
    const maxImgH = A4.h * 0.55;
    const imgScale = Math.min(maxImgW / png.width, maxImgH / png.height);
    const drawW = png.width * imgScale;
    const drawH = png.height * imgScale;
    page.drawImage(png, {
      x: MARGIN,
      y: y - drawH,
      width: drawW,
      height: drawH,
    });
    y -= drawH + 16;

    page.drawText('Cut sequence', {
      x: MARGIN,
      y: y,
      size: 10,
      font: fontBold,
      color: rgb(0.06, 0.09, 0.16),
    });
    y -= 14;

    const cuts = guillotineCutListForBoard(layout);
    const lineH = 11;
    for (const line of cuts) {
      if (y < MARGIN + lineH) break;
      const text = `${line.cutNumber}. ${line.text}`;
      page.drawText(text.length > 95 ? `${text.slice(0, 92)}…` : text, {
        x: MARGIN + 8,
        y: y,
        size: 8,
        font,
        color: rgb(0.2, 0.25, 0.3),
      });
      y -= lineH;
    }
  }

  if (pdf.getPageCount() === 0) {
    throw new Error('No guillotine cuts to render — run panel-saw nesting first.');
  }

  const bytes = await pdf.save();
  return new Blob([new Uint8Array(bytes)], { type: 'application/pdf' });
}

export async function downloadBoardLayoutPdf(
  layouts: GuillotineBoardLayout[],
  filename: string,
  options?: BoardLayoutPdfOptions
): Promise<void> {
  const blob = await buildBoardLayoutPdf(layouts, options);
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = filename.endsWith('.pdf') ? filename : `${filename}.pdf`;
  document.body.appendChild(a);
  a.click();
  document.body.removeChild(a);
  URL.revokeObjectURL(url);
}
