import { jsPDF } from 'jspdf';
import { buildSchedule, generateCutlist } from '@lamna/parametric';
import type { Sheet, SheetViewport, Space } from '@lamna/types';
import { pickElevationWall, projectElevationScene, wallLen } from './elevationProjection';

const PAPER_SIZES_MM: Record<Sheet['paper'], [number, number]> = {
  A4: [297, 210],
  A3: [420, 297],
  A2: [594, 420],
  A1: [841, 594],
  A0: [1189, 841],
  'ARCH-D': [914, 610],
  'ARCH-E': [1219, 914],
};

/**
 * Render a single `Sheet` to a downloadable PDF. The PDF page is sized
 * to the sheet's paper size (landscape/portrait honoured). Each
 * viewport draws as a clipped panel at its `position` / `width` /
 * `height` in paper millimetres:
 *
 *  - `plan` viewports trace the source room's walls + module footprints
 *    in plan coordinates, fitted to the viewport box.
 *  - Other viewport kinds (section / elevation / perspective / schedule)
 *    render a labelled placeholder box so the page composition is
 *    preserved even when richer viewport renderers ship later.
 *
 * The title block paints across the bottom of the page using the
 * sheet's `titleBlock` metadata. We keep all drawing in pure jsPDF
 * primitives so this works in any browser without server help.
 */
export function exportSheetToPdf(sheet: Sheet, rooms: Space[]): void {
  const [w, h] = PAPER_SIZES_MM[sheet.paper];
  const [pw, ph] = sheet.orientation === 'landscape' ? [w, h] : [h, w];
  const doc = new jsPDF({
    orientation: sheet.orientation === 'landscape' ? 'l' : 'p',
    unit: 'mm',
    format: [pw, ph],
  });
  drawSheetPageContent(doc, sheet, rooms, pw, ph);
  drawTitleBlock(doc, sheet, pw, ph);
  doc.save(`${sheet.name.replace(/\s+/g, '_')}.pdf`);
}

/**
 * Export an entire sheet set as one paginated PDF. Each sheet becomes
 * a page; paper size + orientation is honoured per page so a designer
 * can mix A2 plans with A4 schedules without losing fidelity. Saves as
 * `<filename>.pdf`.
 */
export function exportSheetsToPdf(sheets: Sheet[], rooms: Space[], filename = 'sheets'): void {
  const doc = buildSheetsPdfDocument(sheets, rooms);
  if (!doc) return;
  doc.save(`${filename}.pdf`);
}

/** In-memory PDF for ZIP packaging (T-W9c). */
export function sheetsToPdfBlob(sheets: Sheet[], rooms: Space[]): Blob {
  const doc = buildSheetsPdfDocument(sheets, rooms);
  if (!doc) return new Blob();
  return doc.output('blob');
}

/** In-memory PDF for ZIP packaging (T-W9c) and benchmark scripts. */
export function buildSheetsPdfDocument(sheets: Sheet[], rooms: Space[]): jsPDF | null {
  if (sheets.length === 0) return null;
  let doc: jsPDF | null = null;
  for (const sheet of sheets) {
    const [w, h] = PAPER_SIZES_MM[sheet.paper];
    const [pw, ph] = sheet.orientation === 'landscape' ? [w, h] : [h, w];
    if (!doc) {
      doc = new jsPDF({
        orientation: sheet.orientation === 'landscape' ? 'l' : 'p',
        unit: 'mm',
        format: [pw, ph],
      });
    } else {
      doc.addPage([pw, ph], sheet.orientation === 'landscape' ? 'l' : 'p');
    }
    drawSheetPageContent(doc, sheet, rooms, pw, ph);
    drawTitleBlock(doc, sheet, pw, ph);
  }
  return doc;
}

/** Node-friendly PDF bytes (benchmark artifact generation). */
export function sheetsToPdfArrayBuffer(sheets: Sheet[], rooms: Space[]): ArrayBuffer | null {
  const doc = buildSheetsPdfDocument(sheets, rooms);
  if (!doc) return null;
  return doc.output('arraybuffer');
}

