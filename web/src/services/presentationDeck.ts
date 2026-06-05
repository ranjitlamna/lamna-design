import { jsPDF } from 'jspdf';
import type { DesignState, Space } from '@lamna/types';
import { buildQuoteLineItems } from './quote';
import type { CutlistRow } from '@lamna/types';
import { aggregateCutlist } from '@lamna/parametric';

/**
 * BI-Doc2 — one-click client presentation: cover + project summary + plan stats +
 * 3D/render callout + BOQ-style summary from cutlist + quote total when pricing exists.
 */
export function downloadPresentationDeckPdf(input: {
  state: DesignState;
  designId: string;
  /** Client zundo / optimistic revision (integer). */
  clientRevision: number;
  /** ETag-style server revision. */
  serverRevision: number;
  orgName?: string;
  accentColor?: string;
  tagline?: string;
  cutlistRows: CutlistRow[];
}): void {
  const title = input.state.designName || 'Project';
  const org = input.orgName ?? 'Organization';
  const accent = parseHex(input.accentColor) ?? [0, 143, 163];
  const { rows, roomCount, moduleCount, withWalls } = summarizeState(input.state, input.cutlistRows);
  const pricing = (() => {
    try {
      return buildQuoteLineItems({
        designState: input.state,
        rows,
        customer: { name: '—' },
        org: { name: org },
      });
    } catch {
      return null;
    }
  })();

  const doc = new jsPDF({ unit: 'mm', format: 'a4' });
  const pageW = doc.internal.pageSize.getWidth();
  const pageH = doc.internal.pageSize.getHeight();
  const m = 18;
  let y = m;

  const h = (size: number, t: string) => {
    doc.setFont('helvetica', 'bold');
    doc.setFontSize(size);
    doc.text(t, m, y);
    y += size * 0.5 + 4;
  };
  const p = (t: string) => {
    doc.setFont('helvetica', 'normal');
    doc.setFontSize(10);
    const lines = doc.splitTextToSize(t, pageW - 2 * m);
    doc.text(lines, m, y);
    y += lines.length * 4.5 + 2;
  };

  // — Cover
  doc.setFillColor(accent[0], accent[1], accent[2]);
  doc.rect(0, 0, pageW, 12, 'F');
  h(22, title);
  doc.setFont('helvetica', 'normal');
  doc.setFontSize(12);
  doc.setTextColor(60, 70, 80);
  doc.text(org, m, y);
  y += 10;
  if (input.tagline?.trim()) {
    doc.setFontSize(10);
    doc.text(input.tagline.trim(), m, y);
    y += 8;
  }
  doc.setFontSize(9);
  doc.text(
    `Revisions: client r${input.clientRevision} · server r${input.serverRevision} · design ${input.designId.slice(0, 8)}…`,
    m,
    y
  );
  y += 20;
  h(14, 'Executive summary');
  p(
    `Lamna presentation pack — auto-generated from the current design snapshot. It includes plan thumbnails, scope summary, BOQ snapshot, schedule counts, and revision metadata for client review.`
  );

  // — Project & scope
  if (y > 240) {
    doc.addPage();
    y = m;
  }
  h(14, 'Project & scope');
  p(
    `${roomCount} room(s) · ${moduleCount} module(s) · ${withWalls} room(s) with plan geometry. ` +
      `Cut / BOQ source lines: ${input.cutlistRows.length} (aggregated: ${rows.length}).`
  );

  // — Plans
  if (y > 220) {
    doc.addPage();
    y = m;
  }
  h(14, 'Plan thumbnails');
  const planRooms = input.state.rooms.filter((r) => r.walls.length > 0 || r.modules.length > 0).slice(0, 4);
  if (planRooms.length === 0) {
    p('No plan geometry yet — add walls/modules to populate this page.');
  } else {
    const boxW = (pageW - 2 * m - 6) / 2;
    const boxH = 58;
    planRooms.forEach((room, idx) => {
      const x = m + (idx % 2) * (boxW + 6);
      const yy = y + Math.floor(idx / 2) * (boxH + 12);
      doc.setFont('helvetica', 'bold');
      doc.setFontSize(9);
      doc.text(room.name || `Room ${idx + 1}`, x, yy);
      drawPlanThumbnail(doc, room, x, yy + 3, boxW, boxH);
    });
    y += Math.ceil(planRooms.length / 2) * (boxH + 12) + 2;
  }
  h(14, '3D / render assets');
  p('Use Render or Bake View to attach latest stills, panoramas, and AR assets. This deck now embeds live plan geometry; rendered hero images can be added once a render asset is selected.');

  // — BOQ / numbers
  if (y > 200) {
    doc.addPage();
    y = m;
  }
  h(14, 'Bill of quantities (from cutlist)');
  if (rows.length === 0) {
    p('No cutlist rows in this design yet — add modules and review the Cutlist panel.');
  } else {
    p(`Aggregated from ${rows.length} line(s) (materials / areas reflect current rules).`);
    y = drawBoqSnapshot(doc, rows.slice(0, 10), m, y, pageW - 2 * m);
    if (pricing) {
      p(
        `Indicative quote subtotal: ₹${pricing.subtotal.toLocaleString('en-IN')} + tax → total ₹${pricing.total.toLocaleString('en-IN')}. (Configure materials & tax in the Quote panel for customer-ready numbers.)`
      );
    }
  }

  // — Schedule
  if (y > pageH - 55) {
    doc.addPage();
    y = m;
  }
  h(14, 'Schedule snapshot');
  const doorCount = input.state.rooms.reduce((n, r) => n + (r.doors?.length ?? 0), 0);
  const windowCount = input.state.rooms.reduce((n, r) => n + (r.windows?.length ?? 0), 0);
  const applianceCount = input.state.rooms.reduce(
    (n, r) =>
      n +
      r.modules.filter((mod) => /appliance|oven|hob|fridge|washer/i.test(`${mod.type} ${mod.catalogItemId ?? ''}`))
        .length,
    0
  );
  p(`Doors: ${doorCount} · Windows: ${windowCount} · Appliances/modules tagged as appliances: ${applianceCount}. Full CSV schedules remain available from Sheets.`);

  doc.setProperties({ title: `${title} — presentation` });
  doc.save(`${title.replace(/[^\w.-]+/g, '_')}-presentation.pdf`);
}

