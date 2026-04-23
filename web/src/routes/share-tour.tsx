import { useEffect, useMemo, useState } from 'react';
import { useParams, useSearchParams } from 'react-router-dom';
import type { DesignTour } from '@lamna/types';
import {
  ShareBrandChip,
  SharePublicError,
  SharePublicFooter,
  SharePublicLoading,
  SharePublicPageFrame,
  shareBrandTokens,
  type PublicOrgBranding,
} from '../components/share/PublicShareShell';
import { env } from '../env';
import { TourPlayer } from '../components/workspace/tour/TourPlayer';

interface TourSharePayload {
  id: string;
  name: string;
  tour: DesignTour;
  expiresAt: string;
  branding?: PublicOrgBranding;
}

function assetOriginFromDesignApi(): string {
  try {
    return new URL(env.designApiUrl).origin;
  } catch {
    return window.location.origin;
  }
}

function withAbsolutePanoUrls(tour: DesignTour, origin: string): DesignTour {
  const root = origin.replace(/\/$/, '');
  const abs = (u: string) =>
    /^https?:\/\//i.test(u) ? u : `${root}${u.startsWith('/') ? '' : '/'}${u}`;
  return {
    ...tour,
    stops: tour.stops.map((s) => ({
      ...s,
      panoUrl: s.panoUrl ? abs(s.panoUrl) : s.panoUrl,
    })),
  };
}

export default function ShareTourRoute() {
  const { id, tourId } = useParams<{ id: string; tourId: string }>();
  const [search] = useSearchParams();
  const token = search.get('t');
  const [data, setData] = useState<TourSharePayload | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [open, setOpen] = useState(true);

  const apiBase = useMemo(() => env.designApiUrl.replace(/\/$/, ''), []);
  const assetOrigin = useMemo(() => assetOriginFromDesignApi(), []);

  useEffect(() => {
    if (!id || !tourId || !token) {
      setError('Missing tour share link.');
      return;
    }
    let cancelled = false;
    (async () => {
      try {
        const res = await fetch(
          `${apiBase}/share/designs/${encodeURIComponent(id)}/tours/${encodeURIComponent(tourId)}?t=${encodeURIComponent(token)}`
        );
        if (!res.ok) {
          if (res.status === 403) setError('This tour link is invalid or expired.');
          else if (res.status === 404) setError('Tour not found.');
          else setError('Failed to load tour.');
          return;
        }
        const json = (await res.json()) as TourSharePayload;
        if (cancelled) return;
        setData(json);
      } catch (e) {
        if (!cancelled) setError(e instanceof Error ? e.message : 'Network error');
      }
    })();
    return () => {
      cancelled = true;
    };
  }, [apiBase, id, tourId, token]);

  if (error) {
    return <SharePublicError title="Tour unavailable" message={error} />;
  }

  if (!data) {
    return <SharePublicLoading />;
  }

  const tokens = shareBrandTokens(data.branding);
  const b = data.branding ?? {};
  const tourReady = withAbsolutePanoUrls(data.tour, assetOrigin);

  return (
    <SharePublicPageFrame branding={data.branding}>
      {open && <TourPlayer tour={tourReady} onClose={() => setOpen(false)} />}

      {/* A3.2 — same branded chrome as read-only design share (logo / org / tagline). */}
      <div className="absolute top-3 left-3 right-3 z-[208] flex items-start justify-between gap-2 pointer-events-none">
        <ShareBrandChip
          branding={data.branding}
          title={data.tour.name}
          subtitle={
            <>
              {tokens.orgName}
              {b.tagline ? <> · {b.tagline}</> : null}
            </>
          }
        />
      </div>

      <SharePublicFooter branding={data.branding} expiresAt={data.expiresAt} mode="tour" />

      {!open && (
        <div className="absolute inset-0 z-[205] grid place-items-center bg-slate-950/95 text-slate-200 p-8">
          <div className="text-center space-y-4 max-w-sm">
            <div className="flex justify-center mb-2">
              {b.logoUrl ? (
                <img src={b.logoUrl} alt={tokens.orgName} className="h-10 w-auto object-contain" />
              ) : (
                <span className="h-10 w-10 rounded-md" style={{ background: tokens.primary }} aria-hidden />
              )}
            </div>
            <p className="text-sm font-medium">{data.name}</p>
            <p className="text-sm opacity-90">You closed the tour viewer.</p>
            <button
              type="button"
              onClick={() => setOpen(true)}
              className="rounded-md px-4 py-2 text-sm font-medium text-slate-900"
              style={{ background: tokens.primary }}
            >
              Play again
            </button>
          </div>
        </div>
      )}
    </SharePublicPageFrame>
  );
}