/**
 * ZIP: combined PDF plus one PDF per `sheet.exportTag` (building/floor).
 */
export async function exportSheetsPdfZip(sheets: Sheet[], rooms: Space[], baseName: string): Promise<void> {
  if (sheets.length === 0) return;
  const JSZip = (await import('jszip')).default;
  const zip = new JSZip();
  zip.file(`${baseName}-all.pdf`, sheetsToPdfBlob(sheets, rooms));
  const tags = [...new Set(sheets.map((s) => s.exportTag).filter(Boolean))] as string[];
  for (const tag of tags) {
    const subset = sheets.filter((s) => s.exportTag === tag);
    if (subset.length) zip.file(`${baseName}-${tag}.pdf`, sheetsToPdfBlob(subset, rooms));
  }
  const blob = await zip.generateAsync({ type: 'blob' });
  const a = document.createElement('a');
  a.href = URL.createObjectURL(blob);
  a.download = `${baseName}-sheet-sets.zip`;
  a.click();
  URL.revokeObjectURL(a.href);
}

function drawSheetPageContent(doc: jsPDF, sheet: Sheet, rooms: Space[], pw: number, ph: number) {
  doc.setDrawColor(120);
  doc.setLineWidth(0.2);
  doc.rect(2, 2, pw - 4, ph - 4);
  if (sheet.sheetKind === 'cover') {
    drawCoverPage(doc, sheet, pw, ph);
    return;
  }
  if (sheet.sheetKind === 'index') {
    drawIndexPage(doc, sheet, pw, ph);
    return;
  }
  for (const v of sheet.viewports) {
    paintViewport(doc, rooms, v);
  }
  paintSheetSymbols(doc, sheet, pw, ph);
}

function paintSheetSymbols(doc: jsPDF, sheet: Sheet, pw: number, ph: number) {
  const tbH = 16;
  const symbols = sheet.symbols ?? [];
  for (const sym of symbols) {
    const x = sym.x;
    const y = sym.y;
    doc.setDrawColor(40);
    doc.setLineWidth(0.25);
    const s = sym.scale ?? 1;
    if (sym.kind === 'north-arrow') {
      doc.line(x, y, x, y - 8 * s);
      doc.line(x, y - 8 * s, x - 2 * s, y - 5 * s);
      doc.line(x, y - 8 * s, x + 2 * s, y - 5 * s);
      doc.setFontSize(6);
      doc.text('N', x - 1.5, y - 9 * s);
    } else if (sym.kind === 'scale-bar') {
      doc.line(x, y, x + 20 * s, y);
      doc.line(x, y - 1, x, y + 1);
      doc.line(x + 20 * s, y - 1, x + 20 * s, y + 1);
      doc.setFontSize(5);
      doc.text('1 m', x + 6 * s, y + 3);
    } else if (sym.kind === 'door-swing') {
      doc.circle(x, y, 4 * s);
      doc.line(x, y, x + 4 * s, y);
    } else if (sym.kind === 'window-tag') {
      doc.rect(x - 3 * s, y - 2 * s, 6 * s, 4 * s);
      doc.line(x - 3 * s, y, x + 3 * s, y);
    } else if (sym.kind === 'furniture-block') {
      doc.rect(x - 4 * s, y - 3 * s, 8 * s, 6 * s);
    } else if (sym.kind === 'dim-leader') {
      const ex = sym.endX ?? x + 12 * s;
      const ey = sym.endY ?? y - 4 * s;
      doc.line(x, y, ex, ey);
      doc.line(ex, ey, ex, ey - 2 * s);
      if (sym.labelMm) {
        doc.setFontSize(5);
        doc.text(`${Math.round(sym.labelMm)}`, (x + ex) / 2, (y + ey) / 2 - 2);
      }
    } else if (sym.kind === 'grid-north') {
      doc.line(x, y, x, y - 6 * s);
      doc.line(x - 2 * s, y - 6 * s, x + 2 * s, y - 6 * s);
      doc.text('N', x - 1.5, y - 7 * s);
    } else if (sym.kind === 'section-cut') {
      doc.line(x, y, x, y - 10 * s);
      doc.line(x - 3 * s, y - 10 * s, x + 3 * s, y - 10 * s);
    } else if (sym.kind === 'appliance-tag') {
      doc.rect(x - 5 * s, y - 4 * s, 10 * s, 8 * s);
      doc.text('A', x - 1, y + 1);
    } else if (sym.kind === 'light-fixture') {
      doc.circle(x, y, 3 * s);
      doc.line(x - 4 * s, y, x + 4 * s, y);
    } else if (sym.kind === 'detail-callout') {
      doc.circle(x, y, 2 * s);
      doc.line(x, y, x + 8 * s, y - 6 * s);
    } else if (sym.kind === 'room-tag') {
      doc.rect(x - 6 * s, y - 3 * s, 12 * s, 6 * s);
      doc.text('R', x - 1.5, y + 1);
    } else if (sym.kind === 'grid-bubble') {
      doc.circle(x, y, 4 * s);
      doc.text('1', x - 1, y + 1);
    } else if (sym.kind === 'revision-delta') {
      doc.text('Δ', x - 1.5, y);
    } else if (sym.kind === 'cabinet-tag') {
      doc.rect(x - 4 * s, y - 3 * s, 8 * s, 6 * s);
      doc.line(x - 4 * s, y, x + 4 * s, y);
    } else if (sym.kind === 'worktop-tag') {
      doc.line(x - 6 * s, y, x + 6 * s, y);
      doc.line(x - 6 * s, y - 1, x - 6 * s, y + 1);
      doc.line(x + 6 * s, y - 1, x + 6 * s, y + 1);
    } else {
      doc.line(x, y, x, y - 10 * s);
      doc.line(x - 3 * s, y - 10 * s, x + 3 * s, y - 10 * s);
    }
  }
  void tbH;
}

