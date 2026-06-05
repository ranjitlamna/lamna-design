import { useEffect, useRef, useState } from 'react';
import { useParams, useSearchParams } from 'react-router-dom';
import type { DesignState } from '@lamna/types';
import { Preview3D, enterAR, enterVR } from '../components/preview3d/Preview3D';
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
import { useDesignStore } from '../stores/design.store';
import { ShareInRoomAR } from '../components/share/ShareInRoomAR';
import { DesignPresenceProvider } from '../components/collab/DesignPresenceContext';

interface SharePayload {
  id: string;
  name: string;
  currentRevision: number;
  state: DesignState;
  scope: 'preview' | 'ar';
  expiresAt: string;
  branding?: PublicOrgBranding;
}

const apiBase = env.designApiUrl.replace(/\/$/, '');

export default function ShareRoute() {
  const { id } = useParams<{ id: string }>();
  const [search] = useSearchParams();
  const token = search.get('t');
  const [data, setData] = useState<SharePayload | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [arSupported, setArSupported] = useState<boolean | null>(null);
  const [acceptOpen, setAcceptOpen] = useState(false);
  const [phoneArOpen, setPhoneArOpen] = useState(false);
  const hydrate = useDesignStore((s) => s.hydrateFromServer);

  useEffect(() => {
    if (!id || !token) {
      setError('Missing share token.');
      return;
    }
    let cancelled = false;
    (async () => {
      try {
        const res = await fetch(`${apiBase}/share/designs/${id}?t=${encodeURIComponent(token)}`);
        if (!res.ok) {
          setError(res.status === 403 ? 'This share link has expired.' : 'Failed to load preview.');
          return;
        }
        const json = (await res.json()) as SharePayload;
        if (cancelled) return;
        setData(json);
        hydrate(json.state, json.currentRevision);
      } catch (e) {
        if (!cancelled) setError(e instanceof Error ? e.message : 'Network error');
      }
    })();
    return () => {
      cancelled = true;
    };
  }, [id, token, hydrate]);

  useEffect(() => {
    const xr = (navigator as Navigator & { xr?: { isSessionSupported?: (m: string) => Promise<boolean> } }).xr;
    if (!xr || !xr.isSessionSupported) {
      setArSupported(false);
      return;
    }
    xr.isSessionSupported('immersive-ar').then((ok) => setArSupported(!!ok)).catch(() => setArSupported(false));
  }, []);

  if (error) {
    return <SharePublicError title="Preview unavailable" message={error} />;
  }
  if (!data) {
    return <SharePublicLoading />;
  }

  const tokens = shareBrandTokens(data.branding);
  const b = data.branding ?? {};

  return (
    <SharePublicPageFrame branding={data.branding}>
      <DesignPresenceProvider designId={id} shareToken={token} displayName="Viewer">
        <Preview3D />
      </DesignPresenceProvider>
      <div className="absolute top-3 left-3 right-3 flex items-start justify-between gap-2 pointer-events-none">
        <ShareBrandChip
          branding={data.branding}
          title={data.name}
          subtitle={
            <>
              {tokens.orgName}
              {b.tagline ? <> · {b.tagline}</> : null}
            </>
          }
        />
        <div className="flex flex-wrap gap-2 pointer-events-auto">
          {id && token && (
            <button
              type="button"
              onClick={() => setPhoneArOpen((o) => !o)}
              className="px-3 py-1.5 rounded-md text-xs font-medium bg-slate-800/90 text-white border border-white/20 hover:bg-slate-700"
            >
              {phoneArOpen ? 'Hide' : 'View in your room'}
            </button>
          )}
          {arSupported && (
            <button
              type="button"
              onClick={enterAR}
              className="px-3 py-1.5 rounded-md text-xs font-medium hover:opacity-90"
              style={{ background: tokens.primary }}
            >
              WebXR AR
            </button>
          )}
          <button
            type="button"
            onClick={enterVR}
            className="px-3 py-1.5 rounded-md text-xs font-medium bg-slate-800 hover:bg-slate-700"
          >
            VR
          </button>
          <button
            type="button"
            onClick={() => setAcceptOpen(true)}
            className="px-3 py-1.5 rounded-md text-xs font-semibold text-slate-900"
            style={{ background: '#fde68a' }}
          >
            Accept quote
          </button>
        </div>
      </div>
      {phoneArOpen && id && token && (
        <div className="absolute bottom-20 left-1/2 -translate-x-1/2 z-[100] w-[min(100%,24rem)] pointer-events-auto p-2">
          <ShareInRoomAR designId={id} shareToken={token} apiBase={apiBase} label="Baked .glb (share link)" />
        </div>
      )}

      {acceptOpen && id && token && (
        <AcceptQuoteModal
          designId={id}
          token={token}
          revision={data.currentRevision}
          orgName={tokens.orgName}
          primary={tokens.primary}
          onClose={() => setAcceptOpen(false)}
        />
      )}
      <SharePublicFooter branding={data.branding} expiresAt={data.expiresAt} mode="preview" />
    </SharePublicPageFrame>
  );
}

