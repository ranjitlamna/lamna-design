import { useState } from 'react';
import { Link } from 'react-router-dom';
import { toast } from 'sonner';
import {
  useAdminLpSync,
  useAdminOverview,
  useGrantRenderCredits,
} from '../hooks/useAdmin';
import { useLpRetryFailed } from '../hooks/useLamnaPlus';

const STATUS_TONE: Record<string, string> = {
  queued: 'text-amber-600',
  running: 'text-blue-600',
  completed: 'text-emerald-700',
  failed: 'text-red-700',
  draft: 'text-slate-500',
  cutting: 'text-amber-600',
  edging: 'text-blue-600',
  assembly: 'text-violet-600',
  shipped: 'text-emerald-700',
};

export default function AdminDashboard() {
  const overview = useAdminOverview();
  const counts = overview.data?.counts;

  return (
    <div className="max-w-7xl mx-auto space-y-6">
      <div>
        <h2 className="text-lg font-semibold text-slate-900">Overview</h2>
        <p className="text-sm text-slate-500 mt-1">
          Org-wide usage and health. Manage people under{' '}
          <Link to="/admin/users" className="text-blue-700 hover:underline">
            Users & roles
          </Link>
          ; compliance history under{' '}
          <Link to="/admin/audit" className="text-blue-700 hover:underline">
            Audit log
          </Link>
          .
        </p>
      </div>

      <section className="grid grid-cols-2 md:grid-cols-4 lg:grid-cols-7 gap-3">
        <Stat label="Users" value={counts?.users} />
        <Stat label="Projects" value={counts?.projects} />
        <Stat label="Designs" value={counts?.designs} />
        <Stat label="Custom modules" value={counts?.customModules} />
        <Stat label="Render jobs" value={counts?.renderJobs} />
        <Stat label="Work orders" value={counts?.workOrders} />
        <Stat label="Render credits" value={overview.data?.renderCredits} accent />
      </section>

      <section className="grid grid-cols-1 lg:grid-cols-2 xl:grid-cols-3 gap-6">
        <Panel title="Render usage">
          <StatusBreakdown data={overview.data?.renderJobsByStatus} />
          <p className="text-xs text-slate-500 mt-2">
            Panels processed (post-cutting): <b>{overview.data?.panelsProcessed ?? 0}</b>
          </p>
        </Panel>

        <Panel title="Work order pipeline">
          <StatusBreakdown data={overview.data?.workOrdersByStatus} />
        </Panel>

        <Panel title="Render credits">
          <CreditsTopupCard balance={overview.data?.renderCredits} />
        </Panel>

        <Panel title="LamnaPlus sync inspector">
          <LpSyncInspector />
        </Panel>
      </section>
    </div>
  );
}

function Stat({
  label,
  value,
  accent,
}: {
  label: string;
  value?: number;
  accent?: boolean;
}) {
  return (
    <div
      className={`rounded-lg border p-3 ${
        accent ? 'border-blue-200 bg-blue-50' : 'border-slate-200 bg-white'
      }`}
    >
      <p className="text-xs text-slate-500">{label}</p>
      <p className="text-lg font-semibold">{value ?? '—'}</p>
    </div>
  );
}

function Panel({
  title,
  right,
  children,
}: {
  title: string;
  right?: React.ReactNode;
  children: React.ReactNode;
}) {
  return (
    <section className="bg-white rounded-lg border border-slate-200 p-4">
      <div className="flex items-center justify-between mb-3">
        <h2 className="font-medium">{title}</h2>
        {right}
      </div>
      {children}
    </section>
  );
}

