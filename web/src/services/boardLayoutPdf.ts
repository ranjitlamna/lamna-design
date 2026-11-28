import { PDFDocument, StandardFonts, rgb } from 'pdf-lib';
import { pdfTextLayout } from './pdfTextLayout';
import type { GuillotineBoardLayout } from '@lamna/parametric';
import {
  guillotineCutListForBoard,
  renderGuillotineBoardSvg,
  nestBoardId,
  sawLayoutError,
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

/** A4 diagram and complete numbered cut sequence for each guillotine board. */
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
  const body = pdfTextLayout(pdf, font);
  const heading = pdfTextLayout(pdf, fontBold, rgb(0.06, 0.09, 0.16));

  if (options.title) pdf.setTitle(options.title);
  pdf.setProducer('Lamna Design');
  pdf.setCreator('Lamna Design');

  for (let i = 0; i < layouts.length; i++) {
    const boardCode = layouts[i]!.boardId?.trim() || nestBoardId(i);
    const layout = { ...layouts[i]!, boardId: boardCode };
    const problem = sawLayoutError(layout, 'panel-saw');
    if (problem) throw Error('Saw sheet withheld. ' + problem);

    const svg = renderGuillotineBoardSvg(layout);
    const vb = parseSvgViewBox(svg);
    const scale = 2;
    const pngBytes = await svgMarkupToPngBytes(svg, vb.w * scale, vb.h * scale);
    const png = await pdf.embedPng(pngBytes);

    const header = options.designName ? `${options.designName} — ${boardCode}` : boardCode;
    const stock = `${layout.board.material} · ${layout.board.thick} mm · ${layout.board.length} × ${layout.board.width} mm · ${layout.placed.length} pieces`;
    const pageWidth = A4.w - 2 * MARGIN;
    const startPage = async (continued: boolean) => {
      const page = pdf.addPage([A4.w, A4.h]);
      let y = A4.h - MARGIN;
      for (const line of heading.wrap(header, 12, pageWidth)) {
        await heading.textLine(line, 12).draw(page, MARGIN, y);
        y -= 16;
      }
      for (const line of body.wrap(stock, 9, pageWidth)) {
        await body.textLine(line, 9).draw(page, MARGIN, y);
        y -= 13;
      }
      if (!continued) {
        const imgScale = Math.min(pageWidth / png.width, A4.h * 0.55 / png.height);
        const height = png.height * imgScale;
        page.drawImage(png, { x: MARGIN, y: y - height, width: png.width * imgScale, height });
        y -= height + 16;
      }
      page.drawText(continued ? 'Cut sequence (continued)' : 'Cut sequence', { x: MARGIN, y, size: 10, font: fontBold });
      page.drawText(`Page ${pdf.getPageCount()}`, { x: MARGIN, y: 19, size: 8, font });
      return { page, y: y - 15 };
    };

    let { page, y } = await startPage(false);
    if (!layout.cuts.length) page.drawText('Whole sheet pickup. No saw strokes required.', { x: MARGIN, y, font, size: 9 });
    for (const cut of guillotineCutListForBoard(layout)) {
      const lines = body.wrap(`${cut.cutNumber}. ${cut.text}`, 9, pageWidth - 12);
      if (y - (lines.length - 1) * 12 < MARGIN) ({ page, y } = await startPage(true));
      for (const line of lines) {
        if (y < MARGIN) {
          ({ page, y } = await startPage(true));
          page.drawText(`Cut ${cut.cutNumber} (continued)`, { x: MARGIN, y, font: fontBold, size: 9 });
          y -= 14;
        }
        await body.textLine(line, 9).draw(page, MARGIN + 6, y);
        y -= 12;
      }
      y -= 4;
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
