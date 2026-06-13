import { useEffect, useState } from 'react';
import { useParams, useSearchParams } from 'react-router-dom';
import type { DesignState } from '@lamna/types';
import {
  SharePublicError,
  SharePublicLoading,
  SharePublicPageFrame,
  type PublicOrgBranding,
} from '../components/share/PublicShareShell';
import { PublicDesignViewer } from '../components/share/PublicDesignViewer';
import { env } from '../env';

interface ViewPayload {
  id: string;
  name: string;
  currentRevision: number;
  state: DesignState;
  scope: 'preview' | 'ar';
  expiresAt: string;
  branding?: PublicOrgBranding;
}

const apiBase = env.designApiUrl.replace(/\/$/, '');

/**
 * Track 7.1 — tokenized read-only viewer: plan + elevation + tape measure.
 * URL: `/view/:designId?t=<token>`
 */
export default function ViewRoute() {
  const { designId: pathDesignId } = useParams<{ designId: string }>();
  const [search] = useSearchParams();
  const token = search.get('t');
  const [data, setData] = useState<ViewPayload | null>(null);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if (!token) {
      setError('Missing share token.');
      return;
    }
    if (!pathDesignId) {
      setError('Missing design id in URL.');
      return;
    }
    let cancelled = false;
    (async () => {
      try {
        const res = await fetch(
          `${apiBase}/share/designs/${pathDesignId}?t=${encodeURIComponent(token)}`
        );
        if (!res.ok) {
          setError(
            res.status === 403 ? 'This share link has expired or was revoked.' : 'Failed to load viewer.'
          );
          return;
        }
        const json = (await res.json()) as ViewPayload;
        if (!cancelled) setData(json);
      } catch (e) {
        if (!cancelled) setError(e instanceof Error ? e.message : 'Network error');
      }
    })();
    return () => {
      cancelled = true;
    };
  }, [pathDesignId, token]);

  if (error) {
    return (
      <SharePublicPageFrame branding={undefined}>
        <SharePublicError title="Viewer unavailable" message={error} />
      </SharePublicPageFrame>
    );
  }
  if (!data || !pathDesignId || !token) {
    return (
      <SharePublicPageFrame branding={undefined}>
        <SharePublicLoading />
      </SharePublicPageFrame>
    );
  }

  return (
    <SharePublicPageFrame branding={data.branding}>
      <PublicDesignViewer
        designId={pathDesignId}
        token={token}
        name={data.name}
        state={data.state}
        revision={data.currentRevision}
        branding={data.branding}
        expiresAt={data.expiresAt}
      />
    </SharePublicPageFrame>
  );
}
