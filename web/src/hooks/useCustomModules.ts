import axios from 'axios';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { toast } from 'sonner';
import { designApi } from '../lib/api';
import type { CustomModule } from '@lamna/types';

const STORAGE_KEY = 'lamna_custom_modules';

function loadFromStorage(): CustomModule[] {
  try {
    const raw = localStorage.getItem(STORAGE_KEY);
    return raw ? (JSON.parse(raw) as CustomModule[]) : [];
  } catch {
    return [];
  }
}

function saveToStorage(modules: CustomModule[]): void {
  localStorage.setItem(STORAGE_KEY, JSON.stringify(modules));
}

export function useCustomModules() {
  return useQuery({
    queryKey: ['custom-modules'],
    staleTime: 60_000,
    queryFn: async (): Promise<CustomModule[]> => {
      try {
        const res = await designApi.get<{ items: CustomModule[] }>('/custom-modules');
        return res.data.items;
      } catch (err) {
        // Only fall back to local cache for transport-layer errors. 4xx must surface.
        if (axios.isAxiosError(err) && err.response) {
          // 401 already triggers refresh in interceptor; bubble up.
          throw err;
        }
        toast.warning('Offline - showing locally cached custom modules');
        return loadFromStorage();
      }
    },
  });
}

export function useCreateCustomModule() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: async (
      input: Omit<CustomModule, 'id' | 'createdAt'>
    ): Promise<CustomModule> => {
      try {
        const res = await designApi.post<CustomModule>('/custom-modules', input);
        return res.data;
      } catch (err) {
        if (axios.isAxiosError(err) && err.response) throw err;
        const local: CustomModule = {
          ...input,
          id: crypto.randomUUID(),
          createdAt: new Date().toISOString(),
        };
        saveToStorage([...loadFromStorage(), local]);
        toast.warning('Offline - module saved locally only');
        return local;
      }
    },
    onSuccess: () => qc.invalidateQueries({ queryKey: ['custom-modules'] }),
  });
}

export function usePublishCustomModuleToCatalog() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: async (customModuleId: string): Promise<{ catalogItemId: string }> => {
      const res = await designApi.post<{ catalogItemId: string }>('/custom-modules/publish-to-org-catalog', {
        customModuleId,
      });
      return res.data;
    },
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: ['custom-modules'] });
      qc.invalidateQueries({ queryKey: ['catalog'] });
    },
  });
}

export function useDeleteCustomModule() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: async (id: string) => {
      try {
        await designApi.delete(`/custom-modules/${id}`);
      } catch (err) {
        if (axios.isAxiosError(err) && err.response) throw err;
        saveToStorage(loadFromStorage().filter((m) => m.id !== id));
      }
    },
    onSuccess: () => qc.invalidateQueries({ queryKey: ['custom-modules'] }),
  });
}
