import { useAdminRenderSla } from '../hooks/useAdmin';

function fmtMs(ms: number): string {
  if (!ms) return '—';
  if (ms < 1000) return `${ms} ms`;
  if (ms < 60_000) return `${(ms / 1000).toFixed(1)} s`;
  return `${(ms / 60_000).toFixed(1)} min`;
}

export default function AdminRenderSlaPage() {
  const q = useAdminRenderSla();
  const sla = q.data;

  return (
    <div className="max-w-3xl space-y-4">
      <h2 className="text-lg font-semibold text-slate-900">Render SLA</h2>
      <p className="text-sm text-slate-600">
        Last 7 days of bake/render wait. Queue cap is <code className="font-mono text-xs">RENDER_MAX_INFLIGHT</code>{' '}
        (0 = unlimited).
      </p>
      {q.isLoading ? (
        <p className="text-sm text-slate-500">Loading…</p>
      ) : sla ? (
        <dl className="grid grid-cols-2 gap-3 rounded-lg border border-slate-200 bg-white p-4 text-sm">
          <dt className="text-slate-500">Inflight</dt>
          <dd data-testid="admin-render-inflight">
            {sla.inflight}
            {sla.maxInflight ? ` / ${sla.maxInflight}` : ' (uncapped)'}
          </dd>
          <dt className="text-slate-500">Done sample</dt>
          <dd>{sla.sample}</dd>
          <dt className="text-slate-500">Avg wait</dt>
          <dd>{fmtMs(sla.avgWaitMs)}</dd>
          <dt className="text-slate-500">Failed</dt>
          <dd>{sla.failed}</dd>
        </dl>
      ) : (
        <p className="text-sm text-red-700">Could not load SLA.</p>
      )}
    </div>
  );
}
