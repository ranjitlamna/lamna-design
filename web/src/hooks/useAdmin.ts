import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { designApi } from '../lib/api';

export interface AdminOverview {
  orgId: string;
  counts: {
    users: number;
    projects: number;
    designs: number;
    customModules: number;
    renderJobs: number;
    workOrders: number;
  };
  renderCredits: number;
  panelsProcessed: number;
  renderJobsByStatus: Record<string, number>;
  workOrdersByStatus: Record<string, number>;
}

export interface AuditEntry {
  id: string;
  action: string;
  subjectType: string;
  subjectId: string;
  actorId: string;
  meta?: Record<string, unknown>;
  createdAt: string;
}

export interface AdminUser {
  id: string;
  email?: string | null;
  fullName?: string | null;
  roles: string[];
  createdAt: string;
}

export function useAdminOverview() {
  return useQuery({
    queryKey: ['admin-overview'],
    queryFn: async () => {
      const res = await designApi.get<AdminOverview>('/admin/overview');
      return res.data;
    },
    staleTime: 30_000,
  });
}

export function useAdminAudit(filter?: { action?: string; subjectType?: string }) {
  return useQuery({
    queryKey: ['admin-audit', filter],
    queryFn: async () => {
      const res = await designApi.get<{ items: AuditEntry[]; nextCursor?: string }>('/admin/audit', {
        params: { ...filter, limit: 100 },
      });
      return res.data;
    },
    staleTime: 15_000,
  });
}

export function useAdminUsers() {
  return useQuery({
    queryKey: ['admin-users'],
    queryFn: async () => {
      const res = await designApi.get<{ items: AdminUser[] }>('/admin/users');
      return res.data.items;
    },
    staleTime: 60_000,
  });
}

export function useGrantRenderCredits() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: async (input: { amount: number; note?: string }) => {
      const res = await designApi.post<{ balance: number }>('/admin/render-credits/grant', input);
      return res.data;
    },
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: ['admin-overview'] });
      qc.invalidateQueries({ queryKey: ['render-credits'] });
    },
  });
}

export interface OutboxFailedRow {
  id: string;
  kind: string;
  status: string;
  attempts: number;
  lastError: string | null;
  createdAt: string;
  nextAttemptAt: string;
}

export interface AdminLpSync {
  counts: Record<string, Record<string, number>>;
  recentFailed: OutboxFailedRow[];
}

export interface OrgSettingsPayload {
  defaultCatalogChannel?: string | null;
  defaultCatalogRegion?: string | null;
  pinnedVendorHardware?: Array<{ vendor: string; file: string; updated?: string }>;
  catalogChannelOptions?: string[];
  catalogRegionOptions?: string[];
}

export function useAdminOrgSettings() {
  return useQuery({
    queryKey: ['admin-org-settings'],
    queryFn: async () => {
      const res = await designApi.get<{ orgSettings: OrgSettingsPayload }>('/admin/org-settings');
      return res.data.orgSettings;
    },
    staleTime: 30_000,
  });
}

export interface ProjectHubRow {
  id: string;
  name: string;
  lamnaPlusProjectId: string | null;
  designCount: number;
  createdAt: string;
  updatedAt: string;
}

export function useAdminProjectHub() {
  return useQuery({
    queryKey: ['admin-project-hub'],
    queryFn: async () => {
      const res = await designApi.get<{ items: ProjectHubRow[] }>('/admin/project-hub');
      return res.data.items;
    },
    staleTime: 30_000,
  });
}

export function usePatchAdminOrgSettings() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: async (body: Partial<OrgSettingsPayload>) => {
      const res = await designApi.patch<{ orgSettings: OrgSettingsPayload }>('/admin/org-settings', body);
      return res.data.orgSettings;
    },
    onSuccess: () => qc.invalidateQueries({ queryKey: ['admin-org-settings'] }),
  });
}

export interface WebhookRow {
  id: string;
  url: string;
  events: string[];
  enabled: boolean;
  createdAt: string;
  updatedAt: string;
}

