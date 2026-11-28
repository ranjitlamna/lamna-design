import { useQuery } from '@tanstack/react-query';
import type { ProjectSettings } from '@lamna/types';
import { designApi } from '../lib/api';

export const projectSettingsUrl = (id: string) => '/projects/' + encodeURIComponent(id) + '/design-settings';

export function useProjectSettings(id?: string) {
  return useQuery({
    queryKey: ['project-design-settings', id],
    enabled: Boolean(id),
    queryFn: async () => (await designApi.get<ProjectSettings>(projectSettingsUrl(id!))).data,
  });
}
