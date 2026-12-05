import { useMemo, useState } from 'react';
import { toast } from 'sonner';
import {
  labelRoomLocations,
  generateCutlist,
  ruledCutlistFromState,
  summariseRuleApplication,
  type BoardLayout,
  type BoardSpec,
  boardSpecsFromCatalog,
  FALLBACK_BOARD_SIZE,
  stockSheetsFromCatalog,
  nestBoardLabel,
  nestPanels,
  boardIdsForCutlistRows,
  grainHoldForRows,
  partReconciliation,
} from '@lamna/parametric';
import { useOptionalDesignId } from './dock/DesignContext';
import { downloadModuleAssemblyPdf } from '../../services/assemblyPdf';
import type { EnrichedCutlistRow } from '@lamna/parametric';
import type { CutlistRow } from '@lamna/types';
import { useDesignStore } from '../../stores/design.store';
import { exportCutlistCsv } from '../../services/cutlist';
import {
  downloadServerCncBundle,
useCncFormats,
} from '../../services/cnc';
import type { CncBundleFormat } from '@lamna/parametric';
import { downloadLabelsPdf, labelsCutlistFromState, LabelsPlusRequiredError } from '../../services/labels';

/** Fallback 4×8 sheet when catalog has no boardSizes. */
const FALLBACK_BOARD = FALLBACK_BOARD_SIZE;
import { downloadQuotePdf } from '../../services/quote';
import {
  ArrowDownTrayIcon,
  QrCodeIcon,
  DocumentTextIcon,
  CloudArrowUpIcon,
} from '@heroicons/react/24/outline';
import { useWorkspaceStore } from '../../stores/workspace.store';
import { cutlistFinishLabel } from '../../lib/cutlistFinish';
import { formatBlockedReasons, pickRuleIdForBlockedRow } from '../../lib/ruleExplainability';
import { useNesting, TRUESHAPE_ALGORITHM_ID } from '../../hooks/useNesting';
import { useLpDesignLinks } from '../../hooks/useLamnaPlus';
import { useMaterials } from '../../hooks/useMaterials';
import { GuillotineNestingBoard, downloadGuillotineCutSheet, downloadBoardLayoutPdf } from './GuillotineNestingBoard';
import type { GuillotineBoardLayout } from '@lamna/parametric';

type CutlistTab = 'lines' | 'nesting' | 'cnc';

function RevisionBadge({
  designId,
  clientRevision,
  serverRevision,
}: {
  designId: string | null;
  clientRevision: number;
  serverRevision: number;
}) {
  return (
    <span
      className="inline-flex shrink-0 items-center gap-1 rounded-md border border-[color:var(--border)] bg-[color:var(--muted)]/35 px-2 py-0.5 font-mono text-[10px] text-[color:var(--muted-foreground)]"
      title={
        designId
          ? `Exports / nesting / CAM use design ${designId} at client rev ${clientRevision} (server ${serverRevision}).`
          : `Client rev ${clientRevision} · server rev ${serverRevision}. Save the design for a stable designId on CSV headers.`
      }
    >
      <span className="font-semibold text-[color:var(--foreground)]">rev</span>
      <span>c{clientRevision}</span>
      <span aria-hidden>·</span>
      <span>s{serverRevision}</span>
    </span>
  );
}

function BoardPreview({ layout }: { layout: BoardLayout }) {
  const W = 320;
  const H = 160;
  const sx = W / layout.board.length;
  const sy = H / layout.board.width;
  return (
    <svg viewBox={`0 0 ${W} ${H}`} className="h-32 w-full border border-[color:var(--border)] bg-[color:var(--muted)]/20">
      {layout.placed.map((r, i) => (
        <g key={i}>
          <rect
            x={r.x * sx}
            y={r.y * sy}
            width={r.w * sx}
            height={r.h * sy}
            fill="#93c5fd"
            stroke="#1d4ed8"
            strokeWidth={0.5}
          />
          <text
            x={r.x * sx + 2}
            y={r.y * sy + 8}
            fontSize="6"
            fill="#1e3a8a"
            style={{ pointerEvents: 'none' }}
          >
            {r.panel}
          </text>
        </g>
      ))}
    </svg>
  );
}

