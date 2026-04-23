import { useState } from 'react';
import { toast } from 'sonner';
import {
  BuildingStorefrontIcon,
  ArrowPathIcon,
  CheckCircleIcon,
  PlusCircleIcon,
} from '@heroicons/react/24/outline';
import { VENDOR_CATALOGS, useVendorStoreStore } from '../../../stores/vendorStore.store';

const formatRelative = (ts: number | null) => {
  if (!ts) return 'never';
  const diff = Date.now() - ts;
  if (diff < 60_000) return 'just now';
  if (diff < 60 * 60_000) return `${Math.floor(diff / 60_000)} min ago`;
  if (diff < 24 * 60 * 60_000) return `${Math.floor(diff / (60 * 60_000))} h ago`;
  return new Date(ts).toLocaleDateString();
};

/**
 * Vendor-store browser. Lists curated vendor catalogs (laminates, hardware,
 * appliances). Subscribing tracks the relationship locally; the Sync button
 * stamps `lastSyncedAt` so designers can see when a catalog was last
 * refreshed (today: stub. v2: hits `/v1/vendor-store/...`).
 */
export function VendorStorePanel() {
  const subscribed = useVendorStoreStore((s) => s.subscribed);
  const subscribe = useVendorStoreStore((s) => s.subscribe);
  const unsubscribe = useVendorStoreStore((s) => s.unsubscribe);
  const markSynced = useVendorStoreStore((s) => s.markSynced);
  const [syncingId, setSyncingId] = useState<string | null>(null);

  const handleSync = async (id: string, name: string) => {
    setSyncingId(id);
    await new Promise((r) => setTimeout(r, 600));
    markSynced(id);
    setSyncingId(null);
    toast.success(`Synced ${name}`);
  };

  return (
    <div className="flex flex-col gap-2 p-2 text-[11px]">
      <div className="space-y-0.5">
        <span className="text-[10px] uppercase tracking-wide text-[color:var(--muted-foreground)]">
          Vendor store ({VENDOR_CATALOGS.length})
        </span>
        <p className="text-[10px] text-[color:var(--muted-foreground)]">
          Subscribe to vendor catalogs (laminates, hardware, appliances). Sync
          pulls the latest SKU list.
        </p>
      </div>
      <ul className="space-y-1.5">
        {VENDOR_CATALOGS.map((cat) => {
          const sub = subscribed[cat.id];
          const isSyncing = syncingId === cat.id;
          return (
            <li
              key={cat.id}
              className="rounded-md border border-[color:var(--border)] bg-[color:var(--card)] p-2"
            >
              <div className="flex items-start justify-between gap-2">
                <div className="min-w-0">
                  <div className="flex items-center gap-1.5">
                    <BuildingStorefrontIcon className="size-3.5 text-[color:var(--muted-foreground)]" />
                    <span className="truncate text-[11px] font-medium">{cat.name}</span>
                    <span className="rounded bg-[color:var(--muted)] px-1 py-px text-[9px] uppercase tracking-wider text-[color:var(--muted-foreground)]">
                      {cat.category}
                    </span>
                  </div>
                  <div className="mt-0.5 truncate text-[10px] text-[color:var(--muted-foreground)]">
                    {cat.vendor} · {cat.itemCount} SKU
                    {sub ? ` · last synced ${formatRelative(sub.lastSyncedAt)}` : ''}
                  </div>
                  <p className="mt-1 text-[10px] leading-tight text-[color:var(--muted-foreground)]">
                    {cat.description}
                  </p>
                </div>
                <div className="flex flex-col items-end gap-1">
                  {sub ? (
                    <>
                      <button
                        type="button"
                        onClick={() => handleSync(cat.id, cat.name)}
                        disabled={isSyncing}
                        className="inline-flex items-center gap-1 rounded-md bg-sky-500/10 px-2 py-1 text-[10px] font-medium text-sky-700 dark:text-sky-300 hover:bg-sky-500/20 disabled:opacity-50"
                      >
                        <ArrowPathIcon className={`size-3.5 ${isSyncing ? 'animate-spin' : ''}`} />
                        {isSyncing ? 'Syncing…' : 'Sync'}
                      </button>
                      <button
                        type="button"
                        onClick={() => {
                          unsubscribe(cat.id);
                          toast.message(`Unsubscribed from ${cat.name}`);
                        }}
                        className="inline-flex items-center gap-1 rounded-md border border-[color:var(--border)] px-2 py-1 text-[10px] hover:bg-[color:var(--muted)]"
                      >
                        <CheckCircleIcon className="size-3.5 text-emerald-600" />
                        Subscribed
                      </button>
                    </>
                  ) : (
                    <button
                      type="button"
                      onClick={() => {
                        subscribe(cat.id);
                        toast.success(`Subscribed to ${cat.name}`);
                      }}
                      className="inline-flex items-center gap-1 rounded-md bg-[color:var(--primary)] px-2 py-1 text-[10px] font-medium text-[color:var(--primary-foreground)]"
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
