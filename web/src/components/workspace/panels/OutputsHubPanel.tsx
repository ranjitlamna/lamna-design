import { labelRoomLocations } from '@lamna/parametric';
import { useMemo, useState, type ReactNode } from 'react';
import { roomIssueConflicts, resolveWorkscopeRooms as scopedIssueRooms } from '@lamna/parametric';
import { Link } from 'react-router-dom';
import { toast } from 'sonner';
import { summariseRuleApplication, reconcileQuoteVsBoq, sawGroupedQty, edgeBandPerEdge, getLabelTemplate, LABEL_TEMPLATE_PRESETS, stockSheetsFromCatalog, type LabelTemplateId } from '@lamna/parametric';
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
import type { Sheet, Workscope } from '@lamna/types';
import { useLpDesignLinks, useLpSyncStatus } from '../../../hooks/useLamnaPlus';
import { useNotifications } from '../../../hooks/useNotifications';
import { formatFactoryPinLine, resolveFactoryHandoffStatus } from '../../../lib/factoryHandoffStatus';
import { readFactoryHandoffMeta } from '@lamna/parametric';
import { useOptionalDesignId } from '../dock/DesignContext';
import { newId } from '../../../lib/ids';
import { useDesignStore } from '../../../stores/design.store';
import { useWorkspaceStore } from '../../../stores/workspace.store';
import { useCutlistRuleHealth } from '../../../hooks/useCutlistRuleHealth';
import { workOrderFocusUrl } from '../../../services/workOrders';
import { useAuthStore } from '../../../stores/auth.store';
import { useQuote } from '../../../hooks/useQuote';
import { useRenderJobs } from '../../../hooks/useRender';
import { useCncFormats } from '../../../services/cnc';
import { useProductionDesigns, useVerifyPublishProductionDesign } from '../../../hooks/useProductionDesigns';
import { useMaterials } from '../../../hooks/useMaterials';
import { usePublishToFactory } from '../../../hooks/usePublishToFactory';
import { useWorkOrders, parseArtifacts, type WorkOrder } from '../../../hooks/useWorkOrders';
import type { PanelId } from '../../../stores/workspace.store';
import { designApi } from '../../../lib/api';
import { downloadProductionPackZip } from '../../../services/productionPack';
import { designStateToGlbBlob } from '../../../lib/designStateGlb';
import { BoqSummaryBlock } from './BoqSummaryBlock';
import { formatUserFacingError } from '../../../lib/apiErrors';
import { publishDrawingSetWithToast, publishShopPackageWithToast } from '../../../lib/publishDrawingSet';
import { planSignOffPack, applySignOffOrgTemplate, brandingToSignOffTemplate } from '../../../lib/publishSignOffPack';
import { useBranding } from '../../../hooks/useBranding';
import { cloneSheetsForDesignStore } from '../../../lib/publishDrawingSet';
import { countStaleSheets, drawingRevisionStamp } from '../../../lib/sheetViewportCache';
import {
  plusOfflineBannerLines,
  plusOfflineCapabilities,
  resolvePlusLinkState,
} from '../../../lib/plusOfflineStatus';

