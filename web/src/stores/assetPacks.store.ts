import { create } from 'zustand';
import { persist, createJSONStorage } from 'zustand/middleware';
import { ASSET_PACKS, findAssetPack, type AssetPack } from '@lamna/parametric';
import type { CatalogItem } from '@lamna/types';

/**
 * Asset-pack subscription store. v1 is purely client-side: subscribe just
 * marks the pack id and the catalog hook merges the pack's items in. When
 * the server-side `/v1/asset-packs` endpoint lands the same store can flip
 * to remote-backed without changing the call sites.
 */
interface AssetPacksState {
  subscribed: string[];
  subscribe: (packId: string) => void;
  unsubscribe: (packId: string) => void;
  isSubscribed: (packId: string) => boolean;
  resolveItems: () => CatalogItem[];
}

export const useAssetPacksStore = create<AssetPacksState>()(
  persist(
    (set, get) => ({
      subscribed: [],
      subscribe: (packId) =>
        set((s) =>
          s.subscribed.includes(packId) ? s : { subscribed: [...s.subscribed, packId] }
        ),
      unsubscribe: (packId) =>
        set((s) => ({ subscribed: s.subscribed.filter((id) => id !== packId) })),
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

export const ASSET_PACKS_LIST: AssetPack[] = ASSET_PACKS;
