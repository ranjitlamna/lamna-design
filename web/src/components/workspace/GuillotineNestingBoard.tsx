import type { GuillotineBoardLayout } from '@lamna/parametric';
import {
  guillotineCutListForBoard,
  nestBoardId,
  sawLayoutError,
  renderGuillotineBoardSvg,
  GUILLOTINE_DIAGRAM_PRINT_CSS,
} from '@lamna/parametric';

interface GuillotineNestingBoardProps {
  layout: GuillotineBoardLayout;
  boardLabel?: string;
  /** When true, show numbered cut list below diagram. */
  showCutList?: boolean;
}

/** Inline guillotine cutting diagram + optional operator cut list (B1.3). */
export function GuillotineNestingBoard({
  layout,
  boardLabel,
  showCutList = true,
}: GuillotineNestingBoardProps) {
  const problem = sawLayoutError(layout, 'panel-saw');
  if (problem) return <p role="alert">Saw sequence withheld. {problem}</p>;
  const cutLines = guillotineCutListForBoard(layout);
  const svgHtml = layout.cuts?.length ? renderGuillotineBoardSvg(layout) : null;

  return (
    <div className="guillotine-nesting-board space-y-2">
      <style>{GUILLOTINE_DIAGRAM_PRINT_CSS}</style>
      {boardLabel && (
        <div className="text-[10px] font-medium text-[color:var(--foreground)]">{boardLabel}</div>
      )}
      {svgHtml ? (
        <div
          className="guillotine-diagram-sheet overflow-x-auto rounded border border-[color:var(--border)] bg-white dark:bg-slate-950"
          dangerouslySetInnerHTML={{ __html: svgHtml }}
        />
      ) : (
        <p className="text-[10px] text-[color:var(--muted-foreground)]">No guillotine cuts on this board.</p>
      )}
      {showCutList && cutLines.length > 0 && (
        <ol className="guillotine-cut-list list-decimal space-y-0.5 pl-4 text-[10px] text-[color:var(--muted-foreground)]">
          {cutLines.map((line) => (
            <li key={line.cutNumber} className="leading-snug">
              {line.text}
            </li>
          ))}
        </ol>
      )}
    </div>
  );
}

/** Full HTML document for guillotine operator cut sheets (browser print → PDF). */
export function buildGuillotineCutSheetHtml(layouts: GuillotineBoardLayout[]): string {
  const parts = layouts.map((source, index) => {
    const layout = { ...source, boardId: source.boardId?.trim() || nestBoardId(index) };
    const problem = sawLayoutError(layout, 'panel-saw');
    if (problem) throw Error('Saw sheet withheld. ' + problem);
    const svg = renderGuillotineBoardSvg(layout);
    const list = guillotineCutListForBoard(layout)
      .map((line) => `<li>${line.text.replaceAll('&', '&amp;').replaceAll('<', '&lt;').replaceAll('>', '&gt;')}</li>`)
      .join('');
    return `<div class="guillotine-diagram-sheet">${svg}<ol class="guillotine-cut-list">${list}</ol></div>`;
  });
  return `<!DOCTYPE html><html><head><meta charset="utf-8"/><title>Cut sheets</title><style>${GUILLOTINE_DIAGRAM_PRINT_CSS} body{font-family:system-ui,sans-serif;margin:12mm;}</style></head><body>${parts.join('')}</body></html>`;
}

export function downloadGuillotineCutSheet(
  layouts: GuillotineBoardLayout[],
  filename: string
): void {
  const html = buildGuillotineCutSheetHtml(layouts);
  const blob = new Blob([html], { type: 'text/html' });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = filename;
  document.body.appendChild(a);
  a.click();
  document.body.removeChild(a);
  URL.revokeObjectURL(url);
}

export { downloadBoardLayoutPdf } from '../../services/boardLayoutPdf';
