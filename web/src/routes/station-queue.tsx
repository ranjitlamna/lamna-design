import { useNavigate, useParams } from 'react-router-dom';
import { toast } from 'sonner';
import {
  useClaimStationJob,
  useCompleteStationJob,
  useStationQueue,
  type StationKind,
} from '../hooks/useNesting';
import { useComments } from '../hooks/useComments';

const STATION_LABELS: Record<StationKind, string> = {
  'beam-saw': 'Beam saw',
  'panel-saw': 'Panel saw',
  cnc: 'CNC',
  edgeband: 'Edgebander',
  drilling: 'Drilling',
  qc: 'QC',
  packing: 'Packing',
};

function StationQueueCommentChip({ designId }: { designId: string }) {
  const commentsQ = useComments(designId);
  const factoryCount = (commentsQ.data ?? []).filter((c) => c.anchorCutlistPanel?.trim()).length;
  if (factoryCount === 0) return null;
  return (
    <span
      className="inline-flex rounded-full bg-violet-100 px-2 py-0.5 text-[10px] font-semibold text-violet-800"
      data-testid="station-queue-design-comment-chip"
    >
      Design notes ×{factoryCount}
    </span>
  );
}

export default function StationQueueRoute() {
  const { kind } = useParams<{ kind: StationKind }>();
  const navigate = useNavigate();
  const stationKind = (kind ?? 'beam-saw') as StationKind;
  const queueQ = useStationQueue(stationKind);
  const claim = useClaimStationJob(stationKind);
  const complete = useCompleteStationJob(stationKind);

  const onClaim = async (id: string, version: number, workOrderId: string) => {
    try {
      await claim.mutateAsync({ id, version });
      toast.success('Job claimed');
      navigate(`/station/${workOrderId}`);
    } catch {
      toast.error('Claim failed — another station may have taken it');
    }
  };

  const onComplete = async (id: string, version: number) => {
    try {
      await complete.mutateAsync({ id, version });
      toast.success('Job marked done');
    } catch {
      toast.error('Could not complete job');
    }
  };

  return (
    <div className="min-h-screen bg-slate-50 text-slate-900">
      <header className="sticky top-0 z-10 border-b border-slate-200 bg-white px-4 py-3">
        <div className="max-w-3xl mx-auto flex items-center justify-between gap-3">
          <div>
            <h1 className="text-lg font-semibold">{STATION_LABELS[stationKind] ?? stationKind} queue</h1>
            <p className="text-xs text-slate-500">Pull next job · production role</p>
          </div>
          <button
            type="button"
            onClick={() => navigate('/station')}
            className="text-sm text-slate-600 hover:text-slate-900"
          >
            ← Scan label
          </button>
        </div>
      </header>

      <main className="max-w-3xl mx-auto p-4 space-y-3">
        {queueQ.isLoading && <p className="text-sm text-slate-500">Loading queue…</p>}
        {queueQ.error && (
          <p className="text-sm text-rose-600">Could not load queue — check login / production role.</p>
        )}
        {queueQ.data?.length === 0 && !queueQ.isLoading && (
          <p className="text-sm text-slate-500">No jobs queued for this station.</p>
        )}
        {queueQ.data?.map((item) => (
          <article
            key={item.id}
            className="rounded-lg border border-slate-200 bg-white p-4 shadow-sm"
          >
            <div className="flex items-start justify-between gap-3">
              <div>
                <p className="font-mono text-sm font-semibold flex items-center gap-2 flex-wrap">
                  {item.workOrder.design.name || item.workOrder.id}
                  <StationQueueCommentChip designId={item.workOrder.design.id} />
                </p>
                <p className="text-xs text-slate-500 mt-1">
                  WO {item.workOrder.id.slice(0, 10)}… · {item.payload.factoryJobId ?? '—'}
                </p>
                {item.payload.layoutRunId != null && (
                  <p className="text-xs text-slate-500">Layout run #{item.payload.layoutRunId}</p>
                )}
              </div>
              <span className="text-[10px] uppercase tracking-wide text-slate-400">P{item.priority}</span>
            </div>
            <div className="mt-4 flex flex-wrap gap-2">
              <button
                type="button"
                disabled={claim.isPending}
                onClick={() => onClaim(item.id, item.version, item.workOrder.id)}
                className="rounded-md bg-emerald-600 px-4 py-2 text-sm font-medium text-white hover:bg-emerald-700 disabled:opacity-50"
              >
                Claim
              </button>
              <button
                type="button"
                disabled={complete.isPending}
                onClick={() => onComplete(item.id, item.version + 1)}
                className="rounded-md border border-slate-300 px-4 py-2 text-sm hover:bg-slate-50 disabled:opacity-50"
              >
                Mark done
              </button>
              <button
                type="button"
                onClick={() => navigate(`/station/${item.workOrder.id}`)}
                className="rounded-md border border-slate-300 px-4 py-2 text-sm hover:bg-slate-50"
              >
                Open WO
              </button>
            </div>
          </article>
        ))}
      </main>
    </div>
  );
}
