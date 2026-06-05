import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { designApi } from '../lib/api';

export interface OrgBranding {
  displayName?: string;
  logoUrl?: string;
  faviconUrl?: string;
  primaryColor?: string;
  accentColor?: string;
  expiryNotice?: string;
  supportEmail?: string;
  tagline?: string;
  // Phase 12 — white-label theme tokens consumed by `BrandingProvider`.
  surfaceColor?: string;
  foregroundColor?: string;
  mutedForegroundColor?: string;
  borderColor?: string;
  dangerColor?: string;
  fontFamily?: string;
  productName?: string;
}

export function useBranding() {
  return useQuery({
    queryKey: ['branding'],
    queryFn: async () => {
      const res = await designApi.get<{ branding: OrgBranding }>('/branding');
      return res.data.branding;
    },
    staleTime: 60_000,
  });
}

export function useUpdateBranding() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: async (input: OrgBranding) => {
      const res = await designApi.put<{ branding: OrgBranding }>('/branding', input);
      return res.data.branding;
    },
    onSuccess: () => qc.invalidateQueries({ queryKey: ['branding'] }),
  });
}
