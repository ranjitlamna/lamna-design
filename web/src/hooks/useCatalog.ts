import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { designApi } from '../lib/api';
import { prepareCatalogModelFile } from '../lib/catalogModelUpload';
import type { CatalogItem } from '@lamna/types';

function enc(s: string): string {
  return encodeURIComponent(s).replace(/%/g, '_');
}

/** Merge bundled Hettich/Blum/… JSON into the Hardware catalog tab (Infurnia-style vendor store). */
function vendorFlatToCatalog(
  flat: Array<Record<string, unknown> & { sku: string; name: string; vendor: string; packFile?: string }>
): CatalogItem[] {
  return flat.map((it) => {
    const cat =
      typeof it.category === 'string'
        ? `vendor-${String(it.category).toLowerCase().replace(/\s+/g, '-')}`
        : 'vendor-hardware';
    const bits = [typeof it.url === 'string' ? it.url : '', it.packFile ? `pack:${it.packFile}` : '', it.priceInr != null ? `₹${it.priceInr}` : '']
      .filter(Boolean)
      .join(' · ');
    return {
      id: `vendor:${enc(String(it.vendor))}:${enc(String(it.sku))}`,
      type: 'open',
      name: `${it.vendor} · ${it.name}`,
      domain: 'hardware',
      skuCode: String(it.sku),
      ...(bits ? { description: bits.slice(0, 8000) } : {}),
      defaultWidth: 100,
      defaultHeight: 50,
      defaultDepth: 50,
      defaultThick: 1,
      defaultShelves: 0,
      defaultDrawers: 0,
      category: cat,
    } satisfies CatalogItem;
  });
}
import type { CatalogGroup, CatalogTaxonomyOverlay } from '@lamna/parametric';
import { useAssetPacksStore } from '../stores/assetPacks.store';
import { useWorkspaceStore } from '../stores/workspace.store';

const BUILT_INS: CatalogItem[] = [
  {
    id: 'built-in:base-600',
    type: 'base',
    name: 'Base Unit',
    defaultWidth: 600,
    defaultHeight: 720,
    defaultDepth: 580,
    defaultThick: 18,
    defaultShelves: 1,
    defaultDrawers: 2,
    /** Demo A6.1 — front edge gets a PVC band at drop time (after kitchen prefs). */
    defaultEdgeBands: { front: 'pvc-2mm' },
  },
  { id: 'built-in:wall-600', type: 'wall', name: 'Wall Unit', defaultWidth: 600, defaultHeight: 720, defaultDepth: 350, defaultThick: 18, defaultShelves: 2, defaultDrawers: 0 },
  { id: 'built-in:corner-900', type: 'corner', name: 'Corner Unit', defaultWidth: 900, defaultHeight: 720, defaultDepth: 580, defaultThick: 18, defaultShelves: 1, defaultDrawers: 1 },
  { id: 'built-in:open-600', type: 'open', name: 'Open Unit', defaultWidth: 600, defaultHeight: 720, defaultDepth: 350, defaultThick: 18, defaultShelves: 3, defaultDrawers: 0 },
];

/**
 * @param domain — When set (e.g. from the active catalog tab), only that
 *   Infurnia-style domain is fetched from the server. Omit for full merge
 *   (3D preview, taxonomy in-use checks).
 */
export function useCatalog(domain?: string) {
  // Subscribe to the asset-pack store so adding/removing a pack triggers a
  // rerender + refetch (we read it inside `queryFn` via getState too).
  const subscribed = useAssetPacksStore((s) => s.subscribed);
  const catalogChannel = useWorkspaceStore((s) => s.catalogChannel);
  const catalogRegion = useWorkspaceStore((s) => s.catalogRegion);
  return useQuery({
    queryKey: ['catalog', subscribed, catalogChannel, catalogRegion, domain ?? ''],
    staleTime: 5 * 60_000,
    queryFn: async (): Promise<CatalogItem[]> => {
      const packItems = useAssetPacksStore.getState().resolveItems();
      const includeClientModuleSeeds = !domain || domain === 'module';
      try {
        const params: Record<string, string> = {};
        if (catalogChannel.trim()) params.channel = catalogChannel.trim();
        if (catalogRegion.trim()) params.region = catalogRegion.trim();
        if (domain) params.domain = domain;
        const res = await designApi.get<{ items: (CatalogItem & { id?: string })[] }>(
          '/catalog',
          { params }
        );
        const remote = res.data.items;
        if (domain === 'hardware') {
          try {
            const vh = await designApi.get<{
              items: Array<Record<string, unknown> & { sku: string; name: string; vendor: string; packFile?: string }>;
            }>('/vendor-hardware/flat');
            const vendorItems = vendorFlatToCatalog(vh.data.items ?? []);
            return [...vendorItems, ...remote];
          } catch {
            return remote;
          }
        }
        if (!includeClientModuleSeeds) return remote;
        return [...BUILT_INS, ...packItems, ...remote];
      } catch {
        if (domain === 'hardware') {
          try {
            const vh = await designApi.get<{
              items: Array<Record<string, unknown> & { sku: string; name: string; vendor: string; packFile?: string }>;
            }>('/vendor-hardware/flat');
            return vendorFlatToCatalog(vh.data.items ?? []);
          } catch {
            return [];
          }
        }
        if (!includeClientModuleSeeds) return [];
        return [...BUILT_INS, ...packItems];
      }
    },
  });
}

