import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { designApi } from '../lib/api';

export interface DesignTemplate {
  id: string;
  name: string;
  description: string | null;
  thumbnailUrl: string | null;
  createdAt: string;
  updatedAt: string;
}

export function useDesignTemplates() {
  return useQuery({
    queryKey: ['design-templates'],
    queryFn: async () => {
      const res = await designApi.get<{ items: DesignTemplate[] }>('/design-templates');
      return res.data.items;
    },
    staleTime: 30_000,
  });
}

export function useCreateDesignTemplate() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: async (input: {
      sourceDesignId: string;
      name: string;
      description?: string;
      thumbnailUrl?: string;
    }) => {
      const res = await designApi.post<DesignTemplate>('/design-templates', input);
      return res.data;
    },
    onSuccess: () => qc.invalidateQueries({ queryKey: ['design-templates'] }),
  });
}

export function useDeleteDesignTemplate() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: async (id: string) => {
      await designApi.delete(`/design-templates/${id}`);
    },
    onSuccess: () => qc.invalidateQueries({ queryKey: ['design-templates'] }),
  });
}

export function usePatchDesignTemplate() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: async (input: {
      id: string;
      name?: string;
      description?: string | null;
      thumbnailUrl?: string | null;
    }) => {
      await designApi.patch(`/design-templates/${input.id}`, {
        ...(input.name !== undefined ? { name: input.name } : {}),
        ...(input.description !== undefined ? { description: input.description } : {}),
        ...(input.thumbnailUrl !== undefined ? { thumbnailUrl: input.thumbnailUrl } : {}),
      });
    },
    onSuccess: () => qc.invalidateQueries({ queryKey: ['design-templates'] }),
  });
}

export function useCloneDesignTemplate() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: async (input: { id: string; name: string; projectId?: string }) => {
      const res = await designApi.post<{ id: string; name: string }>(
        `/design-templates/${input.id}/clone`,
        { name: input.name, ...(input.projectId ? { projectId: input.projectId } : {}) }
      );
      return res.data;
    },
    onSuccess: () => qc.invalidateQueries({ queryKey: ['designs'] }),
  });
}
