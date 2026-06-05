import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { designApi } from '../lib/api';

export type VendorPackSummary = {
  file: string;
  vendor: string;
  itemCount: number;
  updated: string | null;
  subscribed: boolean;
  /** BI-C2 — verified remote manifest version (when registry sync succeeded). */
  registryRemoteVersion?: string | null;
  orgAppliedVersion?: string | null;
  updateAvailable?: boolean;
};

export type VendorHardwareStoreSummary = {
  packs: VendorPackSummary[];
  pinned: boolean;
};

export function useVendorHardwareStoreSummary() {
  return useQuery({
    queryKey: ['vendor-hardware-store'],
    queryFn: async () => {
      const res = await designApi.get<VendorHardwareStoreSummary>('/vendor-hardware/store-summary');
      return res.data;
    },
    staleTime: 30_000,
  });
}

export function useVendorPackVisibility() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: async (body: { packFile: string; subscribed: boolean }) => {
      const res = await designApi.post<{ ok: boolean }>('/vendor-hardware/pack-visibility', body);
      return res.data;
    },
    onSuccess: () => {
      void qc.invalidateQueries({ queryKey: ['vendor-hardware-store'] });
      void qc.invalidateQueries({ queryKey: ['catalog'] });
    },
  });
}
