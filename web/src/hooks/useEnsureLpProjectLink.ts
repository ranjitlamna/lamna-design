import { useEffect, useRef } from 'react';
import { useSearchParams } from 'react-router-dom';
import { useLinkDesignToLpProject, useLpDesignLinks } from './useLamnaPlus';
import { parsePlusProjectId } from '../lib/lpProjectId';

/** When designer opens a design from a Plus job (`?lp=`), bind that job if the stored link differs. */
export function useEnsureLpProjectLink(designId: string | null) {
  const [searchParams] = useSearchParams();
  const wanted = parsePlusProjectId(searchParams.get('lp'));
  const linksQ = useLpDesignLinks(designId);
  const linkProject = useLinkDesignToLpProject(designId ?? '');
  const linkingRef = useRef<number | null>(null);

  const current = parsePlusProjectId(linksQ.data?.design?.lamnaPlusProjectId);

  useEffect(() => {
    if (!designId || wanted == null || linksQ.isLoading || linksQ.isError) return;
    if (current === wanted) return;
    if (linkingRef.current === wanted || linkProject.isPending) return;
    linkingRef.current = wanted;
    void linkProject.mutateAsync(wanted).catch(() => {
      linkingRef.current = null;
    });
  }, [designId, wanted, current, linksQ.isLoading, linksQ.isError, linkProject.mutateAsync, linkProject.isPending]);
}
