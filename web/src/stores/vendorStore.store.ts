import { create } from 'zustand';
import { persist, createJSONStorage } from 'zustand/middleware';

/**
 * Vendor-store subscription store. v1 ships as a client-only stub: each
 * vendor catalog is described inline below; subscribing flips the
 * `subscribed` set + records `lastSyncedAt`. v2 will hit
 * `/v1/vendor-store/...` and stream real material / hardware items in.
 */
export interface VendorCatalog {
  id: string;
  name: string;
  vendor: string;
  category: 'laminate' | 'veneer' | 'hardware' | 'appliance' | 'mixed';
  itemCount: number;
  description: string;
}

export const VENDOR_CATALOGS: VendorCatalog[] = [
  {
    id: 'vendor:greenply-laminates',
    name: 'Greenply · Laminate library',
    vendor: 'Greenply',
    category: 'laminate',
    itemCount: 220,
    description: 'High-pressure laminates with full SKU + edge-band mapping.',
  },
  {
    id: 'vendor:hettich-hardware',
    name: 'Hettich · Hinges + slides',
    vendor: 'Hettich',
    category: 'hardware',
    itemCount: 480,
    description: 'Concealed hinges, undermount slides, lift-up systems with CNC tags.',
  },
  {
    id: 'vendor:hafele-hardware',
    name: 'Häfele · Hardware essentials',
    vendor: 'Häfele',
    category: 'hardware',
    itemCount: 360,
    description: 'Hinges, drawer systems, handles, connectors. Indian SKUs.',
  },
  {
    id: 'vendor:bosch-appliances',
    name: 'Bosch · Built-in appliances',
    vendor: 'Bosch',
    category: 'appliance',
    itemCount: 90,
    description: 'Built-in ovens, hobs, hoods, dishwashers with cut-out specs.',
  },
];

interface VendorStoreState {
  subscribed: Record<string, { since: number; lastSyncedAt: number | null }>;
  subscribe: (id: string) => void;
  unsubscribe: (id: string) => void;
  markSynced: (id: string) => void;
  isSubscribed: (id: string) => boolean;
}

export const useVendorStoreStore = create<VendorStoreState>()(
  persist(
    (set, get) => ({
      subscribed: {},
      subscribe: (id) =>
        set((s) => ({
          subscribed: { ...s.subscribed, [id]: s.subscribed[id] ?? { since: Date.now(), lastSyncedAt: null } },
        })),
      unsubscribe: (id) =>
        set((s) => {
          const next = { ...s.subscribed };
          delete next[id];
          return { subscribed: next };
        }),
      markSynced: (id) =>
        set((s) => {
          const cur = s.subscribed[id];
          if (!cur) return s;
          return { subscribed: { ...s.subscribed, [id]: { ...cur, lastSyncedAt: Date.now() } } };
        }),
      isSubscribed: (id) => Boolean(get().subscribed[id]),
    }),
    {
      name: 'lamna.vendorStore.v1',
      storage: createJSONStorage(() => localStorage),
      partialize: (s) => ({ subscribed: s.subscribed }),
    }
  )
);
