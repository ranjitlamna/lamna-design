import { useEffect, useMemo, useRef, useState, type MouseEvent } from 'react';
import { Link } from 'react-router-dom';
import QRCode from 'qrcode';
import { toast } from 'sonner';
import {
  useEnqueueRender,
  useRenderCredits,
  useRenderJobs,
  useRenderWorkerHealth,
  useRetryRenderJob,
  useRefineRenderJob,
  useAcceptRenderRefine,
  type RenderEngineId,
  type RenderJob,
} from '../../hooks/useRender';
import { useEnqueueBakeAll } from '../../hooks/useBakeView';
import { worktopCabinetClearance } from '@lamna/parametric';
import { useDesignStore } from '../../stores/design.store';
import { buildTourShareUrl, useCreateShareToken, type ShareToken } from '../../hooks/useShare';
import type { DesignTour } from '@lamna/types';
import { SaveViewButton } from './SaveViewButton';
import { runClientRenderFlow } from '../../lib/clientRenderFlow';
import { enqueueClientRender } from '../../lib/clientRenderOneClick';
import { formatUserFacingError } from '../../lib/apiErrors';
import { useSavedDesignSnapshot } from '../../hooks/useSavedDesignSnapshot';
import { useWorkspaceStore } from '../../stores/workspace.store';
import { useMobileLayout } from '../../hooks/useMobileLayout';
import { RenderModelCompare } from './RenderModelCompare';
import { captureViewportSnapshotDataUrl } from '../../lib/previewViewportSnapshot';
import { getPreviewCameraPoseOrNull } from '../../lib/previewCameraBookmark';
import { viewportPoseToBlenderCamera } from '../../lib/viewportBlenderCamera';

interface Props {
  designId: string;
}

type TimeOfDay = 'dawn' | 'noon' | 'dusk' | 'night';
const TIME_OF_DAY_OPTIONS: { id: TimeOfDay; label: string; emoji: string }[] = [
  { id: 'dawn', label: 'Dawn', emoji: '🌅' },
  { id: 'noon', label: 'Noon', emoji: '☀️' },
  { id: 'dusk', label: 'Dusk', emoji: '🌇' },
  { id: 'night', label: 'Night', emoji: '🌙' },
];

type RenderPreset = {
  id: string;
  label: string;
  timeOfDay: TimeOfDay;
  exposure: number;
  engine: RenderEngineId;
};

const RENDER_PRESETS: RenderPreset[] = [
  { id: 'client-presentation', label: 'Client Presentation', timeOfDay: 'noon', exposure: 0.2, engine: 'eevee' },
  { id: 'interior-day', label: 'Interior Day', timeOfDay: 'noon', exposure: 0, engine: 'eevee' },
  { id: 'kitchen-showcase', label: 'Kitchen Showcase', timeOfDay: 'dawn', exposure: 0.4, engine: 'cycles-gpu' },
  { id: 'evening-mood', label: 'Evening Mood', timeOfDay: 'dusk', exposure: -0.2, engine: 'eevee' },
  { id: 'night-interior', label: 'Night Interior', timeOfDay: 'night', exposure: 0.6, engine: 'cycles-gpu' },
];

const STATUS_TONE: Record<string, string> = {
  queued: 'text-amber-600 bg-amber-50',
  running: 'text-blue-600 bg-blue-50',
  done: 'text-emerald-700 bg-emerald-50',
  failed: 'text-red-700 bg-red-50',
};

const EMPTY_TOURS: DesignTour[] = [];

