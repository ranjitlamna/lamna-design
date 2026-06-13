import { create } from 'zustand';
import { persist, createJSONStorage } from 'zustand/middleware';
import { ASSET_PACKS, findAssetPack, type AssetPack } from '@lamna/parametric';
import type { CatalogItem } from '@lamna/types';
import { designApi } from '../lib/api';

export interface AssetPackSummary {
  id: string;
  name: string;
  vendor: string;
  description: string;
  category: string;
  itemCount: number;
  approxSizeMb?: number;
  subscribed: boolean;
  source?: 'builtin' | 'registry';
}

interface AssetPacksState {
  subscribed: string[];
  remoteList: AssetPackSummary[];
  subscribe: (packId: string) => void;
  unsubscribe: (packId: string) => void;
  setSubscribed: (ids: string[]) => void;
  setRemoteList: (items: AssetPackSummary[]) => void;
  isSubscribed: (packId: string) => boolean;
  resolveItems: () => CatalogItem[];
}

export const useAssetPacksStore = create<AssetPacksState>()(
  persist(
    (set, get) => ({
      subscribed: [],
      remoteList: [],
      subscribe: (packId) =>
        set((s) =>
          s.subscribed.includes(packId) ? s : { subscribed: [...s.subscribed, packId] }
        ),
      unsubscribe: (packId) =>
        set((s) => ({ subscribed: s.subscribed.filter((id) => id !== packId) })),
      setSubscribed: (ids) => set({ subscribed: ids }),
      setRemoteList: (items) => set({ remoteList: items }),
      isSubscribed: (packId) => get().subscribed.includes(packId),
      resolveItems: () => {
        const seen = new Set<string>();
        const out: CatalogItem[] = [];
        for (const id of get().subscribed) {
          const pack = findAssetPack(id);
          if (!pack) continue;
          for (const item of pack.items) {
            const iid = item.id;
            if (!iid || seen.has(iid)) continue;
            seen.add(iid);
            out.push(item);
          }
        }
        return out;
      },
    }),
    {
      name: 'lamna.assetPacks.v1',
      storage: createJSONStorage(() => localStorage),
      partialize: (s) => ({ subscribed: s.subscribed }),
    }
  )
);

/** Pull org subscriptions + pack catalog from server (Phase 3.4 deepen). */
export async function syncAssetPacksFromServer(): Promise<AssetPackSummary[]> {
  const res = await designApi.get<{ items?: AssetPackSummary[] }>('/asset-packs');
  const items = res.data.items ?? [];
  useAssetPacksStore.getState().setRemoteList(items);
  // Server is the source of truth — mirror even when empty so stale local
  // subscriptions (e.g. unsubscribed from another device) don't linger.
  const subscribed = items.filter((p) => p.subscribed).map((p) => p.id);
  useAssetPacksStore.getState().setSubscribed(subscribed);
  return items;
}

export async function subscribeAssetPackRemote(packId: string): Promise<void> {
  const res = await designApi.post<{ subscribed?: string[] }>(
    `/asset-packs/${encodeURIComponent(packId)}/subscribe`
  );
  if (res.data.subscribed) useAssetPacksStore.getState().setSubscribed(res.data.subscribed);
}

export async function unsubscribeAssetPackRemote(packId: string): Promise<void> {
  const res = await designApi.delete<{ subscribed?: string[] }>(
    `/asset-packs/${encodeURIComponent(packId)}/subscribe`
  );
  if (res.data.subscribed) useAssetPacksStore.getState().setSubscribed(res.data.subscribed);
}

export const ASSET_PACKS_LIST: AssetPack[] = ASSET_PACKS;