function CutlistNestingTab({ rows }: { rows: CutlistRow[] }) {
  const nesting = useNesting();
  const designName = useDesignStore((s) => s.state.designName);
  const matsQ = useMaterials();
  const catalog = matsQ.data;
  const [machine, setMachine] = useState<'cnc-router' | 'beam-saw' | 'panel-saw'>('cnc-router');
  const [trueShape, setTrueShape] = useState(false);
  const [boardSize, setBoardSize] = useState(() => ({
    width: FALLBACK_BOARD.width,
    length: FALLBACK_BOARD.length,
    kerf: FALLBACK_BOARD.kerf,
  }));

  const stock = useMemo(() => stockSheetsFromCatalog(rows, catalog, boardSize), [rows, catalog, boardSize]);
  const grainHold = useMemo(() => grainHoldForRows(rows), [rows]);
  const [acceptedHold, setAcceptedHold] = useState<string | null>(null);
  const grainAccepted = Boolean(grainHold) && acceptedHold === grainHold;

  const boards: BoardSpec[] = useMemo(
    () => boardSpecsFromCatalog(rows, catalog, boardSize),
    [rows, catalog, boardSize]
  );

  const onNest = () => {
    if (rows.length === 0) return;
    nesting.mutate(
      {
        rows,
        boards,
        machine,
        algorithm: trueShape && machine === 'cnc-router' ? TRUESHAPE_ALGORITHM_ID : undefined,
      },
      {
        onSuccess: (result) => {
          if (result.source === 'local' && result.fallbackReason) {
            toast.warning(result.fallbackReason);
          }
        },
        onError: (err) => {
          const msg =
            (err as { response?: { data?: { message?: string } } })?.response?.data?.message ??
            'Nesting failed — check the cutlist rows and board sizes.';
          toast.error(msg);
        },
      }
    );
  };

  return (
    <div className="flex min-h-0 flex-1 flex-col gap-3 overflow-auto p-3 text-[11px]">
      <p className="text-[10px] leading-snug text-[color:var(--muted-foreground)]">
        Sheet layouts per material/thickness. Uses the same server/local engine as Manufacturing → Board nesting.
        Plus nest accepts <code className="font-mono">boards[]</code> only — catalog sizes expand into that list.
      </p>
      {stock.length > 0 ? (
        <ul className="flex flex-wrap gap-1" data-testid="nest-stock-sizes">
          {stock.map((s) => (
            <li
              key={`${s.material}|${s.thick}|${s.length}x${s.width}`}
              className="rounded border border-[color:var(--border)] px-1.5 py-0.5 font-mono text-[10px]"
              data-testid={`nest-stock-${s.length}x${s.width}`}
            >
              {s.material} {s.length}×{s.width}
              {s.qty != null ? ` ×${s.qty}` : ''}
            </li>
          ))}
        </ul>
      ) : null}
      <div className="grid grid-cols-4 gap-2">
        <label className="col-span-4 space-y-0.5">
          <span className="text-[10px] text-[color:var(--muted-foreground)]">Machine</span>
          <select
            value={machine}
            onChange={(e) => setMachine(e.target.value as typeof machine)}
            className="ws-input h-7 w-full text-[11px]"
          >
            <option value="cnc-router">CNC router (free-form)</option>
            <option value="beam-saw">Beam saw (rip + crosscut)</option>
            <option value="panel-saw">Panel saw (head cuts OK)</option>
          </select>
        </label>
        {machine === 'cnc-router' && (
          <label className="col-span-4 flex items-center gap-2 text-[10px]">
            <input
              type="checkbox"
              checked={trueShape}
              onChange={(e) => setTrueShape(e.target.checked)}
            />
            True-shape + rotation opt
          </label>
        )}
        <label className="space-y-0.5">
          <span className="text-[10px] text-[color:var(--muted-foreground)]">Board W (mm)</span>
          <input
            type="number"
            value={boardSize.width}
            onChange={(e) => setBoardSize((b) => ({ ...b, width: Number(e.target.value) || 0 }))}
            className="ws-input h-7 w-full text-[11px]"
          />
        </label>
        <label className="space-y-0.5">
          <span className="text-[10px] text-[color:var(--muted-foreground)]">Board L (mm)</span>
          <input
            type="number"
            value={boardSize.length}
            onChange={(e) => setBoardSize((b) => ({ ...b, length: Number(e.target.value) || 0 }))}
            className="ws-input h-7 w-full text-[11px]"
          />
        </label>
        <label className="space-y-0.5">
          <span className="text-[10px] text-[color:var(--muted-foreground)]">Kerf (mm)</span>
          <input
            type="number"
            value={boardSize.kerf}
            onChange={(e) => setBoardSize((b) => ({ ...b, kerf: Number(e.target.value) || 0 }))}
            className="ws-input h-7 w-full text-[11px]"
          />
        </label>
      </div>
      {grainHold && (
        <div className="rounded-md border border-amber-500/40 bg-amber-500/10 px-2 py-1.5 text-[10px] text-amber-800 dark:text-amber-200" data-testid="grain-hold">
          <p>{grainHold}</p>
          <label className="mt-1 flex items-center gap-1">
            <input
              type="checkbox"
              checked={grainAccepted}
              onChange={(e) => setAcceptedHold(e.target.checked ? grainHold : null)}
            />
            Operator accepts the held pattern
          </label>
        </div>
      )}
      <button
        type="button"
        onClick={onNest}
        disabled={rows.length === 0 || nesting.isPending || (Boolean(grainHold) && !grainAccepted)}
        className="inline-flex w-fit items-center justify-center rounded-md bg-[color:var(--primary)] px-3 py-1.5 text-[11px] font-semibold text-[color:var(--primary-foreground)] hover:bg-[color:var(--primary-dim)] disabled:opacity-50"
      >
        {nesting.isPending ? 'Computing…' : 'Run nesting'}
      </button>
      {nesting.data && (
        <div className="space-y-3 border-t border-[color:var(--border)] pt-3">
          {nesting.data.source === 'local' && (
            <p className="rounded-md border border-amber-500/40 bg-amber-500/10 px-2 py-1.5 text-[10px] text-amber-600 dark:text-amber-400">
              Offline preview — LamnaPlus optimizer unreachable. Numbers match the shared engine but this
              run isn’t recorded factory-side; re-run when back online.
            </p>
          )}
          <p className="text-[color:var(--foreground)]">
            Design nesting estimate: {nesting.data.boards.length} board(s)
            {nesting.data.unplaced.length > 0
              ? ` · ${nesting.data.unplaced.length} panel(s) didn’t fit`
              : ' · all panels placed'}
            . Use the saved LamnaPlus requirements for procurement.
          </p>
          {nesting.data.summary && (
            <p className="rounded-md border border-[color:var(--border)] bg-[color:var(--muted)]/25 px-2 py-1.5 text-[10px]">
              <strong>Sheet use:</strong> {(nesting.data.summary.overallUtilization * 100).toFixed(1)}% ·{' '}
              <span className="text-[color:var(--muted-foreground)]">
                {nesting.data.summary.placedRectCount} rects · waste ≈{' '}
                {(
                  (nesting.data.summary.totalBoardAreaMm2 - nesting.data.summary.totalPlacedAreaMm2) /
                  1_000_000
                ).toFixed(2)}{' '}
                m²
              </span>
            </p>
          )}
          <ul className="space-y-2">
            {nesting.data.boards.map((b, i) => {
              const isGuillotine =
                (machine === 'beam-saw' || machine === 'panel-saw') &&
                'cuts' in b &&
                Array.isArray((b as GuillotineBoardLayout).cuts);
              const label = nestBoardLabel(b, i);
              return (
                <li key={i} className="rounded-md border border-[color:var(--border)] p-2">
                  {isGuillotine ? (
                    <GuillotineNestingBoard layout={b as GuillotineBoardLayout} boardLabel={label} />
                  ) : (
                    <>
                      <div className="mb-1 text-[10px] text-[color:var(--muted-foreground)]">{label}</div>
                      <BoardPreview layout={b} />
                    </>
                  )}
                </li>
              );
            })}
          </ul>
          {(machine === 'beam-saw' || machine === 'panel-saw') && nesting.data.boards.length > 0 && (
            <div className="flex flex-wrap gap-2">
              <button
                type="button"
                onClick={() =>
                  downloadBoardLayoutPdf(
                    nesting.data!.boards as GuillotineBoardLayout[],
                    'board-layouts.pdf',
                    { designName: designName ?? undefined }
                  ).catch(() => undefined)
                }
                className="inline-flex items-center rounded-md border border-[color:var(--border)] px-2 py-1 text-[10px] hover:bg-[color:var(--muted)]/30"
              >
                Download board PDF
              </button>
              <button
                type="button"
                onClick={() =>
                  downloadGuillotineCutSheet(
                    nesting.data!.boards as GuillotineBoardLayout[],
                    'cut-sheets.html'
                  )
                }
                className="inline-flex items-center rounded-md border border-[color:var(--border)] px-2 py-1 text-[10px] hover:bg-[color:var(--muted)]/30"
              >
                Print cut sheets (HTML)
              </button>
            </div>
          )}
        </div>
      )}
    </div>
  );
}

