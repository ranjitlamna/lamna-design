import { StockCoreSchema, type CutlistRow } from '@lamna/types';
import type { BoardSpec, GuillotineBoardLayout } from '@lamna/parametric';
import {
  cutlistToCsv,
  cutlistPieceCount,
  sawLayoutError,
  expandCutlistQtyForFactory,
  boardSpecsFromCatalog,
  FALLBACK_BOARD_SIZE,
  resolveRowStock,
  sheetDimensions,
  unresolvedStockDescription,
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
import type { LpDesignLinks, LpMaterial } from '../hooks/useLamnaPlus';
import { normalizeMaterialName, resolveLpMaterial } from '../lib/lpMaterialResolve';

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
  machine: NestingMachine,
  requireFactory: boolean,
): Promise<NestingRunResult> {
  try {
    const res = await designApi.post<NestingRunResult>('/nesting', { rows, boards, machine });
    return { ...res.data, source: 'server', machine };
  } catch (err) {
    const response = (err as { response?: { status?: number; data?: { error?: { code?: string; message?: string } } } })?.response;
    const status = response?.status;
    if (response?.data?.error?.code === 'INVALID_SAW_SEQUENCE') {
      throw new Error('Production pack blocked. ' + (response.data.error.message || 'The saw sequence failed stock replay.')
        + ' Recalculate with the updated LamnaPlus optimizer before issuing this pack.');
    }
    if (requireFactory) {
      const message = status ? `LamnaPlus nesting returned HTTP ${status}` : 'LamnaPlus nesting is unavailable';
      throw new Error(`Production pack blocked. ${message}. Retry the factory optimizer or use Cutlist for a local nesting preview.`);
    }
    const local = runLocalNest(rows, boards, machine);
    const reason =
      status && status >= 400 && status < 500
        ? `Server nesting rejected (${status}) — used local engine instead.`
        : 'No usable layout from the nesting service. This pack uses the local nesting engine.';
    return {
      ...local,
      source: 'local',
      fallbackReason: reason,
    };
  }
}

export interface ProductionPackOptions {
  rows: CutlistRow[];
  roomLocations?: Record<string, string>;
  designId: string;
  designName: string;
  clientRevision: number;
  serverRevision?: number | null;
  lastSavedRevision?: number;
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
  labelMessage?: string;
}

async function projectStockForPack(rows: CutlistRow[], designId: string): Promise<CutlistRow[]> {
  const links = await designApi.get<LpDesignLinks>(`/lamnaplus/designs/${designId}/links`);
  const projectId = Number(links.data.design?.lamnaPlusProjectId);
  if (!projectId) throw new Error('Production pack blocked. Link the design to the project that supplies its specified sheets.');
  const { data } = await designApi.get<{ items: LpMaterial[] }>(`/lamnaplus/projects/${projectId}/materials`);
  const index = new Map(data.items.map(item => [normalizeMaterialName(item.name) + '\u0000' + item.id, item]));
  return rows.map(row => {
    const item = resolveRowStock(index, row, projectId, resolveLpMaterial);
    const size = sheetDimensions(item?.boardSize);
    const core = StockCoreSchema.safeParse(item?.woodType);
    if (!item || !size || !core.success || item.hasGrain == null) {
      const reason = row.stockSelection || row.finishCatalogue ? unresolvedStockDescription(row) :
        `${row.panel}: specify a project sheet for ${row.finishMaterial ?? row.material} (${row.thick} mm) in Materials.`;
      throw new Error('Production pack blocked. ' + reason);
    }
    return { ...row, stockSelection: row.stockSelection ?? {
      projectId, materialId: item.id, catalogueName: item.name, finish: item.finishName ?? item.name, core: core.data,
      thick: row.thick, ...size, hasGrain: item.hasGrain,
    }};
  });
}

