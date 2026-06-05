import { Link } from 'react-router-dom';
import { useAdminUsers } from '../hooks/useAdmin';

export default function AdminUsersPage() {
  const users = useAdminUsers();

  return (
    <div className="max-w-4xl space-y-4">
      <div>
        <h2 className="text-lg font-semibold text-slate-900">Users & roles</h2>
        <p className="text-sm text-slate-500 mt-1">
          Members in your organisation. Role changes are enforced server-side; invite flows ship on{' '}
          <span className="font-mono text-xs">A8</span> in the master roadmap.
        </p>
      </div>

      <section className="bg-white rounded-lg border border-slate-200 p-4">
        <h3 className="font-medium text-slate-800 mb-3">Members</h3>
        {users.isLoading ? (
          <p className="text-sm text-slate-400">Loading...</p>
        ) : (users.data ?? []).length === 0 ? (
          <div className="rounded-md border border-dashed border-slate-200 bg-slate-50/80 p-6 text-center">
            <p className="text-sm text-slate-600">No members returned for this org.</p>
            <p className="text-xs text-slate-500 mt-2">
              Sample data: add users via your identity provider or seed script, then refresh. Audit trail for role
              changes lives under{' '}
              <Link to="/admin/audit" className="text-blue-700 hover:underline">
                Audit log
              </Link>
              .
            </p>
          </div>
        ) : (
          <ul className="text-sm divide-y divide-slate-100 max-h-[min(60vh,24rem)] overflow-auto">
            {(users.data ?? []).map((u) => (
              <li key={u.id} className="py-2 flex items-center justify-between gap-4">
                <span className="truncate font-medium text-slate-800">{u.fullName ?? u.email ?? u.id}</span>
                <span className="text-xs text-slate-500 shrink-0 font-mono">{u.roles.join(', ') || '—'}</span>
              </li>
            ))}
          </ul>
        )}
      </section>
    </div>
  );
}