const EMPTY_WORKSCOPES: Workscope[] = [];
const EMPTY_SHEETS: Sheet[] = [];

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
          data-testid={`hub-open-${panelId}`}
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
  const designState = useDesignStore(s => s.state);
  const issueRooms = useMemo(() => scopedIssueRooms(designState), [designState]);
  const layoutIssues = useMemo(() => issueRooms.flatMap(room => roomIssueConflicts(room)), [issueRooms]);
  const referenceSolids = issueRooms.reduce((count, room) => count + room.modules.filter(mod => mod.type === 'massing' && !mod.hidden).length, 0);
  const workscopes = useDesignStore((s) => s.state.workscopes ?? EMPTY_WORKSCOPES);
  const activeWorkscopeId = useDesignStore((s) => s.state.activeWorkscopeId);
  const setActiveWorkscopeId = useDesignStore((s) => s.setActiveWorkscopeId);
  const addWorkscope = useDesignStore((s) => s.addWorkscope);
  const selectedRoomId = useDesignStore((s) => s.selectedRoomId);
  const revision = useDesignStore((s) => s.revision);
  const lastSavedRevision = useDesignStore((s) => s.lastSavedRevision);
  const serverRevision = useDesignStore((s) => s.serverRevision);
  const cutlistHealth = useCutlistRuleHealth();
  const sheetCount = useDesignStore((s) => s.state.sheets?.length ?? 0);
  const sheets = useDesignStore((s) => s.state.sheets ?? EMPTY_SHEETS);
  const staleSheetCount = countStaleSheets(sheets, revision);
  const issuedPackId = sheets[0]?.issueId;
  const brandingQ = useBranding();
  const replaceAllSheets = useDesignStore((s) => s.replaceAllSheets);
  const room = useDesignStore(
    (s) => s.state.rooms.find((r) => r.id === s.selectedRoomId) ?? s.state.rooms[0]
  );
  const fixtureCount = useMemo(() => {
    if (!room) return 0;
    const n = (room.lights ?? []).length;
    return n;
  }, [room]);

  const packRows = cutlistHealth.rows;
  const cutlistSummary = useMemo(() => {
    const cov = summariseRuleApplication(packRows);
    const ruleHits = Object.values(cov).reduce((a, n) => a + n, 0);
    return `${packRows.length} rows · ${ruleHits} rule row-hits · ${cutlistHealth.flagged} flagged`;
  }, [packRows, cutlistHealth.flagged]);

  const matsQ = useMaterials();
  const sawPreview = useMemo(() => sawGroupedQty(packRows), [packRows]);
  const edgePreview = useMemo(() => edgeBandPerEdge(packRows), [packRows]);
  const stockPreview = useMemo(
    () => stockSheetsFromCatalog(packRows, matsQ.data),
    [packRows, matsQ.data]
  );
  const [labelPreset, setLabelPreset] = useState<LabelTemplateId>(() => {
    try {
      const raw = localStorage.getItem('lamna.labelTemplateId');
      return getLabelTemplate(raw).id;
    } catch {
      return 'L30';
    }
  });
  const labelTemplate = getLabelTemplate(labelPreset);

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

  const quoteBoq = useMemo(() => {
    const lines = quoteQ.data?.summary?.lines ?? [];
    const extras = (quoteQ.data?.summary?.addons ?? []).map((a) => ({
      label: a.label,
      amount: a.amount,
    }));
    return reconcileQuoteVsBoq(lines, packRows, extras);
  }, [quoteQ.data, packRows]);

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
  const handoffDrift = useMemo(() => {
    if (!pendingPd) return false;
    const liveRev = Math.max(pendingPd.liveRevision ?? 0, serverRevision ?? 0);
    return pendingPd.drift || liveRev > pendingPd.pinnedRevision;
  }, [pendingPd, serverRevision]);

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
  const [glbBusy, setGlbBusy] = useState(false);
  const [drawingSetBusy, setDrawingSetBusy] = useState(false);
  const [shopPackageBusy, setShopPackageBusy] = useState(false);
  const [packBusy, setPackBusy] = useState(false);
  const [packProgress, setPackProgress] = useState<string | null>(null);
  const [blockerStation, setBlockerStation] = useState('edge-banding');
  const [blockerPanel, setBlockerPanel] = useState('');
  const [blockerMessage, setBlockerMessage] = useState('');
  const [blockerBusy, setBlockerBusy] = useState(false);
  const designName = useDesignStore((s) => s.state.designName);

  const linksQ = useLpDesignLinks(designId ?? null);
  const plusSyncQ = useLpSyncStatus({ refetchIntervalMs: 15_000 });
  const notesQ = useNotifications({ enabled: !!designId, limit: 40 });
  const plusLinkState = resolvePlusLinkState({
    designId,
    isLoading: false,
    lamnaPlusProjectId: linksQ.data?.design?.lamnaPlusProjectId
      ? Number(linksQ.data.design.lamnaPlusProjectId)
      : null,
  });
  const plusCaps = plusOfflineCapabilities(plusLinkState);
  const plusBannerLines = plusOfflineBannerLines(plusCaps);
  const hasFactoryBlocker = (notesQ.data?.items ?? []).some(
    (n) => n.kind === 'factory.comment' && !n.readAt
  );

  const mesSummary =
    woQ.isLoading ? 'Loading work orders…' : `${wosForDesign.length} work order(s) for this design`;

  const latestWo = wosForDesign[0];
  const latestArtifacts = useMemo(
    () => (latestWo ? parseArtifacts(latestWo.artifacts) : []),
    [latestWo]
  );
  const handoffMeta = useMemo(
    () => readFactoryHandoffMeta(latestWo?.artifacts) ?? null,
    [latestWo]
  );
  const pinnedRevision =
    handoffMeta?.pinnedRevision ??
    latestWo?.pinnedDesignRevision ??
    verifiedPd?.pinnedRevision ??
    pendingPd?.pinnedRevision;
  const liveRevision = Math.max(
    pendingPd?.liveRevision ?? 0,
    verifiedPd?.liveRevision ?? 0,
    serverRevision ?? 0,
    revision
  );
  const pinDrift =
    pinnedRevision != null && liveRevision > 0 && liveRevision !== pinnedRevision;
  const factoryStatus = resolveFactoryHandoffStatus({
    plusLink: plusLinkState,
    plusReachable: !linksQ.isError && !plusSyncQ.isError,
    pendingVerify: !!pendingPd,
    released: !!verifiedPd || wosForDesign.length > 0,
    hasBlocker: hasFactoryBlocker,
    publishBlocked: cutlistHealth.publishBlocked + layoutIssues.length,
    drifted: pinDrift || handoffDrift,
    pinnedRevision,
    liveRevision: liveRevision > 0 ? liveRevision : null,
  });
  const releaseDisabled =
    packRows.length === 0 ||
    factoryStatus.id === 'unlinked' ||
    factoryStatus.id === 'plus_down' ||
    factoryStatus.id === 'blocker' ||
    factoryStatus.id === 'cutlist_blocked';
  const factoryPinLine = formatFactoryPinLine({
    pinnedRevision,
    liveRevision: liveRevision > 0 ? liveRevision : null,
    cutlistHash: handoffMeta?.cutlistHash ?? verifiedPd?.cutlistHash ?? pendingPd?.cutlistHash,
    nestUtilizationPct:
      handoffMeta?.nestUtilizationPct ?? verifiedPd?.nestUtilizationPct ?? pendingPd?.nestUtilizationPct,
    scopeName: handoffMeta?.scopeName,
  });

  const passFailLine = useMemo(() => {
    if (layoutIssues.length) return { ok: false, line: layoutIssues[0]! };
    if (cutlistHealth.rowCount === 0) return { ok: null as boolean | null, line: 'No cutlist rows yet.' };
    if (cutlistHealth.publishBlocked > 0) {
      return { ok: false, line: `${cutlistHealth.publishBlocked} row(s) block publish` };
    }
    if (cutlistHealth.flagged > 0) {
      return { ok: false, line: `${cutlistHealth.flagged} row(s) need review` };
    }
    return { ok: true, line: 'All scanned rows pass' };
  }, [layoutIssues, cutlistHealth.rowCount, cutlistHealth.publishBlocked, cutlistHealth.flagged]);

  const designCheckSummary = useMemo(() => {
    if (layoutIssues.length) return `Resolve ${layoutIssues.length} layout conflict(s) in the active scope before factory handoff.`;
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
  }, [layoutIssues, cutlistHealth.rowCount, cutlistHealth.publishBlocked, cutlistHealth.flagged]);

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

  const downloadLiveGlb = async () => {
    setGlbBusy(true);
    try {
      const blob = await designStateToGlbBlob(useDesignStore.getState().state);
      const url = URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.href = url;
      a.download = `${(designName || designId || 'design').replace(/[^\w-]+/g, '_')}.glb`;
      document.body.appendChild(a);
      a.click();
      a.remove();
      URL.revokeObjectURL(url);
      toast.success('Live GLB from panel boxes. USDZ still needs a bake.');
    } catch (err) {
      toast.error(err instanceof Error ? err.message : 'GLB export failed');
    } finally {
      setGlbBusy(false);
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
        <div className="mt-2 flex flex-wrap items-center gap-1.5" data-testid="workscope-picker">
          <label className="text-[10px] text-[color:var(--muted-foreground)]" htmlFor="workscope-select">
            Workscope
          </label>
          <select
            id="workscope-select"
            className="rounded border border-[color:var(--border)] bg-[color:var(--card)] px-1.5 py-0.5 text-[11px]"
            value={activeWorkscopeId ?? ''}
            onChange={(e) => setActiveWorkscopeId(e.target.value || undefined)}
          >
            <option value="">All rooms</option>
            {workscopes.map((w) => (
              <option key={w.id} value={w.id}>
                {w.name}
              </option>
            ))}
          </select>
          <button
            type="button"
            className="rounded border border-[color:var(--border)] px-1.5 py-0.5 text-[10px] hover:bg-[color:var(--muted)]"
            onClick={() => {
              const rooms = useDesignStore.getState().state.rooms;
              const room = rooms.find((r) => r.id === selectedRoomId) ?? rooms[0];
              if (!room) {
                toast.error('Add a room before creating a workscope');
                return;
              }
              const id = newId('ws');
              addWorkscope({ id, name: room.name, roomIds: [room.id] });
              setActiveWorkscopeId(id);
            }}
          >
            Scope this room
          </button>
        </div>
      </header>

      <section
        className={
          factoryStatus.tone === 'danger'
            ? 'rounded-lg border border-red-500/50 bg-red-500/10 p-3 space-y-1'
            : factoryStatus.tone === 'warn'
              ? 'rounded-lg border border-amber-300/60 bg-amber-50/80 p-3 text-amber-950 dark:bg-amber-950/20 dark:text-amber-100 space-y-1'
              : factoryStatus.tone === 'ok'
                ? 'rounded-lg border border-emerald-500/40 bg-emerald-500/10 p-3 space-y-1'
                : 'rounded-lg border border-[color:var(--border)] bg-[color:var(--card)] p-3 space-y-1'
        }
        data-testid="factory-handoff-status"
        data-status={factoryStatus.id}
      >
        <h3 className="text-xs font-semibold">Factory · {factoryStatus.label}</h3>
        <p className="text-[11px] leading-snug">{factoryStatus.detail}</p>
        {factoryPinLine && (
          <p className="text-[11px] font-mono leading-snug" data-testid="factory-pin">
            {factoryPinLine}
          </p>
        )}
        {factoryStatus.id === 'unlinked' && plusBannerLines.length > 0 && (
          <ul className="mt-1 space-y-0.5 text-[11px] leading-snug list-disc pl-4">
            {plusBannerLines.map((line) => (
              <li key={line}>{line}</li>
            ))}
          </ul>
        )}
        {factoryStatus.id === 'pending_verify' && pendingPd && handoffDrift && (
          <p className="text-[11px] leading-snug">
            Live r{Math.max(pendingPd.liveRevision ?? 0, serverRevision ?? 0, revision)} vs pinned r
            {pendingPd.pinnedRevision}. Re-verify before the shop runs a stale cutlist.
          </p>
        )}
        {factoryStatus.cta === 'link-plus' && (
          <button
            type="button"
            onClick={() => openPanel('lamnaplus', { toggle: false })}
            className="mt-1 rounded border border-amber-400/60 bg-white/80 px-2 py-1 text-[10px] font-semibold hover:bg-amber-100/60 dark:bg-black/20"
          >
            Link LamnaPlus project
          </button>
        )}
        {factoryStatus.cta === 'reconnect' && (
          <button
            type="button"
            onClick={() => openPanel('lamnaplus', { toggle: false })}
            className="mt-1 rounded border border-red-400/60 px-2 py-1 text-[10px] font-semibold"
          >
            Reconnect Plus
          </button>
        )}
        {factoryStatus.cta === 'verify' && (
          <Link to="/production" className="inline-flex text-[11px] font-medium text-[color:var(--primary)] underline">
            Open production portal
          </Link>
        )}
        {factoryStatus.cta === 'fix-rules' && (
          <button
            type="button"
            onClick={() =>
              cutlistHealth.firstRuleId ? openMfgRulesToFirstIssue() : openPanel('mfg-rules', { toggle: false })
            }
            className="mt-1 rounded border border-amber-400/60 bg-white/80 px-2 py-1 text-[10px] font-semibold hover:bg-amber-100/60 dark:bg-black/20"
          >
            Fix manufacturing rules
          </button>
        )}
        {factoryStatus.cta === 'republish' && (
          <p className="text-[11px] leading-snug">Use Publish to factory below to pin live onto the shop WO.</p>
        )}
        {factoryStatus.id === 'unlinked' ? <span className="sr-only" data-testid="plus-offline-banner" /> : null}
        {factoryStatus.id === 'pending_verify' && handoffDrift ? (
          <span className="sr-only" data-testid="drift-banner" />
        ) : null}
      </section>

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

      <section
        className="rounded-lg border border-[color:var(--border)] bg-[color:var(--card)] p-3 space-y-2"
        data-testid="saw-preview"
      >
        <h3 className="text-xs font-semibold">What the saw will get</h3>
        <p className="text-[11px] text-[color:var(--muted-foreground)] leading-snug">
          Read-only L×W grouped qty. Edge bander is band-per-edge. Nest uses declared catalog
          sheets (Plus B12 stock scope). No Infurnia CutlistPreset table — Plus B15 label sizes
          below.
        </p>
        {sawPreview.length === 0 ? (
          <p className="text-[11px] text-[color:var(--muted-foreground)]">No panels yet.</p>
        ) : (
          <ul className="text-[11px] font-mono space-y-0.5 max-h-28 overflow-y-auto">
            {sawPreview.map((g) => (
              <li key={g.key}>
                {g.qty}× {g.length}×{g.width}×{g.thick} · {g.material}
              </li>
            ))}
          </ul>
        )}
        {stockPreview.length > 0 && (
          <p className="text-[10px] text-[color:var(--muted-foreground)]">
            Declared sheets:{' '}
            {stockPreview
              .map((s) => `${s.length}×${s.width}${s.qty != null ? `×${s.qty}` : ''} ${s.material}`)
              .join(' · ')}
          </p>
        )}
        <div className="text-[11px] space-y-0.5">
          <p className="font-medium">Edge bander</p>
          {(['f', 'b', 'l', 'r'] as const).map((side) => {
            const lines = edgePreview[side];
            if (lines.length === 0) return null;
            return (
              <p key={side} className="font-mono text-[10px]">
                {side.toUpperCase()}:{' '}
                {lines.map((l) => `${l.code} ×${l.panelQty}`).join(', ')}
              </p>
            );
          })}
        </div>
        <div data-testid="label-preset-picker" className="space-y-1">
          <p className="text-[11px] font-medium">Plus label preset</p>
          <div className="flex flex-wrap gap-1">
            {(Object.keys(LABEL_TEMPLATE_PRESETS) as LabelTemplateId[]).map((id) => (
              <button
                key={id}
                type="button"
                onClick={() => {
                  setLabelPreset(id);
                  try {
                    localStorage.setItem('lamna.labelTemplateId', id);
                  } catch {
                    /* ignore */
                  }
                }}
                className={`rounded border px-2 py-0.5 text-[10px] font-semibold ${
                  labelPreset === id
                    ? 'border-[color:var(--primary)] bg-[color:var(--primary)] text-[color:var(--primary-foreground)]'
                    : 'border-[color:var(--border)] hover:bg-[color:var(--muted)]'
                }`}
              >
                {id}
              </button>
            ))}
          </div>
          <p className="text-[10px] text-[color:var(--muted-foreground)]">
            {labelTemplate.id} {labelTemplate.widthMm}×{labelTemplate.heightMm} mm · Plus print
            (L12/L30/C70). Shop picks this size on Generate Labels.
          </p>
        </div>
      </section>

      <section className="rounded-lg border border-[color:var(--border)] bg-[color:var(--card)] p-3 space-y-2">
        <div className="flex items-center gap-2">
          <ArchiveBoxIcon className="size-4 text-[color:var(--muted-foreground)]" />
          <h3 className="text-xs font-semibold">Production pack</h3>
        </div>
        <p className="text-[11px] text-[color:var(--muted-foreground)] leading-snug">
          One ZIP for the shop floor: part-list CSV, material requirement sheet (CSV + PDF), guillotine cut
          sheets, nest summary, and Plus-minted label PDF when linked. No work order required — same outputs
          Production portal attaches after verify.
        </p>
        <button
          type="button"
          disabled={packBusy || matsQ.isLoading || cutlistHealth.rowCount === 0 || !designId}
          onClick={() => {
            void (async () => {
              if (!designId) return;
              setPackBusy(true);
              setPackProgress(null);
              try {
                if (layoutIssues.length) throw new Error('Resolve design conflicts before downloading the production pack. ' + layoutIssues.join('. '));
                const result = await downloadProductionPackZip({
                  rows: packRows,
                  roomLocations: labelRoomLocations(designState),
                  designId,
                  designName: designName || designId,
                  clientRevision: revision,
                  serverRevision,
                  lastSavedRevision,
                  catalog: matsQ.data,
                  displayUnit: displayLengthUnit,
                  onProgress: setPackProgress,
                  plusLinked: plusLinkState === 'linked',
                });
                const util =
                  result.utilizationPct != null ? ` · ${result.utilizationPct.toFixed(1)}% sheet use` : '';
                const sourceNote = result.source === 'local' ? ' · local nesting preview' : '';
                const title = `Production pack downloaded — ${result.boardCount} board(s)${util}${sourceNote}`;
                if (result.labelMessage) toast.warning(title + ' · labels missing', { description: result.labelMessage });
                else toast.success(title);
              } catch (err) {
                toast.error(formatUserFacingError(err, 'Production pack failed'));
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

      <section
        data-testid="quote-boq-reconcile"
        className="rounded-lg border border-[color:var(--border)] bg-[color:var(--card)] p-3 space-y-1"
      >
        <h3 className="text-xs font-semibold">Quote ↔ BOQ</h3>
        <p className="text-[11px] text-[color:var(--muted-foreground)]">
          {quoteBoq.withinTolerance
            ? 'Material areas match cutlist within 2%.'
            : 'Material totals differ — check missing lines or extras.'}
        </p>
        {quoteBoq.missingOnQuote.length > 0 ? (
          <p className="text-[10px]">Missing on quote: {quoteBoq.missingOnQuote.join(', ')}</p>
        ) : null}
        {quoteBoq.missingOnBoq.length > 0 ? (
          <p className="text-[10px]">Missing on BOQ: {quoteBoq.missingOnBoq.join(', ')}</p>
        ) : null}
        {quoteBoq.extras.length > 0 ? (
          <p className="text-[10px] text-[color:var(--muted-foreground)]">
            Extras: {quoteBoq.extras.map((e) => `${e.label} ${e.amount}`).join(', ')}
          </p>
        ) : null}
      </section>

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
            <>
              <button
                type="button"
                data-testid="publish-sign-off-pack"
                disabled={drawingSetBusy || shopPackageBusy}
                onClick={() => {
                  const live = useDesignStore.getState();
                  const stamp = drawingRevisionStamp(live);
                  if (stamp === 'DRAFT') {
                    toast.message('Save the design before issuing a sign-off pack.');
                    return;
                  }
                  setDrawingSetBusy(true);
                  const planned = planSignOffPack(live.state, live.revision, live.state.sheets ?? EMPTY_SHEETS, stamp);
                  void publishShopPackageWithToast({
                    designName: designName || designId,
                    issuedSheets: planned.sheets,
                    designId: designId ?? undefined,
                  }).then(() => {
                    if (useDesignStore.getState().state === live.state) replaceAllSheets(cloneSheetsForDesignStore(planned.sheets));
                  }).catch(() => {}).finally(() => setDrawingSetBusy(false));
                }}
                className="rounded border border-[color:var(--border)] bg-[color:var(--card)] px-2 py-1 text-[11px] font-medium hover:bg-[color:var(--muted)] disabled:opacity-50"
              >
                {drawingSetBusy ? 'Publishing…' : 'Sign-off pack'}
              </button>
              {issuedPackId ? (
                <span
                  data-testid="sign-off-issue-id"
                  className="ml-1 rounded bg-[color:var(--muted)] px-1.5 py-0.5 font-mono text-[10px]"
                  title="Shared issue identity for every page"
                >
                  issue {issuedPackId.slice(0, 8)}
                </span>
              ) : null}
              <button
                type="button"
                data-testid="apply-org-sign-off-template"
                disabled={drawingSetBusy || shopPackageBusy || !sheets.some(sheet => !sheet.issueId)}
                title="Apply the organisation title block to working sheets"
                onClick={() => {
                  const live = useDesignStore.getState();
                  const current = live.state.sheets ?? EMPTY_SHEETS;
                  if (current.length === 0) {
                    toast.error('Generate a sign-off pack first, then swap org branding without re-geom.');
                    return;
                  }
                  const next = applySignOffOrgTemplate(
                    current,
                    brandingToSignOffTemplate(brandingQ.data ?? {})
                  );
                  replaceAllSheets(next.map((sheet, i) => current[i]!.issueId ? current[i]! : sheet));
                  toast.success('Organisation branding applied to working sheets.');
                }}
                className="rounded border border-[color:var(--border)] bg-[color:var(--card)] px-2 py-1 text-[11px] font-medium hover:bg-[color:var(--muted)] disabled:opacity-50"
              >
                Apply org template
              </button>
              {staleSheetCount > 0 ? (
                <span
                  data-testid="sign-off-stale-badge"
                  className="ml-1 rounded bg-amber-500/15 px-1.5 py-0.5 text-[10px] text-amber-900"
                >
                  {staleSheetCount} stale
                </span>
              ) : null}
              <button
                type="button"
                data-testid="publish-drawing-set"
                disabled={drawingSetBusy || shopPackageBusy}
                onClick={() => {
                  setDrawingSetBusy(true);
                  void publishDrawingSetWithToast({ designName: designName || designId })
                    .catch(() => { /* The publish helper displayed the specific drawing issue. */ })
                    .finally(() => setDrawingSetBusy(false));
                }}
                className="rounded border border-[color:var(--border)] bg-[color:var(--card)] px-2 py-1 text-[11px] font-medium hover:bg-[color:var(--muted)] disabled:opacity-50"
              >
                {drawingSetBusy ? 'Publishing…' : 'Publish drawing set'}
              </button>
              <button
                type="button"
                data-testid="publish-shop-package"
                disabled={drawingSetBusy || shopPackageBusy || cutlistHealth.rowCount === 0}
                onClick={() => {
                  setShopPackageBusy(true);
                  void publishShopPackageWithToast({
                    designName: designName || designId,
                  }).catch(() => { /* The publish helper displayed the specific shop issue. */ })
                    .finally(() => setShopPackageBusy(false));
                }}
                className="rounded border border-[color:var(--border)] bg-[color:var(--card)] px-2 py-1 text-[11px] font-medium hover:bg-[color:var(--muted)] disabled:opacity-50"
              >
                {shopPackageBusy ? 'Building…' : 'Shop package PDF'}
              </button>
              <p className="mt-1 text-[9px] text-[color:var(--muted-foreground)] leading-snug">
                Static snapshot — regenerate after model edits. See docs/drawings-export.md.
              </p>
            </>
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
            <div className="flex flex-wrap gap-1">
              <button
                type="button"
                disabled={ifcBusy}
                onClick={() => void downloadIfc()}
                className="rounded border border-[color:var(--border)] bg-[color:var(--card)] px-2 py-1 text-[11px] font-medium hover:bg-[color:var(--muted)] disabled:opacity-50"
              >
                {ifcBusy ? 'Exporting…' : 'Download .ifc'}
              </button>
              <button
                type="button"
                disabled={glbBusy}
                onClick={() => void downloadLiveGlb()}
                className="rounded border border-[color:var(--border)] bg-[color:var(--card)] px-2 py-1 text-[11px] font-medium hover:bg-[color:var(--muted)] disabled:opacity-50"
              >
                {glbBusy ? 'Building…' : 'Live .glb (no bake)'}
              </button>
            </div>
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
              {handoffDrift ? ' · drift detected' : ''}.
            </p>
            <button
              type="button"
              disabled={verifyMut.isPending}
              onClick={() => {
                void (async () => {
                  try {
                    const r = await verifyMut.mutateAsync({ id: pendingPd.id, expectedRevision: pendingPd.pinnedRevision });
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
            {wosForDesign.length > 0 ? (
              'No pending handoff. Shop already has a work order — republish below if the live cutlist is clear.'
            ) : (
              <>
                No pending handoff for this design. Use Publish to factory below, then verify in{' '}
                <Link to="/production" className="underline">
                  Production
                </Link>
                .
              </>
            )}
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
              ? handoffDrift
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
          {referenceSolids > 0 && <span className="block" data-testid="reference-solid-note">
            {referenceSolids} {referenceSolids === 1 ? 'reference solid is' : 'reference solids are'} excluded from the saw cutlist. Model the fabrication panels for shop-built pieces.
          </span>}
          One action: pin a Production snapshot, push cutlist to LamnaPlus, mint labels, and create/update the work
          order. Production verify still runs in the portal for rule gates.
        </p>
        <button
          type="button"
          title={packRows.length ? undefined : 'Add fabrication panels to this scope before publishing.'}
          data-testid="publish-to-factory"
          disabled={
            !designId ||
            publishToFactory.isPending ||
            cutlistHealth.publishBlocked > 0 ||
            releaseDisabled
          }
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
          {publishToFactory.isPending
            ? 'Publishing…'
            : wosForDesign.length > 0
              ? 'Republish to factory'
              : 'Publish to factory'}
        </button>
        {canProduction && (
          <div className="mt-2 space-y-1.5 rounded border border-[color:var(--border)] bg-[color:var(--muted)]/20 p-2" data-testid="raise-factory-blocker">
            <p className="text-[10px] font-semibold text-[color:var(--muted-foreground)]">Raise station blocker</p>
            <div className="flex flex-wrap gap-1">
              <input
                value={blockerStation}
                onChange={(e) => setBlockerStation(e.target.value)}
                placeholder="Station"
                className="ws-input h-7 text-[10px] w-28"
              />
              <input
                value={blockerPanel}
                onChange={(e) => setBlockerPanel(e.target.value)}
                placeholder="Panel ID"
                className="ws-input h-7 text-[10px] w-28 font-mono"
              />
            </div>
            <textarea
              value={blockerMessage}
              onChange={(e) => setBlockerMessage(e.target.value)}
              placeholder="What needs designer action?"
              rows={2}
              className="ws-input text-[10px] w-full"
            />
            <button
              type="button"
              disabled={blockerBusy || !blockerMessage.trim() || !designId}
              onClick={() => {
                if (!designId) return;
                setBlockerBusy(true);
                void designApi
                  .post(`/designs/${designId}/factory-blocker`, {
                    station: blockerStation.trim() || 'Station',
                    panelIdentifier: blockerPanel.trim() || undefined,
                    message: blockerMessage.trim(),
                  })
                  .then((res) => {
                    toast.success(`Blocker sent — ${res.data.notified ?? 0} designer(s) notified`);
                    setBlockerMessage('');
                  })
                  .catch((err) => {
                    toast.error(formatUserFacingError(err, 'Could not raise blocker'));
                  })
                  .finally(() => setBlockerBusy(false));
              }}
              className="rounded border border-[color:var(--border)] bg-[color:var(--card)] px-2 py-1 text-[10px] font-medium hover:bg-[color:var(--muted)] disabled:opacity-50"
            >
              {blockerBusy ? 'Sending…' : 'Notify designers'}
            </button>
          </div>
        )}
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