export async function downloadProductionPackZip(
  options: ProductionPackOptions
): Promise<ProductionPackResult> {
  const {
    rows: designRows,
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

  const savedRevision = serverRevision && serverRevision > 0 &&
    (options.lastSavedRevision === undefined || options.lastSavedRevision === clientRevision) ? serverRevision : undefined;
  const revisionStamp = savedRevision === undefined ? 'DRAFT' : 'r' + savedRevision;
  if (designRows.length === 0) {
    throw new Error('No cutlist rows — add cabinet modules first.');
  }
  const requireFactory = plusLinked === true || designRows.some(row => row.stockSelection);
  const rows = requireFactory
    ? await projectStockForPack(designRows, designId) : designRows;

  const safeName = (designName || designId).replace(/[^\w-]+/g, '_');
  const zipName = `${safeName}-production-pack`;

  const diffInput = savedRevision === undefined ? {} : resolvePackRevisionDiffInput(designId, savedRevision, {
    previousRows,
    previousRevision,
  });

  onProgress?.('Building part list…');
  const csv = cutlistToCsv(expandCutlistQtyForFactory(rows), 'machine', {
    headerPrefixLines: [
      `designId=${designId}`,
      `clientRevision=${clientRevision}`,
      ...(serverRevision != null ? [`serverRevision=${serverRevision}`] : []),
    ],
  });

  onProgress?.('Running nesting…');
  const boards = boardSpecsFromCutlist(rows, boardSize, catalog);
  const nest = await runNestForPack(rows, boards, machine, requireFactory);
  if (nest.unplaced.length) {
    const parts = new Set(nest.unplaced.map(part => {
      const size = Number.isFinite(part.width) && Number.isFinite(part.length)
        ? ` (${part.width} × ${part.length} mm)` : '';
      return part.panel + size;
    }));
    throw new Error(`Production pack blocked. ${nest.unplaced.length} unplaced part(s): ${[...parts].slice(0, 5).join(', ')}. Check stock sheet sizes or revise the design before exporting.`);
  }

  const requested = rows.reduce((count, row) => count + cutlistPieceCount(row), 0);
  const placed = nest.boards.reduce((count, board) => count + board.placed.length, 0);
  if (placed !== requested) throw new Error(`Production pack blocked. Nesting placed ${placed} of ${requested} physical pieces.`);

  if (machine === 'beam-saw' || machine === 'panel-saw') {
    for (const layout of nest.boards) {
      const error = sawLayoutError(layout, machine);
      if (error) throw Error('Production pack blocked. Saw sequence failed stock replay. ' + error);
    }
  }
  const JSZip = (await import('jszip')).default;
  const zip = new JSZip();

  zip.file('part-list.csv', csv);
  if (rows.some(row => row.stockSelection)) {
    zip.file('project-stock.json', JSON.stringify(rows.map(row => ({
      panel: row.panel, moduleId: row.moduleId, quantity: row.copies * (row.qty ?? 1), sheet: row.stockSelection,
    })), null, 2));
  }

  if (savedRevision !== undefined && diffInput.previousRows?.length && diffInput.previousRevision != null && diffInput.previousRevision < savedRevision) {
    const diff = diffCutlistRows(diffInput.previousRows, rows);
    zip.file(
      'revision-diff.csv',
      cutlistDiffToCsv(diff, diffInput.previousRevision, savedRevision)
    );
  }

  onProgress?.('Building material requirement sheet…');
  zip.file('material-requirement.csv', materialRequirementCsv(rows, designName));
  try {
    const mrsPdf = await buildMaterialRequirementPdf(rows, {
      designName,
      revisionStamp,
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
      widthMm: b.board.width,
      lengthMm: b.board.length,
      utilization: b.utilization,
      placedCount: b.placed.length,
    })),
  };
  zip.file('nest-summary.json', JSON.stringify(nestSummary, null, 2));

  if (machine === 'beam-saw' || machine === 'panel-saw') {
    const layouts = nest.boards as GuillotineBoardLayout[];
    if (layouts.length) {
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
  let labelMessage: string | undefined;
  if (!skipLabels && savedRevision === undefined) {
    labelMessage = 'Save this design revision before minting factory labels.';
    zip.file('labels-SKIPPED.txt', labelMessage);
  } else if (!skipLabels) {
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
        clientRevision: savedRevision,
        roomLocations: options.roomLocations,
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
      labelMessage = msg;
      zip.file(
        'labels-SKIPPED.txt',
        err instanceof LabelsPlusRequiredError
          ? `${msg}\n\nCheck the LamnaPlus connection and retry label export.`
          : `${msg}\n\nLabel PDF creation failed. Retry label export before issuing this pack.`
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
    `Drawing revision: ${revisionStamp}`,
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
  if (savedRevision !== undefined) savePackCutlistSnapshot(designId, savedRevision, rows);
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
    labelMessage,
  };
}

export { LabelsPlusRequiredError };
