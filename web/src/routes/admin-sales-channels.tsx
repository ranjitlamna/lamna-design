import { SalesChannelsAdminPanel } from '../components/admin/PlatformExtras';

export default function AdminSalesChannelsPage() {
  return (
    <div className="max-w-5xl space-y-4">
      <div>
        <h2 className="text-lg font-semibold text-slate-900">Sales channels</h2>
        <p className="text-sm text-slate-500 mt-1">
          Regional pricing and visibility (BI-C3). Designers pick a channel per design in the Catalog panel.
        </p>
      </div>
      <SalesChannelsAdminPanel />
    </div>
  );
}
