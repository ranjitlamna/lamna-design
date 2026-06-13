import { CubeTransparentIcon, CheckCircleIcon, PlusCircleIcon } from '@heroicons/react/24/outline';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { toast } from 'sonner';
import {
  subscribeAssetPackRemote,
  syncAssetPacksFromServer,
  unsubscribeAssetPackRemote,
  useAssetPacksStore,
  type AssetPackSummary,
} from '../../../stores/assetPacks.store';

export function AssetPacksPanel() {
  const subscribed = useAssetPacksStore((s) => s.subscribed);
  const qc = useQueryClient();

  const packs = useQuery({
    queryKey: ['asset-packs'],
    queryFn: syncAssetPacksFromServer,
    staleTime: 60_000,
  });

  const list: AssetPackSummary[] = packs.data ?? [];

  const handleSubscribe = async (pack: AssetPackSummary) => {
    try {
      await subscribeAssetPackRemote(pack.id);
      qc.invalidateQueries({ queryKey: ['catalog'] });
      qc.invalidateQueries({ queryKey: ['asset-packs'] });
      toast.success(
        pack.itemCount > 0
          ? `Subscribed to ${pack.name} (${pack.itemCount} items)`
          : `Subscribed to ${pack.name}`
      );
    } catch {
      toast.error('Subscribe failed');
    }
  };

  const handleUnsubscribe = async (pack: AssetPackSummary) => {
    try {
      await unsubscribeAssetPackRemote(pack.id);
      qc.invalidateQueries({ queryKey: ['catalog'] });
      qc.invalidateQueries({ queryKey: ['asset-packs'] });
      toast.message(`Unsubscribed from ${pack.name}`);
    } catch {
      toast.error('Unsubscribe failed');
    }
  };

  return (
    <div className="flex flex-col gap-2 p-2 text-[11px]">
      <div className="space-y-0.5">
        <span className="text-[10px] uppercase tracking-wide text-[color:var(--muted-foreground)]">
          Asset packs ({list.length})
        </span>
        <p className="text-[10px] text-[color:var(--muted-foreground)]">
          Org subscriptions sync to server. Built-in packs merge into catalog immediately.
        </p>
      </div>
      {packs.isLoading ? (
        <p className="text-[10px] text-[color:var(--muted-foreground)]">Loading…</p>
      ) : (
        <ul className="space-y-1.5">
          {list.map((pack) => {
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
                      {pack.source === 'registry' ? (
                        <span className="text-[9px] text-blue-600">remote</span>
                      ) : null}
                    </div>
                    <div className="mt-0.5 truncate text-[10px] text-[color:var(--muted-foreground)]">
                      {pack.vendor} · {pack.itemCount} item{pack.itemCount === 1 ? '' : 's'}
                      {pack.approxSizeMb ? ` · ~${pack.approxSizeMb} MB` : ''}
                    </div>
                    <p className="mt-1 text-[10px] leading-tight text-[color:var(--muted-foreground)]">
                      {pack.description}
                    </p>
                  </div>
                  {sub ? (
                    <button
                      type="button"
                      onClick={() => void handleUnsubscribe(pack)}
                      className="inline-flex items-center gap-1 rounded-md border border-emerald-500/40 bg-emerald-500/10 px-2 py-1 text-[10px] font-medium text-emerald-700 dark:text-emerald-300 hover:bg-emerald-500/20"
                    >
                      <CheckCircleIcon className="size-3.5" />
                      Subscribed
                    </button>
                  ) : (
                    <button
                      type="button"
                      onClick={() => void handleSubscribe(pack)}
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
      )}
    </div>
  );
}
