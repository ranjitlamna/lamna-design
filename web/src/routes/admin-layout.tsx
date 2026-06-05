import { Link, Outlet } from 'react-router-dom';
import { PortalSwitcher } from '../components/layout/PortalSwitcher';
import { AdminNav } from '../components/admin/AdminNav';
import { useAuthStore } from '../stores/auth.store';

export default function AdminLayout() {
  const orgId = useAuthStore((s) => s.user?.orgId ?? '—');

  return (
    <div className="min-h-screen bg-slate-50 flex flex-col">
      <header className="flex flex-wrap items-center justify-between gap-4 px-6 py-4 bg-white border-b border-slate-200 shrink-0">
        <div className="flex items-start gap-3 min-w-0">
          <PortalSwitcher tone="slate" />
          <div className="min-w-0">
            <h1 className="text-xl font-semibold text-slate-900">Admin</h1>
            <p className="text-xs text-slate-500">
              Org <span className="font-mono">{orgId}</span>
            </p>
          </div>
        </div>
        <div className="flex flex-wrap items-center gap-3">
          <a
            href="https://admin.lamnaplus.com"
            target="_blank"
            rel="noopener noreferrer"
            className="text-sm text-blue-700 hover:underline"
          >
            LamnaPlus admin →
          </a>
          <Link
            to="/projects"
            className="px-3 py-1.5 text-sm rounded border border-slate-200 text-slate-700 hover:bg-slate-50"
          >
            ← Projects
          </Link>
        </div>
      </header>
      <div className="flex flex-1 min-h-0">
        <AdminNav />
        <main className="flex-1 min-w-0 overflow-auto p-6">
          <Outlet />
        </main>
      </div>
    </div>
  );
}
