import { useQueryClient } from '@tanstack/react-query';
import { toast } from 'sonner';
import {
  BuildingStorefrontIcon,
  ArrowPathIcon,
  CheckCircleIcon,
  PlusCircleIcon,
} from '@heroicons/react/24/outline';
import {
  useVendorHardwareStoreSummary,
  useVendorPackVisibility,
} from '../../../hooks/useVendorHardwareStore';

const formatRelative = (ts: number) => {
  const diff = Date.now() - ts;
  if (diff < 60_000) return 'just now';
  if (diff < 60 * 60_000) return `${Math.floor(diff / 60_000)} min ago`;
  if (diff < 24 * 60 * 60_000) return `${Math.floor(diff / (60 * 60_000))} h ago`;
  return new Date(ts).toLocaleDateString();
};

function vendorInitial(name: string): string {
  const t = name.trim();
  return (t[0] ?? '?').toUpperCase();
}

/**
 * T-W11a — Vendor hardware packs from `GET /vendor-hardware/store-summary`;
 * subscribe/unsubscribe updates org `hiddenVendorHardwarePackFiles` and
 * invalidates `useCatalog({ domain: 'hardware' })` via `/vendor-hardware/flat`.
 */
export function VendorStorePanel() {
  const qc = useQueryClient();
  const summary = useVendorHardwareStoreSummary();
  const visibility = useVendorPackVisibility();
  const packs = summary.data?.packs ?? [];

  const handleSync = async () => {
    await summary.refetch();
    await qc.invalidateQueries({ queryKey: ['catalog'] });
    toast.success('Hardware catalog refreshed');
  };

  const setSubscribed = (packFile: string, subscribed: boolean, label: string) => {
    visibility.mutate(
      { packFile, subscribed },
      {
        onSuccess: () => toast.success(subscribed ? `Subscribed to ${label}` : `Hidden ${label} from catalog`),
        onError: () => toast.error('Could not update vendor pack visibility'),
      }
    );
  };

  return (
    <div className="flex flex-col gap-2 p-2 text-[11px]">
      <div className="flex items-start justify-between gap-2">
        <div className="space-y-0.5 min-w-0">
          <span className="text-[10px] uppercase tracking-wide text-[color:var(--muted-foreground)]">
            Vendor hardware store ({packs.length})
          </span>
          <p className="text-[10px] text-[color:var(--muted-foreground)]">
            Subscribe shows the pack in the Hardware catalog tab. Unsubscribe hides it for your org (JSON stays on
            server).
          </p>
        </div>
        <button
          type="button"
          onClick={() => void handleSync()}
          disabled={summary.isFetching}
          className="inline-flex shrink-0 items-center gap-1 rounded-md bg-sky-500/10 px-2 py-1 text-[10px] font-medium text-sky-700 dark:text-sky-300 hover:bg-sky-500/20 disabled:opacity-50"
        >
          <ArrowPathIcon className={`size-3.5 ${summary.isFetching ? 'animate-spin' : ''}`} />
          Refresh
        </button>
      </div>
      {summary.isError && (
        <p className="text-[10px] text-red-600">Could not load vendor packs. Check you are signed in.</p>
      )}
      <ul className="space-y-1.5">
        {packs.map((p) => {
          const sub = p.subscribed;
          return (
            <li
              key={p.file}
              className="rounded-md border border-[color:var(--border)] bg-[color:var(--card)] p-2"
            >
              <div className="flex items-start justify-between gap-2">
                <div className="min-w-0 flex gap-2">
                  <div
                    className="mt-0.5 flex size-8 shrink-0 items-center justify-center rounded-md border border-[color:var(--border)] bg-[color:var(--muted)] text-[11px] font-semibold text-[color:var(--foreground)]"
                    title={p.vendor}
                  >
                    {vendorInitial(p.vendor)}
                  </div>
                  <div className="min-w-0">
                    <div className="flex items-center gap-1.5 flex-wrap">
                      <BuildingStorefrontIcon className="size-3.5 text-[color:var(--muted-foreground)]" />
                      <span className="truncate text-[11px] font-medium">{p.vendor}</span>
                      {p.updateAvailable ? (
                        <span className="rounded bg-amber-500/15 px-1.5 py-0.5 text-[9px] font-semibold uppercase tracking-wide text-amber-800 dark:text-amber-200">
                          Update available
                        </span>
                      ) : null}
                    </div>
                    <div className="mt-0.5 truncate text-[10px] text-[color:var(--muted-foreground)]">
                      {p.itemCount} SKU · {p.file}
                      {p.updated ? ` · pack ${p.updated}` : ''}
                      {p.registryRemoteVersion
                        ? ` · registry ${p.registryRemoteVersion}${p.orgAppliedVersion ? ` → applied ${p.orgAppliedVersion}` : ''}`
                        : ''}
                    </div>
                    <p className="mt-0.5 text-[10px] text-[color:var(--muted-foreground)]">
                      Server sync {formatRelative(summary.dataUpdatedAt)}
                    </p>
                  </div>
                </div>
                <div className="flex flex-col items-end gap-1 shrink-0">
                  {sub ? (
                    <button
                      type="button"
                      disabled={visibility.isPending}
                      onClick={() => setSubscribed(p.file, false, p.vendor)}
                      className="inline-flex items-center gap-1 rounded-md border border-[color:var(--border)] px-2 py-1 text-[10px] hover:bg-[color:var(--muted)] disabled:opacity-50"
                    >
                      <CheckCircleIcon className="size-3.5 text-emerald-600" />
                      Unsubscribe
                    </button>
                  ) : (
                    <button
                      type="button"
                      disabled={visibility.isPending}
                      onClick={() => setSubscribed(p.file, true, p.vendor)}
                      className="inline-flex items-center gap-1 rounded-md bg-[color:var(--primary)] px-2 py-1 text-[10px] font-medium text-[color:var(--primary-foreground)] disabled:opacity-50"
                    >
                      <PlusCircleIcon className="size-3.5" />
                      Subscribe
                    </button>
                  )}
                </div>
              </div>
            </li>
          );
        })}
      </ul>
    </div>
  );
}
