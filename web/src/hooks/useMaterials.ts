import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { designApi } from '../lib/api';
import type { Material, PbrMaps, StockCore } from '@lamna/types';
import { namedBoardCore } from '@lamna/parametric';
import { useLpDesignLinks, useLpMaterials, type LpMaterial } from './useLamnaPlus';

const FALLBACK: Material[] = [
  { id: 'm-default-1', name: 'White Laminate', edgebandingNotation: 'C1' },
  { id: 'm-default-2', name: 'Walnut Veneer', edgebandingNotation: 'C2' },
  { id: 'm-default-3', name: 'Grey Melamine', edgebandingNotation: 'C3' },
];

/**
 * DEPRECATED in the new LP-first model — kept so legacy code paths
 * (manufacturing route etc.) keep rendering. New surfaces should call
 * {@link useDesignMaterials} which pulls from LamnaPlus.
 */
export function useMaterials() {
  return useQuery({
    queryKey: ['materials'],
    staleTime: 5 * 60_000,
    queryFn: async () => {
      try {
        const res = await designApi.get<{ items: Material[] }>('/materials');
        return res.data.items.length > 0 ? res.data.items : FALLBACK;
      } catch {
        return FALLBACK;
      }
    },
  });
}

/**
 * LP-first materials hook. When the design is linked to a LamnaPlus project,
 * returns the live LP material list (renames/creates appear immediately for
 * everyone on the same project). When no project is linked, falls back to the
 * legacy local Material table so the panel never goes empty.
 */
export interface DesignMaterial {
  /** Stable id used as React key. For LP materials this is `lp-<lpId>`; for
   * local materials the cuid. The `name` is what gets stamped on
   * `module.material` regardless. */
  id: string;
  name: string;
  /** Present only for LP-sourced materials. */
  lpMaterialId?: number;
  laminateMasterId?: number;
  outerFinishName?: string;
  finishName?: string;
  finishBrand?: string;
  finishCode?: string;
  stockCore?: StockCore;
  boardSize?: string | null;
  hasGrain?: boolean;
  thickness?: number | null;
  edgeBandingMasterId?: number | null;
  pricePerSqm?: number;
  source: 'lamnaplus' | 'local';
  pbr?: PbrMaps;
  cabinetRoughness?: string;
  cabinetNormal?: string;
  cabinetMetalness?: string;
  boardSizes?: Material['boardSizes'];
}

export function useDesignMaterials(designId: string | null): {
  data: DesignMaterial[] | undefined;
  isLoading: boolean;
  loadFailed: boolean;
  retry: () => void;
  source: 'lamnaplus' | 'local' | 'none';
  lamnaPlusProjectId: number | null;
} {
  const linksQ = useLpDesignLinks(designId);
  const lpProjectId = linksQ.data?.design?.lamnaPlusProjectId
    ? Number(linksQ.data.design.lamnaPlusProjectId)
    : null;
  const lpMatsQ = useLpMaterials(lpProjectId);
  const localQ = useMaterials();

  if (lpProjectId) {
    const items: DesignMaterial[] | undefined = lpMatsQ.data?.map(toDesignMaterial);
    return {
      data: items,
      isLoading: linksQ.isLoading || lpMatsQ.isLoading,
      loadFailed: lpMatsQ.isError,
      retry: () => { void lpMatsQ.refetch(); },
      source: 'lamnaplus',
      lamnaPlusProjectId: lpProjectId,
    };
  }
  return {
    data: localQ.data?.map(localToDesignMaterial),
    isLoading: localQ.isLoading,
    loadFailed: linksQ.isError,
    retry: () => { void linksQ.refetch(); },
    source: localQ.data ? 'local' : 'none',
    lamnaPlusProjectId: null,
  };
}

function toDesignMaterial(m: LpMaterial): DesignMaterial {
  return {
    id: `lp-${m.id}`,
    name: m.name,
    lpMaterialId: m.id,
    laminateMasterId: m.laminateMasterId,
    outerFinishName: m.outerFinishName?.trim() || undefined,
    finishName: m.finishName?.trim() || undefined,
    finishBrand: m.finishBrand?.trim() || undefined,
    finishCode: m.finishCode?.trim() || undefined,
    stockCore: namedBoardCore(m.woodType ?? ''),
    boardSize: m.boardSize,
    hasGrain: m.hasGrain,
    thickness: m.thickness ?? undefined,
    edgeBandingMasterId: m.edgeBandingMasterId ?? undefined,
    pricePerSqm: m.pricePerSqm ?? undefined,
    source: 'lamnaplus',
  };
}

function localToDesignMaterial(m: Material): DesignMaterial {
  return {
    id: m.id,
    name: m.name,
    pricePerSqm: m.pricePerSqm,
    source: 'local',
    pbr: m.pbr,
    cabinetRoughness: m.cabinetRoughness,
    cabinetNormal: m.cabinetNormal,
    cabinetMetalness: m.cabinetMetalness,
    boardSizes: m.boardSizes,
  };
}

export function useUploadMaterialAlbedo() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: async (input: { materialId: string; file: File }) => {
      const fd = new FormData();
      fd.append('file', input.file);
      const res = await designApi.post<Material>(`/materials/${input.materialId}/albedo`, fd);
      return res.data;
    },
    onSuccess: () => {
      void qc.invalidateQueries({ queryKey: ['materials'] });
    },
  });
}

export function useCabinetSurfaceMap() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: async ({ materialId, kind, file }: { materialId: string; kind: 'roughness' | 'normal' | 'metalness'; file?: File }) => {
      const url = `/materials/${materialId}/cabinet-${kind}`;
      if (!file) return (await designApi.delete<Material>(url)).data;
      const data = new FormData();
      data.append('file', file);
      return (await designApi.post<Material>(url, data, { headers: { 'Content-Type': 'multipart/form-data' } })).data;
    },
    onSuccess: () => { void qc.invalidateQueries({ queryKey: ['materials'] }); },
  });
}

export function usePatchMaterial() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: async (input: { id: string; boardSizes?: Material['boardSizes']; name?: string }) => {
      const res = await designApi.patch<Material>(`/materials/${input.id}`, {
        boardSizes: input.boardSizes,
        name: input.name,
      });
      return res.data;
    },
    onSuccess: () => {
      void qc.invalidateQueries({ queryKey: ['materials'] });
    },
  });
}