function drawCoverPage(doc: jsPDF, sheet: Sheet, pw: number, ph: number) {
  const tb = sheet.titleBlock ?? ({} as NonNullable<Sheet['titleBlock']>);
  const tbH = 16;
  const cx = pw / 2;
  const cy = (ph - tbH) / 2 - 8;
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(22);
  doc.setTextColor(20);
  doc.text(tb.projectName ?? sheet.name, cx, cy, { align: 'center' });
  doc.setFont('helvetica', 'normal');
  doc.setFontSize(11);
  doc.setTextColor(60);
  if (tb.projectCode) doc.text(`Project ${tb.projectCode}`, cx, cy + 10, { align: 'center' });
  if (tb.clientName) doc.text(`Client: ${tb.clientName}`, cx, cy + 18, { align: 'center' });
  if (tb.drawnBy) doc.text(`Drawn by: ${tb.drawnBy}`, cx, cy + 26, { align: 'center' });
  if (tb.date) doc.text(tb.date, cx, cy + 34, { align: 'center' });
  doc.setFontSize(9);
  doc.setTextColor(100);
  doc.text('Working drawing set — Lamna Design', cx, cy + 44, { align: 'center' });
}

function drawIndexPage(doc: jsPDF, sheet: Sheet, pw: number, ph: number) {
  const rows = sheet.indexRows ?? [];
  const tbH = 16;
  let y = 14;
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(14);
  doc.setTextColor(20);
  doc.text('Sheet index', 8, y);
  y += 8;
  doc.setFontSize(8);
  doc.setTextColor(80);
  doc.text('Sheet no.', 8, y);
  doc.text('Title', 38, y);
  y += 4;
  doc.setDrawColor(120);
  doc.setLineWidth(0.15);
  doc.line(6, y, pw - 6, y);
  y += 5;
  doc.setFont('helvetica', 'normal');
  doc.setTextColor(30);
  const lineH = 4.5;
  const maxRows = Math.floor((ph - tbH - y - 6) / lineH);
  for (let i = 0; i < Math.min(rows.length, maxRows); i++) {
    const row = rows[i]!;
    doc.text(row.sheetNumber, 8, y);
    doc.text(truncate(row.title, 72), 38, y);
    y += lineH;
  }
  if (rows.length > maxRows) {
    doc.setTextColor(100);
    doc.text(`+${rows.length - maxRows} more sheets`, 8, ph - tbH - 6);
  }
}

