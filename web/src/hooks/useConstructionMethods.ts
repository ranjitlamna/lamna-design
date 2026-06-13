import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { designApi } from '../lib/api';
import type {
  ConstructionMethod,
  ConstructionMethodTypeDefault,
  CreateConstructionMethodRequest,
  ModuleType,
  UpdateConstructionMethodRequest,
} from '@lamna/types';

const METHODS_KEY = ['construction-methods'] as const;
const TYPE_DEFAULTS_KEY = ['construction-methods', 'type-defaults'] as const;

export function useConstructionMethods() {
  return useQuery({
    queryKey: METHODS_KEY,
    staleTime: 60_000,
    queryFn: async () => {
      const res = await designApi.get<{ items: ConstructionMethod[] }>('/construction-methods');
      return res.data.items;
    },
  });
}

export function useConstructionMethodTypeDefaults() {
  return useQuery({
    queryKey: TYPE_DEFAULTS_KEY,
    staleTime: 60_000,
    queryFn: async () => {
      const res = await designApi.get<{ items: ConstructionMethodTypeDefault[] }>(
        '/construction-methods/type-defaults'
      );
      return res.data.items;
    },
  });
}

export function useCreateConstructionMethod() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: async (body: CreateConstructionMethodRequest) => {
      const res = await designApi.post<ConstructionMethod>('/construction-methods', body);
      return res.data;
    },
    onSuccess: () => {
      void qc.invalidateQueries({ queryKey: METHODS_KEY });
    },
  });
}

export function useUpdateConstructionMethod() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: async ({ id, patch }: { id: string; patch: UpdateConstructionMethodRequest }) => {
      const res = await designApi.patch<ConstructionMethod>(`/construction-methods/${id}`, patch);
      return res.data;
    },
    onSuccess: () => {
      void qc.invalidateQueries({ queryKey: METHODS_KEY });
    },
  });
}

export function useDeleteConstructionMethod() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: async (id: string) => {
      await designApi.delete(`/construction-methods/${id}`);
    },
    onSuccess: () => {
      void qc.invalidateQueries({ queryKey: METHODS_KEY });
      void qc.invalidateQueries({ queryKey: TYPE_DEFAULTS_KEY });
    },
  });
}

export function useSetConstructionMethodTypeDefault() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: async ({
      moduleType,
      constructionMethodId,
    }: {
      moduleType: ModuleType;
      constructionMethodId: string;
    }) => {
      const res = await designApi.put<ConstructionMethodTypeDefault>(
        `/construction-methods/type-defaults/${moduleType}`,
        { constructionMethodId }
      );
      return res.data;
    },
    onSuccess: () => {
      void qc.invalidateQueries({ queryKey: TYPE_DEFAULTS_KEY });
    },
  });
}

export function useClearConstructionMethodTypeDefault() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: async (moduleType: ModuleType) => {
      await designApi.delete(`/construction-methods/type-defaults/${moduleType}`);
    },
    onSuccess: () => {
      void qc.invalidateQueries({ queryKey: TYPE_DEFAULTS_KEY });
    },
  });
}
