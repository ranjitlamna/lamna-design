import type { GuillotineBoardLayout } from './guillotineNesting.js';
import { nestBoardId } from './nestBoardId.js';

export interface GuillotineDiagramOptions {
  /** SVG width in px (viewBox scales to board). Default 560 (A4-friendly). */
  widthPx?: number;
  /** SVG height in px. Default 400. */
  heightPx?: number;
  /** Show kerf bands adjacent to cut lines. Default true. */
  showKerf?: boolean;
  /** Stable id prefix for snapshot tests. Reserved for future element ids. */
  idPrefix?: string;
}

/** CSS for print — one board diagram per A4 portrait page. */
export const GUILLOTINE_DIAGRAM_PRINT_CSS = `
@media print {
  .guillotine-diagram-sheet {
    page-break-after: always;
    break-after: page;
    max-width: 190mm;
    margin: 0 auto;
  }
  .guillotine-diagram-sheet:last-child {
    page-break-after: auto;
    break-after: auto;
  }
  .guillotine-cut-list {
    font-size: 9pt;
    max-width: 190mm;
    margin: 4mm auto 0;
  }
}
`.trim();

function esc(s: string): string {
  return s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/"/g, '&quot;');
}

/**
 * Render a printable SVG cutting diagram for one guillotine board layout.
 * Parts are labelled with panel id + dimensions; cut lines are numbered.
 */