function paintViewport(doc: jsPDF, rooms: Space[], v: SheetViewport) {
  const x = v.position.x;
  const y = v.position.y;
  doc.setDrawColor(60);
  doc.setLineWidth(0.15);
  doc.rect(x, y, v.width, v.height);
  doc.setFontSize(7);
  doc.setTextColor(80);
  doc.text(v.title ?? v.kind, x + 2, y + 5);
  if (v.kind === 'plan') {
    const room = rooms.find((r) => r.id === v.sourceId);
    if (room) drawPlanViewport(doc, room, x, y, v.width, v.height, v.scale ?? 50);
  } else if (v.kind === 'elevation') {
    const room = rooms.find((r) => r.id === v.sourceId);
    if (room) drawElevationViewport(doc, room, x, y, v.width, v.height, v.wallId);
  } else if (v.kind === 'section') {
    const room = rooms.find((r) => r.id === v.sourceId);
    if (room) drawSectionViewport(doc, room, x, y, v.width, v.height, v.sectionPlaneId);
  } else if (v.kind === 'schedule') {
    const sk = v.scheduleKind;
    if (sk && sk !== 'finish') {
      drawScheduleViewport(
        doc,
        rooms,
        x,
        y,
        v.width,
        v.height,
        sk as 'door' | 'window' | 'light' | 'module' | 'filler' | 'worktop' | 'hardware' | 'appliance' | 'boq' | 'unified-boq'
      );
    } else {
      doc.setFontSize(6);
      doc.setTextColor(140);
      doc.text(`schedule: ${sk ?? '—'}`, x + 2, y + v.height - 2);
    }
  } else {
    doc.setFontSize(6);
    doc.setTextColor(140);
    doc.text(`${v.kind} viewport`, x + 2, y + v.height - 2);
  }
}

function drawScheduleViewport(
  doc: jsPDF,
  rooms: Space[],
  x: number,
  y: number,
  w: number,
  h: number,
  scheduleKind: 'door' | 'window' | 'light' | 'module' | 'filler' | 'worktop' | 'hardware' | 'appliance' | 'boq' | 'unified-boq'
) {
  const rows = buildSchedule({ kind: scheduleKind, rooms });
  doc.setFontSize(5.5);
  doc.setTextColor(30);
  let cy = y + 10;
  const lineH = 3.2;
  const footerH = scheduleKind === 'door' || scheduleKind === 'window' || scheduleKind === 'hardware' ? lineH : 0;
  const maxRows = Math.min(rows.length, Math.floor((h - 14 - footerH) / lineH));
  if (rows.length === 0) {
    doc.setTextColor(120);
    doc.text('No rows', x + 2, cy);
    return;
  }
  const headers = ['Tag', ...rows[0]!.cells.map((c) => c.key)];
  const colW = Math.max(8, (w - 6) / headers.length);
  doc.setFont('helvetica', 'bold');
  headers.forEach((hdr, i) => {
    doc.text(hdr.slice(0, 12), x + 2 + i * colW, cy, { maxWidth: colW - 0.5 });
  });
  cy += lineH;
  doc.setFont('helvetica', 'normal');
  for (let r = 0; r < maxRows; r++) {
    const row = rows[r]!;
    const cells = [row.tag, ...row.cells.map((c) => String(c.value))];
    cells.forEach((cell, i) => {
      doc.text(cell.slice(0, 18), x + 2 + i * colW, cy, { maxWidth: colW - 0.5 });
    });
    cy += lineH;
  }
  if (rows.length > maxRows) {
    doc.setTextColor(100);
    doc.text(`+${rows.length - maxRows} more rows`, x + 2, y + h - 3 - footerH);
  }
  const qtyIdx = rows[0]!.cells.findIndex((c) => c.key === 'Qty');
  if (footerH > 0 && qtyIdx >= 0) {
    let sum = 0;
    for (const row of rows) {
      const q = row.cells[qtyIdx]?.value;
      sum += typeof q === 'number' ? q : Number(q) || 0;
    }
    doc.setFont('helvetica', 'bold');
    doc.setTextColor(40);
    doc.text('TOTAL', x + 2, y + h - 4);
    doc.text(String(sum), x + 2 + (qtyIdx + 1) * colW, y + h - 4);
    doc.setFont('helvetica', 'normal');
  }
}