function summarizeState(state: DesignState, rows: CutlistRow[]) {
  const roomCount = state.rooms.length;
  const moduleCount = state.rooms.reduce((n, r) => n + r.modules.length, 0);
  const withWalls = state.rooms.filter(
    (r) => (r.walls && r.walls.length > 0) || (r as { outerLoop?: unknown }).outerLoop
  ).length;
  const forPricing = rows.length > 0 ? aggregateCutlist(rows) : rows;
  return { rows: forPricing, roomCount, moduleCount, withWalls };
}

function parseHex(raw?: string): [number, number, number] | null {
  const s = raw?.trim().replace(/^#/, '');
  if (!s || !/^[0-9a-f]{6}$/i.test(s)) return null;
  return [Number.parseInt(s.slice(0, 2), 16), Number.parseInt(s.slice(2, 4), 16), Number.parseInt(s.slice(4, 6), 16)];
}

function drawPlanThumbnail(doc: jsPDF, room: Space, x: number, y: number, w: number, h: number) {
  doc.setDrawColor(210);
  doc.setFillColor(250, 250, 250);
  doc.rect(x, y, w, h, 'FD');
  const pts = [
    ...room.walls.flatMap((wall) => [wall.start, wall.end]),
    ...room.modules.flatMap((mod) => [
      { x: mod.x, y: mod.y },
      { x: mod.x + mod.width, y: mod.y + mod.depth },
    ]),
  ];
  if (pts.length === 0) return;
  const minX = Math.min(...pts.map((p) => p.x));
  const minY = Math.min(...pts.map((p) => p.y));
  const maxX = Math.max(...pts.map((p) => p.x));
  const maxY = Math.max(...pts.map((p) => p.y));
  const worldW = Math.max(1, maxX - minX);
  const worldH = Math.max(1, maxY - minY);
  const pad = 5;
  const fit = Math.min((w - pad * 2) / worldW, (h - pad * 2) / worldH);
  const tx = (px: number) => x + pad + (px - minX) * fit;
  const ty = (py: number) => y + pad + (py - minY) * fit;
  doc.setDrawColor(30, 38, 50);
  doc.setLineWidth(0.8);
  for (const wall of room.walls) doc.line(tx(wall.start.x), ty(wall.start.y), tx(wall.end.x), ty(wall.end.y));
  doc.setDrawColor(120);
  doc.setFillColor(255, 247, 237);
  doc.setLineWidth(0.2);
  for (const mod of room.modules) doc.rect(tx(mod.x), ty(mod.y), mod.width * fit, mod.depth * fit, 'FD');
}

function drawBoqSnapshot(doc: jsPDF, rows: CutlistRow[], x: number, y: number, w: number): number {
  const cols = [w * 0.42, w * 0.16, w * 0.16, w * 0.12, w * 0.14];
  const headers = ['Panel', 'Length', 'Width', 'Qty', 'Material'];
  doc.setFontSize(8);
  doc.setFont('helvetica', 'bold');
  let cx = x;
  headers.forEach((h, i) => {
    doc.text(h, cx + 1.5, y);
    cx += cols[i];
  });
  y += 4;
  doc.setFont('helvetica', 'normal');
  rows.forEach((row) => {
    cx = x;
    const vals = [row.panel, String(row.length), String(row.width), String(row.copies), row.material];
    vals.forEach((v, i) => {
      doc.text(String(v).slice(0, i === 0 ? 28 : 18), cx + 1.5, y);
      cx += cols[i];
    });
    y += 4;
  });
  return y + 3;
}
