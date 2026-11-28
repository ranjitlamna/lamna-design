import { useParams, useSearchParams } from 'react-router-dom';
import { useLpDesignLinks } from './useLamnaPlus';

export function useProjectsReturnPath() {
  const { id } = useParams<{ id: string }>();
  const [params] = useSearchParams();
  const links = useLpDesignLinks(id ?? null);
  const project = links.data?.design?.lamnaPlusProjectId ?? params.get('lp');
  return project && /^[1-9]\d*$/.test(project)
    ? '/projects?' + new URLSearchParams({ project })
    : '/projects';
}
