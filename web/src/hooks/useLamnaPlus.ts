import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { designApi } from '../lib/api';

/**
 * React Query hooks for the lamna-design ↔ LamnaPlus cutlist bridge.
 *
 * The lamna-design server proxies LamnaPlus REST calls server-to-server (so the
 * client never has to juggle multiple bases for cross-system reads). All hooks
 * here therefore hit `/lamnaplus/*` and `/designs/:id/(push-cutlist|lamnaplus-link)`.
 */

export interface LpProject {
  id: number;
  name: string;
}
export interface LpSpace {
  id: number;
  name: string;
  spaceMasterId?: number | null;
}
export interface LpMaterial {
  id: number;
  name: string;
  thickness?: number | null;
  edgeBandingMasterId?: number | null;
  pricePerSqm?: number | null;
}
export interface LpMaterialMap {
  id: string;
  orgId: string;
  lamnaPlusProjectId: string;
  lamnaMaterialName: string;
  lpMaterialId: string;
  lpEdgeBandingMasterId: string | null;
}

export interface PushCutlistResult {
  pushed: boolean;
  rowCount: number;
  panelCount: number;
  unmappedMaterials: string[];
  lamnaPlusCutlistIds: string[];
  lamnaPlusSpaceId: string | null;
  lamnaPlusModuleId: string | null;
  lamnaPlusLastPushAt: string | null;
}

const keys = {
  projects: ['lp', 'projects'] as const,
  spaces: (projectId: number | null) => ['lp', 'spaces', projectId] as const,
  materials: (projectId: number | null) => ['lp', 'materials', projectId] as const,
  mappings: (projectId: number | null) => ['lp', 'mappings', projectId] as const,
};

export function useLpProjects(enabled = true) {
  return useQuery({
    queryKey: keys.projects,
    enabled,
    queryFn: async () => {
      const res = await designApi.get<{ items: LpProject[] }>('/lamnaplus/projects');
      return res.data.items;
    },
  });
}

export function useLpSpaces(projectId: number | null) {
  return useQuery({
    queryKey: keys.spaces(projectId),
    enabled: projectId != null,
    queryFn: async () => {
      const res = await designApi.get<{ items: LpSpace[] }>(
        `/lamnaplus/projects/${projectId}/spaces`
      );
      return res.data.items;
    },
  });
}

export function useLpMaterials(projectId: number | null) {
  return useQuery({
    queryKey: keys.materials(projectId),
    enabled: projectId != null,
    queryFn: async () => {
      const res = await designApi.get<{ items: LpMaterial[] }>(
        `/lamnaplus/projects/${projectId}/materials`
      );
      return res.data.items;
    },
  });
}

export function useLpMaterialMappings(projectId: number | null) {
  return useQuery({
    queryKey: keys.mappings(projectId),
    enabled: projectId != null,
    queryFn: async () => {
      const res = await designApi.get<{ items: LpMaterialMap[] }>(
        '/lamnaplus/material-mappings',
        { params: { lamnaPlusProjectId: projectId } }
      );
      return res.data.items;
    },
  });
}

export function useUpsertLpMaterialMapping() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: async (vars: {
      lamnaPlusProjectId: number;
      lamnaMaterialName: string;
      lpMaterialId: number;
      lpEdgeBandingMasterId?: number | null;
    }) => {
      const res = await designApi.put<LpMaterialMap>(
        '/lamnaplus/material-mappings',
        vars
      );
      return res.data;
    },
    onSuccess: (_data, vars) => {
      void qc.invalidateQueries({ queryKey: keys.mappings(vars.lamnaPlusProjectId) });
    },
  });
}

export function useLinkProjectToLamnaPlus(projectId: string) {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: async (lamnaPlusProjectId: number | null) => {
      const res = await designApi.put<{ id: string; lamnaPlusProjectId: string | null }>(
        `/projects/${projectId}/lamnaplus-link`,
        { lamnaPlusProjectId }
      );
      return res.data;
    },
    onSuccess: () => {
      void qc.invalidateQueries({ queryKey: ['projects'] });
    },
  });
}

export interface DesignLpLink {
  designId: string;
  projectId: string | null;
  project: {
    id: string;
    name: string;
    lamnaPlusProjectId: string | null;
  } | null;
  lamnaPlusSpaceId: string | null;
  lamnaPlusModuleId: string | null;
  lamnaPlusCutlistIds: string[];
  lamnaPlusLastPushAt: string | null;
}

export function useDesignLpLink(designId: string | null) {
  return useQuery({
    queryKey: ['design-lp-link', designId],
    enabled: !!designId,
    queryFn: async () => {
      const res = await designApi.get<DesignLpLink>(
        `/designs/${designId}/lamnaplus-link`
      );
      return res.data;
    },
  });
}

export function useLinkDesignToLamnaPlus(designId: string) {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: async (vars: {
      lamnaPlusSpaceId?: number | null;
      lamnaPlusModuleId?: number | null;
    }) => {
      const res = await designApi.put<{
        id: string;
        lamnaPlusSpaceId: string | null;
        lamnaPlusModuleId: string | null;
      }>(`/designs/${designId}/lamnaplus-link`, vars);
      return res.data;
    },
    onSuccess: () => {
      void qc.invalidateQueries({ queryKey: ['design-lp-link', designId] });
    },
  });
}