export function RenderPanel({ designId }: Props) {
  const isMobile = useMobileLayout();
  const credits = useRenderCredits();
  const workerHealth = useRenderWorkerHealth();
  const jobs = useRenderJobs(designId);
  const enqueue = useEnqueueRender();
  const captureSnapshot = useSavedDesignSnapshot();
  const retryJob = useRetryRenderJob();
  const refineJob = useRefineRenderJob();
  const acceptRefine = useAcceptRenderRefine();
  const bakeAll = useEnqueueBakeAll(designId);
  const activeRoom = useDesignStore(s => s.state.rooms.find(room => room.id === s.selectedRoomId) ?? s.state.rooms[0]);
  const intersectingWorktops = useMemo(() => activeRoom?.worktops?.flatMap((top, index) => {
    const clearance = worktopCabinetClearance(top, activeRoom);
    return clearance && clearance.overlapMm > 0.5 ? [{ top, index, ...clearance }] : [];
  }) ?? [], [activeRoom]);
  const updateWorktop = useDesignStore(s => s.updateWorktop);
  const workflowLocked = useDesignStore(s => s.workflowLocked);
  const tours = useDesignStore((s) => s.state.tours) ?? EMPTY_TOURS;
  const createTourShare = useCreateShareToken();
  const requestZoomExtents = useWorkspaceStore((s) => s.requestZoomExtents);
  const setViewMode = useWorkspaceStore((s) => s.setViewMode);
  const setRenderSlideshowOpen = useWorkspaceStore((s) => s.setRenderSlideshowOpen);
  const renderSceneCount = useDesignStore(
    (s) => (s.state.cameraBookmarks ?? []).filter((b) => b.renderCompareUrl).length
  );
  const [clientRenderBusy, setClientRenderBusy] = useState(false);
  const [aiRenderBusy, setAiRenderBusy] = useState(false);
  const [tourQr, setTourQr] = useState<{ tourId: string; token: ShareToken; svg: string } | null>(null);

  const [timeOfDay, setTimeOfDay] = useState<TimeOfDay>('noon');
  const [exposure, setExposure] = useState(0);
  const [engine, setEngine] = useState<RenderEngineId>('eevee');
  const [panoRes, setPanoRes] = useState<'4k' | '6k' | '8k'>('4k');
  const [activePresetId, setActivePresetId] = useState<string | null>(null);
  const [useProjectMaterials, setUseProjectMaterials] = useState(true);
  const [stylePrompt, setStylePrompt] = useState('');
  const [referenceImageDataUrl, setReferenceImageDataUrl] = useState<string | null>(null);

  const stillCost = credits.data?.pricing?.still[engine] ?? 0;
  const stillHdCost = credits.data?.pricing?.stillHd ?? 0;
  const stillFhdCost = credits.data?.pricing?.stillFhd ?? 0;
  const panoCost = credits.data?.pricing?.pano[panoRes][engine] ?? 0;
  const aiViewportCost = credits.data?.pricing?.aiViewport ?? 0;
  const balance = credits.data?.balance ?? 0;
  const fmtCr = (n: number) => (n <= 0 ? 'free' : `${n} cr`);
  const canAffordStill = balance >= stillCost;
  const canAffordHd = balance >= stillHdCost;
  const canAffordFhd = balance >= stillFhdCost;
  const canAffordPano = balance >= panoCost;
  const canAffordAiViewport = balance >= aiViewportCost;

  const renderSettings = {
    engine,
    lighting: { timeOfDay, exposure },
    useProjectMaterials,
    ...(stylePrompt.trim() ? { stylePrompt: stylePrompt.trim() } : {}),
    ...(referenceImageDataUrl ? { referenceImageDataUrl } : {}),
  };
  const buildPayload = (kind: 'still_hd' | 'still_fhd' | 'still_4k' | 'panorama_360') => ({
    designId,
    roomId: useDesignStore.getState().selectedRoomId ?? undefined,
    kind,
    ...renderSettings,
    ...(kind === 'panorama_360' ? { panoResolution: panoRes } : {}),
    ...(kind !== 'panorama_360'
      ? (() => {
          const pose = getPreviewCameraPoseOrNull();
          return pose ? { camera: viewportPoseToBlenderCamera(pose) } : {};
        })()
      : {}),
  });

  const onEnqueue = async (kind: 'still_hd' | 'still_fhd' | 'still_4k' | 'panorama_360') => {
    const payload = buildPayload(kind);
    try {
      await enqueue.mutateAsync(payload);
      toast.success('Render queued');
    } catch (error) {
      toast.error(formatUserFacingError(error, 'Failed to enqueue render'));
    }
  };

  const onViewport = (intent: 'preview' | 'enhance') => {
    setAiRenderBusy(true);
    void runClientRenderFlow({
      designId,
      requestZoomExtents,
      setViewMode,
      stylePrompt,
      referenceImageDataUrl,
      useProjectMaterials,
      intent,
    })
      .then(async ({ job, statusLine }) => {
        await jobs.refetch();
        await credits.refetch();
        toast.success(statusLine || `Preview started (${job.id.slice(0, 8)}…)`);
      })
      .catch((err) => toast.error(err instanceof Error ? err.message : 'Preview failed'))
      .finally(() => setAiRenderBusy(false));
  };

  const onHdStill = () => {
    setClientRenderBusy(true);
    void enqueueClientRender({
      designId, captureSnapshot, setViewMode,
      settings: renderSettings,
    })
      .then(async (job) => {
        await jobs.refetch();
        await credits.refetch();
        toast.success(`HD still queued — job ${job.id.slice(-8)}`);
      })
      .catch((err) => toast.error(formatUserFacingError(err, 'Render failed')))
      .finally(() => setClientRenderBusy(false));
  };

  const applyPreset = (preset: RenderPreset) => {
    setActivePresetId(preset.id);
    setTimeOfDay(preset.timeOfDay);
    setExposure(preset.exposure);
    setEngine(preset.engine);
  };

  const queuePresetStill = (preset: RenderPreset) => {
    applyPreset(preset);
    enqueue.mutate(
      {
        ...buildPayload('still_4k'),
        engine: preset.engine,
        lighting: { timeOfDay: preset.timeOfDay, exposure: preset.exposure },
      },
      {
        onSuccess: () => toast.success(`${preset.label} render queued`),
        onError: (err) => toast.error(formatUserFacingError(err, 'Failed to enqueue render')),
      }
    );
  };

  const onRetryFailed = (jobId: string) =>
    retryJob.mutate(jobId, {
      onSuccess: () => toast.success('Render re-queued (original settings)'),
       
      onError: (err: any) => {
        if (err?.response?.status === 409) toast.error('Insufficient render credits');
        else if (err?.response?.status === 400)
          toast.error(
            err?.response?.data?.error ?? err?.response?.data?.message ?? 'Cannot retry this job'
          );
        else toast.error('Failed to re-queue render');
      },
    });

  const freeM = credits.data?.freeCreditsPerUser ?? credits.data?.freeCreditsPerMonth ?? 200;
  const spentM = credits.data?.renderCreditsSpentThisMonth ?? 0;
  const freeAtt = credits.data?.freeTierAttributedThisMonth ?? Math.min(freeM, spentM);
  const paidAtt = credits.data?.paidCreditsAttributedThisMonth ?? Math.max(0, spentM - freeM);
  const freeRemaining = credits.data?.freeRemaining ?? Math.max(0, freeM - spentM);
  const pricing = credits.data?.pricing;

  const onReferenceFile = (file: File | null) => {
    if (!file) {
      setReferenceImageDataUrl(null);
      return;
    }
    if (file.size > 400_000) {
      toast.error('Reference image must be under 400 KB');
      return;
    }
    const reader = new FileReader();
    reader.onload = () => {
      const data = typeof reader.result === 'string' ? reader.result : null;
      setReferenceImageDataUrl(data);
    };
    reader.readAsDataURL(file);
  };

  const onBakeAllRooms = () => {
    bakeAll.mutate(undefined, {
      onSuccess: (d) => toast.success(`Queued ${d.count} room bake${d.count === 1 ? '' : 's'}`),
      onError: (e) => toast.error(e instanceof Error ? e.message : 'Failed to queue bakes'),
    });
  };

  const mintTourQr = async (tour: DesignTour) => {
    try {
      const token = await createTourShare.mutateAsync({ designId, scope: 'tour', tourId: tour.id });
      const url = buildTourShareUrl(token, tour.id);
      const svg = await QRCode.toString(url, { type: 'svg', errorCorrectionLevel: 'M', margin: 1, width: 180 });
      setTourQr({ tourId: tour.id, token, svg });
    } catch (e) {
      toast.error(e instanceof Error ? e.message : 'Could not create tour link');
    }
  };

  useEffect(() => {
    if (tourQr && !tours.some((t) => t.id === tourQr.tourId)) {
      setTourQr(null);
    }
  }, [tours, tourQr]);

  const recentJobs = jobs.data ?? [];
  const recentFailures = recentJobs.slice(0, 5).filter((j) => j.status === 'failed').length;
  const health = workerHealth.data;
  const photorealDefault = Boolean(health?.photorealReady);
  const enhanceReady = Boolean(credits.data?.aiEnhanceReady);
  const showWorkerBanner =
    workerHealth.isSuccess && health && !health.photorealReady;
  const showCpuPreviewDefault =
    workerHealth.isSuccess && health?.mode === 'cpu-preview' && !health.photorealReady;
  const showPhotorealOnboarding =
    workerHealth.isSuccess &&
    health &&
    (health.photorealReady || health.mode === 'cpu-preview' || health.mode === 'inline-blender');
  const showInlineFallbackBanner =
    workerHealth.isSuccess &&
    health?.photorealReady &&
    health.mode === 'bullmq' &&
    !health.workerListening;
  const showFailureBanner = recentFailures >= 3;

  return (
    <section
      className={`bg-white rounded-lg border border-slate-200 ${isMobile ? 'p-3 pb-20' : 'p-4'}`}
      data-testid={isMobile ? 'render-panel-mobile' : 'render-panel'}
    >
      {activeRoom && intersectingWorktops.map(({ top, index, overlapMm, fitTopZ }) =>
        <div key={top.id} className="mb-2 flex flex-wrap items-center gap-2 rounded-md border border-amber-200 bg-amber-50 p-2 text-xs text-amber-900">
          <span role="status">Worktop {index + 1} ({top.material}) sits {Math.round(overlapMm)} mm inside its supporting cabinets.</span>
          <button type="button" className="ws-btn" disabled={workflowLocked}
            aria-label={`Fit worktop ${index + 1} to cabinets`}
            onClick={() => updateWorktop(activeRoom.id, top.id, { topZ: fitTopZ })}>
            Fit to cabinets
          </button>
        </div>)}
      <div
        className={`mb-3 rounded-md border p-3 text-[11px] ${
          photorealDefault
            ? 'border-emerald-300 bg-emerald-50 text-emerald-950'
            : 'border-slate-300 bg-slate-50 text-slate-900'
        }`}
        data-testid="render-client-presentation-cta"
      >
        {photorealDefault ? (
          <>
            <p className="font-semibold text-emerald-900">Photoreal still — HD / FHD / 4K</p>
            <span className="sr-only" data-testid="render-eevee-still-cta">
              HD still
            </span>
            <p className="mt-0.5">
              Blender is available, so HD is the default quality path. FHD and 4K use the credit ladder. 360° stays a
              separate job.
            </p>
            <div className={`mt-2 flex flex-wrap gap-2 ${isMobile ? 'flex-col' : ''}`}>
              <button
                type="button"
                disabled={clientRenderBusy || enqueue.isPending || !canAffordHd}
                onClick={onHdStill}
                className={`inline-flex rounded-md bg-emerald-700 px-3 py-1.5 text-[11px] font-semibold text-white hover:bg-emerald-800 disabled:opacity-50 ${isMobile ? 'w-full justify-center py-2.5 text-xs' : ''}`}
                data-testid="render-hd-still-btn"
              >
                {clientRenderBusy ? 'Queueing…' : `HD still (${fmtCr(stillHdCost)})`}
              </button>
              <button
                type="button"
                disabled={enqueue.isPending || !canAffordFhd}
                onClick={() => onEnqueue('still_fhd')}
                className="inline-flex rounded-md border border-emerald-600 bg-white px-3 py-1.5 text-[11px] font-semibold text-emerald-900 hover:bg-emerald-100 disabled:opacity-50"
              >
                FHD ({fmtCr(stillFhdCost)})
              </button>
              <button
                type="button"
                disabled={enqueue.isPending || !canAffordStill}
                onClick={() => onEnqueue('still_4k')}
                className="inline-flex rounded-md border border-emerald-600 bg-white px-3 py-1.5 text-[11px] font-semibold text-emerald-900 hover:bg-emerald-100 disabled:opacity-50"
              >
                4K ({fmtCr(stillCost)})
              </button>
            </div>
          </>
        ) : (
          <>
            <p className="font-semibold text-slate-800">Preview — viewport grab</p>
            <span className="sr-only" data-testid="render-ai-viewport-cta">
              Preview
            </span>
            <p className="mt-0.5">
              Saves the live 3D view. This is not an AI render. Photoreal HD / FHD / 4K needs{' '}
              <code className="font-mono">BLENDER_PATH</code>.
            </p>
            <div className={`mt-2 flex flex-wrap gap-2 ${isMobile ? 'flex-col' : ''}`}>
              <button
                type="button"
                disabled={aiRenderBusy}
                onClick={() => onViewport('preview')}
                className={`inline-flex rounded-md bg-slate-800 px-3 py-1.5 text-[11px] font-semibold text-white hover:bg-slate-900 disabled:opacity-50 ${isMobile ? 'w-full justify-center py-2.5 text-xs' : ''}`}
                data-testid="render-ai-viewport-btn"
              >
                {aiRenderBusy ? 'Capturing…' : 'Preview (free)'}
              </button>
            </div>
          </>
        )}
        {renderSceneCount > 0 ? (
          <button
            type="button"
            onClick={() => setRenderSlideshowOpen(true)}
            className={`mt-2 inline-flex rounded-md border border-slate-300 bg-white px-3 py-1.5 text-[11px] font-medium text-slate-800 hover:bg-slate-50 ${isMobile ? 'w-full justify-center py-2' : ''}`}
            data-testid="render-scene-slideshow-open"
          >
            Present {renderSceneCount} render scene{renderSceneCount === 1 ? '' : 's'}
          </button>
        ) : null}
      </div>
      <div
        className="mb-3 rounded-md border border-violet-200 bg-white p-3 text-[11px] text-violet-950"
        data-testid={photorealDefault ? 'render-preview-enhance-row' : 'render-eevee-still-cta'}
      >
        <p className="font-semibold text-violet-900">Preview and AI enhance</p>
        <p className="mt-0.5">
          {enhanceReady
            ? 'AI enhance charges only when the provider returns an image. The original stays next to the result.'
            : 'AI enhance is off until RENDER_AI_ENHANCE, LAMNAPLUS_WEBHOOK_SECRET, and a provider other than sharp are set. No local tone fallback.'}
        </p>
        <div className={`mt-2 flex flex-wrap gap-2 ${isMobile ? 'flex-col' : ''}`}>
          {photorealDefault ? (
            <button
              type="button"
              disabled={aiRenderBusy}
              onClick={() => onViewport('preview')}
              className="inline-flex rounded-md border border-slate-300 bg-white px-3 py-1.5 text-[11px] font-semibold text-slate-800 hover:bg-slate-50 disabled:opacity-50"
              data-testid="render-ai-viewport-btn"
            >
              {aiRenderBusy ? 'Capturing…' : 'Preview (free)'}
            </button>
          ) : null}
          <button
            type="button"
            disabled={aiRenderBusy || !enhanceReady || !canAffordAiViewport}
            onClick={() => onViewport('enhance')}
            title={
              enhanceReady
                ? undefined
                : 'Needs RENDER_AI_ENHANCE, LAMNAPLUS_WEBHOOK_SECRET, and a provider other than sharp'
            }
            className="inline-flex rounded-md bg-violet-700 px-3 py-1.5 text-[11px] font-semibold text-white hover:bg-violet-800 disabled:opacity-50"
            data-testid="render-ai-enhance-btn"
          >
            {enhanceReady ? `AI enhance (${fmtCr(aiViewportCost)})` : 'AI enhance unavailable'}
          </button>
        </div>
      </div>
      {showPhotorealOnboarding ? (
        <div
          className="mb-3 rounded-md border border-emerald-300 bg-emerald-50 p-3 text-[11px] text-emerald-950 leading-snug"
          data-testid="render-photoreal-ready-onboarding"
        >
          <p className="font-semibold text-emerald-900">
            {health!.mode === 'cpu-preview' ? 'Sales renders ready (default path)' : 'Photoreal renders ready'}
          </p>
          <p className="mt-0.5">
            {health!.mode === 'cpu-preview'
              ? 'Preview above is a viewport grab, not AI. Install Blender for HD / FHD / 4K stills.'
              : 'HD is the default still. FHD and 4K are on the credit ladder. 360° is separate.'}
          </p>
        </div>
      ) : null}
      {showWorkerBanner ? (
        <div
          className={`mb-3 rounded-md border p-3 text-[11px] leading-snug ${
            showCpuPreviewDefault
              ? 'border-slate-300 bg-slate-50 text-slate-900'
              : 'border-amber-300 bg-amber-50 text-amber-950'
          }`}
          data-testid={showCpuPreviewDefault ? 'render-cpu-preview-default' : 'render-worker-offline-banner'}
        >
          <p className={`font-semibold ${showCpuPreviewDefault ? 'text-slate-800' : 'text-amber-900'}`}>
            {showCpuPreviewDefault ? 'Photoreal stills need Blender' : 'Photoreal render unavailable'}
          </p>
          <p className="mt-0.5">
            {showCpuPreviewDefault
              ? 'The button above saves a Preview of the 3D view. It is not an AI render. Set BLENDER_PATH for HD / FHD / 4K.'
              : health!.message}
          </p>
          {!showCpuPreviewDefault && health!.setupSteps?.length ? (
            <ol className="mt-2 list-decimal pl-4 space-y-0.5">
              {health!.setupSteps.map((step) => (
                <li key={step}>{step}</li>
              ))}
            </ol>
          ) : null}
          <p className="mt-2 text-[10px] text-amber-800">
            See <span className="font-mono font-medium">docs/render-worker.md</span> in the repo for
            Blender install paths (Windows / macOS / Linux).
            {health!.blenderPath ? (
              <>
                {' '}
                · detected Blender:{' '}
                <code className="font-mono text-[10px]">{health!.blenderPath}</code>
              </>
            ) : null}
          </p>
        </div>
      ) : null}
      {showInlineFallbackBanner ? (
        <details className="mb-3 rounded-md border border-blue-200 bg-blue-50 text-[11px] text-blue-950 leading-snug">
          <summary className="cursor-pointer p-3 font-semibold text-blue-900 list-none">
            Optional background worker (advanced)
          </summary>
          <div className="px-3 pb-3" data-testid="render-inline-fallback-banner">
            <p className="mt-0.5">{health!.message}</p>
            <p className="mt-1 text-[10px] text-blue-800">
              Photoreal still runs inline in the API until{' '}
              <code className="font-mono">npm run render:worker</code> is started.
            </p>
          </div>
        </details>
      ) : null}
      {showFailureBanner && !showWorkerBanner ? (
        <div className="mb-3 rounded-md border border-red-200 bg-red-50 p-3 text-[11px] text-red-900">
          <p className="font-semibold">Recent renders failing</p>
          <p className="mt-0.5">
            Last {recentFailures} jobs failed. Check worker logs or retry after fixing{' '}
            <code className="font-mono">BLENDER_PATH</code> / Redis.
          </p>
        </div>
      ) : null}
      <div className="mb-3 flex flex-wrap items-center justify-end gap-2">
        <SaveViewButton className="inline-flex items-center gap-1 rounded-md border border-slate-300 bg-white px-2 py-1 text-[11px] font-medium text-slate-800 hover:bg-slate-50" />
      </div>
      <div className="rounded-md border border-amber-200 bg-amber-50/80 p-3 mb-3 text-[11px] text-slate-800 leading-snug">
        <p className="font-medium text-slate-900">Bakes for AR + tours (BI-V4)</p>
        <p className="mt-0.5 text-slate-600">
          Queue a lighting bake for every room so phone AR and stitched tours have fresh panoramas / glb
          sources. Uses the same bake jobs as the Bake views panel.
        </p>
        <button
          type="button"
          onClick={onBakeAllRooms}
          disabled={bakeAll.isPending}
          className="mt-2 inline-flex rounded border border-amber-300 bg-white px-2.5 py-1 text-[11px] font-medium text-slate-800 hover:bg-amber-100/50 disabled:opacity-50"
        >
          {bakeAll.isPending ? 'Queueing…' : 'Queue bakes for all rooms'}
        </button>
        {tours.length > 0 && (
          <div className="mt-3 pt-2 border-t border-amber-200/80">
            <p className="text-[10px] text-slate-500 mb-1">Public tour link (QR opens share-tour)</p>
            <div className="flex flex-wrap items-center gap-2">
              <label className="text-[10px] text-slate-600">Tour</label>
              <select
                className="text-[11px] border border-slate-200 rounded px-1.5 py-0.5 bg-white max-w-[10rem]"
                value={tourQr?.tourId ?? ''}
                onChange={(e) => {
                  const id = e.target.value;
                  const t = tours.find((x) => x.id === id);
                  if (t) void mintTourQr(t);
                }}
                disabled={createTourShare.isPending}
              >
                <option value="">— pick tour —</option>
                {tours.map((t) => (
                  <option key={t.id} value={t.id}>
                    {t.name}
                  </option>
                ))}
              </select>
            </div>
            {tourQr?.svg ? (
              <div
                className="mt-2 inline-block rounded border border-slate-200 bg-white p-1 [&_svg]:size-[140px]"
                dangerouslySetInnerHTML={{ __html: tourQr.svg }}
              />
            ) : null}
          </div>
        )}
      </div>
      <div
        className="rounded-md border border-blue-200 bg-gradient-to-b from-blue-50 to-white p-3 mb-3 text-[11px] text-slate-800 leading-snug"
        data-testid="render-managed-tier"
      >
        <p className="font-medium text-slate-900">Render credits (this month, UTC)</p>
        <p>
          <span className="text-emerald-800">
            {freeAtt} free
          </span>
          {paidAtt > 0 ? (
            <span> + {paidAtt} from paid top-ups</span>
          ) : null}
          {` · ${spentM} credits used on still/pano/AI so far (plan: ${freeM} / month). `}
          Wallet: <span className="font-mono font-medium">{balance}</span>
          {freeRemaining > 0 ? (
            <span className="text-emerald-700"> · {freeRemaining} free remaining</span>
          ) : null}
        </p>
        <div
          className="mt-2 h-1.5 w-full overflow-hidden rounded-full bg-slate-200"
          data-testid="render-credits-meter"
          title={`${spentM} / ${freeM} monthly free credits used`}
        >
          <div
            className="h-full bg-emerald-600 transition-all"
            style={{ width: `${Math.min(100, (spentM / Math.max(1, freeM)) * 100)}%` }}
          />
        </div>
        <div className="mt-1 flex flex-wrap items-center gap-2">
          <span className="text-slate-500">
            AI viewport {fmtCr(pricing?.aiViewport ?? 0)} · EEVEE still {fmtCr(pricing?.still?.eevee ?? 0)}.
          </span>
          <Link
            to="/admin/billing"
            className="inline-flex rounded border border-slate-300 bg-white px-2 py-0.5 text-[11px] font-medium text-slate-800 hover:bg-slate-50"
          >
            Upgrade
          </Link>
        </div>
      </div>
      {pricing && (
        <div className="mb-3 overflow-x-auto border border-slate-100 rounded text-[10px]">
          <table className="w-full text-left border-collapse">
            <thead>
              <tr className="bg-slate-50 text-slate-500">
                <th className="p-1.5 font-medium">Engine</th>
                <th className="p-1.5 font-mono">Still 4K</th>
                <th className="p-1.5 font-mono">Pano 4K</th>
                <th className="p-1.5 font-mono">Pano 6K</th>
                <th className="p-1.5 font-mono">Pano 8K</th>
              </tr>
            </thead>
            <tbody>
              {(['eevee', 'cycles-gpu', 'cycles-cpu'] as const).map((eng) => (
                <tr key={eng} className="border-t border-slate-100">
                  <td className="p-1.5 text-slate-600">{eng}</td>
                  <td className="p-1.5 font-mono">{fmtCr(pricing.still[eng])}</td>
                  <td className="p-1.5 font-mono">{fmtCr(pricing.pano['4k'][eng])}</td>
                  <td className="p-1.5 font-mono">{fmtCr(pricing.pano['6k'][eng])}</td>
                  <td className="p-1.5 font-mono">{fmtCr(pricing.pano['8k'][eng])}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}

      <details className="mb-3 group" open={!isMobile}>
        <summary className="cursor-pointer list-none flex items-center justify-between mb-3">
          <h2 className="font-medium">Photoreal renders (Blender)</h2>
          {isMobile ? (
            <span className="text-[10px] text-slate-500 group-open:hidden">Expand advanced</span>
          ) : null}
        </summary>

      <p className="text-[11px] text-slate-500 mb-2">
        Cost preview — still: <span className="font-medium text-slate-700">{fmtCr(stillCost)}</span>
        {' · '}
        {panoRes.toUpperCase()} pano: <span className="font-medium text-slate-700">{fmtCr(panoCost)}</span>
      </p>

      <div className="mb-3 rounded-md border border-violet-200 bg-violet-50/60 p-3 space-y-2" data-testid="render-style-reference">
        <p className="text-[11px] font-medium text-violet-950">Style reference (AI enhance)</p>
        <input
          type="text"
          value={stylePrompt}
          onChange={(e) => setStylePrompt(e.target.value)}
          placeholder="e.g. warm Scandinavian kitchen, soft daylight…"
          className="w-full text-[11px] border border-violet-200 rounded px-2 py-1 bg-white"
          data-testid="render-style-prompt"
        />
        <div className="flex flex-wrap items-center gap-2">
          <label className="inline-flex cursor-pointer rounded border border-violet-300 bg-white px-2 py-1 text-[10px] hover:bg-violet-100/50">
            {referenceImageDataUrl ? 'Change reference' : 'Upload reference image'}
            <input
              type="file"
              accept="image/jpeg,image/png,image/webp"
              className="sr-only"
              onChange={(e) => onReferenceFile(e.target.files?.[0] ?? null)}
              data-testid="render-reference-upload"
            />
          </label>
          {referenceImageDataUrl ? (
            <>
              <img
                src={referenceImageDataUrl}
                alt="Style reference"
                className="h-10 w-14 object-cover rounded border border-violet-200"
              />
              <button
                type="button"
                className="text-[10px] text-violet-700 underline"
                onClick={() => setReferenceImageDataUrl(null)}
              >
                Clear
              </button>
            </>
          ) : (
            <span className="text-[10px] text-violet-800/80">Optional mood board · max 400 KB</span>
          )}
        </div>
      </div>

      <div className="mb-3">
        <p className="text-[11px] text-slate-500 mb-1">Presets — one click queues a 4K still</p>
        <div className="flex flex-wrap gap-1">
          {RENDER_PRESETS.map((preset) => {
            const cost = credits.data?.pricing?.still[preset.engine];
            return (
              <button
                key={preset.id}
                type="button"
                data-testid={`render-preset-${preset.id}`}
                onClick={() => queuePresetStill(preset)}
                disabled={enqueue.isPending || cost == null || balance < cost}
                className={`rounded border px-2 py-1 text-[11px] ${
                  activePresetId === preset.id
                    ? 'border-blue-600 bg-blue-600 text-white'
                    : 'border-slate-200 text-slate-700 hover:bg-slate-50'
                } disabled:opacity-50`}
                title={`${preset.label} · ${preset.engine} · ${preset.timeOfDay}`}
              >
                {preset.label}{cost != null && ` (${fmtCr(cost)})`}
              </button>
            );
          })}
        </div>
      </div>

      <label className="mb-3 flex items-center gap-2 text-[11px] text-slate-600">
        <input
          type="checkbox"
          checked={useProjectMaterials}
          onChange={(e) => setUseProjectMaterials(e.target.checked)}
          data-testid="render-use-project-materials"
        />
        Use project materials in AI enhance
      </label>

      <div className="mb-3 space-y-2">
        <div className="flex items-center gap-1">
          {TIME_OF_DAY_OPTIONS.map((t) => (
            <button
              key={t.id}
              type="button"
              onClick={() => {
                setActivePresetId(null);
                setTimeOfDay(t.id);
              }}
              className={`flex-1 text-xs py-1 rounded border ${
                timeOfDay === t.id
                  ? 'bg-blue-600 border-blue-600 text-white'
                  : 'border-slate-200 text-slate-600 hover:bg-slate-50'
              }`}
              title={`Render at ${t.label.toLowerCase()}`}
            >
              <span className="mr-1">{t.emoji}</span>
              {t.label}
            </button>
          ))}
        </div>
        <label className="block text-[11px] text-slate-500">
          Exposure: <span className="font-mono">{exposure.toFixed(1)} EV</span>
          <input
            type="range"
            min={-3}
            max={3}
            step={0.1}
            value={exposure}
            onChange={(e) => setExposure(Number(e.target.value))}
            className="block w-full mt-0.5"
          />
        </label>
      </div>

      <div className="mb-3">
        <label className="block text-[11px] text-slate-500 mb-1">Engine</label>
        <div className="flex gap-1">
          {([
            { id: 'eevee' as const, label: 'EEVEE', mult: '×1' },
            { id: 'cycles-gpu' as const, label: 'Cycles GPU', mult: '×1.5' },
            { id: 'cycles-cpu' as const, label: 'Cycles CPU', mult: '×2' },
          ] as const).map((e) => {
            const c = credits.data?.pricing?.still[e.id];
            return (
              <button
                key={e.id}
                type="button"
                onClick={() => setEngine(e.id)}
                className={`flex-1 text-[11px] py-1 rounded border ${
                  engine === e.id
                    ? 'bg-blue-600 border-blue-600 text-white'
                    : 'border-slate-200 text-slate-600 hover:bg-slate-50'
                }`}
                title={
                  e.id === 'cycles-gpu'
                    ? 'Path-traced, OPTIX/CUDA/HIP/METAL when available'
                    : c !== undefined
                      ? `Still render: ${fmtCr(c)}`
                      : undefined
                }
              >
                {e.label}{' '}
                <span className="opacity-70">
                  {e.mult}
                  {c !== undefined ? ` · ${fmtCr(c)}` : ''}
                </span>
              </button>
            );
          })}
        </div>
      </div>

      <div className="mb-3">
        <label className="block text-[11px] text-slate-500 mb-1">Panorama resolution</label>
        <div className="flex gap-1">
          {(['4k', '6k', '8k'] as const).map((r) => (
            <button
              key={r}
              type="button"
              onClick={() => setPanoRes(r)}
              className={`flex-1 text-[11px] py-1 rounded border ${
                panoRes === r
                  ? 'bg-blue-600 border-blue-600 text-white'
                  : 'border-slate-200 text-slate-600 hover:bg-slate-50'
              }`}
              title={`${r.toUpperCase()} equirectangular pano (cost scales linearly)`}
            >
              {r.toUpperCase()}
            </button>
          ))}
        </div>
      </div>

      <div className="flex flex-wrap gap-2 mb-4">
        <button
          type="button"
          data-testid="render-still-hd"
          onClick={() => onEnqueue('still_hd')}
          disabled={enqueue.isPending || !canAffordHd}
          className="flex-1 min-w-[6rem] text-sm px-3 py-2 bg-blue-600 text-white rounded hover:bg-blue-700 disabled:bg-slate-300"
        >
          HD still <span className="text-xs opacity-80">({fmtCr(stillHdCost)})</span>
        </button>
        <button
          type="button"
          data-testid="render-still-fhd"
          onClick={() => onEnqueue('still_fhd')}
          disabled={enqueue.isPending || !canAffordFhd}
          className="flex-1 min-w-[6rem] text-sm px-3 py-2 bg-blue-600 text-white rounded hover:bg-blue-700 disabled:bg-slate-300"
        >
          FHD still <span className="text-xs opacity-80">({fmtCr(stillFhdCost)})</span>
        </button>
        <button
          onClick={() => onEnqueue('still_4k')}
          disabled={enqueue.isPending || !canAffordStill}
          className="flex-1 text-sm px-3 py-2 bg-blue-600 text-white rounded hover:bg-blue-700 disabled:bg-slate-300"
          title={!canAffordStill ? `Need ${stillCost} credits (${balance} available)` : undefined}
        >
          4K still <span className="text-xs opacity-80">({fmtCr(stillCost)})</span>
        </button>
        <button
          onClick={() => onEnqueue('panorama_360')}
          disabled={enqueue.isPending || !canAffordPano}
          className="flex-1 text-sm px-3 py-2 bg-blue-600 text-white rounded hover:bg-blue-700 disabled:bg-slate-300"
          title={!canAffordPano ? `Need ${panoCost} credits (${balance} available)` : undefined}
        >
          360° panorama <span className="text-xs opacity-80">({fmtCr(panoCost)})</span>
        </button>
      </div>
      </details>

      <h3 className="text-xs uppercase text-slate-500 mb-1">Recent jobs</h3>
      {jobs.isLoading ? (
        <p className="text-sm text-slate-400">Loading...</p>
      ) : (jobs.data ?? []).length === 0 ? (
        <p className="text-sm text-slate-400">No render jobs yet.</p>
      ) : (
        <ul className="space-y-1 max-h-56 overflow-auto">
          {(jobs.data ?? []).map((j) => (
            <li
              key={j.id}
              className="flex flex-col gap-1 text-xs border border-slate-100 rounded px-2 py-1.5"
            >
              <div className="flex items-center justify-between gap-2">
                <span className="font-mono text-slate-500 truncate" title={j.id}>
                  {j.kind === 'ai_viewport'
                    ? j.payload?.intent === 'enhance'
                      ? 'AI enhance'
                      : 'Preview'
                    : j.kind}{' '}
                  · {new Date(j.createdAt).toLocaleString()}
                </span>
                <div className="flex items-center gap-1 shrink-0">
                  <span
                    className={`px-2 py-0.5 rounded ${STATUS_TONE[j.status] ?? ''}`}
                    title={j.status === 'failed' && j.error ? j.error : undefined}
                  >
                    {j.status}
                  </span>
                  {j.payload?.previewFallback ? (
                    <span className="text-[10px] text-amber-700" title={j.payload.note}>
                      Preview
                    </span>
                  ) : null}
                  {j.outputUrl && (
                    <>
                      <a
                        href={j.outputUrl}
                        target="_blank"
                        rel="noopener noreferrer"
                        className="text-blue-600 hover:underline"
                      >
                        {j.payload?.aiEnhance?.enhanced ? 'Enhanced' : 'Open'}
                      </a>
                      <a
                        href={j.outputUrl}
                        download={`render-${j.id.slice(-8)}.png`}
                        className="text-slate-600 hover:underline"
                        data-testid="render-download"
                      >
                        Download
                      </a>
                    </>
                  )}
                  {j.payload?.aiEnhance?.originalOutputUrl && j.payload.aiEnhance.enhanced && (
                    <a
                      href={j.payload.aiEnhance.originalOutputUrl}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="text-slate-500 hover:underline"
                    >
                      Raw
                    </a>
                  )}
                  {j.status === 'failed' && j.kind !== 'ai_viewport' && (
                    <button
                      type="button"
                      disabled={retryJob.isPending || !j.payload}
                      onClick={() => onRetryFailed(j.id)}
                      className="px-2 py-0.5 rounded border border-slate-300 text-slate-700 hover:bg-slate-50 disabled:opacity-40"
                      title={
                        j.payload
                          ? 'Re-run with stored job settings (credits charged again)'
                          : 'Legacy job — no stored payload; enqueue a new render from the controls above'
                      }
                    >
                      Retry
                    </button>
                  )}
                </div>
              </div>
              {j.payload?.aiEnhance?.enhanced && j.outputUrl && j.payload.aiEnhance.originalOutputUrl ? (
                <div className="flex gap-1 items-center">
                  <img
                    src={j.payload.aiEnhance.originalOutputUrl}
                    alt="Raw render"
                    className="h-14 w-20 object-cover rounded border border-slate-200"
                    title="Blender raw"
                  />
                  <span className="text-slate-400">→</span>
                  <img
                    src={j.outputUrl}
                    alt="AI enhanced"
                    className="h-14 w-20 object-cover rounded border border-emerald-300"
                    title={`Enhanced (${j.payload.aiEnhance.note ?? 'ai'})`}
                  />
                </div>
              ) : null}
              {j.status === 'done' && j.kind === 'still_4k' && j.outputUrl ? (
                <>
                  <RenderModelCompare renderUrl={j.outputUrl} compact />
                  <RenderRefineBlock
                  job={j}
                  onRefine={(maskBase64, prompt) =>
                    refineJob.mutate(
                      { jobId: j.id, maskBase64, prompt },
                      {
                        onSuccess: () => toast.success('Refine preview ready'),
                        onError: () => toast.error('Refine failed'),
                      }
                    )
                  }
                  onAccept={(accept) =>
                    acceptRefine.mutate(
                      { jobId: j.id, accept },
                      {
                        onSuccess: () =>
                          toast.success(accept ? 'Refined render accepted' : 'Refine discarded'),
                        onError: () => toast.error('Could not update refine'),
                      }
                    )
                  }
                  busy={refineJob.isPending || acceptRefine.isPending}
                />
                </>
              ) : null}
              {j.status === 'failed' && j.error ? (
                <p className="text-[10px] text-red-700 leading-snug line-clamp-3" title={j.error}>
                  {j.error}
                </p>
              ) : null}
            </li>
          ))}
        </ul>
      )}
      {isMobile ? (
        <div
          className="fixed bottom-0 left-0 right-0 z-40 border-t border-violet-200 bg-white/95 p-3 backdrop-blur sm:hidden"
          data-testid="render-panel-mobile-sticky"
        >
          <button
            type="button"
            disabled={photorealDefault ? clientRenderBusy || enqueue.isPending || !canAffordHd : aiRenderBusy}
            onClick={photorealDefault ? onHdStill : () => onViewport('preview')}
            className={`w-full rounded-lg py-3 text-sm font-semibold text-white disabled:opacity-50 ${
              photorealDefault ? 'bg-emerald-700' : 'bg-slate-800'
            }`}
          >
            {photorealDefault
              ? clientRenderBusy
                ? 'Queueing…'
                : `HD still (${fmtCr(stillHdCost)})`
              : aiRenderBusy
                ? 'Capturing viewport…'
                : 'Preview (free)'}
          </button>
        </div>
      ) : null}
    </section>
  );
}

function RenderRefineBlock({
  job,
  onRefine,
  onAccept,
  busy,
}: {
  job: RenderJob;
  onRefine: (maskBase64?: string, prompt?: string) => void;
  onAccept: (accept: boolean) => void;
  busy: boolean;
}) {
  // Image stays a plain <img> background; strokes go on a transparent overlay
  // canvas so the exported mask is exactly what the user painted (no taint,
  // no false positives from bright render pixels).
  const overlayRef = useRef<HTMLCanvasElement | null>(null);
  const [prompt, setPrompt] = useState('');
  const [painting, setPainting] = useState(false);
  const [hasStrokes, setHasStrokes] = useState(false);
  const [modelUrl, setModelUrl] = useState<string | null>(null);
  const [modelOpacity, setModelOpacity] = useState(40);
  const pending = job.payload?.aiRefine?.pending;

  useEffect(() => {
    setModelUrl(captureViewportSnapshotDataUrl());
    const canvas = overlayRef.current;
    const ctx = canvas?.getContext('2d');
    if (canvas && ctx) ctx.clearRect(0, 0, canvas.width, canvas.height);
    setHasStrokes(false);
  }, [job.outputUrl, job.id]);

  const paint = (e: MouseEvent<HTMLCanvasElement>) => {
    if (!painting) return;
    const canvas = overlayRef.current;
    const ctx = canvas?.getContext('2d');
    if (!canvas || !ctx) return;
    const rect = canvas.getBoundingClientRect();
    const x = ((e.clientX - rect.left) / rect.width) * canvas.width;
    const y = ((e.clientY - rect.top) / rect.height) * canvas.height;
    ctx.fillStyle = 'rgba(139, 92, 246, 0.65)';
    ctx.beginPath();
    ctx.arc(x, y, 14, 0, Math.PI * 2);
    ctx.fill();
    setHasStrokes(true);
  };

  const clearMask = () => {
    const canvas = overlayRef.current;
    const ctx = canvas?.getContext('2d');
    if (canvas && ctx) ctx.clearRect(0, 0, canvas.width, canvas.height);
    setHasStrokes(false);
  };

  const exportMask = (): string | undefined => {
    const canvas = overlayRef.current;
    if (!canvas || !hasStrokes) return undefined;
    const ctx = canvas.getContext('2d');
    if (!ctx) return undefined;
    const img = ctx.getImageData(0, 0, canvas.width, canvas.height);
    const mask = document.createElement('canvas');
    mask.width = canvas.width;
    mask.height = canvas.height;
    const mctx = mask.getContext('2d');
    if (!mctx) return undefined;
    const out = mctx.createImageData(canvas.width, canvas.height);
    for (let i = 0; i < img.data.length; i += 4) {
      // Painted = any overlay alpha; white in the mask means "refine here".
      const v = img.data[i + 3]! > 16 ? 255 : 0;
      out.data[i] = v;
      out.data[i + 1] = v;
      out.data[i + 2] = v;
      out.data[i + 3] = 255;
    }
    mctx.putImageData(out, 0, 0);
    return mask.toDataURL('image/png').split(',')[1];
  };

  return (
    <div className="mt-1 pt-1 border-t border-slate-100 space-y-1">
      <p className="text-[10px] text-slate-500">
        Region refine — paint the area to adjust (purple), optional prompt, refine. No mask = whole frame.
      </p>
      <div className="relative w-full aspect-[16/9] rounded border border-slate-200 overflow-hidden bg-black">
        {job.outputUrl ? (
          <img
            src={job.outputUrl}
            alt="Render to refine"
            className="absolute inset-0 w-full h-full object-cover select-none pointer-events-none"
            draggable={false}
          />
        ) : null}
        {modelUrl ? (
          <img
            src={modelUrl}
            alt="Model underlay"
            className="absolute inset-0 w-full h-full object-cover select-none pointer-events-none"
            style={{ opacity: modelOpacity / 100 }}
            draggable={false}
            data-testid="render-refine-model-underlay"
          />
        ) : null}
        <canvas
          ref={overlayRef}
          width={320}
          height={180}
          className="absolute inset-0 w-full h-full cursor-crosshair"
          onMouseDown={() => setPainting(true)}
          onMouseUp={() => setPainting(false)}
          onMouseLeave={() => setPainting(false)}
          onMouseMove={paint}
        />
      </div>
      <label className="block text-[10px] text-slate-500">
        Model underlay: <span className="font-mono">{modelOpacity}%</span>
        <input
          type="range"
          min={0}
          max={100}
          step={5}
          value={modelOpacity}
          onChange={(e) => setModelOpacity(Number(e.target.value))}
          className="block w-full mt-0.5"
          data-testid="render-refine-model-opacity"
        />
      </label>
      <input
        type="text"
        value={prompt}
        onChange={(e) => setPrompt(e.target.value)}
        placeholder="Optional refine prompt…"
        className="w-full text-[10px] border border-slate-200 rounded px-1.5 py-0.5"
      />
      <div className="flex gap-1">
        <button
          type="button"
          disabled={busy}
          onClick={() => onRefine(exportMask(), prompt.trim() || undefined)}
          className="text-[10px] px-2 py-0.5 rounded border border-slate-300 hover:bg-slate-50 disabled:opacity-50"
        >
          {busy ? 'Working…' : hasStrokes ? 'Refine masked region' : 'Refine whole frame'}
        </button>
        {hasStrokes ? (
          <button
            type="button"
            onClick={clearMask}
            className="text-[10px] px-2 py-0.5 rounded border border-slate-200 text-slate-500 hover:bg-slate-50"
          >
            Clear mask
          </button>
        ) : null}
      </div>
      {pending?.outputUrl ? (
        <div className="flex gap-1 items-center flex-wrap">
          <img
            src={pending.outputUrl}
            alt="Refine preview"
            className="h-14 w-20 object-cover rounded border border-violet-300"
          />
          <button
            type="button"
            disabled={busy}
            onClick={() => onAccept(true)}
            className="text-[10px] px-2 py-0.5 rounded bg-emerald-600 text-white disabled:opacity-50"
          >
            Accept
          </button>
          <button
            type="button"
            disabled={busy}
            onClick={() => onAccept(false)}
            className="text-[10px] px-2 py-0.5 rounded border border-slate-300 disabled:opacity-50"
          >
            Reject
          </button>
        </div>
      ) : null}
    </div>
  );
}
