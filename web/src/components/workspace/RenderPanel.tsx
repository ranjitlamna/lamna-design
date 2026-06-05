import { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import QRCode from 'qrcode';
import { toast } from 'sonner';
import {
  useEnqueueRender,
  useRenderCredits,
  useRenderJobs,
  useRetryRenderJob,
  type RenderEngineId,
} from '../../hooks/useRender';
import { useEnqueueBakeAll } from '../../hooks/useBakeView';
import { useDesignStore } from '../../stores/design.store';
import { buildTourShareUrl, useCreateShareToken, type ShareToken } from '../../hooks/useShare';
import type { DesignTour } from '@lamna/types';
import { SaveViewButton } from './SaveViewButton';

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

const STATUS_TONE: Record<string, string> = {
  queued: 'text-amber-600 bg-amber-50',
  running: 'text-blue-600 bg-blue-50',
  done: 'text-emerald-700 bg-emerald-50',
  failed: 'text-red-700 bg-red-50',
};

const EMPTY_TOURS: DesignTour[] = [];

export function RenderPanel({ designId }: Props) {
  const credits = useRenderCredits();
  const jobs = useRenderJobs();
  const enqueue = useEnqueueRender();
  const retryJob = useRetryRenderJob();
  const bakeAll = useEnqueueBakeAll(designId);
  const tours = useDesignStore((s) => s.state.tours) ?? EMPTY_TOURS;
  const createTourShare = useCreateShareToken();
  const [tourQr, setTourQr] = useState<{ tourId: string; token: ShareToken; svg: string } | null>(null);

  const [timeOfDay, setTimeOfDay] = useState<TimeOfDay>('noon');
  const [exposure, setExposure] = useState(0);
  const [engine, setEngine] = useState<RenderEngineId>('eevee');
  const [panoRes, setPanoRes] = useState<'4k' | '6k' | '8k'>('4k');

  const stillCost = credits.data?.pricing?.still[engine] ?? 0;
  const panoCost = credits.data?.pricing?.pano[panoRes][engine] ?? 0;
  const fmtCr = (n: number) => (n <= 0 ? 'free' : `${n} cr`);

  const buildPayload = (kind: 'still_4k' | 'panorama_360') => ({
    designId,
    kind,
    engine,
    lighting: { timeOfDay, exposure },
    ...(kind === 'panorama_360' ? { panoResolution: panoRes } : {}),
  });

  const onEnqueue = (kind: 'still_4k' | 'panorama_360') =>
    enqueue.mutate(buildPayload(kind), {
      onSuccess: () => toast.success('Render queued'),
       
      onError: (err: any) => {
        if (err?.response?.status === 409) toast.error('Insufficient render credits');
        else toast.error('Failed to enqueue render');
      },
    });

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

  const freeM = credits.data?.freeCreditsPerMonth ?? 100;
  const spentM = credits.data?.renderCreditsSpentThisMonth ?? 0;
  const freeAtt = credits.data?.freeTierAttributedThisMonth ?? Math.min(freeM, spentM);
  const paidAtt = credits.data?.paidCreditsAttributedThisMonth ?? Math.max(0, spentM - freeM);
  const pricing = credits.data?.pricing;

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

  return (
    <section className="bg-white rounded-lg border border-slate-200 p-4">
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
      <div className="rounded-md border border-blue-200 bg-gradient-to-b from-blue-50 to-white p-3 mb-3 text-[11px] text-slate-800 leading-snug">
        <p className="font-medium text-slate-900">Render credits (this month, UTC)</p>
        <p>
          <span className="text-emerald-800">
            {freeAtt} free
          </span>
          {paidAtt > 0 ? (
            <span> + {paidAtt} from paid top-ups</span>
          ) : null}
          {` · ${spentM} credits used on still/pano so far (plan: ${freeM} / month). `}
          Wallet: <span className="font-mono font-medium">{credits.data?.balance ?? '—'}</span>.
        </p>
        <div className="mt-1 flex flex-wrap items-center gap-2">
          <span className="text-slate-500">Next still (EEVEE) costs {fmtCr(pricing?.still?.eevee ?? 0)}.</span>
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

      <div className="flex items-center justify-between mb-3">
        <h2 className="font-medium">Photoreal renders</h2>
        <span className="text-xs text-slate-500">
          Balance:{' '}
          <span className="font-mono">{credits.data?.balance ?? '—'}</span>
        </span>
      </div>
      <p className="text-[11px] text-slate-500 mb-2">
        Cost preview — still: <span className="font-medium text-slate-700">{fmtCr(stillCost)}</span>
        {' · '}
        {panoRes.toUpperCase()} pano: <span className="font-medium text-slate-700">{fmtCr(panoCost)}</span>
      </p>

      <div className="mb-3 space-y-2">
        <div className="flex items-center gap-1">
          {TIME_OF_DAY_OPTIONS.map((t) => (
            <button
              key={t.id}
              type="button"
              onClick={() => setTimeOfDay(t.id)}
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

      <div className="flex gap-2 mb-4">
        <button
          onClick={() => onEnqueue('still_4k')}
          disabled={enqueue.isPending}
          className="flex-1 text-sm px-3 py-2 bg-blue-600 text-white rounded hover:bg-blue-700 disabled:bg-slate-300"
        >
          4K still <span className="text-xs opacity-80">({fmtCr(stillCost)})</span>
        </button>
        <button
          onClick={() => onEnqueue('panorama_360')}
          disabled={enqueue.isPending}
          className="flex-1 text-sm px-3 py-2 bg-blue-600 text-white rounded hover:bg-blue-700 disabled:bg-slate-300"
        >
          360° panorama <span className="text-xs opacity-80">({fmtCr(panoCost)})</span>
        </button>
      </div>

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
                  {j.kind} · {new Date(j.createdAt).toLocaleString()}
                </span>
                <div className="flex items-center gap-1 shrink-0">
                  <span
                    className={`px-2 py-0.5 rounded ${STATUS_TONE[j.status] ?? ''}`}
                    title={j.status === 'failed' && j.error ? j.error : undefined}
                  >
                    {j.status}
                  </span>
                  {j.outputUrl && (
                    <a
                      href={j.outputUrl}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="text-blue-600 hover:underline"
                    >
                      Open
                    </a>
                  )}
                  {j.status === 'failed' && (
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
              {j.status === 'failed' && j.error ? (
                <p className="text-[10px] text-red-700 leading-snug line-clamp-3" title={j.error}>
                  {j.error}
                </p>
              ) : null}
            </li>
          ))}
        </ul>
      )}
    </section>
  );
}