// ---------------------------------------------------------------------------
// Live-sync API surface (post-inversion). The legacy push hook below stays
// available behind a debug flag so we can re-trigger a full push manually.
// ---------------------------------------------------------------------------

export interface LpEdgeBandingMaster {
  id: number;
  name: string;
  notation?: string | null;
}

export interface LpDesignLinks {
  design: { id: string; lamnaPlusProjectId: string | null; lamnaPlusLastSyncAt: string | null } | null;
  spaceLinks: Array<{
    id: string;
    designId: string;
    roomId: string;
    floorId: string;
    lpSpaceId: string;
    lamnaPlusProjectId: string;
    nameKey: string;
  }>;
  moduleLinks: Array<{
    id: string;
    designId: string;
    roomId: string;
    moduleId: string;
    lpSpaceItemId: string;
    lpSpaceId: string;
    nameKey: string;
  }>;
  cutlistLinks: Array<{
    id: string;
    designId: string;
    moduleId: string;
    lpSpaceItemId: string;
    contentHash: string;
    lpCutlistIds: string;
    syncedAt: string;
  }>;
}

export interface LpSyncStatus {
  pending: number;
  failed: number;
  inflight: number;
  done24h: number;
  lastError: { kind: string; message: string; at: string } | null;
}

export interface LpHardware {
  id: number;
  name: string;
  category?: string | null;
  unit?: string | null;
  unitPrice?: number | null;
  vendor?: string | null;
}

export function useLpHardware(projectId: number | null) {
  return useQuery({
    queryKey: ['lp', 'hardware', projectId],
    enabled: projectId != null,
    staleTime: 60_000,
    queryFn: async () => {
      const res = await designApi.get<{ items: LpHardware[] }>(
        `/lamnaplus/projects/${projectId}/hardware`
      );
      return res.data.items;
    },
  });
}

export interface LpStockModule {
  id: number;
  name: string;
  width: number;
  height: number;
  depth: number;
  category?: string | null;
}

/**
 * Promote a local CatalogItem (designer-uploaded GLB) into LamnaPlus's
 * org-wide `StockModule` library. After promotion the item is visible to
 * everyone in the org and can be referenced from `Module.catalogItemId`.
 */
export function usePromoteCatalogToStockModule() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: async (input: {
      catalogItemId: string;
      lamnaPlusProjectId: number;
      category?: string;
      description?: string;
    }) => {
      const res = await designApi.post<{
        stockModule: LpStockModule;
        catalogItemId: string;
      }>('/lamnaplus/stock-modules/promote', input);
      return res.data;
    },
    onSuccess: () => {
      void qc.invalidateQueries({ queryKey: ['catalog'] });
    },
  });
}

/**
 * Attach optimizer / label / CNC artifact URLs to an LP cutlist row so the
 * shop floor can pull them straight from LamnaPlus instead of a separate
 * file share. URLs must already be served from a stable location.
 */
export function useSyncCutlistArtifacts() {
  return useMutation({
    mutationFn: async (input: {
      cutlistId: number;
      artifacts: Array<{ kind: string; url: string; filename?: string }>;
    }) => {
      const res = await designApi.post<{ ok: boolean; count: number }>(
        '/lamnaplus/cutlists/artifacts',
        input
      );
      return res.data;
    },
  });
}

export function useLpEdgeBandingMasters(projectId: number | null) {
  return useQuery({
    queryKey: ['lp', 'edge-banding-masters', projectId],
    enabled: projectId != null,
    queryFn: async () => {
      const res = await designApi.get<{ items: LpEdgeBandingMaster[] }>(
        `/lamnaplus/projects/${projectId}/edge-banding-masters`
      );
      return res.data.items;
    },
  });
}

export function useLpBoqSections(projectId: number | null) {
  return useQuery({
    queryKey: ['lp', 'boq-sections', projectId],
    enabled: projectId != null,
    staleTime: 60_000,
    queryFn: async () => {
      const res = await designApi.get<{
        items: Array<{
          id: number | string;
          name: string;
          key: string;
          totalValue: number;
          isCustom?: boolean;
          items: Array<{
            id: number;
            name: string;
            category: string;
            value: number;
            quantity: number;
            unit: string | null;
          }>;
        }>;
      }>(`/lamnaplus/projects/${projectId}/boq-sections`);
      return res.data.items;
    },
  });
}

export function useLpDesignLinks(designId: string | null) {
  return useQuery({
    queryKey: ['lp', 'design-links', designId],
    enabled: !!designId,
    queryFn: async () => {
      const res = await designApi.get<LpDesignLinks>(
        `/lamnaplus/designs/${designId}/links`
      );
      return res.data;
    },
  });
}

export function useLpSyncStatus(opts?: { refetchIntervalMs?: number }) {
  return useQuery({
    queryKey: ['lp', 'sync-status'],
    refetchInterval: opts?.refetchIntervalMs ?? 5_000,
    queryFn: async () => {
      const res = await designApi.get<LpSyncStatus>('/lamnaplus/sync/status');
      return res.data;
    },
  });
}

