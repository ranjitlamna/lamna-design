import { useMemo, useState, type ReactNode } from 'react';
import { Link } from 'react-router-dom';
import { toast } from 'sonner';
import { applyMfgRules, generateCutlist, summariseRuleApplication } from '@lamna/parametric';
import {
  ArchiveBoxIcon,
  ArrowDownTrayIcon,
  ArrowTopRightOnSquareIcon,
  BuildingLibraryIcon,
  ClipboardDocumentListIcon,
  CurrencyRupeeIcon,
  LightBulbIcon,
  PaintBrushIcon,
  QueueListIcon,
  ShieldCheckIcon,
  WrenchScrewdriverIcon,
} from '@heroicons/react/24/outline';
import type { CutlistRow } from '@lamna/types';
import { useOptionalDesignId } from '../dock/DesignContext';
import { useDesignStore, moduleSignature } from '../../../stores/design.store';
import { useWorkspaceStore } from '../../../stores/workspace.store';
import { useCutlistRuleHealth } from '../../../hooks/useCutlistRuleHealth';
import { workOrderFocusUrl } from '../../../services/workOrders';
import { useAuthStore } from '../../../stores/auth.store';
import { useQuote } from '../../../hooks/useQuote';
import { useRenderJobs } from '../../../hooks/useRender';
import { useCncFormats } from '../../../services/cnc';
import {
  useProductionDesigns,
  useVerifyPublishProductionDesign,
} from '../../../hooks/useProductionDesigns';
import { usePublishToFactory } from '../../../hooks/usePublishToFactory';
import { useWorkOrders, parseArtifacts, type WorkOrder } from '../../../hooks/useWorkOrders';
import type { PanelId } from '../../../stores/workspace.store';
import { designApi } from '../../../lib/api';
import { downloadProductionPackZip } from '../../../services/productionPack';
import { BoqSummaryBlock } from './BoqSummaryBlock';
import { publishDrawingSetWithToast } from '../../../lib/publishDrawingSet';

function formatHandoffAt(iso: string | null | undefined): string {
  if (!iso) return 'Never';
  try {
    return new Intl.DateTimeFormat(undefined, { dateStyle: 'medium', timeStyle: 'short' }).format(new Date(iso));
  } catch {
    return String(iso);
  }
}

function HubCard({
  title,
  icon: Icon,
  summary,
  panelId,
  footer,
}: {
  title: string;
  icon: React.ComponentType<{ className?: string }>;
  summary: string;
  panelId: PanelId;
  footer?: ReactNode;
}) {
  const openPanel = useWorkspaceStore((s) => s.openPanel);
  return (
    <div className="rounded-lg border border-[color:var(--border)] bg-[color:var(--card)] p-3 flex flex-col gap-2 min-h-[7rem]">
      <div className="flex items-start gap-2">
        <Icon className="size-4 shrink-0 mt-0.5 text-[color:var(--muted-foreground)]" />
        <div className="min-w-0 flex-1">
          <h3 className="text-xs font-semibold text-[color:var(--foreground)]">{title}</h3>
          <p className="text-[11px] text-[color:var(--muted-foreground)] mt-0.5 leading-snug">{summary}</p>
        </div>
      </div>
      <div className="mt-auto flex flex-wrap items-center gap-1.5">
        <button
          type="button"
          onClick={() => openPanel(panelId, { toggle: false })}
          className="rounded border border-[color:var(--border)] bg-[color:var(--muted)]/30 px-2 py-1 text-[11px] font-medium hover:bg-[color:var(--muted)]"
        >
          Open
        </button>
        {footer}
      </div>
    </div>
  );
}

