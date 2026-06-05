import { useCallback, useEffect, useRef, useState } from 'react';
import { useParams, useSearchParams } from 'react-router-dom';
import {
  SharePublicError,
  SharePublicLoading,
  SharePublicPageFrame,
  type PublicOrgBranding,
} from '../components/share/PublicShareShell';
import { env } from '../env';

interface QuoteSharePayload {
  designId: string;
  name: string;
  currentRevision: number;
  generatedAt: string;
  salesChannel: { name: string; currencyCode: string } | null;
  rooms: Array<{ id: string; name?: string; moduleCount: number }>;
  summary: {
    currency: string;
    total: number;
    rawSubtotal: number;
    taxAmount: number;
    taxLabel: string;
    taxPct: number;
    lines: Array<{ label: string; subtotal: number; areaSqm: number }>;
    addons: Array<{ label: string; amount: number; category?: string }>;
  };
  branding?: PublicOrgBranding;
}

const apiBase = env.designApiUrl.replace(/\/$/, '');

const PNG_PREFIX = 'data:image/png;base64,';

export default function ShareQuoteRoute() {
  const { id } = useParams<{ id: string }>();
  const [search] = useSearchParams();
  const token = search.get('t');
  const [data, setData] = useState<QuoteSharePayload | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [name, setName] = useState('');
  const [email, setEmail] = useState('');
  const [busy, setBusy] = useState(false);
  const [done, setDone] = useState(false);
  const [strokes, setStrokes] = useState<string[]>([]);
  const [live, setLive] = useState('');
  const liveRef = useRef('');
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const containerRef = useRef<HTMLDivElement | null>(null);

  useEffect(() => {
    if (!id || !token) {
      setError('Missing share token or design id.');
      return;
    }
    let cancelled = false;
    (async () => {
      try {
        const res = await fetch(
          `${apiBase}/share/designs/${id}/quote?t=${encodeURIComponent(token)}`
        );
        if (!res.ok) {
          setError(res.status === 403 ? 'This link has expired.' : 'Failed to load quote.');
          return;
        }
        const json = (await res.json()) as QuoteSharePayload;
        if (cancelled) return;
        setData(json);
      } catch (e) {
        if (!cancelled) setError(e instanceof Error ? e.message : 'Network error');
      }
    })();
    return () => {
      cancelled = true;
    };
  }, [id, token]);

  const redraw = useCallback(() => {
    const c = canvasRef.current;
    if (!c) return;
    const ctx = c.getContext('2d');
    if (!ctx) return;
    const w = c.width;
    const h = c.height;
    ctx.fillStyle = '#fff';
    ctx.fillRect(0, 0, w, h);
    ctx.strokeStyle = '#0f172a';
    ctx.lineWidth = 2;
    for (const s of strokes) {
      const parts = s.trim().split(/\s+/);
      if (parts.length < 2) continue;
      ctx.beginPath();
      for (let i = 0; i < parts.length; i += 1) {
        const [x, y] = parts[i]!.split(',').map(Number) as [number, number];
        if (i === 0) ctx.moveTo(x, y);
        else ctx.lineTo(x, y);
      }
      ctx.stroke();
    }
    if (live) {
      const parts = live.trim().split(/\s+/);
      if (parts.length >= 2) {
        ctx.beginPath();
        for (let i = 0; i < parts.length; i += 1) {
          const [x, y] = parts[i]!.split(',').map(Number) as [number, number];
          if (i === 0) ctx.moveTo(x, y);
          else ctx.lineTo(x, y);
        }
        ctx.stroke();
      }
    }
  }, [strokes, live]);

  useEffect(() => {
    redraw();
  }, [redraw, strokes, live]);

  const resizePad = useCallback(() => {
    const box = containerRef.current;
    const c = canvasRef.current;
    if (!box || !c) return;
    const w = box.clientWidth;
    const h = 200;
    if (c.width !== w) c.width = w;
    if (c.height !== h) c.height = h;
    redraw();
  }, [redraw]);

  useEffect(() => {
    resizePad();
    window.addEventListener('resize', resizePad);
    return () => window.removeEventListener('resize', resizePad);
  }, [resizePad, data]);

  const pushStroke = (line: string) => {
    if (line.split(/\s+/).length >= 2) setStrokes((s) => [...s, line]);
  };

  const signSvg = () => {
    const c = canvasRef.current;
    if (!c) return '<svg xmlns="http://www.w3.org/2000/svg" width="400" height="200"/>';
    const all = liveRef.current ? [...strokes, liveRef.current] : strokes;
    const polies = all
      .map((s) => {
        const pts = s.trim();
        if (!pts) return '';
        return `<polyline points="${pts.split(/\s+/).join(' ')}" fill="none" stroke="#0f172a" stroke-width="2" />`;
      })
      .join('');
    return `<svg xmlns="http://www.w3.org/2000/svg" width="${c.width}" height="${c.height}">${polies}</svg>`;
  };

  const onPointer = (e: React.PointerEvent) => {
    if (!containerRef.current || !canvasRef.current) return;
    const rect = canvasRef.current.getBoundingClientRect();
    const x = e.clientX - rect.left;
    const y = e.clientY - rect.top;
    if (e.type === 'pointerdown') {
      (e.target as HTMLElement).setPointerCapture(e.pointerId);
      liveRef.current = `${x},${y}`;
      setLive(liveRef.current);
    } else if (e.type === 'pointermove' && (e.buttons & 1) === 1) {
      liveRef.current += ` ${x},${y}`;
      setLive(liveRef.current);
    } else if (e.type === 'pointerup' || e.type === 'pointercancel') {
      if (liveRef.current.split(/\s+/).length >= 2) pushStroke(liveRef.current);
      liveRef.current = '';
      setLive('');
    }
  };

  const clearPad = () => {
    liveRef.current = '';
    setLive('');
    setStrokes([]);
  };

  const accept = async () => {
    if (!id || !token || !data) return;
    if (!name.trim()) {
      setError('Please enter your name.');
      return;
    }
    const c = canvasRef.current;
    if (!c) return;
    const all = liveRef.current ? [...strokes, liveRef.current] : strokes;
    if (all.length < 1 || all.every((s) => s.split(/\s+/).length < 2)) {
      setError('Please sign in the box.');
      return;
    }
    setBusy(true);
    setError(null);
    try {
      const b64 = c.toDataURL('image/png').replace(PNG_PREFIX, '');
      const svg = signSvg();
      const res = await fetch(
        `${apiBase}/share/designs/${id}/accept?t=${encodeURIComponent(token)}`,
        {
          method: 'POST',
          headers: { 'Content-Type': 'application/json', Accept: 'application/json' },
          body: JSON.stringify({
            signerName: name.trim(),
            signerEmail: email.trim() || undefined,
            signaturePng: b64,
            signatureSvg: svg,
          }),
        }
      );
      if (!res.ok) {
        const t = await res.text();
        setError(t.slice(0, 400) || 'Acceptance failed');
        return;
      }
      setDone(true);
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Network error');
    } finally {
      setBusy(false);
    }
  };

  if (error && !data) {
    return <SharePublicError title="Quote share unavailable" message={error} />;
  }
  if (!data) {
    return <SharePublicLoading />;
  }
  if (error && data) {
    // non-fatal: show under form
  }

  const cur = data.summary.currency;
  const fmt = (n: number) =>
    `${cur === 'INR' ? '\u20B9' : cur + ' '}${n.toLocaleString('en-IN', { maximumFractionDigits: 2 })}`;

  return (
    <SharePublicPageFrame branding={data.branding}>
      <div className="max-w-lg mx-auto space-y-4 px-4 py-6">
        <h1 className="text-xl font-semibold text-[color:var(--foreground)]">Quote summary</h1>
        <p className="text-sm text-[color:var(--muted-foreground)]">
          {data.rooms.length} room(s) · {data.salesChannel ? `Channel: ${data.salesChannel.name}` : 'List pricing'}
        </p>
        <div className="rounded border border-[color:var(--border)] overflow-hidden text-sm">
          <table className="w-full text-left">
            <tbody>
              {data.summary.lines.map((l) => (
                <tr key={l.label} className="border-t border-[color:var(--border)]">
                  <td className="px-3 py-1.5">{l.label}</td>
                  <td className="px-3 py-1.5 text-right font-mono text-[color:var(--muted-foreground)]">
                    {l.areaSqm.toFixed(2)} m²
                  </td>
                  <td className="px-3 py-1.5 text-right font-mono">{fmt(l.subtotal)}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
        <div className="text-sm space-y-1">
          {data.summary.addons.map((a) => (
            <div key={a.label} className="flex justify-between">
              <span>{a.category ? `${a.category} · ` : ''}{a.label}</span>
              <span className="font-mono">{fmt(a.amount)}</span>
            </div>
          ))}
          <div className="flex justify-between pt-2 border-t border-[color:var(--border)] text-base font-semibold">
            <span>Total</span>
            <span className="font-mono">{fmt(data.summary.total)}</span>
          </div>
        </div>

        {done ? (
          <p className="text-emerald-700 text-sm">Thank you — your acceptance was recorded.</p>
        ) : (
          <>
            <div className="space-y-2">
              <label className="block text-xs text-[color:var(--muted-foreground)]">Full name (required)</label>
              <input
                className="w-full rounded border border-[color:var(--border)] bg-[color:var(--background)] px-3 py-2 text-sm"
                value={name}
                onChange={(e) => setName(e.target.value)}
                autoComplete="name"
              />
            </div>
            <div className="space-y-2">
              <label className="block text-xs text-[color:var(--muted-foreground)]">Email (optional)</label>
              <input
                className="w-full rounded border border-[color:var(--border)] bg-[color:var(--background)] px-3 py-2 text-sm"
                value={email}
                onChange={(e) => setEmail(e.target.value)}
                type="email"
                autoComplete="email"
              />
            </div>
            <div>
              <label className="block text-xs text-[color:var(--muted-foreground)] mb-1">Sign to accept this quote</label>
              <div ref={containerRef} className="w-full">
                <canvas
                  ref={canvasRef}
                  className="w-full rounded border border-[color:var(--border)] touch-none cursor-crosshair bg-white"
                  onPointerDown={onPointer}
                  onPointerMove={onPointer}
                  onPointerUp={onPointer}
                  onPointerCancel={onPointer}
                />
              </div>
              <div className="flex gap-2 mt-2">
                <button
                  type="button"
                  onClick={clearPad}
                  className="text-xs rounded border border-[color:var(--border)] px-2 py-1"
                >
                  Clear
                </button>
                <button
                  type="button"
                  onClick={() => void accept()}
                  disabled={busy}
                  className="text-xs rounded bg-[color:var(--primary)] text-[color:var(--primary-foreground)] px-3 py-1 font-medium"
                >
                  {busy ? 'Submitting…' : 'Accept & sign'}
                </button>
              </div>
            </div>
            {error ? <p className="text-sm text-red-600">{error}</p> : null}
          </>
        )}
        <p className="text-[10px] text-[color:var(--muted-foreground)]">
          Generated {new Date(data.generatedAt).toLocaleString()}.
        </p>
      </div>
    </SharePublicPageFrame>
  );
}
