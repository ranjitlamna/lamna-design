import { useNavigate } from 'react-router-dom';
import { useAdminProjectHub } from '../hooks/useAdmin';

/** WS-P2-12 — admin-only project hub (counts + LP link). */
export default function AdminProjectHubRoute() {
  const nav = useNavigate();
  const q = useAdminProjectHub();

  return (
    <div className="min-h-screen bg-slate-50 p-6">
      <header className="flex items-center justify-between mb-6">
        <div>
          <h1 className="text-xl font-semibold">Project hub</h1>
          <p className="text-xs text-slate-500">Designs per project · LamnaPlus bridge id</p>
        </div>
        <button
          type="button"
          className="text-sm px-3 py-1.5 rounded border border-slate-200 hover:bg-white"
          onClick={() => nav('/admin')}
        >
          ← Admin home
        </button>
      </header>
      {q.isLoading ? <p className="text-sm text-slate-500">Loading…</p> : null}
      {q.isError ? <p className="text-sm text-red-600">Failed to load hub.</p> : null}
      {q.data && (
        <div className="bg-white rounded-lg border border-slate-200 overflow-auto">
          <table className="w-full text-sm">
            <thead className="text-left text-slate-500 border-b border-slate-100">
              <tr>
                <th className="p-3">Project</th>
                <th className="p-3">Designs</th>
                <th className="p-3">LamnaPlus id</th>
                <th className="p-3">Updated</th>
              </tr>
            </thead>
            <tbody>
              {q.data.map((p) => (
                <tr key={p.id} className="border-t border-slate-50 hover:bg-slate-50/80">
                  <td className="p-3 font-medium text-slate-900">{p.name}</td>
                  <td className="p-3 tabular-nums">{p.designCount}</td>
                  <td className="p-3 font-mono text-xs text-slate-600">{p.lamnaPlusProjectId ?? '—'}</td>
                  <td className="p-3 text-xs text-slate-500">{new Date(p.updatedAt).toLocaleString()}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
    </div>
  );
}
