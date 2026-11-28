import { useMemo, useState } from 'react';
import { Link, useSearchParams } from 'react-router-dom';
import { designApi } from '../lib/api';
import { toast } from 'sonner';
import type { CutlistRow } from '@lamna/types';
import {
  TRANSITIONS,
  useAttachCncBundleWorkOrder,
  useAttachEdgebandBundleWorkOrder,
  useTransitionWorkOrder,
  useWorkOrder,
  useWorkOrderCoverage,
  useWorkOrders,
  useResyncWorkOrder,
  type WorkOrder,
  type WorkOrderCoverage,
  type WorkOrderState,
} from '../hooks/useWorkOrders';
import { useWorkspaceStore } from '../stores/workspace.store';
import { downloadLabelsPdf, LabelsPlusRequiredError } from '../services/labels';
import { HardwareSheetButton } from '../components/workspace/HardwareSheetButton';
import { PortalSwitcher } from '../components/layout/PortalSwitcher';
import {
  productionDesignLinksWorkOrder,
  useProductionDesigns,
  useVerifyPublishProductionDesign,
} from '../hooks/useProductionDesigns';
import { CutlistPanel } from '../components/workspace/CutlistPanel';
import { pairSizeShifts } from '../lib/factoryDisposition';
import { FactoryDrawingButton } from '../components/workspace/FactoryDrawingButton';

const STATE_TONE: Record<WorkOrderState, string> = {
  draft: 'bg-slate-100 text-slate-700',
  cutting: 'bg-amber-500/15 text-amber-900',
  edging: 'bg-sky-500/15 text-sky-900',
  drilling: 'bg-orange-500/15 text-orange-900',
  assembly: 'bg-violet-500/15 text-violet-900',
  qc: 'bg-fuchsia-500/15 text-fuchsia-900',
  dispatch: 'bg-teal-500/15 text-teal-900',
  shipped: 'bg-emerald-500/15 text-emerald-900',
};

/**
 * Production Design portal — read-mostly view of every work order in the
 * org with the rule-coverage breakdown for the design backing it. The
 * `production` role can transition WO states from here without ever
 * touching the design canvas.
 */