export type CatalogTaxonomyResponse = {
  overlay: CatalogTaxonomyOverlay | null;
  taxonomy: CatalogGroup[];
  categoryLabels: Record<string, string>;
};

export type CatalogBrandRow = { id: string; slug: string; name: string; logoUrl?: string | null };

export function useCatalogBrands() {
  return useQuery({
    queryKey: ['catalog-brands'],
    staleTime: 60_000,
    queryFn: async (): Promise<CatalogBrandRow[]> => {
      const res = await designApi.get<{ items: CatalogBrandRow[] }>('/catalog/brands');
      return res.data.items ?? [];
    },
  });
}

export function useCatalogTaxonomy() {
  return useQuery({
    queryKey: ['catalog-taxonomy'],
    staleTime: 60_000,
    queryFn: async (): Promise<CatalogTaxonomyResponse> => {
      const res = await designApi.get<CatalogTaxonomyResponse>('/catalog/taxonomy');
      return res.data;
    },
  });
}

export function usePutCatalogTaxonomy() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: async (body: CatalogTaxonomyOverlay) => {
      const res = await designApi.put<CatalogTaxonomyResponse>('/catalog/taxonomy', body);
      return res.data;
    },
    onSuccess: (data) => {
      qc.setQueryData(['catalog-taxonomy'], data);
      void qc.invalidateQueries({ queryKey: ['catalog-taxonomy'] });
    },
  });
}

export function useHiddenBuiltIns() {
  return useQuery({
    queryKey: ['catalog-hidden-builtins'],
    staleTime: 60_000,
    queryFn: async (): Promise<string[]> => {
      try {
        const res = await designApi.get<{ ids: string[] }>('/catalog/hidden-builtins');
        return res.data.ids ?? [];
      } catch {
        return [];
      }
    },
  });
}

export function usePutHiddenBuiltIns() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: async (ids: string[]) => {
      const res = await designApi.put<{ ids: string[] }>('/catalog/hidden-builtins', {
        ids: Array.from(new Set(ids)),
      });
      return res.data.ids ?? [];
    },
    onSuccess: (ids) => {
      qc.setQueryData(['catalog-hidden-builtins'], ids);
      void qc.invalidateQueries({ queryKey: ['catalog-hidden-builtins'] });
      void qc.invalidateQueries({ queryKey: ['catalog'] });
    },
  });
}

export function useDeleteCatalogItem() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: async (id: string) => {
      await designApi.delete(`/catalog/${id}`);
    },
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: ['catalog'] });
    },
  });
}

export function useUploadCatalogItem() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: async (input: {
      name: string;
      type: CatalogItem['type'];
      defaultWidth: number;
      defaultHeight: number;
      defaultDepth: number;
      defaultThick: number;
      defaultShelves?: number;
      defaultDrawers?: number;
      file?: File;
      /** JSON string `{ defaultFaceFinish?, defaultEdgeBands? }` for A6.1 drop merge. */
      placementDefaults?: string;
      /** Leaf category slug (must exist in merged org taxonomy for filtering). */
      category?: string;
      domain?: string;
      brandId?: string;
      skuCode?: string;
      description?: string;
      catalogGroupSlug?: string;
      sortOrder?: number;
    }) => {
      const modelFile = input.file ? await prepareCatalogModelFile(input.file) : undefined;
      const fd = new FormData();
      fd.append('name', input.name);
      fd.append('type', input.type);
      fd.append('defaultWidth', String(input.defaultWidth));
      fd.append('defaultHeight', String(input.defaultHeight));
      fd.append('defaultDepth', String(input.defaultDepth));
      fd.append('defaultThick', String(input.defaultThick));
      fd.append('defaultShelves', String(input.defaultShelves ?? 0));
      fd.append('defaultDrawers', String(input.defaultDrawers ?? 0));
      if (input.placementDefaults) fd.append('placementDefaults', input.placementDefaults);
      if (input.category?.trim()) fd.append('category', input.category.trim());
      if (input.domain?.trim()) fd.append('domain', input.domain.trim());
      if (input.brandId?.trim()) fd.append('brandId', input.brandId.trim());
      if (input.skuCode?.trim()) fd.append('skuCode', input.skuCode.trim());
      if (input.description?.trim()) fd.append('description', input.description.trim());
      if (input.catalogGroupSlug?.trim()) fd.append('catalogGroupSlug', input.catalogGroupSlug.trim());
      if (input.sortOrder !== undefined) fd.append('sortOrder', String(input.sortOrder));
      if (modelFile) fd.append('model', modelFile);
      const res = await designApi.post('/catalog', fd, {
        headers: { 'Content-Type': 'multipart/form-data' },
      });
      return res.data;
    },
    onSuccess: () => qc.invalidateQueries({ queryKey: ['catalog'] }),
  });
}