export function OutputsHubPanel() {
  const designId = useOptionalDesignId();
  const openPanel = useWorkspaceStore((s) => s.openPanel);
  const setMfgRulesHighlightRuleId = useWorkspaceStore((s) => s.setMfgRulesHighlightRuleId);
  const catalogChannel = useWorkspaceStore((s) => s.catalogChannel);
  const catalogRegion = useWorkspaceStore((s) => s.catalogRegion);
  const canProduction = useAuthStore((s) => s.hasRole('production'));

  const displayLengthUnit = useWorkspaceStore((s) => s.displayLengthUnit);
  const signature = useDesignStore((s) => moduleSignature(s.state));
  const mfgRules = useDesignStore((s) => s.state.mfgRules);
  const revision = useDesignStore((s) => s.revision);
  const lastSavedRevision = useDesignStore((s) => s.lastSavedRevision);
  const serverRevision = useDesignStore((s) => s.serverRevision);
  const cutlistHealth = useCutlistRuleHealth();
  const sheetCount = useDesignStore((s) => s.state.sheets?.length ?? 0);
  const room = useDesignStore(
    (s) => s.state.rooms.find((r) => r.id === s.selectedRoomId) ?? s.state.rooms[0]
  );
  const fixtureCount = useMemo(() => {
    if (!room) return 0;
    const n = (room.lights ?? []).length;
    return n;
  }, [room]);

  const cutlistSummary = useMemo(() => {
    void signature;
    const modules = useDesignStore.getState().state.rooms.flatMap((r) => r.modules);
    const base = generateCutlist(modules);
    const rows = applyMfgRules(base, mfgRules ?? []);
    const cov = summariseRuleApplication(rows);
    const ruleHits = Object.values(cov).reduce((a, n) => a + n, 0);
    const flagged = rows.filter((r) => r.reviewFlags && r.reviewFlags.length > 0).length;
    return `${rows.length} rows · ${ruleHits} rule row-hits · ${flagged} flagged`;
  }, [signature, mfgRules]);

  const packRows: CutlistRow[] = useMemo(() => {
    void signature;
    const st = useDesignStore.getState().state;
    const modules = st.rooms.flatMap((r) => r.modules);
    const sweeps = st.rooms.flatMap((r) => r.sweepSolids ?? []);
    const base = generateCutlist(modules, undefined, sweeps);
    return applyMfgRules(base, mfgRules ?? []);
  }, [signature, mfgRules]);

  const quoteParams = useMemo(
    () => ({
      overheadPct: 0.1,
      marginPct: 0.2,
      taxPct: 0.18,
      ...(catalogChannel.trim() ? { catalogChannel: catalogChannel.trim() } : {}),
      ...(catalogRegion.trim() ? { catalogRegion: catalogRegion.trim() } : {}),
    }),
    [catalogChannel, catalogRegion]
  );
  const quoteQ = useQuote(designId, quoteParams);
  const quoteSummary = quoteQ.data?.summary
    ? `${quoteQ.data.summary.currency} ${quoteQ.data.summary.total.toLocaleString('en-IN', { maximumFractionDigits: 0 })} total · ${quoteQ.data.rooms.length} room(s)`
    : quoteQ.isLoading
      ? 'Loading quote…'
      : quoteQ.isError
        ? 'Quote unavailable (save design or check network).'
        : 'Open to generate a live quotation.';

  const renderJobs = useRenderJobs();
  const renderForDesign = useMemo(() => {
    if (!designId || !renderJobs.data) return [];
    return renderJobs.data.filter((j) => j.designId === designId);
  }, [designId, renderJobs.data]);
  const renderSummary =
    renderJobs.isLoading ? 'Loading render jobs…' : `${renderForDesign.length} job(s) for this design`;

  const cncFormats = useCncFormats();
  const cncSummary =
    cncFormats.data?.enabled?.length != null && cncFormats.data.enabled.length > 0
      ? `CAM formats: ${cncFormats.data.enabled.join(', ')}`
      : 'CAM bundle formats from org settings (see Cutlist).';

  const pdQ = useProductionDesigns(undefined, { enabled: !!designId && canProduction });
  const pendingPd = useMemo(
    () => pdQ.data?.find((r) => r.designId === designId && r.status === 'pending'),
    [pdQ.data, designId]
  );
  const verifiedPd = useMemo(
    () => pdQ.data?.find((r) => r.designId === designId && r.status === 'verified'),
    [pdQ.data, designId]
  );

  const verifyMut = useVerifyPublishProductionDesign();
  const publishToFactory = usePublishToFactory(designId ?? '');
  const woQ = useWorkOrders();
  const wosForDesign = useMemo(() => {
    if (!designId || !woQ.data) return [];
    return woQ.data.filter((w) => w.designId === designId);
  }, [designId, woQ.data]);

  const [lastVerify, setLastVerify] = useState<{
    coverage: Record<string, number>;
    flaggedCount: number;
    publishBlockedCount: number;
    workOrderId: string;
  } | null>(null);
  const [lastHandoff, setLastHandoff] = useState<{ productionDesignId: string } | null>(null);
  const [ifcBusy, setIfcBusy] = useState(false);
  const [drawingSetBusy, setDrawingSetBusy] = useState(false);
  const [packBusy, setPackBusy] = useState(false);
  const [packProgress, setPackProgress] = useState<string | null>(null);
  const designName = useDesignStore((s) => s.state.designName);

  const mesSummary =
    woQ.isLoading ? 'Loading work orders…' : `${wosForDesign.length} work order(s) for this design`;

  const latestWo = wosForDesign[0];
  const latestArtifacts = useMemo(
    () => (latestWo ? parseArtifacts(latestWo.artifacts) : []),
    [latestWo]
  );

  const passFailLine = useMemo(() => {
    if (cutlistHealth.rowCount === 0) return { ok: null as boolean | null, line: 'No cutlist rows yet.' };
    if (cutlistHealth.publishBlocked > 0) {
      return { ok: false, line: `${cutlistHealth.publishBlocked} row(s) block publish` };
    }
    if (cutlistHealth.flagged > 0) {
      return { ok: false, line: `${cutlistHealth.flagged} row(s) need review` };
    }
    return { ok: true, line: 'All scanned rows pass' };
  }, [cutlistHealth.rowCount, cutlistHealth.publishBlocked, cutlistHealth.flagged]);

  const designCheckSummary = useMemo(() => {
    if (cutlistHealth.rowCount === 0) {
      return 'Add cabinet modules to preview how manufacturing rules apply to this draft.';
    }
    if (cutlistHealth.publishBlocked > 0) {
      return `Publishing is blocked until these issues are resolved or the rules are relaxed — same checks Production will run.`;
    }
    if (cutlistHealth.flagged > 0) {
      return `Flagged rows are a heads-up for the shop. You can still send a handoff, but resolve flags before verify if your process requires it.`;
    }
    return `${cutlistHealth.rowCount} cutlist row(s) look clear against your rules — a good sign before you publish a handoff.`;
  }, [cutlistHealth.rowCount, cutlistHealth.publishBlocked, cutlistHealth.flagged]);

  const openMfgRulesToFirstIssue = () => {
    if (cutlistHealth.firstRuleId) setMfgRulesHighlightRuleId(cutlistHealth.firstRuleId);
    openPanel('mfg-rules', { toggle: false });
  };

  const downloadIfc = async () => {
    if (!designId) return;
    setIfcBusy(true);
    try {
      const res = await designApi.get(`/designs/${designId}/export.ifc`, { responseType: 'blob' });
      const url = URL.createObjectURL(res.data as Blob);
      const a = document.createElement('a');
      a.href = url;
      a.download = `${(designName || designId).replace(/[^\w-]+/g, '_')}.ifc`;
      document.body.appendChild(a);
      a.click();
      a.remove();
      URL.revokeObjectURL(url);
      toast.success('IFC4 downloaded — opens in Revit / ArchiCAD / Solibri.');
    } catch (err) {
      toast.error(err instanceof Error ? err.message : 'IFC export failed');
    } finally {
      setIfcBusy(false);
    }
  };

  if (!designId) {
    return (
      <p className="p-4 text-xs text-[color:var(--muted-foreground)]">Open a design to use the outputs hub.</p>
    );
  }

  return (
    <div className="flex flex-col gap-3 p-2 min-h-0 overflow-auto">
      <header className="px-1">
        <h2 className="text-sm font-semibold">Outputs hub</h2>
        <p className="text-[11px] text-[color:var(--muted-foreground)] mt-0.5">
          Quote, drawings, manufacturing, renders, and production handoff in one place.
        </p>
      </header>

      <section className="rounded-lg border border-[color:var(--border)] bg-[color:var(--card)] p-3 space-y-2">
        <h3 className="text-xs font-semibold">Design-side manufacturing check</h3>
        <p
          className={`text-[11px] font-medium ${
            passFailLine.ok === true
              ? 'text-emerald-800 dark:text-emerald-200'
              : passFailLine.ok === false
                ? 'text-amber-900 dark:text-amber-100'
                : 'text-[color:var(--muted-foreground)]'
          }`}
        >
          {passFailLine.line}
        </p>
        <p className="text-[11px] text-[color:var(--muted-foreground)] leading-snug">{designCheckSummary}</p>
        {cutlistHealth.blockedReasons.length > 0 && (
          <div className="flex flex-wrap gap-1">
            {cutlistHealth.blockedReasons.slice(0, 8).map((reason) => (
              <span
                key={reason}
                className="rounded-full border border-red-500/40 bg-red-500/10 px-2 py-0.5 text-[10px] text-red-950 dark:text-red-100"
              >
                {reason}
              </span>
            ))}
          </div>
        )}
        {(cutlistHealth.flagged > 0 || cutlistHealth.publishBlocked > 0) && (
          <button
            type="button"
            onClick={() =>
              cutlistHealth.firstRuleId ? openMfgRulesToFirstIssue() : openPanel('mfg-rules', { toggle: false })
            }
            className="text-left text-[11px] font-medium text-[color:var(--primary)] underline"
          >
            {cutlistHealth.firstRuleId ? 'Fix in Manufacturing rules' : 'Open Manufacturing rules'}
          </button>
        )}
      </section>

      <section className="rounded-lg border border-[color:var(--border)] bg-[color:var(--card)] p-3 space-y-2">
        <div className="flex items-center gap-2">
          <ArchiveBoxIcon className="size-4 text-[color:var(--muted-foreground)]" />
          <h3 className="text-xs font-semibold">Production pack</h3>
        </div>
        <p className="text-[11px] text-[color:var(--muted-foreground)] leading-snug">
          One ZIP for the shop floor: part-list CSV, guillotine cut sheets, nest summary, and Plus-minted label PDF.
          No work order required — same outputs Production portal attaches after verify.
        </p>
        <button
          type="button"
          disabled={packBusy || cutlistHealth.rowCount === 0 || !designId}
          onClick={() => {
            void (async () => {
              if (!designId) return;
              setPackBusy(true);
              setPackProgress(null);
              try {
                const result = await downloadProductionPackZip({
                  rows: packRows,
                  designId,
                  designName: designName || designId,
                  clientRevision: revision,
                  serverRevision,
                  displayUnit: displayLengthUnit,
                  onProgress: setPackProgress,
                });
                const util =
                  result.utilizationPct != null ? ` · ${result.utilizationPct.toFixed(1)}% sheet use` : '';
                const labelsNote = result.includedLabels ? '' : ' · labels skipped (link LamnaPlus)';
                const warn =
                  result.unplacedCount > 0 ? ` · ${result.unplacedCount} panel(s) unplaced` : '';
                const sourceNote =
                  result.source === 'local' ? ' (local nest preview — Plus offline)' : '';
                toast.success(
                  `Production pack downloaded — ${result.boardCount} board(s)${util}${labelsNote}${warn}${sourceNote}`
                );
              } catch (err) {
                toast.error(err instanceof Error ? err.message : 'Production pack failed');
              } finally {
                setPackBusy(false);
                setPackProgress(null);
              }
            })();
          }}
          className="inline-flex items-center gap-1.5 rounded border border-[color:var(--border)] bg-[color:var(--muted)]/30 px-2 py-1 text-[11px] font-medium hover:bg-[color:var(--muted)] disabled:opacity-50"
        >
          <ArrowDownTrayIcon className="size-3.5 shrink-0" />
          {packBusy ? packProgress ?? 'Building pack…' : 'Download production pack'}
        </button>
        {cutlistHealth.rowCount === 0 && (
          <p className="text-[10px] text-[color:var(--muted-foreground)]">
            Add cabinet modules to generate a cutlist first.
          </p>
        )}
      </section>

      <BoqSummaryBlock />

      <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
        <HubCard
          title="Quote"
          icon={CurrencyRupeeIcon}
          summary={quoteSummary}
          panelId="quote"
        />
        <HubCard
          title="BOQ & schedules"
          icon={ClipboardDocumentListIcon}
          summary={
            sheetCount > 0
              ? `${sheetCount} sheet frame(s) — compose PDF-ready layouts.`
              : 'No sheet frames yet — add layouts for schedules and plans.'
          }
          panelId="sheets"
          footer={
            <button
              type="button"
              data-testid="publish-drawing-set"
              disabled={drawingSetBusy}
              onClick={() => {
                setDrawingSetBusy(true);
                void publishDrawingSetWithToast({ designName: designName || designId })
                  .finally(() => setDrawingSetBusy(false));
              }}
              className="rounded border border-[color:var(--border)] bg-[color:var(--card)] px-2 py-1 text-[11px] font-medium hover:bg-[color:var(--muted)] disabled:opacity-50"
            >
              {drawingSetBusy ? 'Publishing…' : 'Publish drawing set'}
            </button>
          }
        />
        <HubCard
          title="Cutlist & CNC"
          icon={ArchiveBoxIcon}
          summary={`${cutlistSummary} · ${cncSummary}`}
          panelId="cutlist"
        />
        <HubCard title="Render" icon={PaintBrushIcon} summary={renderSummary} panelId="render" />
        <HubCard
          title="IFC / BIM export"
          icon={BuildingLibraryIcon}
          summary="IFC4 STEP — walls, slab, modules for Revit, ArchiCAD, SketchUp bridge."
          panelId="interop"
          footer={
            <button
              type="button"
              disabled={ifcBusy}
              onClick={() => void downloadIfc()}
              className="rounded border border-[color:var(--border)] bg-[color:var(--card)] px-2 py-1 text-[11px] font-medium hover:bg-[color:var(--muted)] disabled:opacity-50"
            >
              {ifcBusy ? 'Exporting…' : 'Download .ifc'}
            </button>
          }
        />
        <HubCard
          title="Photometric"
          icon={LightBulbIcon}
          summary={
            room
              ? `${fixtureCount} fixture(s) in “${room.name ?? 'Room'}” — lux vs targets.`
              : 'Add a room to run photometric checks.'
          }
          panelId="photometric"
        />
      </div>

      <section className="rounded-lg border border-[color:var(--border)] bg-[color:var(--muted)]/20 p-3 space-y-2">
        <div className="flex items-center gap-2">
          <ShieldCheckIcon className="size-4 text-[color:var(--muted-foreground)]" />
          <h3 className="text-xs font-semibold">Production verify</h3>
        </div>
        {!canProduction ? (
          <p className="text-[11px] text-[color:var(--muted-foreground)]">
            Your account needs the <strong>Production</strong> role to verify handoffs.{' '}
            <Link to="/production" className="underline font-medium">
              Open production portal
            </Link>
            .
          </p>
        ) : pdQ.isLoading ? (
          <p className="text-[11px] text-[color:var(--muted-foreground)]">Loading production designs…</p>
        ) : pendingPd ? (
          <>
            <p className="text-[11px] text-[color:var(--muted-foreground)]">
              Handoff pending: pinned r{pendingPd.pinnedRevision}
              {pendingPd.liveRevision != null ? ` · live r${pendingPd.liveRevision}` : ''}
              {pendingPd.drift ? ' · drift detected' : ''}.
            </p>
            <button
              type="button"
              disabled={verifyMut.isPending}
              onClick={() => {
                void (async () => {
                  try {
                    const r = await verifyMut.mutateAsync({ id: pendingPd.id });
                    setLastVerify({
                      coverage: r.coverage,
                      flaggedCount: r.flaggedCount,
                      publishBlockedCount: r.publishBlockedCount,
                      workOrderId: r.workOrder.id,
                    });
                    toast.success(`Work order ${r.workOrder.id.slice(-6)} ready`);
                  } catch (err) {
                     
                    const msg = (err as any)?.response?.data?.error?.message;
                    toast.error(typeof msg === 'string' ? msg : 'Verify & publish failed');
                  }
                })();
              }}
              className="rounded border border-[color:var(--border)] bg-[color:var(--card)] px-2 py-1 text-[11px] font-medium hover:bg-[color:var(--muted)] disabled:opacity-50"
            >
              {verifyMut.isPending ? 'Verifying…' : 'Verify & publish'}
            </button>
            <p className="text-[10px] text-[color:var(--muted-foreground)]">
              Uses the same route as the Production portal. Rule failures surface in the toast; successful runs show
              coverage below.
            </p>
          </>
        ) : (
          <p className="text-[11px] text-[color:var(--muted-foreground)]">
            No pending handoff for this design. Use <strong>Publish draft</strong> below, then verify in{' '}
            <Link to="/production" className="underline">
              Production
            </Link>
            .
          </p>
        )}
        {lastVerify && (
          <div className="rounded border border-[color:var(--border)] bg-[color:var(--card)] p-2 text-[10px] space-y-1">
            <div className="font-medium text-[color:var(--foreground)]">
              Last verify · WO …{lastVerify.workOrderId.slice(-6)}
            </div>
            <div className="text-[color:var(--muted-foreground)]">
              Rule pass map: {lastVerify.flaggedCount} flagged panel(s) · {lastVerify.publishBlockedCount} blocked
              panel(s) — coverage counts below are how many cutlist rows each rule touched.
            </div>
            <ul className="max-h-24 overflow-y-auto space-y-0.5 font-mono">
              {Object.entries(lastVerify.coverage).map(([k, v]) => (
                <li key={k} className="flex justify-between gap-2">
                  <span className="truncate">{k}</span>
                  <span>{v}</span>
                </li>
              ))}
            </ul>
            <Link
              to={workOrderFocusUrl(lastVerify.workOrderId)}
              target="_blank"
              rel="noreferrer"
              className="inline-flex items-center gap-1 text-[10px] font-medium text-[color:var(--primary)] underline"
            >
              Open work order (manifest / bundles)
              <ArrowTopRightOnSquareIcon className="size-3 shrink-0" />
            </Link>
          </div>
        )}
      </section>

      <section className="rounded-lg border border-[color:var(--border)] bg-[color:var(--muted)]/20 p-3 space-y-2">
        <div className="flex items-center gap-2">
          <WrenchScrewdriverIcon className="size-4 text-[color:var(--muted-foreground)]" />
          <h3 className="text-xs font-semibold">Publish to factory</h3>
        </div>
        <dl className="grid grid-cols-[minmax(0,auto)_1fr] gap-x-2 gap-y-1 text-[11px]">
          <dt className="text-[color:var(--muted-foreground)]">Current draft</dt>
          <dd>
            Saved <span className="font-mono">r{serverRevision || '—'}</span>
            {revision !== lastSavedRevision ? (
              <span className="text-amber-800 dark:text-amber-200"> · unsaved edits in editor</span>
            ) : null}
          </dd>
          <dt className="text-[color:var(--muted-foreground)]">Last verified publish</dt>
          <dd>{canProduction ? formatHandoffAt(verifiedPd?.verifiedAt) : '— (Production role)'}</dd>
          <dt className="text-[color:var(--muted-foreground)]">Handoff drift</dt>
          <dd>
            {canProduction && pendingPd
              ? pendingPd.drift
                ? 'Yes — live revision moved past the pinned snapshot'
                : 'No — pending pin matches live'
              : canProduction
                ? 'No pending handoff'
                : '—'}
          </dd>
        </dl>
        {cutlistHealth.publishBlocked > 0 && (
          <div className="flex flex-wrap gap-1">
            <span className="text-[10px] font-medium text-[color:var(--muted-foreground)]">Publish blocked:</span>
            {cutlistHealth.blockedReasons.slice(0, 8).map((reason) => (
              <span
                key={`pub-${reason}`}
                className="rounded-full border border-red-500/40 bg-red-500/10 px-2 py-0.5 text-[10px] text-red-950 dark:text-red-100"
              >
                {reason}
              </span>
            ))}
          </div>
        )}
        <p className="text-[10px] text-[color:var(--muted-foreground)] leading-snug">
          One action: pin a Production snapshot, push cutlist to LamnaPlus, mint labels, and create/update the work
          order. Production verify still runs in the portal for rule gates.
        </p>
        <button
          type="button"
          data-testid="publish-to-factory"
          disabled={!designId || publishToFactory.isPending || cutlistHealth.publishBlocked > 0}
          onClick={() => {
            if (!designId) return;
            void (async () => {
              try {
                const r = await publishToFactory.mutateAsync({});
                setLastHandoff({ productionDesignId: r.handoff.productionDesignId });
                if (r.release) {
                  toast.success(
                    `Published — WO …${r.release.workOrderId.slice(-6)} · ${r.release.labelCount} labels`
                  );
                } else if (r.releaseError) {
                  toast.warning(`Handoff queued — Plus release failed: ${r.releaseError}`);
                } else {
                  toast.success(r.handoff.created ? 'Handoff queued' : 'Handoff refreshed');
                }
              } catch (err) {
                const msg = (err as any)?.response?.data?.error?.message;
                toast.error(typeof msg === 'string' ? msg : 'Publish to factory failed');
              }
            })();
          }}
          className="rounded border border-[color:var(--border)] bg-[color:var(--card)] px-2 py-1 text-[11px] font-medium hover:bg-[color:var(--muted)] disabled:opacity-50"
        >
          {publishToFactory.isPending ? 'Publishing…' : 'Publish to factory'}
        </button>
        {verifiedPd && (
          <p className="text-[11px] text-[color:var(--muted-foreground)]">
            Last verified handoff linked to WO {verifiedPd.workOrderId?.slice(-8) ?? '—'}.{' '}
            {verifiedPd.workOrderId && (
              <Link
                to={workOrderFocusUrl(verifiedPd.workOrderId)}
                target="_blank"
                rel="noreferrer"
                className="font-medium text-[color:var(--primary)] underline"
              >
                Open in Production
              </Link>
            )}
          </p>
        )}
        {lastHandoff && (
          <p className="text-[10px] font-mono text-[color:var(--muted-foreground)]">
            productionDesignId: {lastHandoff.productionDesignId}
          </p>
        )}
        {latestArtifacts.length > 0 && (
          <div className="text-[10px] space-y-1">
            <div className="font-medium text-[color:var(--foreground)]">Latest WO artifacts</div>
            <ul className="space-y-0.5">
              {latestArtifacts.slice(0, 8).map((a) => (
                <li key={a.url}>
                  <a
                    href={a.url}
                    target="_blank"
                    rel="noreferrer"
                    className="inline-flex items-center gap-1 text-[color:var(--primary)] underline"
                  >
                    {a.filename ?? a.kind}
                    <ArrowTopRightOnSquareIcon className="size-3 shrink-0" />
                  </a>
                </li>
              ))}
            </ul>
          </div>
        )}
      </section>

      <div className="rounded-lg border border-[color:var(--border)] bg-[color:var(--card)] p-3">
        <div className="flex items-center gap-2 mb-2">
          <QueueListIcon className="size-4 text-[color:var(--muted-foreground)]" />
          <h3 className="text-xs font-semibold">MES / work orders</h3>
          <button
            type="button"
            onClick={() => openPanel('lamnaplus', { toggle: false })}
            className="ml-auto rounded border border-[color:var(--border)] px-2 py-0.5 text-[10px] font-medium hover:bg-[color:var(--muted)]"
          >
            LamnaPlus
          </button>
        </div>
        <p className="text-[11px] text-[color:var(--muted-foreground)] mb-2">{mesSummary}</p>
        {wosForDesign.length > 0 ? (
          <ul className="text-[10px] space-y-1 max-h-28 overflow-y-auto">
            {wosForDesign.map((w: WorkOrder) => (
              <li key={w.id} className="flex justify-between gap-2 border-b border-[color:var(--border)]/60 pb-1">
                <span className="truncate">{w.design?.name ?? w.id.slice(-6)}</span>
                <span className="shrink-0 capitalize text-[color:var(--muted-foreground)]">{w.state}</span>
              </li>
            ))}
          </ul>
        ) : (
          <p className="text-[11px] text-[color:var(--muted-foreground)]">No work orders yet for this design.</p>
        )}
      </div>

      <div className="flex justify-end px-1">
        <button
          type="button"
          onClick={() => openPanel('interop', { toggle: false })}
          className="text-[11px] text-[color:var(--primary)] underline"
        >
          DXF / CNC interop
        </button>
      </div>
    </div>
  );
}
