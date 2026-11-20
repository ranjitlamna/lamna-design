import type { CutlistRow } from '@lamna/types';
import type { BoardSpec, GuillotineBoardLayout } from '@lamna/parametric';
import {
  cutlistToCsv,
  boardSpecsFromCatalog,
  FALLBACK_BOARD_SIZE,
  boardIdsForCutlistRows,
  type BoardCatalogEntry,
} from '@lamna/parametric';
import { generateLabelsPdf, LabelsPlusRequiredError } from './labels';
import { buildGuillotineCutSheetHtml } from '../components/workspace/GuillotineNestingBoard';
import { buildBoardLayoutPdf } from './boardLayoutPdf';
import { buildMaterialRequirementPdf, materialRequirementCsv } from './materialRequirementSheet';
import {
  plusOfflineCapabilities,
  productionPackReadmePlusSection,
} from '../lib/plusOfflineStatus';
import { cutlistDiffToCsv, diffCutlistRows } from '../lib/cutlistRevisionDiff';
import { resolvePackRevisionDiffInput, savePackCutlistSnapshot } from '../lib/packCutlistSnapshot';
import { runLocalNest, type NestingMachine, type NestingRunResult } from '../hooks/useNesting';
import { designApi } from '../lib/api';
import type { DisplayLengthUnit } from '../lib/lengthDisplay';

export const FALLBACK_BOARD_SIZE_WEB = FALLBACK_BOARD_SIZE;

export function boardSpecsFromCutlist(
  rows: CutlistRow[],
  boardSize: { width: number; length: number; kerf?: number } = FALLBACK_BOARD_SIZE,
  catalog?: BoardCatalogEntry[]
): BoardSpec[] {
  return boardSpecsFromCatalog(rows, catalog, boardSize);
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
    const local = runLocalNest(rows, boards, machine);
    const reason =
      status && status >= 400 && status < 500
        ? `Server nesting rejected (${status}) — used local engine instead.`
        : 'Nesting service unreachable — used local engine instead.';
    return {
      ...local,
      source: 'local',
      fallbackReason: reason,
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
  boardSize?: { width: number; length: number; kerf?: number };
  catalog?: BoardCatalogEntry[];
  skipLabels?: boolean;
  onProgress?: (step: string) => void;
  /** When false, README documents preview-mode limitations (rev 10 P0). */
  plusLinked?: boolean;
  /** Prior cutlist snapshot for revision-diff.csv (rev 10 P3). */
  previousRows?: CutlistRow[];
  previousRevision?: number;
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
    boardSize = FALLBACK_BOARD_SIZE,
    catalog,
    skipLabels = false,
    onProgress,
    plusLinked,
    previousRows,
    previousRevision,
  } = options;

  if (rows.length === 0) {
    throw new Error('No cutlist rows — add cabinet modules first.');
  }

  const safeName = (designName || designId).replace(/[^\w-]+/g, '_');
  const zipName = `${safeName}-production-pack`;

  const diffInput = resolvePackRevisionDiffInput(designId, clientRevision, {
    previousRows,
    previousRevision,
  });

  onProgress?.('Building part list…');
  const csv = cutlistToCsv(rows, 'machine', {
    headerPrefixLines: [
      `designId=${designId}`,
      `clientRevision=${clientRevision}`,
      ...(serverRevision != null ? [`serverRevision=${serverRevision}`] : []),
    ],
  });

  onProgress?.('Running nesting…');
  const boards = boardSpecsFromCutlist(rows, boardSize, catalog);
  const nest = await runNestForPack(rows, boards, machine);

  const JSZip = (await import('jszip')).default;
  const zip = new JSZip();

  zip.file('part-list.csv', csv);

  if (diffInput.previousRows?.length && diffInput.previousRevision != null && diffInput.previousRevision !== clientRevision) {
    const diff = diffCutlistRows(diffInput.previousRows, rows);
    zip.file(
      'revision-diff.csv',
      cutlistDiffToCsv(diff, diffInput.previousRevision, clientRevision)
    );
  }

  onProgress?.('Building material requirement sheet…');
  zip.file('material-requirement.csv', materialRequirementCsv(rows, designName));
  try {
    const mrsPdf = await buildMaterialRequirementPdf(rows, {
      designName,
      clientRevision,
    });
    zip.file('material-requirement.pdf', mrsPdf);
  } catch {
    zip.file(
      'material-requirement-SKIPPED.txt',
      'Material requirement PDF could not be generated in this browser.'
    );
  }

  const nestSummary = {
    machine,
    source: nest.source,
    fallbackReason: nest.fallbackReason,
    boardCount: nest.boards.length,
    unplaced: nest.unplaced.length,
    summary: nest.summary,
    boards: nest.boards.map((b, i) => ({
      index: i + 1,
      boardId: (b as { boardId?: string }).boardId ?? `A${i + 1}`,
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
      let panelBoardIds: Array<string | undefined> | undefined;
      try {
        panelBoardIds = boardIdsForCutlistRows(rows, nest.boards ?? []);
      } catch {
        panelBoardIds = undefined;
      }
      const labelsBlob = await generateLabelsPdf(rows, {
        project: designName,
        title: `${designName} labels`,
        displayUnit,
        designId,
        clientRevision,
        panelBoardIds,
      });
      zip.file('labels.pdf', labelsBlob);
      includedLabels = true;
    } catch (err) {
      const msg =
        err instanceof LabelsPlusRequiredError
          ? err.message
          : err instanceof Error
            ? err.message
            : 'Label PDF generation failed';
      zip.file(
        'labels-SKIPPED.txt',
        `${msg}\n\nLink this design to LamnaPlus and re-download the pack for scannable QR labels.`
      );
    }
  }

  const utilPct =
    nest.summary?.overallUtilization != null
      ? nest.summary.overallUtilization * 100
      : nest.boards.length > 0
        ? (nest.boards.reduce((s, b) => s + b.utilization, 0) / nest.boards.length) * 100
        : null;

  const plusCaps = plusOfflineCapabilities(
    plusLinked === true ? 'linked' : plusLinked === false ? 'unlinked' : includedLabels ? 'linked' : 'unlinked'
  );

  const readme = [
    `Lamna production pack — ${designName}`,
    `Design ID: ${designId}`,
    `Revision: client r${clientRevision}${serverRevision != null ? ` / server r${serverRevision}` : ''}`,
    `Generated: ${new Date().toISOString()}`,
    '',
    'Contents:',
    '- part-list.csv — machine cutlist (TSV columns for shop import)',
    '- material-requirement.csv — board material totals by thickness',
    '- material-requirement.pdf — printable MRS for factory sign-off',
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
    '',
    ...productionPackReadmePlusSection(plusCaps),
  ]
    .filter(Boolean)
    .join('\n');
  zip.file('README.txt', readme);

  onProgress?.('Packaging ZIP…');
  const blob = await zip.generateAsync({ type: 'blob' });
  savePackCutlistSnapshot(designId, clientRevision, rows);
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
