import { rgb, type PDFDocument, type PDFFont, type PDFPage } from 'pdf-lib';

export function pdfTextLayout(pdf: PDFDocument, font: PDFFont, color = rgb(0.29, 0.34, 0.35)) {
  const charset = new Set(font.getCharacterSet());
  let canvas: CanvasRenderingContext2D | null = null;
  // Standard PDF fonts cover Latin stock codes. Use the browser's shaped text for other scripts.
  const textLine = (text: string, size: number) => {
    const latin = [...text].every(char => charset.has(char.codePointAt(0)!));
    if (latin) return { width: font.widthOfTextAtSize(text, size), draw: async (page: PDFPage, x: number, y: number) => {
      page.drawText(text, { x, y, size, font, color });
    }};
    canvas ??= document.createElement('canvas').getContext('2d');
    if (!canvas) throw new Error('Could not print text for this document.');
    const ctx = canvas;
    const scale = 4;
    const face = `${size * scale}px sans-serif`;
    ctx.font = face;
    const width = Math.ceil(ctx.measureText(text).width) / scale;
    return { width, draw: async (page: PDFPage, x: number, y: number) => {
      ctx.canvas.width = Math.ceil(width * scale) + 2;
      ctx.canvas.height = Math.ceil(size * 2 * scale);
      ctx.font = face;
      ctx.fillStyle = '#495759';
      ctx.fillText(text, 0, size * 1.35 * scale);
      const glyphs = await pdf.embedPng(ctx.canvas.toDataURL('image/png'));
      page.drawImage(glyphs, { x, y: y - size * 0.65, width: ctx.canvas.width / scale, height: ctx.canvas.height / scale });
    }};
  };
  const wrap = (value: string, size: number, width: number) => {
    const lines: string[] = [];
    let line = '';
    for (const char of value.replace(/\s+/g, ' ').trim()) {
      if (line && textLine(line + char, size).width > width) {
        const space = line.lastIndexOf(' ');
        lines.push(space > 0 ? line.slice(0, space) : line);
        line = space > 0 ? line.slice(space + 1) : '';
      }
      line += char;
    }
    if (line.trim()) lines.push(line.trim());
    return lines;
  };
  return { textLine, wrap };
}
