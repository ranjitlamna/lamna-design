import { furnitureOrderSchedule, issuedStockName, productionRoom, unresolvedHardwareMessages, type EnrichedCutlistRow } from '@lamna/parametric';
import { lightSchedule, lightSetout, lightingPlanExtents, leaderNoteLayout, angularDimensionGeometry, floorTileSetout, draftHatchSegments, draftArcSweep, draftPlanPoints, dimensionEndpoints, drawingPlanExtents, drawingUnitLabel, drawingUnitNumbers, drawingWallIndices, modulePlanCenter, falseCeilingHeightMm, falseCeilingPolygon, firstDrawingGeometryIssue, openingTag, setoutMm, wallOpeningLevels, wallLetter, wallPlanBand } from '@lamna/parametric';
import { drawShutterSetout } from './pdfShutterSetout';
import { applianceSchedule, buildApplianceSchedule, catalogFurnitureOutline, drawingSetoutDatum } from '@lamna/parametric';
import { drawAssemblyDetail, type AssemblyNotes } from './pdfAssemblyDetail';
import { cutIntervals } from './sectionCut';
import { segmentIntersectsRect, type WorldRect } from './planMarquee';
import { jsPDF } from 'jspdf';
import { doorSwingGeometry, wallLength, wallPointAtDistance, buildSchedule, schedulePageCapacity, type ScheduleRow, type ScheduleRequest, moduleCarcassCenterYMm, sectionWallCuts, elevationPaperLayout, sectionPaperLayout, workingViewScale, type PlanScaleDecision, modulePlanOutline, planDrawScale } from '@lamna/parametric';
import type { Point2D, Sheet, SheetViewport, Space, Wall } from '@lamna/types';
import { doorTypeKey, openingTypeLabel, recordOpeningTypeNumbers, windowTypeKey } from '@lamna/parametric';
import { type ElevationFeature, projectModuleToWall, pickElevationWall, projectElevationScene, wallLen } from './elevationProjection';
import { fitterIdentityLines, internalIntentLines, sectionSiteNotes, serviceLines, shutterIntentLines } from './drawingSiteNotes';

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
  const doc = buildSheetsPdfDocument([sheet], rooms);
  if (!doc) return;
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
export function buildSheetsPdfDocument(
  sheets: Sheet[], rooms: Space[],
  recordPages?: (sheet: Sheet, firstPage: number, lastPage: number) => void,
): jsPDF | null {
  if (sheets.length === 0) return null;
  rooms = recordOpeningTypeNumbers({ designName: '', rooms }).rooms;
  const viewports = sheets.flatMap(sheet => sheet.viewports);
  const ids = new Set(viewports.filter(v => ['plan', 'section', 'elevation'].includes(v.kind)).map(v => v.sourceId));
  const openingSchedules = viewports.filter(v => v.kind === 'schedule' && ['door','window','opening-setout'].includes(v.scheduleKind ?? ''));
  const issue = firstDrawingGeometryIssue(rooms.filter(r => ids.has(r.id) ||
    openingSchedules.some(v => !v.scheduleRoomIds || v.scheduleRoomIds.includes(r.id))));
  if (issue) throw Error(issue);
  let doc: jsPDF | null = null;
  const pageRanges = new Map<string, [number, number]>();
  const indices: { page: number; sheet: Sheet; width: number; height: number }[] = [];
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
    const firstPage = doc.getNumberOfPages();
    if (sheet.sheetKind === 'index') indices.push({ page: firstPage, sheet, width: pw, height: ph });
    const continuations = drawSheetPageContent(doc, sheet, rooms, pw, ph);
    drawTitleBlock(doc, sheet, pw, ph, issuedScale(sheet, rooms));
    drawAssemblyContinuations(doc, sheet, continuations, pw, ph);
    if (sheet.titleBlock?.sheetNumber) pageRanges.set(sheet.titleBlock.sheetNumber, [firstPage, doc.getNumberOfPages()]);
    recordPages?.(sheet, firstPage, doc.getNumberOfPages());
  }
  if (doc) {
    for (const index of indices) {
      doc.setPage(index.page);
      drawIndexPage(doc, index.sheet, index.width, index.height, pageRanges);
    }
    doc.setPage(doc.getNumberOfPages());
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

function drawAssemblyContinuations(doc: jsPDF, sheet: Sheet, units: AssemblyNotes[], width: number, height: number) {
  let number = 0;
  const source = sheet.titleBlock?.sheetNumber ?? sheet.name;
  const bottom = height - 54; // Keep the revision strip and title block clear.
  for (const unit of units) {
    let y = 0;
    function nextPage(title = unit.title ?? 'Cabinet assembly specifications', scale = sheet.titleBlock?.scale || 'NTS') {
      number++;
      doc.addPage([width, height], sheet.orientation === 'landscape' ? 'l' : 'p');
      doc.setDrawColor(120);
      doc.rect(2, 2, width - 4, height - 4);
      drawTitleBlock(doc, {
        ...sheet,
        titleBlock: { projectName: sheet.name, ...sheet.titleBlock, sheetNumber: source + '-C' + number, scale },
      }, width, height);
      doc.setTextColor(30);
      doc.setFont('helvetica', 'bold');
      doc.setFontSize(13);
      doc.text(title, 12, 17);
      doc.setFontSize(9);
      doc.setFont('helvetica', 'normal');
      const revision = sheet.titleBlock?.revisionStamp ? '  /  Rev ' + sheet.titleBlock.revisionStamp : '';
      const identity = doc.splitTextToSize(source + '  /  ' + unit.roomName + '  /  ' + unit.unitId + revision + '  /  ' + scale, width - 24) as string[];
      doc.text(identity, 12, 24);
      y = 30 + identity.length * 4;
      return y;
    }
    function heading(label: string) {
      doc.setFont('helvetica', 'bold');
      doc.setFontSize(10);
      doc.text(label, 12, y);
      y += 6;
      doc.setFont('helvetica', 'normal');
      doc.setFontSize(9);
    }
    if (unit.blocks.length || unit.references?.length) nextPage();
    for (const { label, entries } of unit.blocks) {
      if (y + 11 > bottom) nextPage();
      heading(label);
      for (const entry of entries) {
        for (const line of doc.splitTextToSize(entry, width - 24) as string[]) {
          if (y > bottom) {
            nextPage();
            heading(label);
          }
          doc.text(line, 12, y);
          y += 4.4;
        }
        y += 1;
      }
      y += 3;
    }
    for (const ref of unit.references ?? []) {
      if (y + 60 > bottom) nextPage();
      y = drawSiteReference(doc, ref, 12, y + 4, Math.min(125, width - 24), bottom) ?? y;
    }
    for (const { ref, part } of unit.shutterDetails ?? []) {
      drawShutterSetout(doc, part, ref, width, height, nextPage);
    }
  }
}

function drawSheetPageContent(doc: jsPDF, sheet: Sheet, rooms: Space[], pw: number, ph: number) {
  doc.setDrawColor(120);
  doc.setLineWidth(0.2);
  doc.rect(2, 2, pw - 4, ph - 4);
  const continuations: AssemblyNotes[] = [];
  if (sheet.sheetKind === 'cover') {
    drawCoverPage(doc, sheet, pw, ph);
    return continuations;
  }
  if (sheet.sheetKind === 'index') return continuations;
  if (sheet.sheetKind === 'exceptions') {
    drawIndexPage(doc, sheet, pw, ph);
    return continuations;
  }
  for (const v of sheet.viewports) {
    const notes = paintViewport(doc, rooms, v);
    if (notes) continuations.push(notes);
  }
  paintSheetSymbols(doc, sheet, pw, ph);
  return continuations;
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

function drawIndexPage(doc: jsPDF, sheet: Sheet, pw: number, ph: number, ranges?: Map<string, [number, number]>) {
  const rows = sheet.indexRows ?? [];
  const exceptions = sheet.sheetKind === 'exceptions';
  const tbH = 16;
  let y = 14;
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(14);
  doc.setTextColor(20);
  doc.text(sheet.sheetKind === 'exceptions' ? 'Exception register' : 'Sheet index', 8, y);
  y += 8;
  doc.setFontSize(8);
  doc.setTextColor(80);
  doc.text(exceptions ? 'Item' : 'Sheet no.', 8, y);
  doc.text(exceptions ? 'Issue' : 'Title', 38, y);
  if (ranges) doc.text('PDF pages', pw - 10, y, { align: 'right' });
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
    const lines: string[] = exceptions ? doc.splitTextToSize(row.title, pw - 50) : [truncate(row.title, 72)];
    doc.text(lines, 38, y);
    const range = ranges?.get(row.sheetNumber);
    if (range) doc.text(range[0] === range[1] ? String(range[0]) : range.join(' - '), pw - 10, y, { align: 'right' });
    y += lineH * lines.length;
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
    if (room) drawPlanViewport(doc, room, x, y, v.width, v.height, v.scale ?? 50, rooms, v.lightingPlan);
  } else if (v.kind === 'elevation') {
    const room = rooms.find((r) => r.id === v.sourceId);
    if (room) return drawElevationViewport(doc, room, x, y, v.width, v.height, v.wallId, v.scale ?? 50);
  } else if (v.kind === 'section') {
    const room = rooms.find((r) => r.id === v.sourceId);
    if (room) return drawSectionViewport(doc, room, x, y, v.width, v.height, v.sectionPlaneId, v.scale);
  } else if (v.kind === 'assembly') {
    const room = rooms.find(room => room.id === v.sourceId);
    const mod = room?.modules.find(mod => mod.id === v.moduleId);
    if (room && mod) return drawAssemblyDetail(doc, room, mod, v);
    else doc.text('Assembly source unavailable', x + 6, y + 15);
  } else if (v.kind === 'schedule') {
    const sk = v.scheduleKind;
    if (sk) {
      const selected = v.scheduleRoomIds ? rooms.filter(room => v.scheduleRoomIds!.includes(room.id)) : rooms;
      const rows = sk === 'furniture-order' ? furnitureOrderSchedule(selected, rooms) : sk === 'light' ? lightSchedule(selected, rooms) : sk === 'appliance' ? applianceSchedule(selected, rooms) : buildSchedule({ kind: sk, rooms: selected, methodSettings: v.scheduleMethodSettings, stockSelections: v.scheduleStockSelections });
      drawScheduleRows(doc, rows, x, y, v.width, v.height, v.scheduleRowOffset ?? 0, v.scheduleRowOffset !== undefined);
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

function drawScheduleRows(
  doc: jsPDF, rows: ScheduleRow[], x: number, y: number, w: number, h: number,
  offset: number, paginated: boolean
) {
  const capacity = schedulePageCapacity(h);
  const page = rows.slice(offset, offset + capacity);
  const keys = [...new Set(rows.flatMap(row => row.cells.map(cell => cell.key)))];
  // A cabinet is identified on site by its room and assembly mark. Its
  // position in a filtered schedule changes when the designer removes a row.
  const showTag = !keys.includes('Project / material ID') && (!keys.includes('Assembly') || !keys.includes('Room'));
  const headers = showTag ? ['Tag', ...keys] : keys;
  const x0 = x + 3;
  let cy = y + 11;
  doc.setFont('helvetica', 'normal');
  doc.setFontSize(7.5);
  doc.setTextColor(30);
  // Keep placement consistent across pages and allocate room for names and
  // material descriptions before squeezing them into numeric-width columns.
  const contentWidth = w - 6;
  const nominalWidth = contentWidth / headers.length;
  const desiredWidths = new Map(headers.map(key => [key, doc.getTextWidth(key) + 5]));
  const measure = (key: string, value: string) => {
    const preferred = Math.min(nominalWidth * 3, doc.getTextWidth(value) + 5);
    if (preferred > (desiredWidths.get(key) ?? 0)) desiredWidths.set(key, preferred);
  };
  for (const row of rows) {
    if (showTag) measure('Tag', row.tag);
    for (const cell of row.cells) measure(cell.key, String(cell.value));
  }
  const desiredTotal = headers.reduce((sum, key) => sum + desiredWidths.get(key)!, 0);
  const colWidths = headers.map(key => desiredTotal > contentWidth
    ? nominalWidth * 0.32 + contentWidth * 0.68 * desiredWidths.get(key)! / desiredTotal
    : desiredWidths.get(key)! + (contentWidth - desiredTotal) / headers.length);
  const offsets: number[] = [];
  let left = x0;
  for (const width of colWidths) {
    offsets.push(left);
    left += width;
  }
  const cellText = (str: string, col: number) => {
    const available = Math.max(1, colWidths[col]! - 2.5);
    doc.text(str, offsets[col]!, cy, { horizontalScale: Math.min(1, available / (doc.getTextWidth(str) || 1)) });
  };
  if (!page.length) { doc.text('No rows', x0, cy); return; }
  doc.setFont('helvetica', 'bold');
  headers.forEach(cellText);
  doc.setDrawColor(175);
  doc.setLineWidth(0.15);
  doc.line(x0, cy + 1.3, x0 + contentWidth, cy + 1.3);
  doc.setFont('helvetica', 'normal');
  for (const row of page) {
    cy += 4.5;
    if (showTag) cellText(row.tag, 0);
    const values = new Map(row.cells.map(c => [c.key, String(c.value)]));
    keys.forEach((key, i) => cellText(values.get(key) ?? '', i + Number(showTag)));
  }
  cy = y + h - 4;
  doc.setFontSize(7);
  const end = offset + page.length;
  const footer = !paginated && end < rows.length
    ? `Showing ${end} of ${rows.length} rows. Export the complete schedule or regenerate the sheet set.`
    : `Rows ${offset + 1}–${end} of ${rows.length}`;
  doc.text(footer, x0, cy);
  if (end === rows.length && keys.includes('Qty')) {
    const qty = rows.reduce((sum, row) => sum + Number(row.cells.find(c => c.key === 'Qty')?.value ?? 0), 0);
    doc.text(`Total quantity: ${qty}`, x + w - 3, cy, { align: 'right' });
  }
}

function drawPlanViewport(
  doc: jsPDF,
  room: Space,
  x: number,
  y: number,
  w: number,
  h: number,
  scale: number,
  rooms: Space[],
  lightingPlan = false
) {
  const lightingRooms = lightingPlan ? rooms : undefined;
  const extents = lightingRooms ? lightingPlanExtents(room) : drawingPlanExtents(room);
  const decision = planDrawScale({
    worldWidthMm: extents.width,
    worldHeightMm: extents.height,
    viewWidthMm: w,
    viewHeightMm: h,
    requestedScale: scale,
  });
  const fit = decision.mmPerWorldMm;
  const drawnW = extents.width * fit;
  const drawnH = extents.height * fit;
  const cx = x + (w - drawnW) / 2;
  const cy = y + 4 + (h - 4 - drawnH) / 2;
  const tx = (px: number) => cx + (px - extents.minX) * fit;
  const ty = (py: number) => cy + (py - extents.minY) * fit;

  doc.setFontSize(6);
  doc.setTextColor(40);
  const tileNotes: WorldRect[] = [];
  for (const tile of lightingRooms ? [] : room.floorTilings ?? []) {
    if (tile.hidden) continue;
    const layout = floorTileSetout(tile);
    doc.saveGraphicsState();
    doc.setDrawColor('#6c737a'); doc.setLineWidth(0.12);
    for (const [a,b] of layout.lines) doc.line(tx(a.x),ty(a.y),tx(b.x),ty(b.y));
    tile.polygon.forEach((a,i) => {
      const b = tile.polygon[(i+1)%tile.polygon.length]!;
      doc.line(tx(a.x),ty(a.y),tx(b.x),ty(b.y));
    });
    const p = tile.polygon[0]!;
    doc.setFontSize(6); doc.setTextColor(50);
    const px = tx(p.x), py = ty(p.y);
    const textLines = [layout.spec, layout.detail].flatMap(text => doc.splitTextToSize(text, Math.min(71, w - 4)) as string[]);
    const noteWidth = Math.max(...textLines.map(text => doc.getTextWidth(text))) + 1;
    const noteHeight = textLines.length * 2.65 + 1;
    const left = Math.min(x + w - noteWidth - 2, Math.max(x + 2, px));
    const noteFits = (box: WorldRect) => box.minY >= y + 5 && box.maxY <= y + h - 3
      && !tileNotes.some(used => used.maxX >= box.minX && used.minX <= box.maxX
        && used.maxY >= box.minY && used.minY <= box.maxY);
    const candidates = Array.from({ length: 12 }, (_, row) => [
      Math.min(py, cy) - 4 - (row + 1) * noteHeight,
      Math.max(py, cy + drawnH) + 5 + row * noteHeight,
    ]).flat().map(top => ({ minX: left, maxX: left + noteWidth, minY: top, maxY: top + noteHeight }));
    const box = candidates.find(noteFits) ?? {
      minX: left, maxX: left + noteWidth, minY: Math.max(y + 5, py - noteHeight - 4),
      maxY: Math.max(y + 5, py - noteHeight - 4) + noteHeight,
    };
    const above = box.maxY < py;
    const anchor = tile.polygon.reduce((best, point) => {
      const distance = (above ? point.y - best.y : best.y - point.y);
      return distance < 0 || (distance === 0 && Math.abs(tx(point.x) - left) < Math.abs(tx(best.x) - left))
        ? point : best;
    }, p);
    const shelf = above ? box.maxY : box.minY;
    const ax = tx(anchor.x);
    doc.line(ax, ty(anchor.y), Math.min(box.maxX, Math.max(box.minX, ax)), shelf);
    doc.text(textLines, box.minX, box.minY + 2.2);
    tileNotes.push(box);
    doc.restoreGraphicsState();
  }
  const indices = drawingWallIndices(room.walls);
  doc.setFontSize(5);
  const dimensions = (room.dimensions ?? []).flatMap(dim => {
    const line = !dim.hidden && dimensionEndpoints(dim);
    if (!line) return [];
    const ax = tx(line.start.x), ay = ty(line.start.y), bx = tx(line.end.x), by = ty(line.end.y);
    const segments: [number, number, number, number][] = [
      [tx(dim.start.x), ty(dim.start.y), ax, ay], [tx(dim.end.x), ty(dim.end.y), bx, by], [ax, ay, bx, by],
    ];
    const text = dim.label ?? String(Math.round(line.length));
    const px = (ax + bx) / 2, py = (ay + by) / 2 - 1;
    const halfWidth = doc.getTextWidth(text) / 2 + 0.4;
    const box = { minX: px - halfWidth, maxX: px + halfWidth, minY: py - 1.8, maxY: py + 0.5 };
    return [{ text, px, py, box, segments }];
  });
  doc.setFontSize(6);
  const occupied: WorldRect[] = [...tileNotes, ...dimensions.map(d => d.box)];
  const sideLabels = { left: [] as number[], right: [] as number[] };
  const placeOpeningLabel = (text: string, px: number, py: number): boolean => {
    const left = px < cx + drawnW / 2;
    const edge = left ? cx : cx + drawnW;
    const gap = left ? edge - x : x + w - edge;
    if (Math.abs(px - edge) > 14 || gap < doc.getTextWidth(text) + 5) {
      const side = py < cy + drawnH / 2 ? -1 : 1;
      const half = doc.getTextWidth(text) / 2 + 0.5;
      for (const rise of [4, 8, 12, 16]) {
        for (const shift of [0, half, -half]) {
          const lx = px + shift, ly = py + side * rise;
          const box = { minX: lx - half, maxX: lx + half, minY: ly - 2.2, maxY: ly + 0.5 };
          const leaderEnd = ly + (side < 0 ? 0.7 : -2.4);
          if (box.minX < x || box.maxX > x + w || box.minY < y + 4 || box.maxY > y + h - 3 ||
            occupied.some(b => (b.maxX >= box.minX && b.minX <= box.maxX && b.maxY >= box.minY && b.minY <= box.maxY)
              || segmentIntersectsRect(px, py, lx, leaderEnd, b))) continue;
          doc.line(px, py, lx, leaderEnd);
          doc.text(text, lx, ly, { align: 'center' });
          occupied.push(box);
          return true;
        }
      }
      return false;
    }
    const used = left ? sideLabels.left : sideLabels.right;
    const labelX = edge + (left ? -3 : 3);
    const usable = (n: number) => n > y + 5 && n < y + h - 3 && used.every(old => Math.abs(old - n) >= 3)
      && !occupied.some(box => segmentIntersectsRect(px, py, labelX, n - 0.6, box));
    let labelY = py - 2;
    for (let i = 0; !usable(labelY) && i < used.length + 6; i++) {
      const step = 3.5 * (i + 1);
      labelY = usable(py - step) ? py - step : py + step;
    }
    if (!usable(labelY)) return false;
    used.push(labelY);
    doc.setLineWidth(0.12);
    doc.line(px, py, labelX, labelY - 0.6);
    doc.text(text, labelX + (left ? -0.7 : 0.7), labelY, { align: left ? 'right' : 'left' });
    return true;
  };
  room.walls.forEach(wall => {
    const at = drawWallWithOpenings(doc, wall, room, tx, ty, placeOpeningLabel);
    const { x: mx, y: my } = at;
    const mark = wallLetter(indices.get(wall.id)!);
    const markWidth = doc.getTextWidth(mark);
    const nx = Math.sin(at.tangent), ny = -Math.cos(at.tangent);
    const exterior = (tx(mx) - cx - drawnW / 2) * nx + (ty(my) - cy - drawnH / 2) * ny >= 0 ? 1 : -1;
    const clearance = wall.thickness * fit / 2 + 3.5;
    const candidates = [0, 3, -3, 6, -6].flatMap(along => [1, -1].map(side => {
      const px = tx(mx) + exterior * side * clearance * nx + along * Math.cos(at.tangent);
      const py = ty(my) + exterior * side * clearance * ny + along * Math.sin(at.tangent);
      const box = { minX: px - markWidth / 2 - 0.6, maxX: px + markWidth / 2 + 0.6, minY: py - 2.2, maxY: py + 0.6 };
      return { px, py, box };
    }));
    const position = candidates.find(({ box }) => box.minX > x && box.maxX < x + w && box.minY > y && box.maxY < y + h
      && !occupied.some(b => b.maxX >= box.minX && b.minX <= box.maxX && b.maxY >= box.minY && b.minY <= box.maxY)
      && !dimensions.some(d => d.segments.some(segment => segmentIntersectsRect(...segment, box)))) ?? candidates[0]!;
    doc.text(mark, position.px, position.py, { align: 'center' });
    occupied.push(position.box);
    const hasOpening = [...(room.doors ?? []), ...(room.windows ?? [])].some(o => !o.hidden && o.wallId === wall.id);
    if (hasOpening) {
      const vx = Math.cos(at.tangent), vy = Math.sin(at.tangent);
      const tipX = tx(mx) + vy * 3, tipY = ty(my) - vx * 3;
      doc.setLineWidth(0.16);
      doc.line(tipX - vx * 3.2, tipY - vy * 3.2, tipX, tipY);
      doc.line(tipX, tipY, tipX - vx - vy * 0.55, tipY - vy + vx * 0.55);
      doc.line(tipX, tipY, tipX - vx + vy * 0.55, tipY - vy - vx * 0.55);
    }
  });
  doc.setLineWidth(0.15);
  doc.setDrawColor(120);
  if (lightingRooms) {
    const { datum, datumName, fixtures } = lightSetout(room, lightingRooms);
    doc.setDrawColor(35, 70, 100); doc.setTextColor(35, 70, 100);
    doc.line(tx(datum.x) - 2, ty(datum.y), tx(datum.x) + 2, ty(datum.y));
    doc.line(tx(datum.x), ty(datum.y) - 2, tx(datum.x), ty(datum.y) + 2);
    doc.text('D', tx(datum.x) - 1, ty(datum.y) - 2);
    for (const { fixture: f, tag, halfWidth: w, halfHeight: h, linear, angle, heads } of fixtures) {
      if (linear) {
        const corners = [[-w, -h], [w, -h], [w, h], [-w, h]].map(([px, py]) => [
          tx(f.x + px! * Math.cos(angle) - py! * Math.sin(angle)),
          ty(f.y + px! * Math.sin(angle) + py! * Math.cos(angle)),
        ] as const);
        corners.forEach(([cx, cy], i) => {
          const [nx, ny] = corners[(i + 1) % corners.length]!;
          doc.line(cx, cy, nx, ny);
        });
        heads.forEach(head => doc.circle(tx(f.x + head.x), ty(f.y + head.y), 20 * fit));
      }
      else doc.circle(tx(f.x), ty(f.y), w * fit);
      doc.line(tx(f.x - 45), ty(f.y), tx(f.x + 45), ty(f.y));
      doc.line(tx(f.x), ty(f.y - 45), tx(f.x), ty(f.y + 45));
      doc.text(tag, tx(f.x + w + 65), ty(f.y));
    }
    doc.text('D = ' + datumName + (room.setoutDatum || !room.walls.length ? '' : ' centreline') + '. From D: +X right, +Y down. Z above model floor. Dimensions in mm.', x + 2, y + 9);
    doc.text(decision.notation, x + 2, y + h - 2);
    if (decision.fitsRequestedScale) drawScaleBar(doc, x + 2, y + h - 7, fit);
    return;
  }
  const trace = (ring: Point2D[]) => ring.forEach((a, i) => {
    const b = ring[(i + 1) % ring.length]!;
    doc.line(tx(a.x), ty(a.y), tx(b.x), ty(b.y));
  });
  const drawArc = (d: Parameters<typeof draftArcSweep>[0]) => {
    const sweep = draftArcSweep(d) * Math.PI / 180;
    const count = Math.ceil(sweep / (Math.PI / 2));
    const radius = d.radius * fit;
    const start = d.startAngle * Math.PI / 180;
    const curves: number[][] = [];
    for (let i = 0; i < count; i++) {
      const angle = start + sweep * i / count, end = start + sweep * (i + 1) / count;
      const k = 4 / 3 * Math.tan((end - angle) / 4) * radius;
      const dx = radius * (Math.cos(end) - Math.cos(angle)), dy = radius * (Math.sin(end) - Math.sin(angle));
      curves.push([-k * Math.sin(angle), k * Math.cos(angle), dx + k * Math.sin(end), dy - k * Math.cos(end), dx, dy]);
    }
    if (count) doc.lines(curves, tx(d.center.x) + radius * Math.cos(start), ty(d.center.y) + radius * Math.sin(start));
  };
  for (const d of room.drafts ?? []) {
    if (d.hidden) continue;
    doc.saveGraphicsState();
    doc.setDrawColor(d.color ?? '#475569');
    doc.setLineWidth(d.lineWidth ?? 0.18);
    const dash = (d.dash ?? '').split(/[ ,]+/).map(Number).filter(n => n > 0 && Number.isFinite(n));
    doc.setLineDashPattern(dash, 0);
    if (d.kind === 'circle') {
      if (d.fill) doc.setFillColor(d.fill);
      doc.circle(tx(d.center.x), ty(d.center.y), d.radius * fit, d.fill ? 'FD' : 'S');
    } else if (d.kind === 'arc') {
      drawArc(d);
    } else {
      const points = draftPlanPoints(d);
      const closed = d.kind !== 'line' && !!d.closed;
      const fill = d.kind === 'polyline' && closed && d.hatch?.pattern === 'solid' && d.hatch;
      if (fill) doc.setFillColor(fill.color ?? d.color ?? '#475569');
      if (fill) doc.setGState(doc.GState({ opacity: fill.opacity ?? 0.3 }));
      const lines = points.slice(1).map((p, i) => [(p.x - points[i]!.x) * fit, (p.y - points[i]!.y) * fit]);
      doc.lines(lines, tx(points[0]!.x), ty(points[0]!.y), [1, 1], fill ? 'FD' : 'S', closed);
      if (d.kind === 'polyline' && d.hatch && d.hatch.pattern !== 'solid') {
        doc.setDrawColor(d.hatch.color ?? d.color ?? '#475569');
        doc.setGState(doc.GState({ 'stroke-opacity': d.hatch.opacity ?? 0.7 }));
        doc.setLineWidth(Math.max(0.09, (d.lineWidth ?? 0.35) / 3));
        doc.setLineDashPattern([], 0);
        for (const [a,b] of draftHatchSegments(d)) doc.line(tx(a.x), ty(a.y), tx(b.x), ty(b.y));
      }
    }
    doc.restoreGraphicsState();
  }
  const unitMarks: UnitMark[] = [];
  const numbers = drawingUnitNumbers(room);
  room.modules.forEach(m => {
    if (m.hidden) return;
    trace(modulePlanOutline(m));
    if (m.type !== 'massing') {
      const centre = modulePlanCenter(m);
      unitMarks.push({ number: numbers.get(m.id)!, x: tx(centre.x), y: ty(centre.y) });
    }
  });
  const tops = room.worktops?.filter(top => !top.hidden) ?? [];
  if (tops.length) {
    doc.setDrawColor(0, 89, 84);
    doc.setLineWidth(0.23);
    doc.setLineDashPattern([1.1, 0.45], 0);
    for (const top of tops) {
      trace(top.polygon);
      for (const hole of top.cutouts ?? []) trace(hole);
    }
    doc.line(x + 24, y + h - 2.5, x + 32, y + h - 2.5);
    doc.setLineDashPattern([], 0);
    doc.setFontSize(5);
    doc.text('Worktop and cutouts', x + 33, y + h - 2);
  }
  doc.saveGraphicsState();
  doc.setDrawColor(92, 67, 120);
  doc.setLineWidth(0.24);
  for (const item of room.decor ?? []) trace(catalogFurnitureOutline(item));
  doc.restoreGraphicsState();
  const furnishings = buildApplianceSchedule([room], rooms);
  if (furnishings.length) {
    const { datum, datumName } = drawingSetoutDatum(room);
    unitMarks.push({ label: 'P0', x: tx(datum.x), y: ty(datum.y), setout: true });
    doc.saveGraphicsState();
    doc.setFontSize(6.5);
    doc.setTextColor(57, 52, 98);
    const legend = 'P0 = ' + datumName + '. Set out to centre crosses. From P0: +X right, +Y down the plan (mm).';
    doc.text(legend, x + 2, y + 9, { horizontalScale: Math.min(1, (w - 4) / doc.getTextWidth(legend)) });
    doc.restoreGraphicsState();
  }
  for (const item of furnishings) {
    unitMarks.push({ label: item.tag, x: tx(item.xMm), y: ty(item.yMm), setout: true });
  }
  drawUnitMarks(doc, unitMarks, x, y, w, h, box =>
    occupied.some(label => box.minX < label.maxX && box.maxX > label.minX && box.minY < label.maxY && box.maxY > label.minY) ||
    dimensions.some(dim => dim.segments.some(segment => segmentIntersectsRect(...segment, box))));
  doc.saveGraphicsState();
  doc.setDrawColor(14, 92, 103);
  doc.setTextColor(14, 92, 103);
  doc.setLineWidth(0.23);
  doc.setFontSize(7);
  for (const [index, plane] of (room.sectionPlanes ?? []).entries()) {
    if (plane.hidden) continue;
    const ax = tx(plane.start.x), ay = ty(plane.start.y);
    const bx = tx(plane.end.x), by = ty(plane.end.y);
    const length = Math.hypot(bx - ax, by - ay);
    if (length < 0.1) continue;
    const dx = (bx - ax) / length, dy = (by - ay) / length;
    const side = plane.viewDirection === 'right' ? 1 : -1;
    const nx = dy * side, ny = -dx * side;
    doc.setLineDashPattern([2, 0.8], 0);
    doc.line(ax, ay, bx, by);
    doc.setLineDashPattern([], 0);
    for (const [px, py] of [[ax, ay], [bx, by]] as const) {
      doc.line(px + nx * 3, py + ny * 3, px, py);
      doc.line(px, py, px + nx + dx * 0.55, py + ny + dy * 0.55);
      doc.line(px, py, px + nx - dx * 0.55, py + ny - dy * 0.55);
    }
    doc.text('S' + (index + 1), ax + 3.5 * nx, ay + 3.5 * ny, { align: nx < 0 ? 'right' : 'left' });
  }
  doc.restoreGraphicsState();
  doc.setFontSize(5);
  doc.setTextColor(90);
  doc.text(decision.notation, x + 2, y + h - 2);
  if (decision.fitsRequestedScale) drawScaleBar(doc, x + 2, y + h - 7, fit);
  const hiddenUnits = room.modules.filter(mod => mod.hidden && mod.type !== 'massing');
  if (hiddenUnits.length) {
    const qty = hiddenUnits.reduce((sum, mod) => sum + (mod.orderQuantity ?? 1), 0);
    const note = 'Hidden on plan: order quantity ' + qty + '. See module schedule and assembly sheets.';
    doc.text(note, x + w - 2, y + h - 2, { align: 'right',
      horizontalScale: Math.min(1, w * 0.65 / doc.getTextWidth(note)) });
  }
  // Room dimensions (Phase 1.4 — LayOut-style annotation on plan sheets).
  if (dimensions.length > 0) {
    doc.setLineWidth(0.12);
    doc.setDrawColor(37, 99, 235);
    doc.setFontSize(5);
    for (const dim of dimensions) {
      for (const segment of dim.segments) doc.line(...segment);
      doc.text(dim.text, dim.px, dim.py, { align: 'center' });
    }
  }
  for (const note of room.leaders ?? []) {
    if (note.hidden) continue;
    const { left, right, lines, box } = leaderNoteLayout(note);
    doc.saveGraphicsState();
    doc.setDrawColor(30, 41, 59); doc.setTextColor(30, 41, 59); doc.setFillColor(30, 41, 59);
    doc.setLineWidth(0.15);
    doc.line(tx(note.anchor.x), ty(note.anchor.y), tx(note.textPos.x), ty(note.textPos.y));
    doc.triangle(tx(note.anchor.x), ty(note.anchor.y), tx(left.x), ty(left.y), tx(right.x), ty(right.y), 'F');
    doc.setFillColor(255, 255, 255);
    doc.rect(tx(box.x), ty(box.y), box.width * fit, box.height * fit, 'FD');
    doc.setFont('courier', 'normal'); doc.setFontSize(110 * fit * 72 / 25.4);
    lines.forEach((line, index) => doc.text(line, tx(note.textPos.x), ty(note.textPos.y + 30 + 132 * index)));
    doc.restoreGraphicsState();
  }
  for (const dim of room.angularDims ?? []) {
    if (dim.hidden) continue;
    const { arc, labelPoint, text, defined } = angularDimensionGeometry(dim);
    if (!defined) continue;
    doc.setLineWidth(0.12);
    doc.setDrawColor(71, 85, 105);
    doc.setTextColor(30, 41, 59);
    doc.setFontSize(5);
    for (const leg of [dim.from, dim.to]) doc.line(tx(dim.vertex.x), ty(dim.vertex.y), tx(leg.x), ty(leg.y));
    drawArc(arc);
    doc.text(text, tx(labelPoint.x), ty(labelPoint.y), { align: 'center' });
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
function drawNoteStack(doc: jsPDF, lines: string[], x: number, y: number, width = 84, maxHeight = 144) {
  doc.setFontSize(7);
  doc.setTextColor(40);
  const sign = lines.find(line => line.startsWith('Fitter sign-off'));
  const body = lines.filter(line => !line.startsWith('Fitter sign-off'));
  const step = 3.4;
  const rows = body.map(line => doc.splitTextToSize(line, width) as string[]);
  const limit = Math.max(0, Math.floor(maxHeight / step) - (sign ? 1 : 0));
  const overflow = rows.reduce((n, group) => n + group.length, 0) > limit;
  const visible: string[] = [];
  let i = 0;
  for (; i < rows.length; i++) {
    if (visible.length + rows[i]!.length > limit - Number(overflow)) break;
    visible.push(...rows[i]!);
  }
  if (overflow && limit) visible.push('See continuation sheet.');
  if (sign) visible.push(sign);
  visible.forEach((line, i) => doc.text(line, x, y + i * step));
  return { entries: body.slice(i), nextY: y + visible.length * step + 3 };
}

type UnitMark = ({ number: number } | { label: string }) & { x: number; y: number; setout?: boolean };

/** Place a keyed mark at the projected cabinet, moving colliding labels onto leaders. */
function drawUnitMarks(doc: jsPDF, marks: UnitMark[], x: number, y: number, w: number, h: number, obstructed?: (box: WorldRect) => boolean) {
  const used: Array<{ x: number; y: number; radius: number }> = [];
  const anchors = marks.filter(mark => mark.setout);
  if (anchors.length) {
    doc.setDrawColor(57, 52, 98);
    doc.setLineWidth(0.24);
    for (const anchor of anchors) {
      doc.line(anchor.x - 1.4, anchor.y, anchor.x + 1.4, anchor.y);
      doc.line(anchor.x, anchor.y - 1.4, anchor.x, anchor.y + 1.4);
    }
  }
  doc.setLineWidth(0.16);
  doc.setDrawColor(25, 82, 83);
  doc.setTextColor(25, 65, 70);
  doc.setFontSize(7);
  for (const mark of marks) {
    const tag = 'label' in mark ? mark.label : String(mark.number).padStart(2, '0');
    const radius = Math.max(2.35, doc.getTextWidth(tag) / 2 + 0.65);
    let px = mark.x, py = mark.y;
    const free = (a: number, b: number) => a >= x + radius && a <= x + w - radius && b >= y + radius && b <= y + h - radius
      && used.every(l => Math.hypot(a - l.x, b - l.y) > radius + l.radius + 0.35)
      && anchors.every(p => Math.hypot(a - p.x, b - p.y) > radius + 1.5)
      && !obstructed?.({ minX: a - radius, minY: b - radius, maxX: a + radius, maxY: b + radius });
    if (!free(px, py)) {
      let found = false;
      for (let ring = 1; ring <= Math.ceil(Math.hypot(w, h) / 6) && !found; ring++) {
        for (let pos = 0; pos < 8 * ring; pos++) {
          const angle = 2 * Math.PI * pos / (8 * ring);
          px = mark.x + Math.cos(angle) * 6 * ring;
          py = mark.y + Math.sin(angle) * 6 * ring;
          if (free(px, py)) { found = true; break; }
        }
      }
      if (!found) continue;
      doc.line(mark.x, mark.y, px, py);
    }
    used.push({ x: px, y: py, radius });
    // PDF text also changes the non-stroking colour used by the following circle.
    doc.setFillColor(255, 255, 255);
    doc.circle(px, py, radius, 'FD');
    doc.text(tag, px, py + 0.8, { align: 'center' });
  }
}

type DrawingReference = NonNullable<AssemblyNotes['references']>[number];

function drawSiteReference(doc: jsPDF, ref: DrawingReference, x: number, top: number, width: number, bottom: number) {
  doc.setFontSize(8);
  doc.setTextColor(30);
  const caption = doc.splitTextToSize(ref.label + ' / ' + (ref.image.caption || 'Site reference'), width) as string[];
  const available = Math.min(45, bottom - top - caption.length * 3.5 - 3);
  if (available < 24) return undefined;
  try {
    const props = doc.getImageProperties(ref.image.jpeg);
    const fit = Math.min(width / props.width, available / props.height);
    doc.addImage(ref.image.jpeg, 'JPEG', x, top, props.width * fit, props.height * fit);
    top += props.height * fit + 3.5;
    doc.text(caption, x, top);
  } catch {
    doc.text([...caption, 'Reference image unavailable'], x, top + 3.5);
    top += 7;
  }
  return top + caption.length * 3.5 + 4;
}

function drawElevationFeature(doc: jsPDF, f: ElevationFeature, cx: number, baseY: number, fit: number) {
  if (!f.path?.length) {
    doc.rect(cx + f.x * fit, baseY - (f.z + f.h) * fit, Math.max(f.w, 1) * fit, Math.max(f.h, 1) * fit, 'FD');
    return;
  }
  const pts = f.path;
  doc.saveGraphicsState();
  if (f.kind === 'inlay') doc.setDrawColor(0, 90, 87);
  else {
    doc.setDrawColor(65);
    doc.setLineWidth(Math.max(0.1, (f.strokeMm ?? 1) * fit));
  }
  const segments = pts.slice(1).map(([x,z], i) => [(x - pts[i]![0]) * fit, (pts[i]![1] - z) * fit]);
  doc.lines(segments, cx + pts[0]![0] * fit, baseY - pts[0]![1] * fit, [1,1], 'S', f.kind === 'inlay');
  doc.restoreGraphicsState();
}

function drawElevationViewport(
  doc: jsPDF,
  room: Space,
  x: number,
  y: number,
  w: number,
  h: number,
  wallId?: string,
  scale = 50
) {
  const wall = pickElevationWall(room, wallId);
  if (!wall) {
    if (wallId) {
      doc.setTextColor(145, 52, 38);
      doc.setFontSize(9);
      doc.text('Elevation wall missing - select a wall before issue.', x + 3, y + 8);
    }
    return;
  }
  const wallL = wallLen(wall);
  const wallH = wall.height || 2700;
  const { decision, notesWidth, bandHeight } = elevationPaperLayout(wall, w, h, scale);
  const fit = decision.mmPerWorldMm;
  const cx = x + (w - wallL * fit) / 2;
  const usableTop = y + 8;
  const notes: AssemblyNotes = { title: 'Wall elevation specifications', unitId: 'Wall ' + wallLetter(drawingWallIndices(room.walls).get(wall.id)!), roomName: room.name, blocks: [], references: [] };
  const numbers = drawingUnitNumbers(room);
  const references: DrawingReference[] = room.modules.flatMap(m =>
    m.installationImage && projectModuleToWall(m, wall) ? [{ label: drawingUnitLabel(numbers.get(m.id)!), image: m.installationImage }] : []);
  if (bandHeight !== undefined) {
    const half = bandHeight;
    const closed = paintElevationBand(doc, room, wall, x, usableTop, w, half, decision, notesWidth, 'Shutter', (f) =>
      f.role === 'shutter' || f.role === 'drawer-front' || f.kind === 'inlay' || f.kind === 'opening' || f.kind === 'groove' || f.kind === 'profile' || f.kind === 'jaali',
    );
    const internal = paintElevationBand(doc, room, wall, x, usableTop + half + 4, w, half, decision, notesWidth, 'Internal', (f) =>
      f.role !== 'shutter' && f.role !== 'drawer-front' && f.kind !== 'inlay' && f.kind !== 'groove' && f.kind !== 'profile',
    );
    if (closed.entries.length) notes.blocks.push({ label: 'Shutter elevation', entries: closed.entries });
    if (internal.entries.length) notes.blocks.push({ label: 'Internal elevation', entries: internal.entries });
    let nextY = internal.nextY;
    for (const ref of references) {
      const after = drawSiteReference(doc, ref, x + 2, nextY, notesWidth - 5, usableTop + half * 2 + 2);
      if (after === undefined) notes.references!.push(ref);
      else nextY = after;
    }
    return notes.blocks.length || notes.references!.length ? notes : undefined;
  }
  const baseY = y + h - (h - wallH * fit) / 2;
  doc.setFontSize(5);
  doc.setTextColor(90);
  doc.text(decision.notation, x + 2, y + h - 2);
  if (decision.fitsRequestedScale) drawScaleBar(doc, x + 2, y + h - 7, fit);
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
    drawElevationFeature(doc, f, cx, baseY, fit);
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
  drawElevationUnitMarks(doc, room, wall, cx, baseY, fit, x, y, w, h);
  doc.setFontSize(7);
  doc.text('Unit specifications follow.', x + 2, y + 9);
  notes.blocks.push({ label: 'Shutter elevation', entries: [...fitterIdentityLines(room, wall), ...shutterIntentLines(room, wall), ...serviceLines(room)] },
    { label: 'Internal elevation', entries: internalIntentLines(room, wall) });
  notes.references = references;
  return notes;
}

function drawElevationUnitMarks(doc: jsPDF, room: Space, wall: Wall, cx: number, baseY: number, fit: number, x: number, y: number, w: number, h: number) {
  const numbers = drawingUnitNumbers(room);
  const marks = room.modules.flatMap(m => {
    const box = projectModuleToWall(m, wall);
    return box && m.type !== 'massing' ? [{ number: numbers.get(m.id)!, x: cx + (box.x + box.w / 2) * fit, y: baseY - (box.z + box.h / 2) * fit }] : [];
  });
  drawUnitMarks(doc, marks, x, y, w, h);
}

function paintElevationBand(
  doc: jsPDF,
  room: Space,
  wall: NonNullable<ReturnType<typeof pickElevationWall>>,
  x: number,
  y: number,
  w: number,
  h: number,
  decision: PlanScaleDecision,
  notesWidth: number,
  title: 'Shutter' | 'Internal',
  keep: (f: { role?: string; kind: string }) => boolean,
) {
  const wallL = wallLen(wall);
  const wallH = wall.height || 2700;
  const fit = decision.mmPerWorldMm;
  const cx = x + notesWidth + (w - notesWidth - wallL * fit) / 2;
  const baseY = y + h - 2;
  doc.setFontSize(4);
  doc.setTextColor(30);
  doc.setFontSize(8);
  doc.text(`${title}  ${decision.notation}`, x + 2, y + 3);
  doc.setLineWidth(0.3);
  doc.setDrawColor(20);
  doc.rect(cx, baseY - wallH * fit, wallL * fit, wallH * fit);
  const { features } = projectElevationScene(room, wall);
  doc.setLineWidth(0.12);
  for (const f of features) {
    if (!keep(f)) continue;
    doc.setFillColor(226, 232, 240);
    doc.setDrawColor(31, 41, 55);
    drawElevationFeature(doc, f, cx, baseY, fit);
  }
  if (title === 'Shutter') {
    doc.setFontSize(6);
    doc.setDrawColor(70);
    doc.setTextColor(45);
    doc.setLineWidth(0.12);
    for (const mod of room.modules) {
      const box = projectModuleToWall(mod, wall);
      if (!box || box.w * fit < 7) continue;
      const left = cx + box.x * fit, right = left + box.w * fit;
      const yDim = baseY - (box.z + box.h) * fit - 2;
      doc.line(left, yDim, right, yDim);
      doc.line(left, yDim - 0.8, left, yDim + 0.8);
      doc.line(right, yDim - 0.8, right, yDim + 0.8);
      doc.text(String(Math.round(box.w)), (left + right) / 2, yDim - 0.6, { align: 'center' });
    }
  }
  const lines = title === 'Shutter' ? [...fitterIdentityLines(room, wall), ...shutterIntentLines(room, wall)] : internalIntentLines(room, wall);
  const openingNotes = title === 'Shutter' ? wallOpeningLevels(room, wall).map(({ tag, type, sill, head }) =>
    tag + ' (' + type + ') - sill ' + setoutMm(sill) + ', head ' + setoutMm(head) + ' mm above finished floor') : [];
  const noted = title === 'Shutter' ? [...openingNotes, ...lines, ...serviceLines(room)] : lines;
  drawElevationUnitMarks(doc, room, wall, cx, baseY, fit, x + notesWidth, y, w - notesWidth, h);
  return drawNoteStack(doc, noted, x + 2, y + 9, notesWidth - 5, h - 10);
}

function drawSectionViewport(
  doc: jsPDF,
  room: Space,
  x: number,
  y: number,
  w: number,
  h: number,
  sectionPlaneId?: string,
  scale = 50
) {
  if (!room.walls.length) return;
  const { plane, autoY, start, end, span, wallH, notesWidth, decision } =
    sectionPaperLayout(room, sectionPlaneId, w, h, scale);
  if (!span) return;
  const fit = decision.mmPerWorldMm;
  const cx = x + notesWidth + (w - notesWidth - span * fit) / 2;
  const baseY = y + h - (h - wallH * fit) / 2;
  doc.setLineWidth(0.5);
  doc.setDrawColor(20);
  doc.line(cx, baseY, cx + span * fit, baseY);
  doc.line(cx, baseY - wallH * fit, cx + span * fit, baseY - wallH * fit);
  doc.setFontSize(5);
  doc.setTextColor(90);
  doc.text(decision.notation, x + 2, y + h - 2);
  if (decision.fitsRequestedScale) drawScaleBar(doc, x + 2, y + h - 7, fit);
  doc.setTextColor(30);
  doc.setDrawColor(55);
  doc.setLineWidth(0.18);
  const wallCuts = sectionWallCuts(start, end, room.walls, room.doors, room.windows);
  for (const cut of wallCuts) {
    const shade = cut.layerIndex === undefined ? 150 : cut.layerIndex % 2 ? 150 : 215;
    doc.setFillColor(shade, shade, shade);
    doc.rect(cx + cut.from * fit, baseY - cut.top * fit, (cut.to - cut.from) * fit,
      (cut.top - cut.bottom) * fit, 'FD');
  }
  const ceilingSpans = cutIntervals(start, end, falseCeilingPolygon(room));
  const soffit = falseCeilingHeightMm(room);
  for (const [a,b] of ceilingSpans) {
    doc.line(cx + a * fit, baseY - soffit * fit, cx + b * fit, baseY - soffit * fit);
  }
  const units = room.modules.filter(m => !m.hidden && cutIntervals(start, end, modulePlanOutline(m)).length);
  for (const mod of units) {
    const z = moduleCarcassCenterYMm(mod, room.moduleStyles?.find(s => s.moduleId === mod.id)) - mod.height / 2;
    for (const [a,b] of cutIntervals(start, end, modulePlanOutline(mod))) {
      const left = cx + a * fit, top = baseY - (z + mod.height) * fit;
      doc.setDrawColor(30);
      doc.rect(left, top, (b - a) * fit, mod.height * fit);
      doc.setFontSize(6);
      doc.text(`${Math.round(mod.height)} h`, left + 0.6, top + 2.5);
    }
  }
  const tops = (room.worktops ?? []).filter(top => !top.hidden && cutIntervals(start,end,top.polygon).length);
  for (const top of tops) {
    const slabY = baseY - top.topZ * fit;
    const depth = top.thickness * fit;
    for (const [a,b] of cutIntervals(start,end,top.polygon)) {
      doc.setFillColor(214,206,192);
      doc.rect(cx+a*fit,slabY,(b-a)*fit,depth,'FD');
    }
    for (const hole of top.cutouts ?? []) for (const [a,b] of cutIntervals(start,end,hole)) {
      doc.setFillColor(255,255,255);
      doc.rect(cx+a*fit,slabY,(b-a)*fit,depth,'F');
    }
  }
  doc.setFontSize(7);
  doc.text('FFL', cx, baseY + 3);
  const cutName = plane?.name ?? plane?.label ?? `Automatic cut at Y = ${Math.round(autoY)} mm`;
  const notes = sectionSiteNotes({ ...room, modules: units, worktops: tops }, cutName, drawingUnitNumbers(room));
  const cutWalls = new Set(wallCuts.map(cut => cut.wallId));
  const wallIndices = drawingWallIndices(room.walls);
  for (const wall of room.walls) {
    if (!cutWalls.has(wall.id) || !wall.layers?.length) continue;
    const stack = wall.layers.map(layer => layer.material + ' ' + setoutMm(layer.thickness) + ' mm');
    notes.push('Wall ' + wallLetter(wallIndices.get(wall.id)!) + ' layers in model order: ' + stack.join(' / '));
  }
  if (plane) notes.unshift('Plan cut S' + ((room.sectionPlanes ?? []).indexOf(plane) + 1));
  if (ceilingSpans.length) notes.unshift('False ceiling underside ' + soffit + ' mm above finished floor');
  const { entries } = drawNoteStack(doc, notes, x + 2, y + 8, notesWidth - 5, h - 14);
  if (entries.length) return { title: 'Section specifications', unitId: cutName, roomName: room.name, blocks: [{ label: 'Section notes', entries }] };
}

function drawScaleBar(doc: jsPDF, x: number, y: number, mmPerWorldMm: number) {
  const paper = 1000 * mmPerWorldMm;
  if (paper < 8 || paper > 120) return;
  doc.setDrawColor(20);
  doc.setLineWidth(0.35);
  doc.line(x, y, x + paper, y);
  doc.line(x, y - 1, x, y + 1);
  doc.line(x + paper, y - 1, x + paper, y + 1);
  doc.setFontSize(4);
  doc.setTextColor(40);
  doc.text('1000 mm', x + paper / 2, y - 1.2, { align: 'center' });
}



function drawWallWithOpenings(
  doc: jsPDF,
  wall: Wall,
  room: Space,
  tx: (x: number) => number,
  ty: (y: number) => number,
  placeLabel: (text: string, px: number, py: number) => boolean,
) {
  const { walls: roomWalls, doors = [], windows = [] } = room;
  const openings = [
    ...doors.map((door, i) => ({ door, tag: openingTag('door', i, room.drawingDoorNumbers?.[door.id]) })).filter(({ door }) => door.wallId === wall.id && !door.hidden)
      .map(({ door, tag }) => ({ at: door.position, width: door.width, kind: 'door' as const, door, tag, type: openingTypeLabel(room, doorTypeKey(door, wall)) })),
    ...windows
      .map((w, i) => ({ w, tag: openingTag('window', i, room.drawingWindowNumbers?.[w.id]) })).filter(({ w }) => w.wallId === wall.id && !w.hidden)
      .map(({ w, tag }) => ({ at: w.position, width: w.width, kind: 'window' as const, tag, type: openingTypeLabel(room, windowTypeKey(w, wall)) })),
  ].sort((a, b) => a.at - b.at);
  const len = wallLength(wall);
  let markAt = len / 2;
  let longestSolid = 0;
  const pointAt = (d: number) => wallPointAtDistance(wall, d);
  const span = (start: number, end: number) => {
    const n = wall.shape === 'arc' ? Math.max(1, Math.ceil((end - start) / 100)) : 1;
    let p = pointAt(start);
    for (let i = 1; i <= n; i++) {
      const q = pointAt(start + (end - start) * i / n);
      doc.line(tx(p.x), ty(p.y), tx(q.x), ty(q.y));
      p = q;
    }
  };
  const drawBand = (start: number, end: number, glazing = false) => {
    if (!glazing && end - start > longestSolid) {
      longestSolid = end - start;
      markAt = (start + end) / 2;
    }
    const outline = wallPlanBand(wall, roomWalls, start, end);
    if (!outline.length) return;
    const points = outline.map(p => ({ x: tx(p.x), y: ty(p.y) }));
    const moves = points.slice(1).map((p, index) => [p.x - points[index]!.x, p.y - points[index]!.y]);
    doc.setLineWidth(glazing ? 0.13 : 0.18);
    doc.setDrawColor(glazing ? 65 : 32);
    const shade = glazing ? 255 : 115;
    doc.setFillColor(shade, shade, shade);
    doc.lines(moves, points[0]!.x, points[0]!.y, [1, 1], 'FD', true);
  };
  let cursor = 0;
  for (const opening of openings) {
    const start = Math.max(0, Math.min(len, opening.at));
    const end = Math.max(start, Math.min(len, opening.at + opening.width));
    if (start > cursor) drawBand(cursor, start);
    const a = pointAt(start);
    const b = pointAt(end);
    doc.setDrawColor(65);
    doc.setLineWidth(0.18);
    if (opening.kind === 'door') {
      const { hinge, tip, arc } = doorSwingGeometry(opening.door, wall, roomWalls);
      doc.line(tx(hinge.x), ty(hinge.y), tx(tip.x), ty(tip.y));
      arc.slice(1).forEach((p, i) => doc.line(tx(arc[i]!.x), ty(arc[i]!.y), tx(p.x), ty(p.y)));
    } else {
      drawBand(start, end, true);
      span(start, end);
    }
    const paperLen = Math.hypot(tx(b.x) - tx(a.x), ty(b.y) - ty(a.y));
    const mid = pointAt((start + end) / 2);
    const text = opening.tag + ' (' + opening.type + ') / ' + Number(opening.width.toFixed(3));
    doc.setFontSize(6);
    doc.setTextColor(40);
    if (!placeLabel(text, tx(mid.x), ty(mid.y)) && paperLen > 10) {
      const clearance = Math.abs(ty(wall.thickness / 2) - ty(0)) + 0.7;
      const upright = Math.abs(Math.sin(mid.tangent)) > 0.7;
      doc.text(
        text,
        tx(mid.x) + (upright ? clearance : 0),
        ty(mid.y) - (upright ? 0 : clearance),
        { align: upright ? 'left' : 'center' },
      );
    }
    cursor = Math.max(cursor, end);
  }
  if (cursor < len) drawBand(cursor, len);
  return pointAt(markAt);
}

/** Re-evaluate saved numeric title blocks when the room or viewport has changed. */
function issuedScale(sheet: Sheet, rooms: Space[]) {
  const saved = sheet.titleBlock?.scale;
  if (!saved || !/^1\s*:\s*\d+(?:\.\d+)?$/.test(saved.trim())) return saved;
  const actual = new Set(sheet.viewports.map(view =>
    workingViewScale(view, rooms.find(room => room.id === view.sourceId))
  ).filter((scale): scale is string => scale !== undefined));
  if (actual.size > 1) return 'as noted';
  return actual.values().next().value ?? saved;
}

function drawTitleBlock(doc: jsPDF, sheet: Sheet, pw: number, ph: number, scale = sheet.titleBlock?.scale) {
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
  const top = ph - tbH;
  const left = 5;
  const credits = pw * 0.42;
  const dates = pw * 0.67;
  const right = pw - 5;
  const field = (value: string | undefined, x: number, row: number, span: number, fontSize = 8) => {
    if (!value) return;
    doc.setFontSize(fontSize);
    const firstLine = (doc.splitTextToSize(value, span) as string[])[0] ?? '';
    doc.text(firstLine, x, top + row);
  };
  doc.setFont('helvetica', 'normal');
  doc.setTextColor(25);
  field(tb.projectName ?? sheet.name, left, 3.6, credits - left - 4, 9);
  field(tb.clientName ? 'Client: ' + tb.clientName : undefined, left, 8.1, credits - left - 4);
  field(tb.projectCode ? 'Project: ' + tb.projectCode : undefined, left, 12.5, credits - left - 4);
  field(sheet.name, credits, 3.6, dates - credits - 3);
  field(tb.drawnBy ? 'Drawn: ' + tb.drawnBy : undefined, credits, 8.1, dates - credits - 3);
  field(tb.approvedBy ? 'Approved: ' + tb.approvedBy : undefined, credits, 12.5, dates - credits - 3);
  field(tb.date, dates, 3.6, pw * 0.14);
  field(scale ? 'Scale: ' + scale : undefined, dates, 8.1, pw * 0.14);
  field(tb.revisionStamp ? 'Revision ' + tb.revisionStamp : undefined, dates, 12.5, pw * 0.14);
  doc.setFontSize(7);
  const issueLabel = sheet.issueId ? 'Sign-off issue ' + sheet.issueId.slice(0, 8)
    : (tb.revisionStamp && tb.revisionStamp !== 'DRAFT' ? 'Review copy' : 'Draft');
  doc.text(issueLabel, right, top + 3.6, { align: 'right' });
  doc.setFontSize(10);
  const number = (doc.splitTextToSize(tb.sheetNumber ?? sheet.name, pw * 0.16) as string[])[0];
  if (number) doc.text(number, right, top + 8.1, { align: 'right' });
  doc.setFontSize(7);
  doc.text(sheet.paper + ' ' + sheet.orientation, right, top + 12.5, { align: 'right' });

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

/** Group unlike row types on separate pages so each section retains its own columns. */
function scheduleDocument(groups: ScheduleRow[][], title: string, options?: { a3?: boolean; note?: string }): Blob {
  const doc = new jsPDF({ orientation: 'landscape', unit: 'mm', format: options?.a3 ? 'a3' : 'a4' });
  const top = options?.note ? 22 : 16;
  const h = doc.internal.pageSize.getHeight() - top - 14;
  const width = doc.internal.pageSize.getWidth() - 16;
  const capacity = schedulePageCapacity(h);
  let pages = 0;
  for (const rows of groups.length ? groups : [[]]) {
    const count = Math.max(1, Math.ceil(rows.length / capacity));
    for (let i = 0; i < count; i++) {
      if (pages++) doc.addPage();
      doc.setFont('helvetica', 'bold');
      doc.setFontSize(12);
      doc.text(title, 10, 12);
      if (options?.note) {
        doc.setFont('helvetica', 'normal');
        doc.setFontSize(9);
        doc.text(options.note, 10, 18);
      }
      drawScheduleRows(doc, rows, 8, top, width, h, i * capacity, true);
    }
  }
  return doc.output('blob');
}

export function buildPanelCutSchedulePdf(rows: EnrichedCutlistRow[], rooms: Space[], title: string): Blob {
  const registered = new Map(rooms.map(room => [room.id, { name: room.name, numbers: drawingUnitNumbers(room) }]));
  const machiningHolds = new Set(rooms.flatMap(room => room.modules)
    .filter(mod => unresolvedHardwareMessages(mod).length > 0).map(mod => mod.id));
  const groups = new Map<string, ScheduleRow[]>();
  for (const [index, row] of rows.entries()) {
    const room = registered.get(row.roomId ?? '');
    const unit = row.moduleId ? room?.numbers.get(row.moduleId) : undefined;
    const notes = [...(row.publishBlockReasons ?? []), ...(row.reviewFlags ?? [])];
    if (row.moduleId && machiningHolds.has(row.moduleId)) notes.unshift('See assembly machining hold');
    if (row.shape?.kind === 'contour' || row.footprint === 'l-cut' || row.shape?.holesMm?.length) {
      notes.push('Use the profile or CNC drawing');
    }
    const spec = row.panelMaterials;
    const material = spec?.outer || spec?.inner
      ? `${spec.outer?.name ?? 'Outer unspecified'} / ${spec.inner?.name ?? 'Inner unspecified'} ${spec.core ?? row.stockCore ?? 'Core unspecified'}`
      : issuedStockName(row);
    const list = groups.get(row.roomId ?? '') ?? [];
    list.push({
      tag: String(index + 1),
      cells: [
        { key: 'Room', value: room?.name ?? 'Unlocated' },
        { key: 'Assembly', value: unit ? drawingUnitLabel(unit) : 'Loose part' },
        { key: 'Part', value: row.panel },
        { key: 'Qty', value: row.copies * (row.qty ?? 1) },
        { key: 'L x W x T mm', value: [row.length, row.width, row.thick].join(' x ') },
        { key: 'Outer / inner + core', value: material },
        { key: 'Grain', value: row.grain ?? (row.stockSelection ? row.stockSelection.hasGrain ? 'Confirm direction' : 'None' : 'Unspecified') },
        { key: 'Project edge code', value: row.panelMaterials?.edgeBandCode ?? '' },
        { key: 'Edge bands F / B / L / R', value: [row.f, row.b, row.l, row.r].map(edge => edge || '0').join(' / ') },
        { key: 'Operator note', value: [...new Set(notes)].join('; ') },
      ],
    });
    groups.set(row.roomId ?? '', list);
  }
  return scheduleDocument([...groups.values()], title, {
    a3: true,
    note: 'Dimensions are from the design. Use the matching LamnaPlus optimizer output for saw sizes and board placement.',
  });
}

export function buildProductionHoldsPdf(rooms: Space[]): Blob | undefined {
  const rows: ScheduleRow[] = [];
  for (const room of rooms.map(productionRoom)) {
    const numbers = drawingUnitNumbers(room);
    for (const mod of room.modules) {
      const number = numbers.get(mod.id);
      if (!number || mod.type === 'massing') continue;
      const issueRows = unresolvedHardwareMessages(mod).map(message => ({
        type: 'Machining', detail: message.replace(mod.id + ': ', ''),
      }));
      if (!mod.installationDetail?.trim() && !mod.installationImage) {
        issueRows.push({ type: 'Installation', detail: 'Record the fixing system, substrate and fixing positions for this unit.' });
      }
      for (const issue of issueRows) {
        rows.push({ tag: mod.id, cells: [
          { key: 'Room', value: room.name },
          { key: 'Assembly', value: drawingUnitLabel(number) },
          { key: 'Operation', value: issue.type },
          { key: 'Action before issue', value: issue.detail },
        ] });
      }
    }
  }
  if (!rows.length) return undefined;
  return scheduleDocument([rows], 'Production holds', {
    a3: true,
    note: 'Clear these items against the assembly sheet and verify the result before the matching operation.',
  });
}

function exportRoomSchedule(rooms: Space[], kind: ScheduleRequest['kind'], title: string, methodSettings?: ScheduleRequest['methodSettings']): Blob {
  const rows = buildSchedule({ rooms, kind, methodSettings });
  const groups = new Map<string, ScheduleRow[]>();
  for (const row of rows) {
    const section = String(row.cells.find(cell => cell.key === 'Section')?.value ?? '');
    const group = groups.get(section) ?? [];
    group.push(row);
    groups.set(section, group);
  }
  return scheduleDocument([...groups.values()], title);
}

export function buildModuleSchedulePdf(rooms: Space[], title: string): Blob {
  return exportRoomSchedule(rooms, 'module', title);
}

export function buildHardwareSchedulePdf(rooms: Space[], title: string, settings?: ScheduleRequest['methodSettings']): Blob {
  return exportRoomSchedule(rooms, 'hardware', title, settings);
}

export function buildBoqSchedulePdf(rows: import('@lamna/types').CutlistRow[], title: string): Blob {
  return scheduleDocument([rows.map((row, index) => ({
    tag: `P-${index + 1}`, cells: [
      { key: 'Part', value: row.panel }, { key: 'Material', value: row.material },
      { key: 'Thk', value: row.thick }, { key: 'L', value: row.length },
      { key: 'W', value: row.width }, { key: 'Qty', value: row.copies * (row.qty ?? 1) },
    ],
  }))], title);
}

export function buildUnifiedBoqSchedulePdf(rooms: Space[], title: string, methodSettings?: ScheduleRequest['methodSettings']): Blob {
  return exportRoomSchedule(rooms, 'unified-boq', title, methodSettings);
}
