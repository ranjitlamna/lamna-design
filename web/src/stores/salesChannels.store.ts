import { create } from 'zustand';
import { persist, createJSONStorage } from 'zustand/middleware';

/**
 * Sales-channels store: outbound destinations a designer can push a
 * design's preview / quote / cutlist to. v1 stub: each channel just
 * stores its config + an `enabled` toggle. v2 will actually fan out the
 * request via the server (`/v1/sales-channels/dispatch`).
 */
export type SalesChannelKind = 'whatsapp' | 'email' | 'public-link' | 'webhook';

export interface SalesChannelConfig {
  id: string;
  kind: SalesChannelKind;
  label: string;
  enabled: boolean;
  /** Channel-specific value: phone for whatsapp, email for email, URL for the rest. */
  target: string;
  /** Last successful dispatch (epoch ms). */
  lastDispatchedAt: number | null;
}

interface SalesChannelsState {
  channels: SalesChannelConfig[];
  add: (c: Omit<SalesChannelConfig, 'id' | 'lastDispatchedAt'>) => void;
  update: (id: string, patch: Partial<SalesChannelConfig>) => void;
  remove: (id: string) => void;
  markDispatched: (id: string) => void;
}

export const useSalesChannelsStore = create<SalesChannelsState>()(
  persist(
    (set) => ({
      channels: [],
      add: (c) =>
        set((s) => ({
          channels: [
            ...s.channels,
            {
              ...c,
              id: `ch_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 6)}`,
              lastDispatchedAt: null,
            },
          ],
        })),
      update: (id, patch) =>
        set((s) => ({
          channels: s.channels.map((c) => (c.id === id ? { ...c, ...patch } : c)),
        })),
      remove: (id) =>
        set((s) => ({ channels: s.channels.filter((c) => c.id !== id) })),
      markDispatched: (id) =>
        set((s) => ({
          channels: s.channels.map((c) =>
            c.id === id ? { ...c, lastDispatchedAt: Date.now() } : c
          ),
        })),
    }),
    {
      name: 'lamna.salesChannels.v1',
      storage: createJSONStorage(() => localStorage),
    }
  )
);