export function renderGuillotineBoardSvg(
  layout: GuillotineBoardLayout,
  opts: GuillotineDiagramOptions = {}
): string {
  const widthPx = opts.widthPx ?? 560;
  const heightPx = opts.heightPx ?? 400;
  const showKerf = opts.showKerf ?? true;
  void opts.idPrefix;
  const kerf = layout.board.kerf ?? 4;

  const { board, placed, cuts, index } = layout;
  const maxW = widthPx;
  const maxH = heightPx;
  /** Uniform mm→px scale so rip/crosscut lines align with panel edges. */
  const scale = Math.min(maxW / board.length, maxH / board.width);
  const drawW = board.length * scale;
  const drawH = board.width * scale;
  const pad = 28;
  const vbW = drawW + pad * 2;
  const vbH = drawH + pad * 2 + 16;

  const lines: string[] = [];
  lines.push(
    `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${vbW.toFixed(2)} ${vbH.toFixed(2)}" class="guillotine-board-svg" data-board-index="${index}">`
  );
  lines.push(
    `<rect x="${pad}" y="${pad}" width="${drawW.toFixed(2)}" height="${drawH.toFixed(2)}" fill="#f8fafc" stroke="#334155" stroke-width="1.5"/>`
  );
  lines.push(
    `<text x="${pad + 4}" y="${pad - 8}" font-size="11" fill="#334155" font-family="system-ui,sans-serif">${esc(board.material)} ${board.thick}mm · L ${board.length} mm ↔ × W ${board.width} mm ↕ · board ${esc(layout.boardId?.trim() || nestBoardId(index))}</text>`
  );
  lines.push(
    `<text x="${(pad + drawW / 2).toFixed(2)}" y="${(pad + drawH + 12).toFixed(2)}" text-anchor="middle" font-size="9" fill="#64748b" font-family="system-ui,sans-serif">L ${board.length} mm ↔</text>`
  );
  lines.push(
    `<text x="${(pad - 10).toFixed(2)}" y="${(pad + drawH / 2).toFixed(2)}" text-anchor="middle" font-size="9" fill="#64748b" font-family="system-ui,sans-serif" transform="rotate(-90 ${pad - 10} ${pad + drawH / 2})">W ${board.width} mm ↕</text>`
  );

  const releaseCut = new Map(cuts.flatMap(c => c.releasesPanelIds.map(id => [id, c.cutNumber] as const)));
  for (const r of placed) {
    const x = pad + r.x * scale;
    const y = pad + r.y * scale;
    const w = (r.cutLengthMm ?? r.w) * scale;
    const h = (r.cutWidthMm ?? r.h) * scale;
    lines.push(
      `<rect x="${x.toFixed(2)}" y="${y.toFixed(2)}" width="${w.toFixed(2)}" height="${h.toFixed(2)}" fill="#93c5fd" stroke="#1d4ed8" stroke-width="0.75"/>`
    );
    const label = esc(`${r.panel}${r.rotated ? ' ↻' : ''}`);
    const hasCutSize = r.cutLengthMm != null && r.cutWidthMm != null;
    const dim = esc(`${hasCutSize ? 'Cut' : 'Slot'} ${Number((r.cutLengthMm ?? r.w).toFixed(3))}×${Number((r.cutWidthMm ?? r.h).toFixed(3))}`);
    const number = releaseCut.get(r.panelId);
    const tag = r.panel.length * 5 > w - 6 && number !== undefined ? `Cut ${number}` : label;
    lines.push(
      `<svg x="${x.toFixed(2)}" y="${y.toFixed(2)}" width="${w.toFixed(2)}" height="${h.toFixed(2)}" overflow="hidden"><title>${label} · ${dim}</title>`,
      `<text x="3" y="10" font-size="8" fill="#1e3a8a" font-family="ui-monospace,monospace">${tag}</text>`,
      `<text x="3" y="19" font-size="7" fill="#475569" font-family="ui-monospace,monospace">${dim}</text></svg>`
    );
  }

  const byId = new Map(placed.map(part => [part.panelId, part]));
  for (const c of cuts) {
    const kerfPx = kerf * scale;
    const acrossLength = c.axis === 'y';
    const stockSpan = acrossLength ? board.length : board.width;
    const oldPart = c.startMm == null && c.stage === 2
      ? byId.get(c.releasesPanelIds[0] ?? '') : undefined;
    const start = c.startMm ?? (c.stage === 2 ? oldPart?.y : (stockSpan - c.lengthMm) / 2);
    // Older crosscuts without a strip origin can still be listed, but cannot be drawn to scale.
    if (start === undefined) continue;
    const a = pad + Math.max(0, start) * scale;
    const b = pad + Math.min(stockSpan, start + c.lengthMm) * scale;
    const offset = pad + c.positionMm * scale;
    const [x1, y1, x2, y2] = acrossLength ? [a, offset, b, offset] : [offset, a, offset, b];
    const cx = acrossLength ? pad + drawW + 12 : offset;
    const cy = acrossLength ? offset : c.stage === 2 ? (a + b) / 2 : pad - 12;
    lines.push(`<g data-cut="${c.cutNumber}">`);
    if (showKerf) {
      lines.push(`<line x1="${x1.toFixed(2)}" y1="${y1.toFixed(2)}" x2="${x2.toFixed(2)}" y2="${y2.toFixed(2)}" stroke="#fecaca" stroke-width="${kerfPx.toFixed(2)}" opacity="0.5"/>`);
    }
    lines.push(
      `<line x1="${x1.toFixed(2)}" y1="${y1.toFixed(2)}" x2="${x2.toFixed(2)}" y2="${y2.toFixed(2)}" stroke="#dc2626" stroke-width="1.25" stroke-dasharray="4 2"/>`,
      `<circle cx="${cx.toFixed(2)}" cy="${cy.toFixed(2)}" r="6" fill="#b91c1c"/>`,
      `<text x="${cx.toFixed(2)}" y="${(cy + 2.5).toFixed(2)}" text-anchor="middle" font-size="7" fill="#fff" font-weight="600" font-family="system-ui,sans-serif">${c.cutNumber}</text></g>`
    );
  }

  lines.push('</svg>');
  return lines.join('\n');
}

/** Wrap diagram + optional cut list for print layout. */
export function renderGuillotineDiagramSheet(
  layout: GuillotineBoardLayout,
  cutListHtml: string,
  opts?: GuillotineDiagramOptions
): string {
  const svg = renderGuillotineBoardSvg(layout, opts);
  return `<div class="guillotine-diagram-sheet">${svg}${cutListHtml}</div>`;
}
