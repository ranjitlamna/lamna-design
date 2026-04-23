import { CubeTransparentIcon, CheckCircleIcon, PlusCircleIcon } from '@heroicons/react/24/outline';
import { toast } from 'sonner';
import { useQueryClient } from '@tanstack/react-query';
import { ASSET_PACKS_LIST, useAssetPacksStore } from '../../../stores/assetPacks.store';

/**
 * Asset-packs panel — browse and subscribe to GLB/decor asset bundles.
 *
 * v1 is purely client-side: subscribing merges the pack's `CatalogItem[]`
 * into `useCatalog` via `useAssetPacksStore`. The same UI will work
 * unchanged once the server-side `/v1/asset-packs` endpoint lands and the
 * store flips to remote-backed.
 */
export function AssetPacksPanel() {
  const subscribed = useAssetPacksStore((s) => s.subscribed);
  const subscribe = useAssetPacksStore((s) => s.subscribe);
  const unsubscribe = useAssetPacksStore((s) => s.unsubscribe);
  const qc = useQueryClient();

  const handleSubscribe = (id: string, name: string, count: number) => {
    subscribe(id);
    qc.invalidateQueries({ queryKey: ['catalog'] });
    toast.success(
      count > 0
        ? `Subscribed to ${name} (${count} item${count === 1 ? '' : 's'})`
        : `Subscribed to ${name} — items will arrive when the GLB pack ships`
    );
  };

  const handleUnsubscribe = (id: string, name: string) => {
    unsubscribe(id);
    qc.invalidateQueries({ queryKey: ['catalog'] });
    toast.message(`Unsubscribed from ${name}`);
  };

  return (
    <div className="flex flex-col gap-2 p-2 text-[11px]">
      <div className="space-y-0.5">
        <span className="text-[10px] uppercase tracking-wide text-[color:var(--muted-foreground)]">
          Asset packs ({ASSET_PACKS_LIST.length})
        </span>
        <p className="text-[10px] text-[color:var(--muted-foreground)]">
          Curated bundles of furniture / appliance / cabinet GLBs. Subscribe to
          merge a pack into your catalog.
        </p>
      </div>
      <ul className="space-y-1.5">
        {ASSET_PACKS_LIST.map((pack) => {
          const sub = subscribed.includes(pack.id);
          return (
            <li
              key={pack.id}
              className="rounded-md border border-[color:var(--border)] bg-[color:var(--card)] p-2"
            >
              <div className="flex items-start justify-between gap-2">
                <div className="min-w-0">
                  <div className="flex items-center gap-1.5">
                    <CubeTransparentIcon className="size-3.5 text-[color:var(--muted-foreground)]" />
                    <span className="truncate text-[11px] font-medium">{pack.name}</span>
                    <span className="rounded bg-[color:var(--muted)] px-1 py-px text-[9px] uppercase tracking-wider text-[color:var(--muted-foreground)]">
                      {pack.category}
                    </span>
                  </div>
                  <div className="mt-0.5 truncate text-[10px] text-[color:var(--muted-foreground)]">
                    {pack.vendor} · {pack.items.length} item{pack.items.length === 1 ? '' : 's'}
                    {pack.approxSizeMb ? ` · ~${pack.approxSizeMb} MB` : ''}
                  </div>
                  <p className="mt-1 text-[10px] leading-tight text-[color:var(--muted-foreground)]">
                    {pack.description}
                  </p>
                </div>
                {sub ? (
                  <button
                    type="button"
                    onClick={() => handleUnsubscribe(pack.id, pack.name)}
                    className="inline-flex items-center gap-1 rounded-md border border-emerald-500/40 bg-emerald-500/10 px-2 py-1 text-[10px] font-medium text-emerald-700 dark:text-emerald-300 hover:bg-emerald-500/20"
                  >
                    <CheckCircleIcon className="size-3.5" />
                    Subscribed
                  </button>
                ) : (
                  <button
                    type="button"
                    onClick={() => handleSubscribe(pack.id, pack.name, pack.items.length)}
                    className="inline-flex items-center gap-1 rounded-md bg-[color:var(--primary)] px-2 py-1 text-[10px] font-medium text-[color:var(--primary-foreground)]"
                  >
                    <PlusCircleIcon className="size-3.5" />
                    Subscribe
                  </button>
                )}
              </div>
            </li>
          );
        })}
      </ul>
    </div>
  );
}
