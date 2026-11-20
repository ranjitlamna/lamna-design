import { useInfiniteQuery, useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { designApi } from '../lib/api';
import type { ApiKeyPublic, DesignWipItem } from '@lamna/types';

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

/** T-B5 — cursor-paged audit log for admin UI (flatten with `pages.flatMap`). */
export function useAdminAuditInfinite(filter?: { action?: string; subjectType?: string }) {
  return useInfiniteQuery({
    queryKey: ['admin-audit-inf', filter],
    initialPageParam: undefined as string | undefined,
    queryFn: async ({ pageParam }) => {
      const res = await designApi.get<{ items: AuditEntry[]; nextCursor?: string }>('/admin/audit', {
        params: { ...filter, limit: 80, cursor: pageParam },
      });
      return res.data;
    },
    getNextPageParam: (last) => last.nextCursor ?? undefined,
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

export function useAdminProjectHubWip(days = 14) {
  return useQuery({
    queryKey: ['admin-project-hub-wip', days],
    queryFn: async () => {
      const res = await designApi.get<{ items: DesignWipItem[] }>('/admin/project-hub/wip', {
        params: { days },
      });
      return res.data.items;
    },
    staleTime: 8_000,
    refetchInterval: 8_000,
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
        params: { limit: 50, ...filter },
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
      /** BI-C4 — admin: promote personal custom-module SKU to org scope. */
      promotedToOrgCatalog?: boolean;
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

/** BI-C2 — signed remote vendor pack registry status (bundled vs cache vs org-applied). */
export type VendorRegistryPackRow = {
  packFile: string;
  vendor: string;
  bundledUpdated: string | null;
  registry: { version: string; checkedAt: string; lastError: string | null } | null;
  orgActive: { version: string; id: string } | null;
  updateAvailable: boolean;
};

export function useAdminVendorRegistryStatus() {
  return useQuery({
    queryKey: ['admin-vendor-registry'],
    queryFn: async () => {
      const res = await designApi.get<{ packs: VendorRegistryPackRow[] }>('/admin/vendor-registry/status');
      return res.data;
    },
    staleTime: 10_000,
  });
}

export function useAdminVendorRegistrySyncCache() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: async () => {
      const res = await designApi.post<{
        results: Array<{ packFile: string; status: string; version?: string; error?: string }>;
      }>('/admin/vendor-registry/sync-cache');
      return res.data;
    },
    onSuccess: () => {
      void qc.invalidateQueries({ queryKey: ['admin-vendor-registry'] });
      void qc.invalidateQueries({ queryKey: ['vendor-hardware-store'] });
    },
  });
}

export function useAdminVendorRegistryPull() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: async (packFile: string) => {
      const res = await designApi.post<{ ok: boolean; version: string; vendor: string }>(
        '/admin/vendor-registry/pull',
        { packFile }
      );
      return res.data;
    },
    onSuccess: () => {
      void qc.invalidateQueries({ queryKey: ['admin-vendor-registry'] });
      void qc.invalidateQueries({ queryKey: ['vendor-hardware-store'] });
      void qc.invalidateQueries({ queryKey: ['catalog'] });
    },
  });
}

/** BI-C3 — org-scoped sales channels (admin CRUD). */
export type AdminSalesChannelRow = {
  id: string;
  orgId: string;
  name: string;
  regionCode: string;
  currencyCode: string;
  slug: string;
  createdAt: Date | string;
  updatedAt: Date | string;
};

export function useAdminSalesChannels() {
  return useQuery({
    queryKey: ['admin-sales-channels'],
    queryFn: async () => {
      const res = await designApi.get<{ items: AdminSalesChannelRow[] }>('/admin/sales-channels');
      return res.data.items ?? [];
    },
    staleTime: 30_000,
  });
}

export function useCreateAdminSalesChannel() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: async (body: { name: string; regionCode: string; currencyCode: string; slug: string }) => {
      const res = await designApi.post<AdminSalesChannelRow>('/admin/sales-channels', body);
      return res.data;
    },
    onSuccess: () => {
      void qc.invalidateQueries({ queryKey: ['admin-sales-channels'] });
      void qc.invalidateQueries({ queryKey: ['org-sales-channels'] });
    },
  });
}

