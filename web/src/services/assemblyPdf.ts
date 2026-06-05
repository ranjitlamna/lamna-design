import { jsPDF } from 'jspdf';
import { explodeModule } from '@lamna/parametric';
import type { CutlistRow, Module } from '@lamna/types';

/**
 * BI-Mf1 — compact 3-page “exploded + BOM + steps” handout for a single cabinet
 * (geometry comes from the parametric explode helper; 3D view remains in the editor).
 */
export function downloadModuleAssemblyPdf(module: Module, rows: CutlistRow[], designLabel: string): void {
  const exploded = rows.length ? explodeModule(module, rows, { factor: 0.4 }) : [];
  const doc = new jsPDF({ unit: 'mm', format: 'a4' });
  const w = doc.internal.pageSize.getWidth();
  const m = 16;
  let y = m;
  const head = (t: string) => {
    doc.setFont('helvetica', 'bold');
    doc.setFontSize(14);
    doc.text(t, m, y);
    y += 10;
  };
  const line = (t: string) => {
    doc.setFont('helvetica', 'normal');
    doc.setFontSize(9);
    const lines = doc.splitTextToSize(t, w - 2 * m);
    doc.text(lines, m, y);
    y += lines.length * 4.5;
  };
  const label = `module ${module.id.slice(0, 8)}…`;
  head(`Assembly — ${label}`);
  line(
    `Design: ${designLabel} · BI-Mf1. Exploded view uses out-of-plane offsets along panel normals. ` +
      'Pair with 3D preview in the app for interactive explode.'
  );
  doc.addPage();
  y = m;
  head('BOM (panels)');
  if (rows.length === 0) {
    line('No cutlist rows for this module.');
  } else {
    for (const r of rows) {
      line(`${r.panel} · ${r.length}×${r.width}×${r.thick} mm · ${r.material} ×${r.copies}`);
    }
  }
  doc.addPage();
  y = m;
  head('Explode map (theoretical offset)');
  for (const p of exploded) {
    const [x, yy, z] = p.exploded;
    line(
      `${p.panel}: +(${x.toFixed(0)}, ${yy.toFixed(0)}, ${z.toFixed(0)}) mm (module-local) — see Preview3D for exact artwork.`
    );
  }
  if (exploded.length === 0) {
    line('(Run explode from a module with cutlist rows in the 3D workspace.)');
  }
  doc.save(`assembly-${module.id.replace(/[^\w.-]+/g, '_')}.pdf`);
}