export function useAdminWebhooks() {
  return useQuery({
    queryKey: ['admin-webhooks'],
    queryFn: async () => {
      const res = await designApi.get<{ items: WebhookRow[] }>('/admin/webhooks');
      return res.data.items;
    },
    staleTime: 15_000,
  });
}

export function useCreateWebhook() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: async (input: { url: string; events: string[] }) => {
      const res = await designApi.post<{ id: string; secret: string; hint?: string }>(
        '/admin/webhooks',
        input
      );
      return res.data;
    },
    onSuccess: () => qc.invalidateQueries({ queryKey: ['admin-webhooks'] }),
  });
}

export function usePatchWebhook() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: async (input: { id: string; enabled?: boolean; url?: string; events?: string[] }) => {
      await designApi.patch(`/admin/webhooks/${input.id}`, {
        ...(input.enabled !== undefined ? { enabled: input.enabled } : {}),
        ...(input.url !== undefined ? { url: input.url } : {}),
        ...(input.events !== undefined ? { events: input.events } : {}),
      });
    },
    onSuccess: () => qc.invalidateQueries({ queryKey: ['admin-webhooks'] }),
  });
}

export function useDeleteWebhook() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: async (id: string) => {
      await designApi.delete(`/admin/webhooks/${id}`);
    },
    onSuccess: () => qc.invalidateQueries({ queryKey: ['admin-webhooks'] }),
  });
}

export interface WebhookDeliveryRow {
  id: string;
  subscriptionId: string;
  webhookUrl: string;
  event: string;
  status: string;
  attempts: number;
  maxAttempts: number;
  httpStatus: number | null;
  lastError: string | null;
  responseSnippet: string | null;
  nextRetryAt: string | null;
  createdAt: string;
  updatedAt: string;
}

export function useAdminWebhookDeliveries(filter?: { subscriptionId?: string; status?: string }) {
  return useQuery({
    queryKey: ['admin-webhook-deliveries', filter],
    queryFn: async () => {
      const res = await designApi.get<{ items: WebhookDeliveryRow[] }>('/admin/webhook-deliveries', {
        params: { limit: 80, ...filter },
      });
      return res.data.items;
    },
    refetchInterval: 5_000,
  });
}

export function useRetryWebhookDelivery() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: async (id: string) => {
      await designApi.post(`/admin/webhook-deliveries/${id}/retry`);
    },
    onSuccess: () => qc.invalidateQueries({ queryKey: ['admin-webhook-deliveries'] }),
  });
}

export interface AdminCatalogItemRow {
  id: string;
  name: string;
  type: string;
  listPrice: number | null;
  catalogChannels: string[];
  catalogRegions: string[];
  channelPriceMatrix: Array<{ channel: string; region: string; price: number }>;
  defaultWidth: number;
  defaultHeight: number;
  defaultDepth: number;
  defaultThick: number;
  updatedAt: string;
}

export function useAdminCatalogItems() {
  return useQuery({
    queryKey: ['admin-catalog-items'],
    queryFn: async () => {
      const res = await designApi.get<{ items: AdminCatalogItemRow[] }>('/admin/catalog-items');
      return res.data.items;
    },
    staleTime: 15_000,
  });
}

export function usePatchCatalogItem() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: async (input: {
      id: string;
      listPrice?: number | null;
      catalogChannels?: string[] | null;
      catalogRegions?: string[] | null;
      channelPriceMatrix?: Array<{ channel: string; region: string; price: number }> | null;
    }) => {
      const { id, ...body } = input;
      const res = await designApi.patch(`/catalog/${id}`, body);
      return res.data;
    },
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: ['admin-catalog-items'] });
      qc.invalidateQueries({ queryKey: ['catalog'] });
    },
  });
}

export function useAdminLpSync() {
  return useQuery({
    queryKey: ['admin-lp-sync'],
    queryFn: async () => {
      const res = await designApi.get<AdminLpSync>('/admin/lamnaplus-sync');
      return res.data;
    },
    refetchInterval: 10_000,
  });
}
