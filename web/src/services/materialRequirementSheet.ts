import { PDFDocument, StandardFonts, rgb } from 'pdf-lib';
import { pdfTextLayout } from './pdfTextLayout';
import type { CutlistRow } from '@lamna/types';
import { bandedEdgeLengthMm, cutlistPieceCount, namedBoardCore, projectSheetIdentity } from '@lamna/parametric';

export interface MaterialRequirementRow {
  material: string;
  finish: string;
  core?: CutlistRow['stockCore'];
  thickMm: number;
  panelCount: number;
  areaM2: number;
  edgeBandM: number;
  stockSelection?: CutlistRow['stockSelection'];
}

export function summarizeMaterialRequirements(rows: CutlistRow[]): MaterialRequirementRow[] {
  const byKey = new Map<string, MaterialRequirementRow>();
  for (const r of rows) {
    const finish = r.finishMaterial ?? r.stockSelection?.finish ?? r.material;
    const core = r.stockCore ?? r.stockSelection?.core ?? namedBoardCore(r.material);
    const key = JSON.stringify([r.material, finish, core, r.thick, projectSheetIdentity(r.stockSelection)]);
    const pieces = cutlistPieceCount(r);
    const areaMm2 = r.length * r.width * pieces;
    const edgeMm = (['f', 'b', 'l', 'r'] as const).reduce((length, side) => length + bandedEdgeLengthMm(r, side), 0) * pieces;
    const hit = byKey.get(key);
    if (hit) {
      hit.panelCount += pieces;
      hit.areaM2 += areaMm2 / 1_000_000;
      hit.edgeBandM += edgeMm / 1000;
    } else {
      byKey.set(key, {
        material: r.material,
        finish,
        core,
        thickMm: r.thick,
        panelCount: pieces,
        areaM2: areaMm2 / 1_000_000,
        edgeBandM: edgeMm / 1000,
        stockSelection: r.stockSelection,
      });
    }
  }
  return [...byKey.values()].sort((a, b) => a.material.localeCompare(b.material) || a.thickMm - b.thickMm);
}

export function materialRequirementCsv(rows: CutlistRow[], designName: string): string {
  const summary = summarizeMaterialRequirements(rows);
  const lines = [
    `# Material requirement sheet — ${designName.replace(/[\r\n]+/g, ' ')}`,
    `# Generated ${new Date().toISOString()}`,
    'material,thick_mm,panel_count,area_m2,edge_band_m,project_id,project_stock_id,sheet_width_mm,sheet_length_mm,finish,core,catalogue_name,grain',
  ];
  for (const s of summary) {
    const sheet = s.stockSelection;
    lines.push([`"${s.material.replaceAll('"', '""')}"`, s.thickMm, s.panelCount, s.areaM2.toFixed(3),
      s.edgeBandM.toFixed(2), sheet?.projectId, sheet?.materialId, sheet?.width, sheet?.length,
      `"${s.finish.replaceAll('"', '""')}"`, s.core, sheet && `"${sheet.catalogueName.replaceAll('"', '""')}"`,
      sheet && (sheet.hasGrain ? 'Grained' : 'No grain')].join(','));
  }
  return lines.join('\n');
}

export async function buildMaterialRequirementPdf(
  rows: CutlistRow[],
  options: { designName: string; clientRevision?: number; revisionStamp?: string }
): Promise<Blob> {
  const summary = summarizeMaterialRequirements(rows);
  const pdf = await PDFDocument.create();
  const font = await pdf.embedFont(StandardFonts.Helvetica);
  const bold = await pdf.embedFont(StandardFonts.HelveticaBold);
  const stamp = options.revisionStamp ?? (options.clientRevision == null ? undefined : `r${options.clientRevision}`);
  const columns = [40, 295, 352, 414, 485];
  const gray = rgb(0.29, 0.34, 0.35);
  const { textLine, wrap } = pdfTextLayout(pdf, font);
  const heading = async () => {
    const page = pdf.addPage([595.28, 841.89]);
    page.drawText('Material requirement sheet', { x: 40, y: 797, size: 17, font: bold });
    page.drawText(`Page ${pdf.getPageCount()}`, { x: 506, y: 797, size: 9, font });
    let y = 774;
    for (const title of wrap(options.designName, 11, 510)) {
      await textLine(title, 11).draw(page, 40, y);
      y -= 15;
    }
    if (stamp) { page.drawText(`Revision ${stamp}`, { x: 40, y, size: 9, font, color: gray }); y -= 16; }
    y -= 9;
    ['Material / stock sheet', 'Thick mm', 'Pieces', 'Area m²', 'Edge band m'].forEach((name, i) =>
      page.drawText(name, { x: columns[i]!, y, size: 9, font: bold }));
    page.drawLine({ start: { x: 40, y: y - 6 }, end: { x: 555, y: y - 6 }, thickness: 0.6, color: gray });
    return { page, y: y - 22 };
  };
  let { page, y } = await heading();
  for (const s of summary) {
    const sheet = s.stockSelection;
    const lines = wrap(s.material, 9, 245);
    if (s.finish !== s.material) lines.push(...wrap(`Finish: ${s.finish}`, 9, 245));
    lines.push(`Core: ${s.core ?? 'Unspecified'}`);
    if (sheet) {
      lines.push(...wrap(`Project ${sheet.projectId} / sheet #${sheet.materialId}: ${sheet.catalogueName}`, 9, 245));
      lines.push(`${sheet.width} × ${sheet.length} mm · ${sheet.hasGrain ? 'Grained' : 'No grain'}`);
    } else lines.push('Project sheet unspecified');
    if (y - lines.length * 13 < 38) ({ page, y } = await heading());
    [s.thickMm, s.panelCount, s.areaM2.toFixed(2), s.edgeBandM.toFixed(2)].forEach((value, i) =>
      page.drawText(String(value), { x: columns[i + 1]!, y, size: 9, font }));
    for (const line of lines) { await textLine(line, 9).draw(page, 40, y); y -= 13; }
    y -= 5;
  }

  pdf.setTitle(`${options.designName} — material requirement`);
  pdf.setProducer('Lamna Design');
  const bytes = await pdf.save();
  return new Blob([Uint8Array.from(bytes)], { type: 'application/pdf' });
}
