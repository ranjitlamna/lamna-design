import type { jsPDF } from 'jspdf';
import type { PanelSolid } from '@lamna/parametric';

/** Front-face dimensions use the same bottom-left datum as the inlay editor. */
export function drawShutterSetout(doc: jsPDF, part: PanelSolid, ref: string, paperW: number, paperH: number,
  startPage: (title: string, scale: string) => number) {
  const face = part.shutterFace!;
  const title = ref + ' shutter face set-out';
  const splitX = paperW * 0.54;
  const requiredScale = Math.max(part.width / (splitX - 32), part.length / (paperH - 118));
  const scale = [1, 2, 5, 10, 20, 25, 50, 100].find(s => s >= requiredScale) ?? Math.ceil(requiredScale);
  const top = startPage(title, '1:' + scale) + 10;
  const left = 18;
  const bottom = top + part.length / scale;
  const mm = (n: number) => String(Number(n.toFixed(3)));
  doc.setFontSize(9);
  doc.text('Finished face   /   1:' + scale, left, top - 4);
  doc.setDrawColor(45);
  doc.setLineWidth(0.3);
  doc.rect(left, top, part.width / scale, part.length / scale);
  function path(pts: [number, number][], closed: boolean) {
    if (pts.length < 2) return;
    const segments = pts.slice(1).map(([x,y], i) => [(x - pts[i]![0]) / scale, (pts[i]![1] - y) / scale]);
    doc.lines(segments, left + pts[0]![0] / scale, bottom - pts[0]![1] / scale, [1,1], 'S', closed);
  }
  const panels = face.panels.filter(p => p.kind === 'inlay' || p.cutSeparately !== false || p.finishId);
  doc.setDrawColor(0, 90, 87);
  for (const p of panels) path(p.polyMm, true);
  doc.setDrawColor(80);
  doc.setLineDashPattern([1.3, 0.8], 0);
  for (const g of face.grooves) path(g.centerlineMm, false);
  doc.setLineDashPattern([], 0);
  doc.text('0,0', left - 1, bottom + 4, { align: 'right' });
  if (panels.length === 1) {
    const points = panels[0]!.polyMm;
    const dx = Math.min(...points.map(p => p[0])), dy = Math.min(...points.map(p => p[1]));
    const ex = left + dx / scale, ey = bottom - dy / scale;
    doc.setLineWidth(0.13);
    doc.setFontSize(8);
    if (dx / scale > doc.getTextWidth(mm(dx)) + 3) {
      doc.line(left, bottom + 7, ex, bottom + 7);
      for (const x of [left, ex]) doc.line(x, bottom + 4, x, bottom + 8);
      doc.text(mm(dx), (left + ex) / 2, bottom + 6, { align: 'center' });
    }
    if (dy / scale > 9) {
      doc.line(left - 5, bottom, left - 5, ey);
      for (const y of [bottom, ey]) doc.line(left - 6, y, left - 2, y);
      doc.text(mm(dy), left - 6, (bottom + ey) / 2 + 2, { angle: 90 });
    }
  }
  doc.text(mm(part.width) + ' W x ' + mm(part.length) + ' H x ' + mm(part.thick) + ' T (mm)', left, bottom + 13);
  let x = splitX, y = top - 4;
  function write(text: string, bold = false) {
    doc.setFont('helvetica', bold ? 'bold' : 'normal');
    doc.setFontSize(9);
    for (const line of doc.splitTextToSize(text, paperW - x - 12) as string[]) {
      if (y > paperH - 54) {
        y = startPage(title + ' / coordinates', 'NTS');
        x = 12;
        doc.setFont('helvetica', bold ? 'bold' : 'normal');
        doc.setFontSize(9);
      }
      doc.text(line, x, y);
      y += 4.5;
    }
  }
  function coords(pts: [number, number][]) {
    for (let i = 0; i < pts.length; i += 3)
      write(pts.slice(i, i + 3).map(([u,v], j) => 'P' + (i+j+1) + ' (' + mm(u) + ', ' + mm(v) + ')').join('   '));
  }
  write('Set-out from lower left of finished face', true);
  write('X right, Y up. All coordinates in mm.');
  for (const p of panels) {
    y += 2;
    write((p.kind === 'inlay' ? 'Inlay ' : 'Panel ') + p.id, true);
    write('Finish: ' + (p.finishId ?? part.material));
    if (p.cutSeparately !== false) write('Separate part: ' + (p.stockMaterial ?? (p.cutSeparately === undefined ? p.finishId : undefined) ?? part.material) + ', ' + mm(p.depthMm) + ' mm thick.');
    write('Closed outline in point order.');
    coords(p.polyMm);
  }
  for (const g of face.grooves) {
    y += 2;
    write('Groove ' + g.id, true);
    write('Dashed centreline / width ' + mm(g.widthMm) + ' mm / depth ' + mm(g.depthMm) + ' mm.');
    coords(g.centerlineMm);
  }
}
