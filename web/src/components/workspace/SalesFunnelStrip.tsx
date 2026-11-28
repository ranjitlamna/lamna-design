import { useState } from 'react';
import { toast } from 'sonner';
import { useOptionalDesignId } from './dock/DesignContext';
import { useDesignStore } from '../../stores/design.store';
import { useWorkspaceStore } from '../../stores/workspace.store';
import { runAiViewportRenderFlow } from '../../lib/aiViewportRender';
import {
  SALES_FIRST_ESTIMATE_QUOTE_PARAMS,
  SALES_FUNNEL_STEPS,
  SALES_OPTION_STYLE_PROMPTS,
  salesFunnelHasPdf,
  salesFunnelImportedRoom,
  salesFunnelProgress,
} from '../../lib/salesFunnel';
import { planSignOffPack } from '../../lib/publishSignOffPack';
import { cloneSheetsForDesignStore } from '../../lib/publishDrawingSet';
import { dispatchKitchenRunPlaced, modulesForKitchenRunCommit, placeKitchenRunInRoom } from '../../lib/placeKitchenRun';
import { useCreateShareToken, buildQuoteShareUrl } from '../../hooks/useShare';
import { quotePdfUrl, useQuoteRevisions, useSaveQuoteRevision } from '../../hooks/useQuote';