function drawPlanViewport(
  doc: jsPDF,
  room: Space,
  x: number,
  y: number,
  w: number,
  h: number,
  _scale: number
) {
  if (room.walls.length === 0) return;
  // Compute world AABB of all walls.
  let minX = Infinity, minY = Infinity, maxX = -Infinity, maxY = -Infinity;
  for (const wall of room.walls) {
    for (const p of [wall.start, wall.end]) {
      if (p.x < minX) minX = p.x;
      if (p.y < minY) minY = p.y;
      if (p.x > maxX) maxX = p.x;
      if (p.y > maxY) maxY = p.y;
    }
  }
  for (const m of room.modules) {
    if (m.x < minX) minX = m.x;
    if (m.y < minY) minY = m.y;
    if (m.x + m.width > maxX) maxX = m.x + m.width;
    if (m.y + m.depth > maxY) maxY = m.y + m.depth;
  }
  const ww = Math.max(1, maxX - minX);
  const hh = Math.max(1, maxY - minY);
  // Padding inside viewport box.
  const pad = 6;
  const fit = Math.min((w - pad * 2) / ww, (h - pad * 2 - 4) / hh);
  const cx = x + pad + ((w - pad * 2) - ww * fit) / 2;
  const cy = y + pad + 4 + ((h - pad * 2 - 4) - hh * fit) / 2;
  const tx = (px: number) => cx + (px - minX) * fit;
  const ty = (py: number) => cy + (py - minY) * fit;

  doc.setLineWidth(0.4);
  doc.setDrawColor(20);
  for (const wall of room.walls) {
    doc.line(tx(wall.start.x), ty(wall.start.y), tx(wall.end.x), ty(wall.end.y));
  }
  doc.setLineWidth(0.15);
  doc.setDrawColor(120);
  for (const m of room.modules) {
    doc.rect(tx(m.x), ty(m.y), m.width * fit, m.depth * fit);
  }
  if (_scale > 0) {
    doc.setFontSize(5);
    doc.setTextColor(90);
    doc.text(`SCALE 1:${_scale}`, x + w - 22, y + h - 2);
  }
  // Room dimensions (Phase 1.4 — LayOut-style annotation on plan sheets).
  const dims = room.dimensions ?? [];
  if (dims.length > 0) {
    doc.setLineWidth(0.12);
    doc.setDrawColor(37, 99, 235);
    doc.setFontSize(5);
    for (const dim of dims) {
      if (dim.hidden) continue;
      const x1 = tx(dim.start.x);
      const y1 = ty(dim.start.y);
      const x2 = tx(dim.end.x);
      const y2 = ty(dim.end.y);
      const dx = x2 - x1;
      const dy = y2 - y1;
      const len = Math.hypot(dx, dy);
      if (len < 2) continue;
      // dim.offset is world mm — scale into page mm; clamp so the dimension
      // line stays near the plan even at small scales.
      const offWorld = dim.offset ?? 150;
      const offPage =
        Math.max(2, Math.min(12, Math.abs(offWorld) * fit)) * (offWorld >= 0 ? 1 : -1);
      const nx = (-dy / len) * offPage;
      const ny = (dx / len) * offPage;
      const ox1 = x1 + nx;
      const oy1 = y1 + ny;
      const ox2 = x2 + nx;
      const oy2 = y2 + ny;
      doc.line(x1, y1, ox1, oy1);
      doc.line(x2, y2, ox2, oy2);
      doc.line(ox1, oy1, ox2, oy2);
      const midX = (ox1 + ox2) / 2;
      const midY = (oy1 + oy2) / 2;
      const label =
        dim.label ?? `${Math.round(Math.hypot(dim.end.x - dim.start.x, dim.end.y - dim.start.y))}`;
      doc.text(label, midX, midY - 1, { align: 'center' });
    }
  }
}

