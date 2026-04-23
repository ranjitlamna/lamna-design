import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { designApi } from '../lib/api';

export type DecorAnchor = 'floor-corner' | 'surface-top' | 'wall-center';
export type DecorKind = 'plant' | 'vase' | 'frame' | 'rug' | 'lamp' | 'book-stack' | 'cushion';

export interface DecorPlacement {
  id: string;
  label: string;
  kind: DecorKind;
  color?: string;
  width?: number;
  depth?: number;
  height?: number;
  anchor: DecorAnchor;
  /**
   * Phase 11 — r2 — normalised mini-map position in [0,1] x [0,1]; the
   * stylepack apply pass uses it to bias placement towards a specific
   * corner / centre when multiple anchor candidates exist.
   */
  position?: { x: number; y: number };
}

export interface Stylepack {
  id: string;
  name: string;
  description: string;
  swatch: string;
  wallPaint?: string;
  floor?: { color: string; tileWidth: number; tileHeight: number; grout: number };
  cabinetMaterial?: string;
  lighting?: { hdri?: string; daylightHour?: number; lightsOn?: boolean };
  decor?: DecorPlacement[];
  source?: 'builtin' | 'org';
}

export function useStylepacks() {
  return useQuery({
    queryKey: ['stylepacks'],
    queryFn: async () => {
      const res = await designApi.get<{ items: Stylepack[] }>('/stylepacks');
      return res.data.items;
    },
    staleTime: 5 * 60_000,
  });
}

export function useApplyStylepack(designId: string | undefined | null) {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: async (stylepackId: string) => {
      if (!designId) throw new Error('No design');
      const res = await designApi.post(`/stylepacks/designs/${designId}/apply`, { stylepackId });
      return res.data as {
        result: {
          changedRooms: number;
          changedWalls: number;
          changedFloors: number;
          changedModules: number;
          placedDecor: number;
        };
        pack: Stylepack;
        revision: number;
      };
    },
    onSuccess: () => {
      if (designId) {
        qc.invalidateQueries({ queryKey: ['design', designId] });
        qc.invalidateQueries({ queryKey: ['design-detail', designId] });
        qc.invalidateQueries({ queryKey: ['quote', designId] });
      }
    },
  });
}

export interface UpsertStylepackInput {
  slug: string;
  name: string;
  payload: Omit<Stylepack, 'id' | 'name' | 'source'>;
  isHidden?: boolean;
}

export function useUpsertStylepack() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: async (input: UpsertStylepackInput) => {
      const res = await designApi.post<{ stylepack: Stylepack }>('/stylepacks', input);
      return res.data.stylepack;
    },
    onSuccess: () => qc.invalidateQueries({ queryKey: ['stylepacks'] }),
  });
}

export function useDeleteStylepack() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: async (slug: string) => {
      await designApi.delete(`/stylepacks/${slug}`);
      return slug;
    },
    onSuccess: () => qc.invalidateQueries({ queryKey: ['stylepacks'] }),
  });
}
