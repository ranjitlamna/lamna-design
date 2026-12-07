import { useQuery } from '@tanstack/react-query';
import type { ProjectSettings } from '@lamna/types';
import { designApi } from '../lib/api';
import { parsePlusProjectId } from '../lib/lpProjectId';
import { useLpDesignLinks } from './useLamnaPlus';

export const projectSettingsUrl = (id: string) => '/projects/' + encodeURIComponent(id) + '/design-settings';

export function useDesignProjectSettingsId(designId?: string | null, projectId?: string) {
  const links = useLpDesignLinks(projectId ? null : designId ?? null);
  const direct = parsePlusProjectId(links.data?.design?.lamnaPlusProjectId);
  return projectId ?? (direct == null ? undefined : String(direct));
}

export function useProjectSettings(id?: string) {
  return useQuery({
    queryKey: ['project-design-settings', id],
    enabled: Boolean(id),
    queryFn: async () => (await designApi.get<ProjectSettings>(projectSettingsUrl(id!))).data,
  });
}