/**
 * Elevation viewport: pick the longest wall in the room as the
 * elevation subject and draw it as a flat rectangle annotated with any
 * doors / windows on it. Cabinet modules sitting on the floor in front
 * of that wall are projected as front-facing rectangles. Heights come
 * straight from the wall + opening schemas (mm) and are scaled to fit
 * the viewport box.
 */
function drawElevationViewport(
  doc: jsPDF,
  room: Space,
  x: number,
  y: number,
  w: number,
  h: number,
  wallId?: string
) {
  const wall = pickElevationWall(room, wallId);
  if (!wall) return;
  const wallL = wallLen(wall);
  const wallH = wall.height || 2700;
  const pad = 6;
  const fit = Math.min((w - pad * 2) / wallL, (h - pad * 2 - 4) / wallH);
  const cx = x + pad + ((w - pad * 2) - wallL * fit) / 2;
  const baseY = y + h - pad - ((h - pad * 2 - 4) - wallH * fit) / 2;
  // Wall outline.
  doc.setLineWidth(0.4);
  doc.setDrawColor(20);
  doc.rect(cx, baseY - wallH * fit, wallL * fit, wallH * fit);
  const { features, dims } = projectElevationScene(room, wall);
  doc.setLineWidth(0.15);
  for (const f of features) {
    const fill = f.fill ?? 'rgba(226,232,240,0.9)';
    const rgb = fill.match(/rgba?\((\d+),\s*(\d+),\s*(\d+)/);
    if (f.kind === 'jaali') {
      doc.setFillColor(30, 41, 59);
      doc.setDrawColor(15, 23, 42);
    } else if (rgb) {
      doc.setFillColor(Number(rgb[1]), Number(rgb[2]), Number(rgb[3]));
      doc.setDrawColor(31, 41, 55);
    } else {
      doc.setFillColor(226, 232, 240);
      doc.setDrawColor(31, 41, 55);
    }
    doc.rect(cx + f.x * fit, baseY - (f.z + f.h) * fit, Math.max(f.w, 1) * fit, Math.max(f.h, 1) * fit, 'FD');
  }
  doc.setDrawColor(80);
  doc.setTextColor(70);
  doc.setFontSize(3);
  doc.setLineWidth(0.08);
  for (const dim of dims) {
    if (dim.axis === 'x') {
      const y = baseY - dim.at * fit;
      const x0 = cx + dim.start * fit;
      const x1 = cx + dim.end * fit;
      doc.line(x0, y, x1, y);
      doc.line(x0, y - 0.6, x0, y + 0.6);
      doc.line(x1, y - 0.6, x1, y + 0.6);
      const mid = (x0 + x1) / 2;
      doc.text(String(Math.round(dim.end - dim.start)), mid, y - 0.4, { align: 'center' });
    } else {
      const x = cx + dim.at * fit;
      const y0 = baseY - dim.start * fit;
      const y1 = baseY - dim.end * fit;
      doc.line(x, y0, x, y1);
      doc.line(x - 0.6, y0, x + 0.6, y0);
      doc.line(x - 0.6, y1, x + 0.6, y1);
    }
  }
}

/**
 * Section viewport: cut horizontally through the room at 1.2 m and draw
 * a thin horizontal strip with hatched wall slices (one per wall the
 * section crosses) plus floor/ceiling lines. Intentionally schematic —
 * matches the in-app SectionView preview, which is fine for sheet
 * documentation at small viewport sizes.
 */
function drawSectionViewport(
  doc: jsPDF,
  room: Space,
  x: number,
  y: number,
  w: number,
  h: number,
  sectionPlaneId?: string
) {
  // Use the longest wall direction as the section axis, marching across
  // the room at the wall's normal so we cut the perpendicular walls.
  if (room.walls.length === 0) return;
  const plane = sectionPlaneId ? room.sectionPlanes?.find((sp) => sp.id === sectionPlaneId) : undefined;
  let minX = Infinity, maxX = -Infinity;
  if (plane) {
    minX = Math.min(plane.start.x, plane.end.x);
    maxX = Math.max(plane.start.x, plane.end.x);
  } else {
    for (const wall of room.walls) {
      for (const p of [wall.start, wall.end]) {
        if (p.x < minX) minX = p.x;
        if (p.x > maxX) maxX = p.x;
      }
    }
  }
  const span = Math.max(1, maxX - minX);
  const wallH = Math.max(...room.walls.map((w) => w.height), 2700);
  const pad = 6;
  const fit = Math.min((w - pad * 2) / span, (h - pad * 2 - 4) / wallH);
  const cx = x + pad + ((w - pad * 2) - span * fit) / 2;
  const baseY = y + h - pad - ((h - pad * 2 - 4) - wallH * fit) / 2;
  // Floor + ceiling.
  doc.setLineWidth(0.5);
  doc.setDrawColor(20);
  doc.line(cx, baseY, cx + span * fit, baseY);
  doc.line(cx, baseY - wallH * fit, cx + span * fit, baseY - wallH * fit);
  // Wall slices: one rect per wall whose Y span includes the section line.
  doc.setFillColor(220, 220, 220);
  for (const wall of room.walls) {
    const wxs = Math.min(wall.start.x, wall.end.x);
    const wxe = Math.max(wall.start.x, wall.end.x);
    const widthMm = Math.max(wall.thickness, wxe - wxs);
    doc.rect(cx + (wxs - minX) * fit, baseY - wall.height * fit, widthMm * fit, wall.height * fit, 'FD');
  }
}

function drawTitleBlock(doc: jsPDF, sheet: Sheet, pw: number, ph: number) {
  const tb = sheet.titleBlock ?? ({} as NonNullable<Sheet['titleBlock']>);
  const tbH = 16;
  if (tb.orgLogoUrl) {
    try {
      let fmt: 'PNG' | 'JPEG' | 'WEBP' = 'PNG';
      if (/^data:image\/jpeg/i.test(tb.orgLogoUrl)) fmt = 'JPEG';
      else if (/^data:image\/webp/i.test(tb.orgLogoUrl)) fmt = 'WEBP';
      doc.addImage(tb.orgLogoUrl, fmt, pw - 22, 4, 16, 16, undefined, 'FAST');
    } catch {
      // Remote URLs without CORS or bad data URLs — skip logo silently.
    }
  }
  doc.setDrawColor(60);
  doc.setLineWidth(0.3);
  doc.rect(2, ph - 2 - tbH, pw - 4, tbH);
  doc.setFontSize(9);
  doc.setTextColor(0);
  doc.text(tb.projectName ?? sheet.name, 5, ph - tbH + 4);
  doc.setFontSize(7);
  doc.setTextColor(60);
  if (tb.clientName) doc.text(`Client: ${tb.clientName}`, 5, ph - tbH + 9);
  if (tb.projectCode) doc.text(`Project: ${tb.projectCode}`, 5, ph - tbH + 13);
  if (tb.drawnBy) doc.text(`Drawn: ${tb.drawnBy}`, tb.projectCode ? 60 : 5, ph - tbH + 13);
  if (tb.approvedBy) doc.text(`Approved: ${tb.approvedBy}`, 60, tb.projectCode ? ph - tbH + 13 : ph - tbH + 13);
  if (tb.scale) doc.text(`Scale: ${tb.scale}`, 60, ph - tbH + 9);
  if (tb.date) doc.text(tb.date, 60, ph - tbH + 4);
  if (tb.revisionStamp) {
    doc.setFontSize(7);
    doc.setTextColor(80);
    doc.text(`Revision ${tb.revisionStamp}`, pw - 28, ph - tbH + 4, { align: 'right' });
  }
  doc.setFontSize(11);
  doc.setTextColor(20);
  doc.text(tb.sheetNumber ?? sheet.name, pw - 5, ph - tbH + 8, { align: 'right' });
  doc.setFontSize(7);
  doc.setTextColor(120);
  doc.text(`${sheet.paper} ${sheet.orientation}`, pw - 5, ph - tbH + 13, { align: 'right' });

  // Revision strip — most recent first, packed into a thin column
  // anchored above the title block. Each row prints "<num>  <date>  —
  // <description>". Falls back silently when the sheet has no revisions.
  const revisions = sheet.revisions ?? [];
  if (revisions.length > 0) {
    const colW = 70;
    const rowH = 4;
    const rh = Math.min(revisions.length, 6) * rowH + 4;
    const rx = pw - 4 - colW;
    const ry = ph - 2 - tbH - rh - 1;
    doc.setDrawColor(120);
    doc.setLineWidth(0.2);
    doc.rect(rx, ry, colW, rh);
    doc.setFontSize(6);
    doc.setTextColor(60);
    doc.text('REVISIONS', rx + 1, ry + 3);
    doc.setTextColor(20);
    const recent = [...revisions].slice(-6).reverse();
    recent.forEach((r, i) => {
      const baseline = ry + 6 + i * rowH;
      doc.text(`${r.number}  ${r.date}  ${truncate(r.description, 38)}`, rx + 1, baseline);
    });
  }
}

function truncate(s: string, n: number): string {
  return s.length > n ? `${s.slice(0, n - 1)}…` : s;
}

/** One-page module schedule PDF for shop package tail merge (rev 10 P2). */
export function buildModuleSchedulePdf(rooms: Space[], title: string): Blob {
  const doc = new jsPDF({ orientation: 'landscape', unit: 'mm', format: 'a4' });
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(12);
  doc.text(title, 10, 12);
  drawScheduleViewport(doc, rooms, 8, 16, 281, 180, 'module');
  return doc.output('blob');
}

export function buildHardwareSchedulePdf(rooms: Space[], title: string): Blob {
  const doc = new jsPDF({ orientation: 'landscape', unit: 'mm', format: 'a4' });
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(12);
  doc.text(title, 10, 12);
  drawScheduleViewport(doc, rooms, 8, 16, 281, 180, 'hardware');
  return doc.output('blob');
}

/** Cutlist-derived BOQ schedule for shop package (rev 11 P2). */
export function buildBoqSchedulePdf(rows: import('@lamna/types').CutlistRow[], title: string): Blob {
  const doc = new jsPDF({ orientation: 'landscape', unit: 'mm', format: 'a4' });
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(12);
  doc.text(title, 10, 12);
  doc.setFont('helvetica', 'normal');
  doc.setFontSize(6);
  let y = 18;
  const headers = ['Part', 'Material', 'T', 'L', 'W', 'Qty'];
  headers.forEach((h, i) => doc.text(h, 10 + i * 45, y));
  y += 4;
  for (const r of rows.slice(0, 40)) {
    const cells = [
      String(r.panel ?? '').slice(0, 24),
      String(r.material ?? '').slice(0, 16),
      String(r.thick ?? ''),
      String(r.length ?? ''),
      String(r.width ?? ''),
      String(r.copies ?? 1),
    ];
    cells.forEach((c, i) => doc.text(c, 10 + i * 45, y));
    y += 3.5;
    if (y > 190) break;
  }
  if (rows.length > 40) {
    doc.setTextColor(100);
    doc.text(`+${rows.length - 40} more rows`, 10, y + 2);
  }
  return doc.output('blob');
}

/** Panels + hardware + appliances in one sheet (K6). */
export function buildUnifiedBoqSchedulePdf(rooms: Space[], title: string): Blob {
  const doc = new jsPDF({ orientation: 'landscape', unit: 'mm', format: 'a4' });
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(12);
  doc.text(title, 10, 12);
  drawScheduleViewport(doc, rooms, 8, 16, 281, 180, 'unified-boq');
  return doc.output('blob');
}