export function usePatchAdminSalesChannel() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: async (input: {
      id: string;
      name?: string;
      regionCode?: string;
      currencyCode?: string;
      slug?: string;
    }) => {
      const { id, ...body } = input;
      const res = await designApi.patch<AdminSalesChannelRow>(`/admin/sales-channels/${id}`, body);
      return res.data;
    },
    onSuccess: () => {
      void qc.invalidateQueries({ queryKey: ['admin-sales-channels'] });
      void qc.invalidateQueries({ queryKey: ['org-sales-channels'] });
    },
  });
}

export function useDeleteAdminSalesChannel() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: async (id: string) => {
      await designApi.delete(`/admin/sales-channels/${id}`);
    },
    onSuccess: () => {
      void qc.invalidateQueries({ queryKey: ['admin-sales-channels'] });
      void qc.invalidateQueries({ queryKey: ['org-sales-channels'] });
    },
  });
}

export function useAdminApiKeys() {
  return useQuery({
    queryKey: ['admin-api-keys'],
    queryFn: async () => {
      const res = await designApi.get<{ items: ApiKeyPublic[] }>('/admin/api-keys');
      return res.data.items;
    },
    staleTime: 15_000,
  });
}

export function useCreateAdminApiKey() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: async (input: { name: string; scopes?: Array<'*' | 'read' | 'write'> }) => {
      const res = await designApi.post<ApiKeyPublic>('/admin/api-keys', input);
      return res.data;
    },
    onSuccess: () => qc.invalidateQueries({ queryKey: ['admin-api-keys'] }),
  });
}

export function useRevokeAdminApiKey() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: async (id: string) => {
      const res = await designApi.post<ApiKeyPublic>(`/admin/api-keys/${id}/revoke`);
      return res.data;
    },
    onSuccess: () => qc.invalidateQueries({ queryKey: ['admin-api-keys'] }),
  });
}

export interface AdminBusinessUnit {
  id: string;
  orgId: string;
  name: string;
  slug: string;
}

export function useAdminBusinessUnits() {
  return useQuery({
    queryKey: ['admin-business-units'],
    queryFn: async () => {
      const res = await designApi.get<{ items: AdminBusinessUnit[] }>('/admin/business-units');
      return res.data.items;
    },
    staleTime: 15_000,
  });
}

export function useCreateAdminBusinessUnit() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: async (input: { name: string; slug?: string }) => {
      const res = await designApi.post<AdminBusinessUnit>('/admin/business-units', input);
      return res.data;
    },
    onSuccess: () => qc.invalidateQueries({ queryKey: ['admin-business-units'] }),
  });
}

export interface AdminOemPartner {
  id: string;
  name: string;
  machineSerial: string | null;
  status: string;
  notes: string | null;
}

export function useAdminOemPartners() {
  return useQuery({
    queryKey: ['admin-oem-partners'],
    queryFn: async () => {
      const res = await designApi.get<{ items: AdminOemPartner[] }>('/admin/oem-partners');
      return res.data.items;
    },
    staleTime: 15_000,
  });
}

export function useCreateAdminOemPartner() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: async (input: {
      name: string;
      machineSerial?: string;
      notes?: string;
      businessUnitId?: string;
    }) => {
      const res = await designApi.post<AdminOemPartner>('/admin/oem-partners', input);
      return res.data;
    },
    onSuccess: () => qc.invalidateQueries({ queryKey: ['admin-oem-partners'] }),
  });
}

export interface AdminRenderSla {
  sample: number;
  avgWaitMs: number;
  failed: number;
  inflight: number;
  maxInflight: number;
}

export function useAdminRenderSla() {
  return useQuery({
    queryKey: ['admin-render-sla'],
    queryFn: async () => {
      const res = await designApi.get<AdminRenderSla>('/admin/render-sla');
      return res.data;
    },
    staleTime: 15_000,
  });
}