function CutlistCncTab({
  rows,
  designName,
  designId,
  clientRevision,
  cncEnabled,
  enabledFormats,
}: {
  rows: CutlistRow[];
  designName: string;
  designId: string | null;
  clientRevision: number;
  cncEnabled: boolean;
  enabledFormats: string[];
}) {
  const [format, setFormat] = useState<string>('');
  const [busy, setBusy] = useState(false);

  const onExportBundle = async () => {
    if (!format || rows.length === 0) {
      toast.message('Pick a format first');
      return;
    }
    if (format === 'tsv') {
      exportCutlistCsv(rows, `${designName || 'cutlist'}.tsv`, 'machine');
      toast.success('TSV downloaded');
      return;
    }
    {
      if (!cncEnabled) {
        toast.error('Server CAM not enabled (CNC_EXPORT_FORMATS on server).');
        return;
      }
      setBusy(true);
      try {
        await downloadServerCncBundle(rows, {
          project: designName || undefined,
          designId: designId ?? undefined,
          designRevision: clientRevision,
          formats:format==='server'?undefined:[format as CncBundleFormat],
        });
        toast.success('Server CAM bundle downloaded');
      } catch {
        toast.error('Server CAM bundle failed');
      } finally {
        setBusy(false);
      }
      return;
    }
  };

  return (
    <div className="flex min-h-0 flex-1 flex-col gap-3 overflow-auto p-3 text-[11px]">
      <p className="text-[10px] leading-snug text-[color:var(--muted-foreground)]">
        One export control — pick a postprocessor or server pack (same rev as the badge above).
      </p>
      <label className="block space-y-1">
        <span className="text-[10px] font-medium text-[color:var(--muted-foreground)]">Format</span>
        <select
          value={format}
          onChange={(e) => setFormat(e.target.value)}
          className="ws-input h-8 w-full max-w-md text-[11px]"
          disabled={rows.length === 0}
        >
          <option value="">Choose format…</option>
          <option value="tsv">TSV (machine · no headers)</option>
          {enabledFormats.map((id) => (
            <option key={id} value={id}>
              {id.toUpperCase()}
            </option>
          ))}
          <option value="server" disabled={!cncEnabled}>
            Server CAM bundle{!cncEnabled ? ' (disabled)' : ` (${enabledFormats.join(', ') || 'formats'})`}
          </option>
        </select>
      </label>
      <button
        type="button"
        disabled={rows.length === 0 || !format || busy || (format === 'server' && !cncEnabled)}
        onClick={() => void onExportBundle()}
        className="inline-flex w-fit items-center gap-1 rounded-md border border-[color:var(--border)] bg-[color:var(--card)] px-3 py-1.5 text-[11px] font-semibold hover:bg-[color:var(--muted)] disabled:opacity-50"
      >
        <ArrowDownTrayIcon className="size-3.5" />
        {busy ? '…' : 'Export bundle'}
      </button>
    </div>
  );
}

