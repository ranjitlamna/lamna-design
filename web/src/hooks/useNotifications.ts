import { useEffect } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { designApi } from '../lib/api';

export interface NotificationItem {
  id: string;
  kind: string;
  title: string;
  body: string | null;
  href: string | null;
  readAt: string | null;
  createdAt: string;
  meta: unknown;
}

export interface NotificationsResponse {
  items: NotificationItem[];
  unread: number;
}

/**
 * Polled notification feed. We don't push via websocket so the bell can work
 * even when the realtime socket is disabled (e.g. server worker pods).
 */
export function useNotifications(opts: { enabled?: boolean; intervalMs?: number; limit?: number } = {}) {
  const qc = useQueryClient();
  const limit = opts.limit ?? 30;
  const q = useQuery({
    queryKey: ['notifications', limit],
    enabled: opts.enabled ?? true,
    queryFn: async () => {
      const res = await designApi.get<NotificationsResponse>('/notifications', {
        params: { limit },
      });
      return res.data;
    },
    refetchInterval: opts.intervalMs ?? 25_000,
    staleTime: 10_000,
  });

  useEffect(() => {
    const onVis = () => {
      if (document.visibilityState === 'visible') {
        void qc.invalidateQueries({ predicate: (q) => q.queryKey[0] === 'notifications' });
      }
    };
    document.addEventListener('visibilitychange', onVis);
    window.addEventListener('focus', onVis);
    return () => {
      document.removeEventListener('visibilitychange', onVis);
      window.removeEventListener('focus', onVis);
    };
  }, [qc]);

  return q;
}

export function useMarkNotificationsRead() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: async (ids: string[] | 'all') => {
      const res = await designApi.post<{ updated: number }>('/notifications/read', { ids });
      return res.data.updated;
    },
    onSuccess: () => {
      void qc.invalidateQueries({ predicate: (q) => q.queryKey[0] === 'notifications' });
    },
  });
}