export default function ProductionRoute() {
  const pendingPdQ = useProductionDesigns('pending');
  const verifyPd = useVerifyPublishProductionDesign();
  const woQ = useWorkOrders();
  const [search, setSearch] = useSearchParams();
  const selectedId = search.get('wo');
  const setSelectedId = (id: string) => setSearch(previous => {
    const next = new URLSearchParams(previous);
    next.set('wo', id);
    return next;
  });
  const [coverageSearch, setCoverageSearch] = useState('');
  const [pdTab, setPdTab] = useState<'coverage' | 'nest'>('coverage');
  const woDetail = useWorkOrder(selectedId);
  const coverageQ = useWorkOrderCoverage(selectedId);
  const nestRows = useMemo(
    () => (coverageQ.data?.enriched ?? []).map(enrichedRowToCutlist),
    [coverageQ.data?.enriched]
  );
  const transition = useTransitionWorkOrder(selectedId ?? '');

  const grouped = useMemo(() => {
    const map: Record<WorkOrderState, typeof woQ.data> = {
      draft: [],
      cutting: [],
      edging: [],
      drilling: [],
      assembly: [],
      qc: [],
      dispatch: [],
      shipped: [],
    };
    for (const w of woQ.data ?? []) (map[w.state] ??= [])!.push(w);
    return map;
  }, [woQ]);

  const wo = woDetail.data ?? null;
  const allowedNext = wo ? TRANSITIONS[wo.state] : [];

  return (
    <div className="min-h-screen bg-[color:var(--background)] text-[color:var(--foreground)]">
      <header className="border-b border-[color:var(--border)] px-6 py-3 flex items-center justify-between gap-3">
        <div className="flex items-center gap-3 min-w-0">
          <PortalSwitcher tone="workspace" />
          <div className="min-w-0">
            <h1 className="text-lg font-semibold">Production</h1>
            <p className="text-xs text-[color:var(--muted-foreground)]">
              Work-order kanban + manufacturing rule coverage
            </p>
          </div>
        </div>
        <Link to="/projects" className="text-xs underline shrink-0">
          ← Projects
        </Link>
      </header>

      <main className="p-4 space-y-4">
        <section className="rounded-lg border border-[color:var(--border)] bg-[color:var(--card)] p-3">
          <div className="flex items-center justify-between gap-2 mb-2">
            <h2 className="text-sm font-semibold">Pending production designs</h2>
            <span className="text-[10px] text-[color:var(--muted-foreground)]">
              Verify pinned snapshot, then publish draft work order
            </span>
          </div>
          {pendingPdQ.isLoading ? (
            <p className="text-xs text-[color:var(--muted-foreground)]">Loading…</p>
          ) : (pendingPdQ.data?.length ?? 0) === 0 ? (
            <p className="text-xs text-[color:var(--muted-foreground)]">No handoffs awaiting review.</p>
          ) : (
            <div className="overflow-x-auto">
              <table className="w-full text-left text-[11px] border-collapse">
                <thead>
                  <tr className="border-b border-[color:var(--border)] text-[color:var(--muted-foreground)]">
                    <th className="py-1.5 pr-3 font-medium">Design</th>
                    <th className="py-1.5 pr-3 font-medium">Pin rev</th>
                    <th className="py-1.5 pr-3 font-medium">Live rev</th>
                    <th className="py-1.5 pr-3 font-medium">Drift</th>
                    <th className="py-1.5 pr-3 font-medium">Mode</th>
                    <th className="py-1.5 font-medium text-right">Action</th>
                  </tr>
                </thead>
                <tbody>
                  {pendingPdQ.data!.map((row) => (
                    <tr key={row.id} className="border-b border-[color:var(--border)]/60">
                      <td className="py-2 pr-3 font-medium">{row.designName}</td>
                      <td className="py-2 pr-3 font-mono">r{row.pinnedRevision}</td>
                      <td className="py-2 pr-3 font-mono">
                        {row.liveRevision != null ? `r${row.liveRevision}` : '—'}
                      </td>
                      <td className="py-2 pr-3">
                        {row.drift ? (
                          <span className="text-amber-700 font-medium">Yes</span>
                        ) : (
                          <span className="text-[color:var(--muted-foreground)]">No</span>
                        )}
                      </td>
                      <td className="py-2 pr-3 capitalize">{row.mode}</td>
                      <td className="py-2 text-right">
                        <button
                          type="button"
                          disabled={verifyPd.isPending}
                          onClick={() => {
                            void (async () => {
                              try {
                                const r = await verifyPd.mutateAsync({ id: row.id, expectedRevision: row.pinnedRevision });
                                toast.success(`Verified work order ${r.workOrder.id.slice(-6)}`);
                                setSelectedId(r.workOrder.id);
                              } catch (err) {
                                 
                                const msg = (err as any)?.response?.data?.error?.message;
                                toast.error(typeof msg === 'string' ? msg : 'Verify & publish failed');
                              }
                            })();
                          }}
                          className="rounded-md border border-[color:var(--border)] px-2 py-1 font-medium hover:bg-[color:var(--muted)] disabled:opacity-50"
                        >
                          Verify & publish
                        </button>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </section>

        <div className="grid grid-cols-1 lg:grid-cols-[1fr_400px] gap-4">
        {/* Kanban */}
        <section className="grid grid-cols-2 lg:grid-cols-5 gap-3">
          {(Object.keys(grouped) as WorkOrderState[]).map((state) => (
            <div key={state} className="flex flex-col rounded-lg border border-[color:var(--border)] bg-[color:var(--card)]">
              <header className="flex items-center justify-between px-2 py-1.5 border-b border-[color:var(--border)] text-[11px]">
                <span className={`rounded px-1.5 py-0.5 font-medium ${STATE_TONE[state]}`}>
                  {state}
                </span>
                <span className="text-[10px] text-[color:var(--muted-foreground)]">
                  {grouped[state]?.length ?? 0}
                </span>
              </header>
              <ul className="flex-1 overflow-y-auto max-h-[60vh] p-1.5 space-y-1">
                {(grouped[state] ?? []).map((w) => (
                  <li key={w.id}>
                    <button
                      type="button"
                      data-testid={`pd-wo-${w.id}`}
                      onClick={() => {
                        setSelectedId(w.id);
                        setCoverageSearch('');
                      }}
                      className={`w-full text-left rounded-md border px-2 py-1.5 text-[11px] hover:bg-[color:var(--muted)] ${
                        selectedId === w.id
                          ? 'border-[color:var(--primary)] bg-[color:var(--muted)]'
                          : 'border-[color:var(--border)]'
                      }`}
                    >
                      <div className="font-medium truncate">
                        {w.design?.name ?? `WO ${w.id.slice(-6)}`}
                      </div>
                      <div className="text-[10px] text-[color:var(--muted-foreground)]">
                        {new Date(w.updatedAt).toLocaleString(undefined, {
                          dateStyle: 'short',
                          timeStyle: 'short',
                        })}
                      </div>
                      {w.pinnedDesignRevision != null &&
                        w.design?.currentVersion?.revision != null &&
                        w.design.currentVersion.revision !== w.pinnedDesignRevision && (
                          <div className="text-[9px] text-amber-900 font-medium mt-0.5">
                            Live r{w.design.currentVersion.revision} ≠ pinned r{w.pinnedDesignRevision}
                          </div>
                        )}
                    </button>
                  </li>
                ))}
                {(grouped[state]?.length ?? 0) === 0 && (
                  <li className="text-[10px] text-[color:var(--muted-foreground)] px-1.5 py-2">
                    None
                  </li>
                )}
              </ul>
            </div>
          ))}
        </section>

        {/* Detail */}
        <aside className="rounded-lg border border-[color:var(--border)] bg-[color:var(--card)] p-3 space-y-3 text-xs h-fit sticky top-4">
          {!wo ? (
            <p className="text-[color:var(--muted-foreground)]">Select a work order to inspect.</p>
          ) : (
            <>
              <div>
                <div className="flex items-center justify-between gap-2">
                  <h2 className="font-semibold text-sm truncate">
                    {wo.design?.name ?? `WO ${wo.id.slice(-6)}`}
                  </h2>
                  <span className={`rounded px-1.5 py-0.5 text-[10px] ${STATE_TONE[wo.state]}`}>
                    {wo.state}
                  </span>
                </div>
                <div className="text-[10px] text-[color:var(--muted-foreground)] mt-0.5">
                  WO id <span className="font-mono">{wo.id.slice(-8)}</span>
                </div>
                {wo.pinnedDesignRevision != null && (
                  <div className="text-[10px] text-[color:var(--muted-foreground)] mt-1">
                    Pinned at design revision{' '}
                    <span className="font-mono text-[color:var(--foreground)]">{wo.pinnedDesignRevision}</span>
                    {wo.design?.currentVersion?.revision != null && (
                      <>
                        {' '}
                        · live head{' '}
                        <span className="font-mono text-[color:var(--foreground)]">
                          {wo.design.currentVersion.revision}
                        </span>
                        {wo.design.currentVersion.revision !== wo.pinnedDesignRevision && (
                          <span className="text-amber-800 font-medium"> (drift)</span>
                        )}
                      </>
                    )}
                  </div>
                )}
              </div>

              <FactoryDrawingButton key={wo.id} order={wo} />
              {allowedNext.length > 0 && (
                <div className="flex flex-wrap gap-1">
                  {allowedNext.map((next) => (
                    <button
                      key={next}
                      type="button"
                      disabled={transition.isPending}
                      onClick={async () => {
                        try {
                          await transition.mutateAsync(next);
                          toast.success(`Moved to ${next}`);
                        } catch {
                          toast.error('Could not transition');
                        }
                      }}
                      className="rounded-md border border-[color:var(--border)] px-2 py-1 text-[10px] hover:bg-[color:var(--muted)] disabled:opacity-50"
                    >
                      → {next}
                    </button>
                  ))}
                </div>
              )}

              {wo.notes && (
                <div className="rounded-md bg-[color:var(--muted)] p-2 text-[11px]">{wo.notes}</div>
              )}

              {!!coverageQ.data?.hardwareSchedule?.length && (
                <section aria-label="Issued hardware" className="space-y-2 rounded-md border p-2 text-xs">
                  <h3 className="font-semibold">Issued designer hardware · r{coverageQ.data.pinnedRevision}</h3>
                  <table className="w-full text-left">
                    <thead><tr><th>SKU</th><th>Use</th><th>Room</th><th>Order quantity</th></tr></thead>
                    <tbody>{coverageQ.data.hardwareSchedule.map(row => (
                      <tr key={row.tag}><td>{row.sku}</td><td>{row.role}</td><td>{row.roomNames}</td><td>{row.qty}</td></tr>
                    ))}</tbody>
                  </table>
                  {coverageQ.data.hardwareSheets?.map(({ room, moduleId, sku, sheet }, index) => (
                    <div key={index} className="flex items-baseline gap-2">
                      <span>{room} · {moduleId} · {sku}</span><HardwareSheetButton sheet={sheet} />
                    </div>
                  ))}
                </section>
              )}
              {(coverageQ.data?.worktops ?? []).map(top => (
                <button key={JSON.stringify([top.roomId, top.topId])} type="button"
                  className="block rounded-md border px-2 py-1 text-xs"
                  onClick={async () => {
                    const revision = coverageQ.data?.pinnedRevision;
                    if (revision == null) return;
                    const url = '/work-orders/' + encodeURIComponent(wo.id) + '/revisions/' + revision
                      + '/rooms/' + encodeURIComponent(top.roomId) + '/worktops/' + encodeURIComponent(top.topId) + '/dxf';
                    try {
                      const response = await designApi.get<string>(url, { responseType: 'text' });
                      const filename = `wo-${wo.id}-r${revision}-${top.roomId}-${top.topId}`.replace(/[^a-z0-9_-]/gi, '_');
                      triggerTextDownload(filename + '.dxf', response.data, 'application/dxf');
                    } catch {
                      toast.error('Could not retrieve the pinned slab DXF. Refresh the work order and retry.');
                    }
                  }}>
                  Download {top.label} DXF · r{coverageQ.data?.pinnedRevision} · {top.material}, {top.thickness} mm · {top.openings} openings
                </button>
              ))}
              {!!coverageQ.data?.worktops?.length && (
                <button type="button" className="rounded-md border px-2 py-1 text-xs" onClick={async () => {
                  try {
                    const result = await designApi.post<{ documentId: number }>('/work-orders/' + encodeURIComponent(wo.id)
                      + '/revisions/' + coverageQ.data?.pinnedRevision + '/worktops/send');
                    toast.success('Worktops available in LamnaPlus project documents (#' + result.data.documentId + ').');
                  } catch {
                    toast.error('Could not confirm worktop delivery. Check the project link and LamnaPlus document permissions, then retry.');
                  }
                }}>Send issued worktops to LamnaPlus</button>
              )}
              <WoPinnedPackActions wo={wo} coverageQ={coverageQ} />

              <div className="flex gap-1" role="tablist" aria-label="Production detail">
                <button
                  type="button"
                  role="tab"
                  data-testid="pd-tab-coverage"
                  aria-selected={pdTab === 'coverage'}
                  onClick={() => setPdTab('coverage')}
                  className={`rounded-md px-2 py-1 text-[10px] ${
                    pdTab === 'coverage'
                      ? 'bg-[color:var(--primary)] text-[color:var(--primary-foreground)]'
                      : 'border border-[color:var(--border)]'
                  }`}
                >
                  Coverage
                </button>
                <button
                  type="button"
                  role="tab"
                  data-testid="pd-tab-nest"
                  aria-selected={pdTab === 'nest'}
                  onClick={() => setPdTab('nest')}
                  className={`rounded-md px-2 py-1 text-[10px] ${
                    pdTab === 'nest'
                      ? 'bg-[color:var(--primary)] text-[color:var(--primary-foreground)]'
                      : 'border border-[color:var(--border)]'
                  }`}
                >
                  Nest
                </button>
              </div>

              {pdTab === 'coverage' ? (
                <>
              <label className="block space-y-0.5">
                <span className="text-[10px] uppercase tracking-wide text-[color:var(--muted-foreground)]">
                  Filter coverage
                </span>
                <input
                  type="search"
                  value={coverageSearch}
                  onChange={(e) => setCoverageSearch(e.target.value)}
                  placeholder="panelId:… materialTag:ply  free text…"
                  className="w-full rounded-md border border-[color:var(--border)] bg-[color:var(--background)] px-2 py-1 text-[11px]"
                />
              </label>

              <CoverageView
                coverageQ={coverageQ}
                query={coverageSearch}
                workOrderId={selectedId}
              />
                </>
              ) : (
                <div data-testid="pd-nest-cutlist" className="min-h-[280px] rounded-md border border-[color:var(--border)]">
                  <CutlistPanel
                    readOnly
                    initialTab="nesting"
                    designName={wo.design?.name ?? 'pinned'}
                    rows={nestRows}
                  />
                </div>
              )}
            </>
          )}
        </aside>
        </div>
      </main>
    </div>
  );
}

/**
 * WS-P0-02 — coverage search.
 *
 * Plain words match against panel/material/info/flags. Supports two
 * field-scoped prefixes (case-insensitive):
 *   - `panelId:<text>`    matches the stable `panelId` token
 *   - `materialTag:<tag>` matches any of the row's derived material tags
 * Multiple tokens (separated by spaces) all have to match (AND).
 */
function matchesCoverageQuery(
  q: string,
  row: {
    panel: string;
    panelId?: string;
    material?: string;
    materialTags?: string[];
    info?: string;
    reviewFlags?: string[];
    publishBlockReasons?: string[];
  }
): boolean {
  const trimmed = q.trim();
  if (!trimmed) return true;
  const tokens = trimmed.toLowerCase().split(/\s+/).filter(Boolean);
  const haystack = [
    row.panel,
    row.material ?? '',
    row.info ?? '',
    ...(row.reviewFlags ?? []),
    ...(row.publishBlockReasons ?? []),
  ]
    .join(' ')
    .toLowerCase();
  for (const tok of tokens) {
    if (tok.startsWith('panelid:')) {
      const v = tok.slice('panelid:'.length);
      if (!v) continue;
      if (!(row.panelId ?? '').toLowerCase().includes(v)) return false;
      continue;
    }
    if (tok.startsWith('materialtag:')) {
      const v = tok.slice('materialtag:'.length);
      if (!v) continue;
      const tags = (row.materialTags ?? []).map((t) => t.toLowerCase());
      if (!tags.some((t) => t.includes(v))) return false;
      continue;
    }
    if (!haystack.includes(tok)) return false;
  }
  return true;
}

function escapeCsvCell(s: string): string {
  if (/[",\n\r]/.test(s)) return `"${s.replace(/"/g, '""')}"`;
  return s;
}

function enrichedRowToCutlist(r: WorkOrderCoverage['enriched'][number]): CutlistRow {
  return {
    panel: r.panel,
    copies: r.copies,
    thick: r.thick,
    width: r.width,
    length: r.length,
    material: r.material,
    f: '',
    b: '',
    l: '',
    r: '',
    info: r.info ?? '',
  };
}

function triggerTextDownload(filename: string, body: string, mime: string) {
  const blob = new Blob([body], { type: mime });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = filename;
  a.click();
  URL.revokeObjectURL(url);
}

function WoPinnedPackActions({
  wo,
  coverageQ,
}: {
  wo: WorkOrder;
  coverageQ: ReturnType<typeof useWorkOrderCoverage>;
}) {
  const attachCncBundle = useAttachCncBundleWorkOrder(wo.id);
  const attachEdgeband = useAttachEdgebandBundleWorkOrder(wo.id);
  const displayLengthUnit = useWorkspaceStore((s) => s.displayLengthUnit);
  const cov = coverageQ.data;

  if (coverageQ.isLoading) {
    return (
      <p className="text-[10px] text-[color:var(--muted-foreground)]">Loading pinned cutlist for pack export…</p>
    );
  }
  if (!cov?.enriched?.length) {
    return null;
  }

  const rows = cov.enriched.map(enrichedRowToCutlist);
  const designTitle = wo.design?.name ?? 'design';

  const onManifest = () => {
    const lines = [
      `# Lamna pack manifest (pinned cutlist)`,
      `# work_order_id=${wo.id}`,
      `# design_id=${wo.designId}`,
      `# pinned_revision=${cov.pinnedRevision ?? ''}`,
      `# live_revision=${cov.liveRevision ?? ''}`,
      `# drift=${cov.drift ? 'yes' : 'no'}`,
      'panel,copies,thick_mm,width_mm,length_mm,material',
      ...cov.enriched.map((r) =>
        [
          escapeCsvCell(r.panel),
          r.copies,
          r.thick,
          r.width,
          r.length,
          escapeCsvCell(r.material),
        ].join(',')
      ),
    ];
    triggerTextDownload(
      `${designTitle.replace(/\s+/g, '-')}-wo-${wo.id.slice(-8)}-pinned-pack.csv`,
      lines.join('\n'),
      'text/csv;charset=utf-8'
    );
    toast.success('Pack manifest downloaded');
  };

  const onLabels = async () => {
    try {
      await downloadLabelsPdf(cov.labelRows ?? rows, `${designTitle}-wo-${wo.id.slice(-8)}-labels.pdf`, {
        roomLocations: cov.labelRoomLocations,
        project: designTitle,
        title: `WO ${wo.id.slice(-8)} · pinned rev ${cov.pinnedRevision ?? '—'}`,
        displayUnit: displayLengthUnit,
        designId: wo.designId,
        clientRevision: cov.pinnedRevision ?? undefined,
      });
      toast.success('Labels PDF downloaded');
    } catch (err) {
      if (err instanceof LabelsPlusRequiredError) {
        toast.error(err.message);
        return;
      }
      toast.error('Could not build labels PDF');
    }
  };

  return (
    <div className="rounded-md border border-[color:var(--border)] bg-[color:var(--background)] p-2 space-y-1.5">
      <div className="text-[10px] uppercase tracking-wide text-[color:var(--muted-foreground)]">
        Shop outputs (pinned snapshot)
      </div>
      <div className="flex flex-wrap gap-1">
        <button
          type="button"
          onClick={onManifest}
          className="rounded-md border border-[color:var(--border)] px-2 py-1 text-[10px] hover:bg-[color:var(--muted)]"
        >
          Pack manifest (CSV)
        </button>
        <button
          type="button"
          onClick={() => void onLabels()}
          className="rounded-md border border-[color:var(--border)] px-2 py-1 text-[10px] hover:bg-[color:var(--muted)]"
        >
          Labels PDF
        </button>
        <Link
          to={`/manufacturing/${wo.designId}`}
          className="inline-flex items-center rounded-md border border-[color:var(--border)] px-2 py-1 text-[10px] hover:bg-[color:var(--muted)]"
        >
          Nesting…
        </Link>
        <button
          type="button"
          disabled={attachCncBundle.isPending}
          title="POST /work-orders/:id/cnc-bundle — pinned snapshot + CNC_EXPORT_FORMATS"
          onClick={async () => {
            try {
              await attachCncBundle.mutateAsync({});
              toast.success('CNC bundle saved and linked to this work order');
            } catch {
              toast.error('Could not attach CNC bundle (formats disabled or server error)');
            }
          }}
          className="rounded-md border border-[color:var(--border)] px-2 py-1 text-[10px] hover:bg-[color:var(--muted)] disabled:opacity-50"
        >
          {attachCncBundle.isPending ? '…' : 'Attach CNC bundle'}
        </button>
        <button
          type="button"
          disabled={attachEdgeband.isPending}
          title="POST /work-orders/:id/edgeband-bundle — machine-neutral edge program CSV"
          onClick={async () => {
            try {
              await attachEdgeband.mutateAsync();
              toast.success('Edgeband CSV saved and linked to this work order');
            } catch {
              toast.error('Could not attach edgeband bundle');
            }
          }}
          className="rounded-md border border-[color:var(--border)] px-2 py-1 text-[10px] hover:bg-[color:var(--muted)] disabled:opacity-50"
        >
          {attachEdgeband.isPending ? '…' : 'Attach edgeband CSV'}
        </button>
      </div>
      <p className="text-[9px] text-[color:var(--muted-foreground)]">
        CSV + labels + CNC bundle use the pinned revision shown in coverage (not the live head when
        drifted).
      </p>
    </div>
  );
}

function CoverageView({
  coverageQ,
  query,
  workOrderId,
}: {
  coverageQ: ReturnType<typeof useWorkOrderCoverage>;
  query: string;
  workOrderId: string | null;
}) {
  const resync = useResyncWorkOrder(workOrderId);
  const verifiedPds = useProductionDesigns('verified');
  const verifyPd = useVerifyPublishProductionDesign();
  const linkedPd = verifiedPds.data?.find((p) => productionDesignLinksWorkOrder(p, workOrderId));
  if (coverageQ.isLoading) {
    return <p className="text-[10px] text-[color:var(--muted-foreground)]">Loading coverage…</p>;
  }
  if (coverageQ.isError || !coverageQ.data) {
    return <p className="text-[10px] text-red-600">Could not load coverage.</p>;
  }
  const q = query.trim().toLowerCase();
  const { coverage, rowCount, drift, liveSummary, pinnedRevision, liveRevision, rowDiff, cutCount } =
    coverageQ.data;
  const publishBlocked = coverageQ.data.publishBlocked ?? [];
  const flagged = q
    ? coverageQ.data.flagged.filter((f) => matchesCoverageQuery(q, f))
    : coverageQ.data.flagged;
  const blockedFiltered = q
    ? publishBlocked.filter((f) => matchesCoverageQuery(q, f))
    : publishBlocked;
  const enriched = q
    ? coverageQ.data.enriched.filter((r) => matchesCoverageQuery(q, r))
    : coverageQ.data.enriched;
  const ruleCount = Object.keys(coverage).length;
  const hasBlocks = publishBlocked.length > 0;
  const sizeShifts = pairSizeShifts(rowDiff?.removed ?? [], rowDiff?.added ?? []);
  return (
    <div className="space-y-2">
      {linkedPd?.nestUtilizationPct != null && Number.isFinite(linkedPd.nestUtilizationPct) ? (
        <p data-testid="pd-nest-util" className="text-[11px] text-[color:var(--muted-foreground)]">
          Nest utilisation {linkedPd.nestUtilizationPct.toFixed(1)}%
        </p>
      ) : null}
      {drift && (
        <div className="rounded-md border border-amber-500/40 bg-amber-500/10 px-2 py-1.5 text-[11px] text-amber-950">
          <strong>Design drift:</strong> coverage table reflects revision{' '}
          <span className="font-mono">{pinnedRevision ?? '—'}</span> (pinned). Live head is{' '}
          <span className="font-mono">{liveRevision ?? '—'}</span>.
          {coverageQ.data.liveScopeMissing && <p>The issued workscope is missing from the live design. The pinned issue remains available.</p>}
          {liveSummary && (
            <span className="block mt-0.5 text-[10px] text-amber-900/90">
              Live cutlist: {liveSummary.rowCount} rows · {liveSummary.flaggedCount} review ·{' '}
              {liveSummary.publishBlockedCount} blocked
            </span>
          )}
          {!!coverageQ.data.hardwareChanges?.length && (
            <section aria-label="Hardware revision changes" className="my-2">
              <h4 className="font-semibold">Hardware changes</h4>
              <table className="w-full border-collapse text-left">
                <thead><tr><th>Issued r{pinnedRevision}</th><th>Proposed r{liveRevision}</th></tr></thead>
                <tbody>{coverageQ.data.hardwareChanges.map(change => (
                  <tr key={change.key}>{(['issued', 'live'] as const).map(version => {
                    const pick = change[version];
                    return <td key={version} className="border-t p-1 align-top">{pick ? <>
                      <div>{pick.room} · {pick.unit}</div>
                      <div>{pick.qty} × {pick.sku} · {pick.role}</div>
                      {pick.sheets.map(sheet => <HardwareSheetButton key={sheet.url + sheet.fileName} sheet={sheet} />)}
                    </> : '—'}</td>;
                  })}</tr>
                ))}</tbody>
              </table>
            </section>
          )}
          {workOrderId && liveRevision != null && (
            <div className="mt-1 flex flex-wrap gap-1">
              <button
                type="button"
                data-testid="pd-keep-issued"
                disabled={resync.isPending}
                onClick={() =>
                  resync.mutate(
                    { expectedLiveRevision: liveRevision, disposition: 'keep-issued' },
                    {
                      onSuccess: () =>
                        toast.success('Issued revision stays. Live panels stay beside it.'),
                      onError: () => toast.error('Could not record keep-issued'),
                    }
                  )
                }
                className="text-[10px] px-2 py-0.5 rounded border border-amber-700/40 bg-white/80 hover:bg-white"
              >
                {resync.isPending ? '…' : 'Keep issued revision'}
              </button>
              <button
                type="button"
                data-testid="pd-accept-live"
                disabled={resync.isPending || coverageQ.data.liveScopeMissing}
                onClick={() =>
                  resync.mutate(
                    { expectedLiveRevision: liveRevision, disposition: 'accept-live' },
                    {
                      onSuccess: () =>
                        toast.success('Live revision is the new pin. Issued panels stay in Plus.'),
                      onError: () => toast.error('Could not accept the live revision'),
                    }
                  )
                }
                className="text-[10px] px-2 py-0.5 rounded border border-amber-700/40 bg-white/80 hover:bg-white"
              >
                {resync.isPending ? '…' : `Accept live r${liveRevision}`}
              </button>
              {linkedPd ? (
                <button
                  type="button"
                  data-testid="pd-republish"
                  disabled={verifyPd.isPending}
                  onClick={() =>
                    void verifyPd
                      .mutateAsync({ id: linkedPd.id, workOrderId: workOrderId!, expectedRevision: liveRevision })
                      .then((r) =>
                        toast.success(
                          r.republished
                            ? `Republished WO ${r.workOrder.id.slice(-6)} to r${r.workOrder.pinnedDesignRevision}`
                            : `Work order ${r.workOrder.id.slice(-6)}`
                        )
                      )
                      .catch(() => toast.error('Republish failed'))
                  }
                  className="ml-1 text-[10px] px-2 py-0.5 rounded border border-amber-700/40 bg-white/80 hover:bg-white"
                >
                  {verifyPd.isPending ? '…' : 'Republish to this WO'}
                </button>
              ) : null}
            </div>
          )}
        </div>
      )}
      {rowDiff && (rowDiff.added.length > 0 || rowDiff.removed.length > 0 || rowDiff.changed.length > 0) && (
        <div className="rounded-md border border-slate-300 bg-slate-50 px-2 py-1.5 text-[10px] text-slate-800 space-y-1">
          <div className="font-semibold text-[10px] uppercase tracking-wide">Live vs pinned row diff</div>
          {sizeShifts.map((shift) => (
            <p key={`${shift.panel}-${shift.issuedLength}`} data-testid="pd-size-shift">
              {shift.panel}: issued {shift.issuedLength} mm stays. Live draft is {shift.liveLength} mm.
            </p>
          ))}
          {rowDiff.added.length > 0 && (
            <p>
              <strong>Added</strong> on live: {rowDiff.added.map((r) => r.panel).join(', ')}
            </p>
          )}
          {rowDiff.removed.length > 0 && (
            <p>
              <strong>Removed</strong> vs live: {rowDiff.removed.map((r) => r.panel).join(', ')}
            </p>
          )}
          {rowDiff.changed.length > 0 && (
            <ul className="list-disc pl-4 space-y-0.5">
              {rowDiff.changed.map((c) => (
                <li key={c.key}>
                  <span className="font-mono">{c.panel}</span>: {c.fields.join('; ')}
                </li>
              ))}
            </ul>
          )}
        </div>
      )}
      <div
        className={`rounded-md px-2 py-1.5 text-[11px] ${
          hasBlocks
            ? 'bg-red-500/10 text-red-950'
            : flagged.length > 0
              ? 'bg-amber-500/10 text-amber-900'
              : 'bg-emerald-500/10 text-emerald-900'
        }`}
      >
        <strong>{blockedFiltered.length}</strong> blocked · <strong>{flagged.length}</strong> flagged ·{' '}
        <strong>{cutCount ?? 0}</strong>/{rowCount} cut · {ruleCount} rule{ruleCount === 1 ? '' : 's'} fired ·{' '}
        {q ? (
          <>
            <strong>{enriched.length}</strong> of {rowCount} row{rowCount === 1 ? '' : 's'} match filter
          </>
        ) : (
          <>
            {rowCount} cutlist row{rowCount === 1 ? '' : 's'}
          </>
        )}
      </div>

      {ruleCount > 0 && (
        <div className="space-y-0.5">
          <span className="text-[10px] uppercase tracking-wide text-[color:var(--muted-foreground)]">
            Coverage
          </span>
          {Object.entries(coverage).map(([id, n]) => (
            <div key={id} className="flex justify-between font-mono text-[10px]">
              <span className="truncate">{id}</span>
              <span>×{n}</span>
            </div>
          ))}
        </div>
      )}

      {blockedFiltered.length > 0 && (
        <div className="space-y-0.5">
          <span className="text-[10px] uppercase tracking-wide text-red-900">Blocked (WO gate)</span>
          <ul className="max-h-[100px] overflow-y-auto space-y-0.5">
            {blockedFiltered.slice(0, 20).map((f, i) => (
              <li key={i} className="text-[10px] text-red-900">
                ⛔ {f.panel} — {f.publishBlockReasons?.join(', ')}
              </li>
            ))}
          </ul>
        </div>
      )}

      {flagged.length > 0 && (
        <div className="space-y-0.5">
          <span className="text-[10px] uppercase tracking-wide text-amber-900">
            Flagged for review
          </span>
          <ul className="max-h-[140px] overflow-y-auto space-y-0.5">
            {flagged.slice(0, 30).map((f, i) => (
              <li key={i} className="text-[10px] text-amber-900">
                ⚑ {f.panel} — {f.reviewFlags?.join(', ')}
              </li>
            ))}
          </ul>
        </div>
      )}

      {enriched.some((r) => r.connectorSku) ? (
        <details className="text-[10px]" open>
          <summary className="cursor-pointer text-[color:var(--muted-foreground)]">
            Connectors ({enriched.filter((r) => r.connectorSku).length})
          </summary>
          <ul className="mt-1 max-h-[120px] overflow-y-auto space-y-0.5">
            {enriched
              .filter((r) => r.connectorSku)
              .map((r, i) => (
                <li key={`${r.panel}-${i}`} className="font-mono">
                  {r.panel} · {r.connectorSku}
                </li>
              ))}
          </ul>
        </details>
      ) : null}

      <details className="text-[10px]">
        <summary className="cursor-pointer text-[color:var(--muted-foreground)]">
          Enriched rows ({enriched.length})
        </summary>
        <div className="max-h-[200px] overflow-y-auto mt-1">
          <table className="w-full">
            <thead>
              <tr className="text-[10px] text-[color:var(--muted-foreground)]">
                <th className="text-left">Panel</th>
                <th className="text-right">×</th>
                <th className="text-left">Finish</th>
                <th className="text-left">Mfg</th>
              </tr>
            </thead>
            <tbody>
              {enriched.map((r, i) => (
                <tr key={i} className="border-t border-[color:var(--border)]">
                  <td className="py-0.5 truncate max-w-[120px]">{r.panel}</td>
                  <td className="py-0.5 text-right font-mono">{r.copies}</td>
                  <td className="py-0.5 truncate max-w-[100px]">{r.material}</td>
                  <td className="py-0.5 text-[10px]">
                    {r.premillMm !== undefined && <span className="mr-1">PM:{r.premillMm}</span>}
                    {r.connectorSku && <span className="mr-1">{r.connectorSku}</span>}
                    {r.hardwareSku && <span className="mr-1">{r.hardwareSku}</span>}
                    {r.cncTags?.map((t) => (
                      <span key={t} className="mr-1 rounded bg-[color:var(--muted)] px-1">{t}</span>
                    ))}
                    {(r.publishBlockReasons?.length ?? 0) > 0 && (
                      <span
                        className="mr-1 rounded bg-red-500/20 px-1 text-red-900"
                        title={r.publishBlockReasons?.join(', ')}
                      >
                        block
                      </span>
                    )}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </details>
    </div>
  );
}