export function CutlistPanel({
  readOnly = false,
  rows: rowsOverride,
  designName: designNameOverride,
  initialTab = 'lines',
}: {
  readOnly?: boolean;
  rows?: CutlistRow[];
  designName?: string;
  initialTab?: CutlistTab;
}) {
  const designState = useDesignStore(s => s.state);
  const storeDesignName = useDesignStore((s) => s.state.designName);
  const designName = designNameOverride ?? storeDesignName;
  const mfgRules = useDesignStore((s) => s.state.mfgRules);
  const displayLengthUnit = useWorkspaceStore((s) => s.displayLengthUnit);
  const openPanel = useWorkspaceStore((s) => s.openPanel);
  const setMfgRulesHighlightRuleId = useWorkspaceStore((s) => s.setMfgRulesHighlightRuleId);
  const designId = useOptionalDesignId();
  const linksQ = useLpDesignLinks(designId);
  const lpLinked = Boolean(linksQ.data?.design?.lamnaPlusProjectId);
  const matsQ = useMaterials();
  const clientRevision = useDesignStore((s) => s.revision);
  const serverRevision = useDesignStore((s) => s.serverRevision);

  const [tab, setTab] = useState<CutlistTab>(initialTab);
  const [search, setSearch] = useState('');
  const [materialFilter, setMaterialFilter] = useState('');
  const [thickFilter, setThickFilter] = useState<number | ''>('');

  const rows: EnrichedCutlistRow[] = useMemo(
    () => ruledCutlistFromState(designState, rowsOverride),
    [designState, rowsOverride]
  );

  const cutRows = rows as CutlistRow[];

  const coverage = useMemo(() => summariseRuleApplication(rows), [rows]);
  const flaggedCount = useMemo(
    () => rows.filter((r) => r.reviewFlags && r.reviewFlags.length > 0).length,
    [rows]
  );
  const publishBlockedCount = useMemo(
    () => rows.filter((r) => r.publishBlockReasons && r.publishBlockReasons.length > 0).length,
    [rows]
  );
  const ruleNameById = useMemo(() => {
    const map: Record<string, string> = {};
    for (const r of mfgRules ?? []) map[r.id] = r.name;
    return map;
  }, [mfgRules]);

  const cncFormats = useCncFormats();
  const cncEnabled = (cncFormats.data?.enabled?.length ?? 0) > 0;
  const enabledFormats = cncFormats.data?.enabled ?? [];

  const materials = useMemo(() => {
    return Array.from(new Set(rows.map((r) => r.material))).sort();
  }, [rows]);
  const thicknesses = useMemo(() => {
    return Array.from(new Set(rows.map((r) => r.thick))).sort((a, b) => a - b);
  }, [rows]);

  const filteredRows = useMemo(() => {
    const q = search.trim().toLowerCase();
    return rows.filter((r) => {
      if (materialFilter && r.material !== materialFilter) return false;
      if (thickFilter !== '' && r.thick !== thickFilter) return false;
      if (
        q &&
        !r.panel.toLowerCase().includes(q) &&
        !r.material.toLowerCase().includes(q) &&
        !(r.info ?? '').toLowerCase().includes(q)
      )
        return false;
      return true;
    });
  }, [rows, search, materialFilter, thickFilter]);

  const totalPanels = filteredRows.reduce((sum, r) => sum + r.copies, 0);

  const tabBtn = (id: CutlistTab, label: string) => (
    <button
      key={id}
      type="button"
      role="tab"
      data-testid={`cutlist-tab-${id}`}
      aria-selected={tab === id}
      onClick={() => setTab(id)}
      className={`rounded-md px-2.5 py-1 text-[11px] font-medium transition ${
        tab === id
          ? 'bg-[color:var(--primary)] text-[color:var(--primary-foreground)]'
          : 'text-[color:var(--muted-foreground)] hover:bg-[color:var(--muted)]'
      }`}
    >
      {label}
    </button>
  );

  return (
    <div className="flex h-full flex-col" data-testid="cutlist-panel">
      <div
        className="flex flex-wrap items-center gap-2 border-b border-[color:var(--border)] bg-[color:var(--card)] px-3 py-1.5"
        role="tablist"
        aria-label="Cutlist sections"
      >
        <div className="flex flex-wrap items-center gap-1">
          {tabBtn('lines', 'Lines')}
          {tabBtn('nesting', 'Nesting')}
          {!readOnly ? tabBtn('cnc', 'CNC') : null}
        </div>
        {!rowsOverride ? (
          <RevisionBadge designId={designId} clientRevision={clientRevision} serverRevision={serverRevision} />
        ) : null}
      </div>

      {tab === 'lines' && (
        <>
          <div className="flex flex-wrap items-center justify-between gap-2 border-b border-[color:var(--border)] bg-[color:var(--card)] px-3 py-1.5">
            <p className="text-[11px] text-[color:var(--muted-foreground)] tabular-nums">
              {rows.length === 0
                ? '0 panels'
                : `${filteredRows.length}/${rows.length} panel(s) · ${totalPanels} total`}
            </p>
            {!readOnly ? (
            <div className="flex flex-wrap items-center gap-1">
              <button
                type="button"
                onClick={() =>
                  exportCutlistCsv(rows, `${designName || 'cutlist'}.csv`, 'human', {
                    displayUnit: displayLengthUnit,
                    headerPrefixLines: designId
                      ? [
                          `designId=${designId}`,
                          `clientRevision=${clientRevision}`,
                          `serverRevision=${serverRevision}`,
                        ]
                      : undefined,
                  })
                }
                disabled={rows.length === 0}
                className="inline-flex items-center gap-1 rounded-md border border-[color:var(--border)] px-2 py-1 text-[11px] hover:bg-[color:var(--muted)] disabled:opacity-50"
              >
                <ArrowDownTrayIcon className="size-3" />
                CSV
              </button>
              <button
                type="button"
                onClick={async () => {
                  try {
                    const snapshot = useDesignStore.getState();
                    if (designId && (snapshot.serverRevision <= 0 || snapshot.lastSavedRevision !== snapshot.revision)) {
                      toast.message('Save the design before minting factory labels.');
                      return;
                    }
                    const labelRows = ruledCutlistFromState(
                      snapshot.state, labelsCutlistFromState(snapshot.state)
                    );
                    const specs = boardSpecsFromCatalog(labelRows, matsQ.data);
                    const nest = nestPanels(labelRows, specs);
                    await downloadLabelsPdf(
                      labelRows,
                      `${designName || 'labels'}.pdf`,
                      {
                      project: designName,
                      title: `${designName} labels`,
                      displayUnit: displayLengthUnit,
                      designId: designId ?? undefined,
                      clientRevision: snapshot.serverRevision || undefined,
                      roomLocations: labelRoomLocations(snapshot.state),
                      panelBoardIds: boardIdsForCutlistRows(labelRows, nest.boards),
                    });
                  } catch (err) {
                    if (err instanceof LabelsPlusRequiredError) {
                      toast.error(err.message);
                      return;
                    }
                    toast.error('Failed to generate labels');
                  }
                }}
                disabled={rows.length === 0 || !lpLinked}
                className="inline-flex items-center gap-1 rounded-md border border-[color:var(--border)] px-2 py-1 text-[11px] hover:bg-[color:var(--muted)] disabled:opacity-50"
                title={
                  lpLinked
                    ? 'Printable A4 panel labels with Plus-minted QR codes'
                    : 'Link this design to a LamnaPlus project to mint scannable labels'
                }
              >
                <QrCodeIcon className="size-3" />
                Labels
              </button>
              <button
                type="button"
                onClick={async () => {
                  try {
                    const ds = useDesignStore.getState();
                    await downloadQuotePdf(
                      {
                        designState: ds.state,
                        rows,
                        customer: { name: 'Customer' },
                        org: { name: 'Lamna Design' },
                        displayLengthNote:
                          displayLengthUnit === 'mm'
                            ? undefined
                            : `Workspace length display: ${displayLengthUnit} (CSV/labels use this where shown; quantities remain mm / m²).`,
                        exportRevision: designId
                          ? {
                              clientRevision: ds.revision,
                              serverRevision: ds.serverRevision,
                              designId,
                            }
                          : undefined,
                      },
                      `${designName || 'quote'}.pdf`
                    );
                  } catch {
                    toast.error('Failed to generate quote');
                  }
                }}
                disabled={rows.length === 0}
                className="inline-flex items-center gap-1 rounded-md border border-[color:var(--border)] px-2 py-1 text-[11px] hover:bg-[color:var(--muted)] disabled:opacity-50"
                title="Client quote / presentation PDF"
              >
                <DocumentTextIcon className="size-3" />
                Quote
              </button>
              <button
                type="button"
                onClick={() => {
                  const st = useDesignStore.getState().state;
                  const mod = st.rooms[0]?.modules[0];
                  if (!mod) {
                    toast.error('Add a module in a room first.');
                    return;
                  }
                  const sub = generateCutlist([mod]);
                  if (sub.length === 0) {
                    toast.error('No cutlist for that module yet.');
                    return;
                  }
                  try {
                    downloadModuleAssemblyPdf(mod, sub, st.designName || 'Design');
                    toast.success('Assembly PDF (BI-Mf1) downloaded');
                  } catch {
                    toast.error('Assembly PDF failed');
                  }
                }}
                className="inline-flex items-center gap-1 rounded-md border border-[color:var(--border)] px-2 py-1 text-[11px] hover:bg-[color:var(--muted)]"
                title="3-page handout: exploded math + BOM (uses first room’s first module)"
              >
                Assembly
              </button>
              <PushToLamnaPlusButton disabled={rows.length === 0} />
            </div>
            ) : null}
          </div>
          {(mfgRules?.length ?? 0) > 0 && rows.length > 0 && (
            <div
              className={`flex items-center justify-between gap-2 border-b border-[color:var(--border)] px-3 py-1 text-[11px] ${
                publishBlockedCount > 0
                  ? 'bg-red-500/10 text-red-950'
                  : flaggedCount > 0
                    ? 'bg-amber-500/10 text-amber-900'
                    : 'bg-emerald-500/10 text-emerald-900'
              }`}
            >
              <span>
                <strong>{publishBlockedCount}</strong> WO-blocked · <strong>{flaggedCount}</strong> flagged ·{' '}
                {Object.keys(coverage).length} rule
                {Object.keys(coverage).length === 1 ? '' : 's'} fired
              </span>
              <span className="max-w-[60%] truncate font-mono text-[10px]" title={JSON.stringify(coverage)}>
                {Object.entries(coverage)
                  .slice(0, 4)
                  .map(([id, n]) => `${ruleNameById[id] ?? id.slice(-6)}×${n}`)
                  .join(' · ')}
                {Object.keys(coverage).length > 4 ? ' …' : ''}
              </span>
            </div>
          )}
          {rows.length > 0 && (
            <div className="flex flex-wrap items-center gap-1 border-b border-[color:var(--border)] bg-[color:var(--card)] px-3 py-1">
              <input
                type="search"
                value={search}
                onChange={(e) => setSearch(e.target.value)}
                placeholder="Search panel / material…"
                className="ws-input h-6 flex-1 text-[11px]"
              />
              <select
                value={materialFilter}
                onChange={(e) => setMaterialFilter(e.target.value)}
                className="ws-input h-6 max-w-[120px] text-[11px]"
              >
                <option value="">All materials</option>
                {materials.map((m) => (
                  <option key={m} value={m}>
                    {m}
                  </option>
                ))}
              </select>
              <select
                value={thickFilter}
                onChange={(e) => setThickFilter(e.target.value === '' ? '' : Number(e.target.value))}
                className="ws-input h-6 text-[11px]"
              >
                <option value="">All thk</option>
                {thicknesses.map((t) => (
                  <option key={t} value={t}>
                    {t}mm
                  </option>
                ))}
              </select>
              {(search || materialFilter || thickFilter !== '') && (
                <button
                  type="button"
                  onClick={() => {
                    setSearch('');
                    setMaterialFilter('');
                    setThickFilter('');
                  }}
                  className="rounded px-1.5 text-[10px] hover:bg-[color:var(--muted)]"
                  title="Clear filters"
                >
                  ×
                </button>
              )}
            </div>
          )}
          {rows.length === 0 ? (
            <p className="p-4 text-xs text-[color:var(--muted-foreground)]">Add modules to see panels.</p>
          ) : (
            <div className="min-h-0 flex-1 overflow-auto">
              <table className="w-full text-[11px]">
                <thead className="sticky top-0 border-b border-[color:var(--border)] bg-[color:var(--card)] text-[color:var(--muted-foreground)]">
                  <tr>
                    <th className="px-3 py-1.5 text-left text-[10px] font-semibold uppercase tracking-wider">Panel</th>
                    <th className="px-3 py-1.5 text-right text-[10px] font-semibold uppercase tracking-wider">Qty</th>
                    <th className="px-3 py-1.5 text-right text-[10px] font-semibold uppercase tracking-wider">Thk</th>
                    <th className="px-3 py-1.5 text-right text-[10px] font-semibold uppercase tracking-wider">W</th>
                    <th className="px-3 py-1.5 text-right text-[10px] font-semibold uppercase tracking-wider">L</th>
                    <th className="px-3 py-1.5 text-right text-[10px] font-semibold uppercase tracking-wider" title="Issue blank after adding the tape. The saw cuts the finished size minus this tape.">Issue blank L×W</th>
                    <th className="px-3 py-1.5 text-right" title="Net panel before applying edge tape, mm">Saw cut L×W</th>
                    <th className="px-3 py-1.5 text-left text-[10px] font-semibold uppercase tracking-wider">Material</th>
                    <th className="px-3 py-1.5 text-left text-[10px] font-semibold uppercase tracking-wider">Finish</th>
                    <th className="px-3 py-1.5 text-left text-[10px] font-semibold uppercase tracking-wider">Edges</th>
                    <th className="px-3 py-1.5 text-left text-[10px] font-semibold uppercase tracking-wider">Mfg</th>
                  </tr>
                </thead>
                <tbody>
                  {filteredRows.map((r, i) => {
                    const enriched = r as EnrichedCutlistRow;
                    const check = partReconciliation(r);
                    const flagged = (enriched.reviewFlags?.length ?? 0) > 0;
                    const blocked = (enriched.publishBlockReasons?.length ?? 0) > 0;
                    return (
                      <tr
                        key={`${r.panel}-${i}`}
                        className={`border-b border-[color:var(--border)]/40 hover:bg-[color:var(--muted)]/40 ${
                          blocked ? 'bg-red-500/5' : flagged ? 'bg-amber-500/5' : ''
                        }`}
                      >
                        <td className="px-3 py-1">{r.panel}</td>
                        <td className="px-3 py-1 text-right font-mono">{r.copies}</td>
                        <td className="px-3 py-1 text-right font-mono">{r.thick}</td>
                        <td className="px-3 py-1 text-right font-mono">{r.width}</td>
                        <td className="px-3 py-1 text-right font-mono">{r.length}</td>
                        <td className="px-3 py-1 text-right font-mono" title={check.tape ?? check.boring} data-testid="cutlist-blank">
                          {check.tape ?? [check.blankLengthMm, check.blankWidthMm].map(mm => +mm.toFixed(3)).join('×')}
                        </td>
                        <td className="px-3 py-1 text-right font-mono" data-testid="cutlist-saw">
                          {check.tape || Math.min(check.sawLengthMm, check.sawWidthMm) <= 0 ? 'Check tape' : [check.sawLengthMm, check.sawWidthMm].map(mm => +mm.toFixed(3)).join('×')}
                        </td>
                        <td className="px-3 py-1">{r.material}</td>
                        <td className="px-3 py-1">{cutlistFinishLabel(r)}</td>
                        <td className="px-3 py-1 font-mono text-[color:var(--muted-foreground)]">
                          {r.f}/{r.b}/{r.l}/{r.r}
                        </td>
                        <td className="px-3 py-1 text-[10px] text-[color:var(--muted-foreground)]">
                          {enriched.premillMm !== undefined && (
                            <span className="mr-1" title="Premill">
                              PM:{enriched.premillMm}
                            </span>
                          )}
                          {enriched.connectorSku && (
                            <span className="mr-1" title="Connector">
                              {enriched.connectorSku}
                            </span>
                          )}
                          {enriched.hardwareSku && (
                            <span className="mr-1" title="Hardware">
                              {enriched.hardwareSku}
                            </span>
                          )}
                          {enriched.cncTags?.map((t) => (
                            <span key={t} className="mr-1 rounded bg-[color:var(--muted)] px-1">
                              {t}
                            </span>
                          ))}
                          {blocked && (
                            <button
                              type="button"
                              className="mr-1 rounded bg-red-500/30 px-1 text-left text-red-900 underline"
                              title={formatBlockedReasons(enriched)}
                              onClick={() => {
                                const ruleId = pickRuleIdForBlockedRow(enriched);
                                if (ruleId) setMfgRulesHighlightRuleId(ruleId);
                                openPanel('mfg-rules', { toggle: false });
                              }}
                            >
                              ⛔ Fix rule
                            </button>
                          )}
                          {flagged && (
                            <span className="rounded bg-amber-500/30 px-1 text-amber-900" title={enriched.reviewFlags?.join(', ')}>
                              ⚑ review
                            </span>
                          )}
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          )}
        </>
      )}

      {tab === 'nesting' &&
        (rows.length === 0 ? (
          <p className="p-4 text-xs text-[color:var(--muted-foreground)]">Add modules to run nesting.</p>
        ) : (
          <CutlistNestingTab rows={cutRows} />
        ))}

      {tab === 'cnc' && (
        <CutlistCncTab
          rows={cutRows}
          designName={designName || 'Design'}
          designId={designId}
          clientRevision={clientRevision}
          cncEnabled={cncEnabled}
          enabledFormats={enabledFormats}
        />
      )}
    </div>
  );
}

function PushToLamnaPlusButton({ disabled }: { disabled: boolean }) {
  const setPanelVisible = useWorkspaceStore((s) => s.setPanelVisible);
  const setPanelCollapsed = useWorkspaceStore((s) => s.setPanelCollapsed);
  return (
    <button
      type="button"
      onClick={() => {
        setPanelVisible('lamnaplus', true);
        setPanelCollapsed('lamnaplus', false);
      }}
      disabled={disabled}
      className="inline-flex items-center gap-1 rounded-md border border-[color:var(--border)] px-2 py-1 text-[11px] hover:bg-[color:var(--muted)] disabled:opacity-50"
      title="Push this cutlist to LamnaPlus"
    >
      <CloudArrowUpIcon className="size-3" />
      LamnaPlus
    </button>
  );
}