// ---------------------------------------------------------------------------
// Acceptance modal (Phase 11 — r2). Touch + mouse signature pad backed by a
// 2d canvas. We export a PNG data URL and POST it to the public-share accept
// endpoint. No deps; pointer events keep mobile + desktop in one path.
// ---------------------------------------------------------------------------

function AcceptQuoteModal({
  designId,
  token,
  revision,
  orgName,
  primary,
  onClose,
}: {
  designId: string;
  token: string;
  revision: number;
  orgName: string;
  primary: string;
  onClose: () => void;
}) {
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const drawingRef = useRef(false);
  const lastRef = useRef<{ x: number; y: number } | null>(null);
  const [name, setName] = useState('');
  const [email, setEmail] = useState('');
  const [note, setNote] = useState('');
  const [hasInk, setHasInk] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [done, setDone] = useState<{ digest: string; signedAt: string } | null>(null);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    const c = canvasRef.current;
    if (!c) return;
    // Hi-DPI: render to backing-store px so signatures stay crisp.
    const dpr = Math.max(1, Math.min(window.devicePixelRatio || 1, 2));
    const rect = c.getBoundingClientRect();
    c.width = Math.round(rect.width * dpr);
    c.height = Math.round(rect.height * dpr);
    const ctx = c.getContext('2d');
    if (!ctx) return;
    ctx.scale(dpr, dpr);
    ctx.lineCap = 'round';
    ctx.lineJoin = 'round';
    ctx.lineWidth = 2;
    ctx.strokeStyle = '#0f172a';
    ctx.fillStyle = '#ffffff';
    ctx.fillRect(0, 0, rect.width, rect.height);
  }, []);

  const pos = (e: React.PointerEvent<HTMLCanvasElement>) => {
    const rect = e.currentTarget.getBoundingClientRect();
    return { x: e.clientX - rect.left, y: e.clientY - rect.top };
  };

  const start = (e: React.PointerEvent<HTMLCanvasElement>) => {
    e.currentTarget.setPointerCapture(e.pointerId);
    drawingRef.current = true;
    lastRef.current = pos(e);
  };
  const move = (e: React.PointerEvent<HTMLCanvasElement>) => {
    if (!drawingRef.current) return;
    const ctx = canvasRef.current?.getContext('2d');
    const last = lastRef.current;
    if (!ctx || !last) return;
    const p = pos(e);
    ctx.beginPath();
    ctx.moveTo(last.x, last.y);
    ctx.lineTo(p.x, p.y);
    ctx.stroke();
    lastRef.current = p;
    setHasInk(true);
  };
  const end = (e: React.PointerEvent<HTMLCanvasElement>) => {
    drawingRef.current = false;
    lastRef.current = null;
    e.currentTarget.releasePointerCapture(e.pointerId);
  };

  const clear = () => {
    const c = canvasRef.current;
    const ctx = c?.getContext('2d');
    if (!c || !ctx) return;
    ctx.fillStyle = '#ffffff';
    ctx.fillRect(0, 0, c.clientWidth, c.clientHeight);
    setHasInk(false);
  };

  const submit = async () => {
    setError(null);
    if (!name.trim()) {
      setError('Please type your name.');
      return;
    }
    if (!hasInk) {
      setError('Please draw your signature.');
      return;
    }
    const c = canvasRef.current;
    if (!c) return;
    const dataUrl = c.toDataURL('image/png');
    setSubmitting(true);
    try {
      const res = await fetch(
        `${apiBase}/share/designs/${designId}/accept?t=${encodeURIComponent(token)}`,
        {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            signerName: name.trim(),
            signerEmail: email.trim() || undefined,
            note: note.trim() || undefined,
            signaturePng: dataUrl,
            revision,
          }),
        }
      );
      if (!res.ok) {
        const txt = await res.text().catch(() => '');
        setError(txt || `Acceptance failed (${res.status})`);
        return;
      }
      const json = (await res.json()) as { digest: string; signedAt: string };
      setDone(json);
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Network error');
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/60 p-4">
      <div className="w-full max-w-md bg-white text-slate-900 rounded-lg shadow-xl overflow-hidden">
        <div className="p-3 border-b flex items-center justify-between">
          <h2 className="text-sm font-semibold">Accept quote</h2>
          <button type="button" onClick={onClose} className="text-xs text-slate-500 hover:text-slate-900">
            Close
          </button>
        </div>
        {done ? (
          <div className="p-4 space-y-2 text-sm">
            <p className="font-medium" style={{ color: primary }}>
              Thank you — {orgName} has been notified.
            </p>
            <p className="text-xs text-slate-600">
              Signed {new Date(done.signedAt).toLocaleString()} · revision {revision}
            </p>
            <p className="text-[10px] font-mono text-slate-500 break-all">digest: {done.digest}</p>
            <button
              type="button"
              onClick={onClose}
              className="mt-2 w-full text-xs px-3 py-2 rounded text-white"
              style={{ background: primary }}
            >
              Done
            </button>
          </div>
        ) : (
          <div className="p-4 space-y-3 text-sm">
            <label className="block">
              <span className="text-xs text-slate-600">Your name</span>
              <input
                value={name}
                onChange={(e) => setName(e.target.value)}
                className="mt-1 w-full px-2 py-1.5 text-sm rounded border border-slate-300"
                autoFocus
              />
            </label>
            <label className="block">
              <span className="text-xs text-slate-600">Email (optional)</span>
              <input
                value={email}
                type="email"
                onChange={(e) => setEmail(e.target.value)}
                className="mt-1 w-full px-2 py-1.5 text-sm rounded border border-slate-300"
              />
            </label>
            <label className="block">
              <span className="text-xs text-slate-600">Note (optional)</span>
              <textarea
                value={note}
                onChange={(e) => setNote(e.target.value)}
                rows={2}
                className="mt-1 w-full px-2 py-1.5 text-sm rounded border border-slate-300"
              />
            </label>
            <div>
              <div className="flex items-center justify-between mb-1">
                <span className="text-xs text-slate-600">Signature</span>
                <button
                  type="button"
                  onClick={clear}
                  className="text-[11px] text-slate-500 hover:text-slate-900"
                >
                  Clear
                </button>
              </div>
              <canvas
                ref={canvasRef}
                onPointerDown={start}
                onPointerMove={move}
                onPointerUp={end}
                onPointerCancel={end}
                onPointerLeave={end}
                className="block w-full h-32 rounded border border-slate-300 bg-white touch-none cursor-crosshair"
              />
            </div>
            {error && <p className="text-xs text-red-600">{error}</p>}
            <p className="text-[10px] text-slate-500">
              By signing you confirm you are authorised to accept this quote on behalf of the recipient.
            </p>
            <button
              type="button"
              onClick={submit}
              disabled={submitting}
              className="w-full text-sm font-semibold px-3 py-2 rounded text-slate-900 disabled:opacity-50"
              style={{ background: '#fde68a' }}
            >
              {submitting ? 'Submitting…' : 'Sign & accept'}
            </button>
          </div>
        )}
      </div>
    </div>
  );
}
