import { useState } from 'react';
import { toast } from 'sonner';
import {
  useEnqueueRender,
  useRenderCredits,
  useRenderJobs,
  useRetryRenderJob,
} from '../../hooks/useRender';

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

export function RenderPanel({ designId }: Props) {
  const credits = useRenderCredits();
  const jobs = useRenderJobs();
  const enqueue = useEnqueueRender();
  const retryJob = useRetryRenderJob();
  const [timeOfDay, setTimeOfDay] = useState<TimeOfDay>('noon');
  const [exposure, setExposure] = useState(0);
  const [engine, setEngine] = useState<'eevee' | 'cycles-cpu' | 'cycles-gpu'>('eevee');
  const [panoRes, setPanoRes] = useState<'4k' | '6k' | '8k'>('4k');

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
      // eslint-disable-next-line @typescript-eslint/no-explicit-any
      onError: (err: any) => {
        if (err?.response?.status === 409) toast.error('Insufficient render credits');
        else toast.error('Failed to enqueue render');
      },
    });

  const onRetryFailed = (jobId: string) =>
    retryJob.mutate(jobId, {
      onSuccess: () => toast.success('Render re-queued (original settings)'),
      // eslint-disable-next-line @typescript-eslint/no-explicit-any
      onError: (err: any) => {
        if (err?.response?.status === 409) toast.error('Insufficient render credits');
        else if (err?.response?.status === 400)
          toast.error(
            err?.response?.data?.error ?? err?.response?.data?.message ?? 'Cannot retry this job'
          );
        else toast.error('Failed to re-queue render');
      },
    });

  return (
    <section className="bg-white rounded-lg border border-slate-200 p-4">
      <div className="flex items-center justify-between mb-3">
        <h2 className="font-medium">Photoreal renders</h2>
        <span className="text-xs text-slate-500">
          Credits: <span className="font-mono">{credits.data ?? '—'}</span>
        </span>
      </div>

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
            { id: 'eevee', label: 'EEVEE', mult: '×1' },
            { id: 'cycles-gpu', label: 'Cycles GPU', mult: '×1.5' },
            { id: 'cycles-cpu', label: 'Cycles CPU', mult: '×2' },
          ] as const).map((e) => (
            <button
              key={e.id}
              type="button"
              onClick={() => setEngine(e.id)}
              className={`flex-1 text-[11px] py-1 rounded border ${
                engine === e.id
                  ? 'bg-blue-600 border-blue-600 text-white'
                  : 'border-slate-200 text-slate-600 hover:bg-slate-50'
              }`}
              title={e.id === 'cycles-gpu' ? 'Path-traced, OPTIX/CUDA/HIP/METAL when available' : undefined}
            >
              {e.label} <span className="opacity-70">{e.mult}</span>
            </button>
          ))}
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
          4K still <span className="text-xs opacity-80">(5 cr)</span>
        </button>
        <button
          onClick={() => onEnqueue('panorama_360')}
          disabled={enqueue.isPending}
          className="flex-1 text-sm px-3 py-2 bg-blue-600 text-white rounded hover:bg-blue-700 disabled:bg-slate-300"
        >
          360° panorama <span className="text-xs opacity-80">(10 cr)</span>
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
