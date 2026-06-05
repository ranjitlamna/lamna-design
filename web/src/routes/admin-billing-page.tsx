import { AdminComingSoon } from '../components/admin/AdminComingSoon';

export default function AdminBillingPage() {
  return (
    <div className="max-w-3xl space-y-4">
      <h2 className="text-lg font-semibold text-slate-900">Billing & subscription</h2>
      <AdminComingSoon
        title="Billing dashboard"
        body="Seat counts, invoices, and plan upgrades will live here so org admins can self-serve without leaving Lamna. Render credit top-up remains on the Overview screen for now."
        roadmapId="A8"
      />
    </div>
  );
}