export function useLpRetryFailed() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: async () => {
      const res = await designApi.post<{ retried: number }>(
        '/lamnaplus/sync/retry-failed'
      );
      return res.data;
    },
    onSuccess: () => {
      void qc.invalidateQueries({ queryKey: ['lp', 'sync-status'] });
    },
  });
}

export function useLinkDesignToLpProject(designId: string) {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: async (lamnaPlusProjectId: number | null) => {
      const res = await designApi.put<{ id: string; lamnaPlusProjectId: string | null }>(
        `/lamnaplus/designs/${designId}/project-link`,
        { lamnaPlusProjectId }
      );
      return res.data;
    },
    onSuccess: () => {
      void qc.invalidateQueries({ queryKey: ['lp', 'design-links', designId] });
      void qc.invalidateQueries({ queryKey: ['design', designId] });
    },
  });
}

/** Inline material creation — used by the MaterialsPanel "+ New" dialog. */
export function useCreateLpMaterial() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: async (vars: {
      lamnaPlusProjectId: number;
      /** Legacy — parsed server-side when composite fields omitted. */
      name?: string;
      laminateName?: string;
      innerLaminateName?: string;
      woodType?: 'BWP' | 'HDHMR' | 'MDF' | 'PLY' | 'PB' | 'BLOCKBOARD' | 'PARTICLE';
      thickness?: number;
      edgeBandingMasterId?: number;
      category?: 'laminate' | 'inner' | 'wood' | 'edge_band' | 'other';
    }) => {
      const res = await designApi.post<{
        succeeded: boolean;
        outboxId?: string;
        resultIds?: string;
        error?: string;
      }>('/lamnaplus/materials', vars);
      return res.data;
    },
    onSuccess: (_data, vars) => {
      void qc.invalidateQueries({ queryKey: ['lp', 'materials', vars.lamnaPlusProjectId] });
    },
  });
}

// ---------------------------------------------------------------------------
// Low-level sync RPCs called by the live-sync engine (`useLiveSync`).
// ---------------------------------------------------------------------------

export interface SyncResult {
  succeeded: boolean;
  outboxId?: string;
  resultIds?: string;
  error?: string;
  skipped?: boolean;
  reason?: string;
}

export const lpSyncApi = {
  createSpace: async (vars: {
    designId: string;
    lamnaPlusProjectId: number;
    roomId: string;
    floorId?: string;
    name: string;
    spaceMasterId?: number;
  }): Promise<SyncResult> => {
    const res = await designApi.post<SyncResult>('/lamnaplus/spaces', vars);
    return res.data;
  },
  renameSpace: async (vars: {
    designId: string;
    lpSpaceId: number;
    name: string;
  }): Promise<SyncResult> => {
    const res = await designApi.put<SyncResult>(
      `/lamnaplus/spaces/${vars.lpSpaceId}`,
      vars
    );
    return res.data;
  },
  deleteSpace: async (vars: { designId: string; lpSpaceId: number }): Promise<SyncResult> => {
    const res = await designApi.delete<SyncResult>(
      `/lamnaplus/spaces/${vars.lpSpaceId}`,
      { params: { designId: vars.designId } }
    );
    return res.data;
  },
  createSpaceItem: async (vars: {
    designId: string;
    roomId: string;
    moduleId: string;
    lpSpaceId: number;
    name: string;
    description?: string;
  }): Promise<SyncResult> => {
    const res = await designApi.post<SyncResult>('/lamnaplus/space-items', vars);
    return res.data;
  },
  renameSpaceItem: async (vars: {
    designId: string;
    lpSpaceItemId: number;
    name: string;
  }): Promise<SyncResult> => {
    const res = await designApi.put<SyncResult>(
      `/lamnaplus/space-items/${vars.lpSpaceItemId}`,
      vars
    );
    return res.data;
  },
  deleteSpaceItem: async (vars: {
    designId: string;
    lpSpaceItemId: number;
  }): Promise<SyncResult> => {
    const res = await designApi.delete<SyncResult>(
      `/lamnaplus/space-items/${vars.lpSpaceItemId}`,
      { params: { designId: vars.designId } }
    );
    return res.data;
  },
  replaceCutlist: async (vars: {
    designId: string;
    moduleId: string;
    lamnaPlusProjectId: number;
    lpSpaceId: number;
    lpSpaceItemId: number;
    contentHash: string;
    panels: unknown[];
  }): Promise<SyncResult> => {
    const res = await designApi.post<SyncResult>('/lamnaplus/cutlist/replace', vars);
    return res.data;
  },
};

export function usePushDesignCutlist(designId: string) {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: async (vars?: {
      spaceId?: number;
      moduleId?: number | null;
      dryRun?: boolean;
    }) => {
      const res = await designApi.post<PushCutlistResult>(
        `/designs/${designId}/push-cutlist`,
        vars ?? {}
      );
      return res.data;
    },
    onSuccess: () => {
      void qc.invalidateQueries({ queryKey: ['design-lp-link', designId] });
    },
  });
}
