import { AdminComingSoon } from '../components/admin/AdminComingSoon';

export default function AdminSettingsPage() {
  return (
    <div className="max-w-3xl space-y-4">
      <h2 className="text-lg font-semibold text-slate-900">Settings</h2>
      <AdminComingSoon
        title="Org-wide defaults"
        body="Default catalog channel/region, pinned vendor hardware, and org knobs currently live under Catalog (same API as production). This section will consolidate non-catalog settings in one place."
        roadmapId="A4"
      />
    </div>
  );
}
