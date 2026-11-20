import { useMutation } from '@tanstack/react-query';
import { designApi } from '../lib/api';

export interface ShareToken {
  token: string;
  designId: string;
  scope: 'preview' | 'ar' | 'tour';
}

export function useCreateShareToken() {
  return useMutation({
    mutationFn: async (input: {
      designId: string;
      scope?: 'preview' | 'ar' | 'tour';
      tourId?: string;
      ttlSeconds?: number;
    }) => {
      const res = await designApi.post<ShareToken>(`/share/designs/${input.designId}`, {
        scope: input.scope ?? 'ar',
        ttlSeconds: input.ttlSeconds,
        ...(input.scope === 'tour' && input.tourId ? { tourId: input.tourId } : {}),
      });
      return res.data;
    },
  });
}

export function useRevokeShareToken() {
  return useMutation({
    mutationFn: async (input: { designId: string; token: string }) => {
      await designApi.post(`/share/designs/${input.designId}/revoke`, { token: input.token });
    },
  });
}

/** Build the externally-visible /share URL, with override via VITE_PUBLIC_BASE_URL. */
export function buildShareUrl(token: ShareToken): string {
  const base = (import.meta.env.VITE_PUBLIC_BASE_URL ?? window.location.origin).replace(/\/$/, '');
  return `${base}/share/${token.designId}?t=${encodeURIComponent(token.token)}`;
}

/** Public quote / e-sign URL (C5). */
export function buildQuoteShareUrl(token: ShareToken): string {
  const base = (import.meta.env.VITE_PUBLIC_BASE_URL ?? window.location.origin).replace(/\/$/, '');
  return `${base}/share/${token.designId}/quote?t=${encodeURIComponent(token.token)}`;
}
export function buildViewUrl(token: ShareToken): string {
  const base = (import.meta.env.VITE_PUBLIC_BASE_URL ?? window.location.origin).replace(/\/$/, '');
  return `${base}/view/${token.designId}?t=${encodeURIComponent(token.token)}`;
}

/** Public fullscreen tour player — token must have been minted with `scope: 'tour'`. */
export function buildTourShareUrl(token: ShareToken, tourId: string): string {
  const base = (import.meta.env.VITE_PUBLIC_BASE_URL ?? window.location.origin).replace(/\/$/, '');
  return `${base}/share/${token.designId}/tour/${encodeURIComponent(tourId)}?t=${encodeURIComponent(token.token)}`;
}
