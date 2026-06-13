import type { CutlistRow } from '@lamna/types';
import type { BoardSpec, GuillotineBoardLayout } from '@lamna/parametric';
import { cutlistToCsv } from '@lamna/parametric';
import { generateLabelsPdf, LabelsPlusRequiredError } from './labels';
import { buildGuillotineCutSheetHtml } from '../components/workspace/GuillotineNestingBoard';
import { buildBoardLayoutPdf } from './boardLayoutPdf';
import { runLocalNest, type NestingMachine, type NestingRunResult } from '../hooks/useNesting';
import { designApi } from '../lib/api';
import type { DisplayLengthUnit } from '../lib/lengthDisplay';

export const DEFAULT_BOARD_SIZE = { width: 1220, length: 2440, kerf: 4 };

export function boardSpecsFromCutlist(
  rows: CutlistRow[],
  boardSize = DEFAULT_BOARD_SIZE
): BoardSpec[] {
  const seen = new Map<string, BoardSpec>();
  for (const r of rows) {
    const k = `${r.material}|${r.thick}`;
    if (!seen.has(k)) {
      seen.set(k, { material: r.material, thick: r.thick, ...boardSize });
    }
  }
  return Array.from(seen.values());
}

async function runNestForPack(
  rows: CutlistRow[],
  boards: BoardSpec[],
  machine: NestingMachine
): Promise<NestingRunResult> {
  try {
    const res = await designApi.post<NestingRunResult>('/nesting', { rows, boards, machine });
    return { ...res.data, source: 'server', machine };
  } catch (err) {
    const status = (err as { response?: { status?: number } })?.response?.status;
    if (status && status >= 400 && status < 500) {
      throw err;
    }
    return {
      ...runLocalNest(rows, boards, machine),
      fallbackReason: 'Nesting service unreachable — used local engine instead.',
    };
  }
}

export interface ProductionPackOptions {
  rows: CutlistRow[];
  designId: string;
  designName: string;
  clientRevision: number;
  serverRevision?: number | null;
  displayUnit?: DisplayLengthUnit;
  machine?: NestingMachine;
  boardSize?: typeof DEFAULT_BOARD_SIZE;
  skipLabels?: boolean;
  onProgress?: (step: string) => void;
}

export interface ProductionPackResult {
  source: 'server' | 'local';
  boardCount: number;
  utilizationPct: number | null;
  unplacedCount: number;
  includedLabels: boolean;
}