/** Guided dealer funnel: PDF → first estimate → 3 previews → pack + share + e-sign. */
export function SalesFunnelStrip() {
  const designId = useOptionalDesignId();
  const openPanel = useWorkspaceStore((s) => s.openPanel);
  const replaceAllSheets = useDesignStore((s) => s.replaceAllSheets);
  const addModule = useDesignStore((s) => s.addModule);
  const state = useDesignStore((s) => s.state);
  const createShare = useCreateShareToken();
  const saveRev = useSaveQuoteRevision(designId);
  const revs = useQuoteRevisions(designId);
  const [optionCount, setOptionCount] = useState(0);
  const [shareUrl, setShareUrl] = useState<string | undefined>();
  const [busy, setBusy] = useState(false);
  const [estimateTotal, setEstimateTotal] = useState<number | null>(null);

  const hasPdf = salesFunnelHasPdf(state);
  const packIssued = (state.sheets ?? []).some((s) => Boolean(s.issueId));
  const latestRevTotal = revs.data?.[0]?.total ?? null;
  const shownTotal = estimateTotal ?? latestRevTotal;
  const hasEstimate = shownTotal != null;
  const progress = salesFunnelProgress({
    hasPdfBackground: hasPdf,
    hasEstimate,
    optionRenderCount: optionCount,
    packIssued,
    shareUrl,
  });

  const runFirstEstimate = async () => {
    if (!designId) {
      toast.error('Open a design first');
      return;
    }
    const room = salesFunnelImportedRoom(useDesignStore.getState().state);
    if (!room) {
      toast.error('Import a PDF plan first');
      return;
    }
    const result = placeKitchenRunInRoom(room, useDesignStore.getState().state.kwPrefs);
    if (!result) {
      toast.error(room.walls.length ? 'No kitchen run fits the available wall space. Check cabinet widths, openings and existing units.' : 'Draw a wall to place a kitchen run.');
      return;
    }
    setBusy(true);
    try {
      const modules = modulesForKitchenRunCommit(result);
      if (!modules) return;
      for (const mod of modules) {
        addModule(room.id, mod);
      }
      dispatchKitchenRunPlaced();
      const saved = await saveRev.mutateAsync({
        label: 'First estimate',
        inputs: { ...SALES_FIRST_ESTIMATE_QUOTE_PARAMS },
      });
      setEstimateTotal(saved.total);
      toast.success(`Kitchen run: ${result.summary}`);
    } catch (e) {
      toast.error(e instanceof Error ? e.message : 'Could not save first estimate');
    } finally {
      setBusy(false);
    }
  };

  const queueOptions = async () => {
    if (!designId) {
      toast.error('Open a design first');
      return;
    }
    setBusy(true);
    let ok = 0;
    try {
      for (const stylePrompt of SALES_OPTION_STYLE_PROMPTS) {
        await runAiViewportRenderFlow({ designId, stylePrompt, intent: 'preview' });
        ok += 1;
        setOptionCount(ok);
      }
      toast.success('Queued 3 preview looks');
    } catch (e) {
      if (ok > 0) setOptionCount(ok);
      toast.error(e instanceof Error ? e.message : 'Preview render failed');
    } finally {
      setBusy(false);
    }
  };

  const issueProposal = async () => {
    if (!designId) {
      toast.error('Open a design first');
      return;
    }
    setBusy(true);
    try {
      const live = useDesignStore.getState();
      const planned = planSignOffPack(live.state, live.revision, live.state.sheets ?? []);
      replaceAllSheets(cloneSheetsForDesignStore(planned.sheets));
      const token = await createShare.mutateAsync({
        designId,
        scope: 'preview',
        ttlSeconds: 60 * 60 * 24 * 7,
      });
      const url = buildQuoteShareUrl(token);
      setShareUrl(url);
      toast.success('Proposal issued — share + e-sign link ready');
    } catch (e) {
      toast.error(e instanceof Error ? e.message : 'Could not issue proposal');
    } finally {
      setBusy(false);
    }
  };

  const stepCls = (id: (typeof SALES_FUNNEL_STEPS)[number]) =>
    `rounded px-1.5 py-0.5 text-[10px] font-semibold ${
      progress.step === id
        ? 'bg-[color:var(--primary)] text-[color:var(--primary-foreground)]'
        : 'bg-[color:var(--muted)] text-[color:var(--muted-foreground)]'
    }`;

  const pdfHref = designId ? quotePdfUrl(designId, { ...SALES_FIRST_ESTIMATE_QUOTE_PARAMS }) : undefined;

  return (
    <div
      data-testid="sales-funnel"
      className="flex flex-wrap items-center gap-1 rounded-lg border border-[color:var(--border)] bg-[color:var(--card)] px-2 py-1"
    >
      <span className="text-[10px] font-semibold uppercase tracking-wide text-[color:var(--muted-foreground)]">
        30-min
      </span>
      <span className={stepCls('import-pdf')}>1 PDF</span>
      <span className={stepCls('first-estimate')}>2 Estimate</span>
      <span className={stepCls('priced-options')}>3 Options {optionCount}/3</span>
      <span className={stepCls('signed-proposal')}>4 Sign</span>
      {progress.step === 'import-pdf' ? (
        <button
          type="button"
          data-testid="sales-funnel-import-pdf"
          className="rounded border border-[color:var(--border)] px-2 py-0.5 text-[10px] font-medium"
          onClick={() => openPanel('tracing', { toggle: false })}
        >
          Import PDF
        </button>
      ) : null}
      {progress.step === 'first-estimate' ? (
        <button
          type="button"
          data-testid="sales-funnel-first-estimate"
          disabled={busy}
          className="rounded border border-[color:var(--border)] px-2 py-0.5 text-[10px] font-medium disabled:opacity-50"
          onClick={() => void runFirstEstimate()}
        >
          {busy ? 'Estimating…' : 'Place run + quote'}
        </button>
      ) : null}
      {shownTotal != null ? (
        <span className="font-mono text-[10px] font-semibold" data-testid="sales-funnel-estimate-total">
          {'\u20B9'}
          {shownTotal.toLocaleString('en-IN', { maximumFractionDigits: 0 })}
        </span>
      ) : null}
      {hasEstimate && pdfHref ? (
        <a
          data-testid="sales-funnel-quote-pdf"
          href={pdfHref}
          className="text-[10px] underline"
          target="_blank"
          rel="noreferrer"
        >
          quote.pdf
        </a>
      ) : null}
      {progress.step === 'priced-options' ? (
        <button
          type="button"
          data-testid="sales-funnel-queue-options"
          disabled={busy}
          className="rounded border border-[color:var(--border)] px-2 py-0.5 text-[10px] font-medium disabled:opacity-50"
          onClick={() => void queueOptions()}
        >
          {busy ? 'Queueing…' : 'Queue 3 previews'}
        </button>
      ) : null}
      {progress.step === 'signed-proposal' ? (
        <button
          type="button"
          data-testid="sales-funnel-issue-proposal"
          disabled={busy}
          className="rounded border border-[color:var(--border)] px-2 py-0.5 text-[10px] font-medium disabled:opacity-50"
          onClick={() => void issueProposal()}
        >
          {busy ? 'Issuing…' : progress.complete ? 'Re-issue' : 'Issue + share'}
        </button>
      ) : null}
      {shareUrl ? (
        <a
          data-testid="sales-funnel-share-link"
          href={shareUrl}
          className="text-[10px] underline"
          target="_blank"
          rel="noreferrer"
        >
          E-sign
        </a>
      ) : null}
    </div>
  );
}
