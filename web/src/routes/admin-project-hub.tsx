import { useAdminProjectHub } from '../hooks/useAdmin';

/** WS-P2-12 — admin-only project hub (counts + LP link). Nested under BI-A1 admin shell. */
export default function AdminProjectHubPage() {
  const q = useAdminProjectHub();

  return (
    <div className="max-w-7xl space-y-4">
      <div>
        <h2 className="text-lg font-semibold text-slate-900">Project hub</h2>
        <p className="text-xs text-slate-500 mt-1">Designs per project · LamnaPlus bridge id</p>
      </div>
      {q.isLoading ? <p className="text-sm text-slate-500">Loading…</p> : null}
      {q.isError ? <p className="text-sm text-red-600">Failed to load hub.</p> : null}
      {q.data && q.data.length === 0 ? (
        <div className="rounded-lg border border-dashed border-slate-200 bg-white p-8 text-center text-sm text-slate-600">
          No projects yet. Create a project from the designer workspace; LamnaPlus ids appear after you link an
          external programme.
        </div>
      ) : null}
      {q.data && q.data.length > 0 ? (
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
      ) : null}
    </div>
  );
}