function CreditsTopupCard({ balance }: { balance?: number }) {
  const grant = useGrantRenderCredits();
  const [amount, setAmount] = useState(50);
  return (
    <div className="space-y-3">
      <p className="text-sm">
        Current balance: <b className="font-mono">{balance ?? '—'}</b> credits
      </p>
      <div className="flex items-center gap-2">
        {[10, 50, 100, 500].map((n) => (
          <button
            key={n}
            type="button"
            onClick={() => setAmount(n)}
            className={`text-xs px-2 py-1 rounded border ${
              amount === n
                ? 'bg-blue-600 border-blue-600 text-white'
                : 'border-slate-200 hover:bg-slate-50'
            }`}
          >
            +{n}
          </button>
        ))}
        <input
          type="number"
          min={1}
          value={amount}
          onChange={(e) => setAmount(Number(e.target.value) || 0)}
          className="w-20 text-xs border border-slate-200 rounded px-2 py-1 ml-auto"
        />
      </div>
      <button
        type="button"
        disabled={grant.isPending || amount <= 0}
        onClick={() =>
          grant.mutate(
            { amount },
            {
              onSuccess: ({ balance: b }) =>
                toast.success(`Granted ${amount} credits. New balance: ${b}`),
              onError: () => toast.error('Failed to grant credits'),
            }
          )
        }
        className="w-full text-sm px-3 py-1.5 rounded bg-emerald-600 text-white hover:bg-emerald-700 disabled:opacity-50"
      >
        {grant.isPending ? 'Granting…' : `Grant ${amount} credits`}
      </button>
      <p className="text-[11px] text-slate-500">
        Audit-logged as <code>render_credits.grant</code>.
      </p>
    </div>
  );
}

function LpSyncInspector() {
  const sync = useAdminLpSync();
  const retry = useLpRetryFailed();
  if (sync.isLoading) return <p className="text-sm text-slate-400">Loading…</p>;
  const c = sync.data?.counts ?? {};
  const kinds = Object.keys(c);
  if (kinds.length === 0) {
    return <p className="text-sm text-slate-400">No outbox activity yet — sync engine is idle.</p>;
  }
  const totalFailed = kinds.reduce((s, k) => s + (c[k]?.failed ?? 0), 0);
  return (
    <div className="space-y-3">
      <table className="w-full text-xs">
        <thead className="text-slate-500">
          <tr>
            <th className="text-left py-1">Kind</th>
            <th className="text-right py-1">Pending</th>
            <th className="text-right py-1">In-flight</th>
            <th className="text-right py-1 text-red-600">Failed</th>
            <th className="text-right py-1">Done</th>
          </tr>
        </thead>
        <tbody>
          {kinds.map((k) => (
            <tr key={k} className="border-t border-slate-100">
              <td className="py-1 font-mono">{k}</td>
              <td className="py-1 text-right">{c[k]?.pending ?? 0}</td>
              <td className="py-1 text-right">{c[k]?.inflight ?? 0}</td>
              <td className="py-1 text-right text-red-700">{c[k]?.failed ?? 0}</td>
              <td className="py-1 text-right text-emerald-700">{c[k]?.done ?? 0}</td>
            </tr>
          ))}
        </tbody>
      </table>
      {totalFailed > 0 && (
        <button
          type="button"
          disabled={retry.isPending}
          onClick={() =>
            retry.mutate(undefined, {
              onSuccess: () => toast.success(`Re-queued ${totalFailed} failed sync items`),
              onError: () => toast.error('Retry failed'),
            })
          }
          className="text-xs w-full px-3 py-1.5 rounded bg-red-600 text-white hover:bg-red-700 disabled:opacity-50"
        >
          {retry.isPending ? 'Retrying…' : `Retry ${totalFailed} failed item${totalFailed === 1 ? '' : 's'}`}
        </button>
      )}
      {(sync.data?.recentFailed ?? []).length > 0 && (
        <details className="text-[11px]">
          <summary className="cursor-pointer text-slate-500 hover:text-slate-700">
            Last {(sync.data?.recentFailed ?? []).length} failures
          </summary>
          <ul className="mt-1 space-y-1 max-h-32 overflow-auto">
            {(sync.data?.recentFailed ?? []).map((f) => (
              <li key={f.id} className="font-mono text-slate-600">
                <span className="text-red-600">{f.kind}</span> · {f.attempts} attempts ·{' '}
                {f.lastError ?? '—'}
              </li>
            ))}
          </ul>
        </details>
      )}
    </div>
  );
}

function StatusBreakdown({ data }: { data?: Record<string, number> }) {
  const entries = Object.entries(data ?? {});
  if (entries.length === 0) return <p className="text-sm text-slate-400">No data.</p>;
  const total = entries.reduce((s, [, n]) => s + n, 0);
  return (
    <ul className="space-y-1 text-sm">
      {entries.map(([k, n]) => (
        <li key={k} className="flex items-center justify-between">
          <span className={STATUS_TONE[k] ?? 'text-slate-700'}>{k}</span>
          <span className="font-mono text-slate-500">
            {n} <span className="text-slate-400">({Math.round((n / total) * 100)}%)</span>
          </span>
        </li>
      ))}
    </ul>
  );
}