export async function downloadProductionPackZip(
  options: ProductionPackOptions
): Promise<ProductionPackResult> {
  const {
    rows,
    designId,
    designName,
    clientRevision,
    serverRevision,
    displayUnit = 'mm',
    machine = 'panel-saw',
    boardSize = DEFAULT_BOARD_SIZE,
    skipLabels = false,
    onProgress,
  } = options;

  if (rows.length === 0) {
    throw new Error('No cutlist rows — add cabinet modules first.');
  }

  const safeName = (designName || designId).replace(/[^\w-]+/g, '_');
  const zipName = `${safeName}-production-pack`;

  onProgress?.('Building part list…');
  const csv = cutlistToCsv(rows, 'machine', {
    headerPrefixLines: [
      `designId=${designId}`,
      `clientRevision=${clientRevision}`,
      ...(serverRevision != null ? [`serverRevision=${serverRevision}`] : []),
    ],
  });

  onProgress?.('Running nesting…');
  const boards = boardSpecsFromCutlist(rows, boardSize);
  const nest = await runNestForPack(rows, boards, machine);

  const JSZip = (await import('jszip')).default;
  const zip = new JSZip();

  zip.file('part-list.csv', csv);

  const nestSummary = {
    machine,
    source: nest.source,
    fallbackReason: nest.fallbackReason,
    boardCount: nest.boards.length,
    unplaced: nest.unplaced.length,
    summary: nest.summary,
    boards: nest.boards.map((b, i) => ({
      index: i + 1,
      material: b.board.material,
      thickMm: b.board.thick,
      utilization: b.utilization,
      placedCount: b.placed.length,
    })),
  };
  zip.file('nest-summary.json', JSON.stringify(nestSummary, null, 2));

  if (machine === 'beam-saw' || machine === 'panel-saw') {
    const layouts = nest.boards as GuillotineBoardLayout[];
    if (layouts.some((l) => l.cuts?.length)) {
      try {
        zip.file('cut-sheets.html', buildGuillotineCutSheetHtml(layouts));
      } catch {
        zip.file(
          'cut-sheets-SKIPPED.txt',
          'Guillotine cut sheets could not be rendered from this nest result — re-run nesting in Cutlist.'
        );
      }
      try {
        onProgress?.('Rendering board layout PDF…');
        const pdfBlob = await buildBoardLayoutPdf(layouts, {
          title: `${designName} — board layouts`,
          designName,
        });
        zip.file('board-layouts.pdf', pdfBlob);
      } catch {
        zip.file(
          'board-layouts-SKIPPED.txt',
          'Board layout PDF could not be generated in this browser — open cut-sheets.html and Print to PDF instead.'
        );
      }
    }
  }

  let includedLabels = false;
  if (!skipLabels) {
    onProgress?.('Minting labels (LamnaPlus)…');
    try {
      const labelsBlob = await generateLabelsPdf(rows, {
        project: designName,
        title: `${designName} labels`,
        displayUnit,
        designId,
        clientRevision,
      });
      zip.file('labels.pdf', labelsBlob);
      includedLabels = true;
    } catch (err) {
      if (err instanceof LabelsPlusRequiredError) {
        zip.file(
          'labels-SKIPPED.txt',
          `${err.message}\n\nLink this design to LamnaPlus and re-download the pack for scannable QR labels.`
        );
      } else {
        throw err;
      }
    }
  }

  const utilPct =
    nest.summary?.overallUtilization != null
      ? nest.summary.overallUtilization * 100
      : nest.boards.length > 0
        ? (nest.boards.reduce((s, b) => s + b.utilization, 0) / nest.boards.length) * 100
        : null;

  const readme = [
    `Lamna production pack — ${designName}`,
    `Design ID: ${designId}`,
    `Revision: client r${clientRevision}${serverRevision != null ? ` / server r${serverRevision}` : ''}`,
    `Generated: ${new Date().toISOString()}`,
    '',
    'Contents:',
    '- part-list.csv — machine cutlist (TSV columns for shop import)',
    ...(includedLabels
      ? ['- labels.pdf — A4 panel labels with Plus-minted QR codes']
      : ['- labels.pdf — NOT INCLUDED (see labels-SKIPPED.txt if present)']),
    '- nest-summary.json — board count, utilization, placement summary',
    ...(machine === 'beam-saw' || machine === 'panel-saw'
      ? [
          '- board-layouts.pdf — guillotine diagrams + cut sequence (print-ready)',
          '- cut-sheets.html — same diagrams in HTML (browser Print to PDF fallback)',
        ]
      : []),
    '',
    `Nesting: ${nest.boards.length} board(s)${utilPct != null ? `, ${utilPct.toFixed(1)}% utilization` : ''}`,
    nest.unplaced.length > 0
      ? `WARNING: ${nest.unplaced.length} panel(s) did not fit — adjust board sizes.`
      : '',
    nest.source === 'local'
      ? `NOTE: ${nest.fallbackReason ?? 'Local nesting preview — re-run when Plus optimizer is online.'}`
      : 'Nesting source: LamnaPlus optimizer (factory record).',
  ]
    .filter(Boolean)
    .join('\n');
  zip.file('README.txt', readme);

  onProgress?.('Packaging ZIP…');
  const blob = await zip.generateAsync({ type: 'blob' });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = `${zipName}.zip`;
  document.body.appendChild(a);
  a.click();
  document.body.removeChild(a);
  URL.revokeObjectURL(url);

  return {
    source: nest.source,
    boardCount: nest.boards.length,
    utilizationPct: utilPct,
    unplacedCount: nest.unplaced.length,
    includedLabels,
  };
}

export { LabelsPlusRequiredError };
