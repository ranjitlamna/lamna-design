import { AdminAuditSection } from '../components/admin/AdminAuditSection';

export default function AdminAuditPage() {
  return (
    <div className="max-w-7xl space-y-4">
      <div>
        <h2 className="text-lg font-semibold text-slate-900">Audit log</h2>
        <p className="text-sm text-slate-500 mt-1">Immutable record of privileged actions in this organisation.</p>
      </div>
      <AdminAuditSection />
    </div>
  );
}
