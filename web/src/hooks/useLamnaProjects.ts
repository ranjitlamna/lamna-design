import { useQuery } from '@tanstack/react-query';
import { authApi } from '../lib/api';

/**
 * Project shape as returned by LamnaPlus `GET /api/projects`.
 * We only surface the fields Lamna Design actually needs.
 */
export interface LamnaProject {
  id: number;
  name: string;
  code?: string | null;
  status?: string | null;
  createdAt: string;
  client?: { id: number; name: string; phone?: string | null } | null;
}

interface ListResult {
  projects: LamnaProject[];
  pagination: { page: number; limit: number; total: number; pages: number };
}

interface Options {
  search?: string;
  status?: string;
  page?: number;
  limit?: number;
}

/**
 * Source of truth for projects is **LamnaPlus**. Lamna Design no longer
 * creates / edits / deletes projects of its own — designs simply attach
 * to whichever LamnaPlus project the user picks.
 */
export function useLamnaProjects(opts: Options = {}) {
  const { search, status, page = 1, limit = 50 } = opts;
  return useQuery({
    queryKey: ['lamna-projects', { search, status, page, limit }],
    queryFn: async () => {
      const res = await authApi.get<ListResult>('/projects', {
        params: { search, status, page, limit },
      });
      return res.data;
    },
    staleTime: 30_000,
    placeholderData: (prev) => prev,
  });
}

export function useLamnaProject(id: string | null, enabled: boolean) {
  return useQuery({
    queryKey: ['lamna-project', id],
    enabled: !!id && enabled,
    queryFn: async ({ signal }) => (await authApi.get<LamnaProject>('/projects/' + id, { signal })).data,
    staleTime: 30_000,
    retry: false,
  });
}
