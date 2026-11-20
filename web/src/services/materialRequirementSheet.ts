import { PDFDocument, StandardFonts, rgb } from 'pdf-lib';
import type { CutlistRow } from '@lamna/types';

export interface MaterialRequirementRow {
  material: string;
  thickMm: number;
  panelCount: number;
  areaM2: number;
  edgeBandM: number;
}

export function summarizeMaterialRequirements(rows: CutlistRow[]): MaterialRequirementRow[] {
  const byKey = new Map<string, MaterialRequirementRow>();
  for (const r of rows) {
    const key = `${r.material}|${r.thick}`;
    const areaMm2 = r.length * r.width;
    const banded = (code: string) => code.trim().length > 0;
    const edgeMm =
      (banded(r.f) ? r.length : 0) +
      (banded(r.b) ? r.length : 0) +
      (banded(r.l) ? r.width : 0) +
      (banded(r.r) ? r.width : 0);
    const hit = byKey.get(key);
    if (hit) {
      hit.panelCount += 1;
      hit.areaM2 += areaMm2 / 1_000_000;
      hit.edgeBandM += edgeMm / 1000;
    } else {
      byKey.set(key, {
        material: r.material,
        thickMm: r.thick,
        panelCount: 1,
        areaM2: areaMm2 / 1_000_000,
        edgeBandM: edgeMm / 1000,
      });
    }
  }
  return [...byKey.values()].sort((a, b) => a.material.localeCompare(b.material) || a.thickMm - b.thickMm);
}

export function materialRequirementCsv(rows: CutlistRow[], designName: string): string {
  const summary = summarizeMaterialRequirements(rows);
  const lines = [
    `# Material requirement sheet — ${designName}`,
    `# Generated ${new Date().toISOString()}`,
    'material,thick_mm,panel_count,area_m2,edge_band_m',
  ];
  for (const s of summary) {
    lines.push(
      `${s.material},${s.thickMm},${s.panelCount},${s.areaM2.toFixed(3)},${s.edgeBandM.toFixed(2)}`
    );
  }
  return lines.join('\n');
}

export async function buildMaterialRequirementPdf(
  rows: CutlistRow[],
  options: { designName: string; clientRevision?: number }
): Promise<Blob> {
  const summary = summarizeMaterialRequirements(rows);
  const pdf = await PDFDocument.create();
  const font = await pdf.embedFont(StandardFonts.Helvetica);
  const bold = await pdf.embedFont(StandardFonts.HelveticaBold);
  const page = pdf.addPage([595.28, 841.89]);
  const { height } = page.getSize();
  let y = height - 48;

  page.drawText('Material requirement sheet', { x: 40, y, size: 16, font: bold, color: rgb(0.1, 0.1, 0.1) });
  y -= 22;
  page.drawText(options.designName, { x: 40, y, size: 11, font, color: rgb(0.25, 0.25, 0.25) });
  y -= 16;
  if (options.clientRevision != null) {
    page.drawText(`Revision r${options.clientRevision}`, { x: 40, y, size: 9, font, color: rgb(0.4, 0.4, 0.4) });
    y -= 20;
  }

  const headers = ['Material', 'Thick mm', 'Panels', 'Area m²', 'Edge band m'];
  const cols = [40, 200, 270, 340, 420];
  headers.forEach((h, i) => page.drawText(h, { x: cols[i]!, y, size: 9, font: bold }));
  y -= 14;
  page.drawLine({ start: { x: 40, y }, end: { x: 555, y }, thickness: 0.5, color: rgb(0.7, 0.7, 0.7) });
  y -= 12;

  for (const s of summary) {
    if (y < 60) break;
    const cells = [
      s.material,
      String(s.thickMm),
      String(s.panelCount),
      s.areaM2.toFixed(2),
      s.edgeBandM.toFixed(1),
    ];
    cells.forEach((c, i) => page.drawText(c, { x: cols[i]!, y, size: 9, font }));
    y -= 14;
  }

  pdf.setTitle(`${options.designName} — material requirement`);
  pdf.setProducer('Lamna Design');
  const bytes = await pdf.save();
  return new Blob([Uint8Array.from(bytes)], { type: 'application/pdf' });
}
