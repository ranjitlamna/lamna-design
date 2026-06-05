import { useEffect, useState } from 'react';
import { useParams, useSearchParams } from 'react-router-dom';
import { env } from '../env';

/**
 * BI-Doc3 — public “label verify” page: calls anonymous `GET /api/v1/public/label-verify/:id?atRevision=`.
 */
export default function VerifyLabelRoute() {
  const { id } = useParams<{ id: string }>();
  const [search] = useSearchParams();
  const at = search.get('atRevision');
  const [data, setData] = useState<{
    designName: string;
    atRevision: number;
    currentRevision: number;
    currentVersionId: string | null;
    isStale: boolean;
  } | null>(null);
  const [err, setErr] = useState<string | null>(null);

  useEffect(() => {
    if (!id || at == null) {
      setErr('Missing design id or atRevision.');
      return;
    }
    const base = env.designApiUrl.replace(/\/$/, '');
    const url = `${base}/public/label-verify/${encodeURIComponent(id)}?atRevision=${encodeURIComponent(at)}`;
    void (async () => {
      try {
        const r = await fetch(url);
        if (!r.ok) {
          setErr(r.status === 404 ? 'Unknown design id.' : 'Could not verify.');
          return;
        }
        setData(
          (await r.json()) as {
            designName: string;
            atRevision: number;
            currentRevision: number;
            currentVersionId: string | null;
            isStale: boolean;
          }
        );
      } catch (e) {
        setErr(e instanceof Error ? e.message : 'Network error');
      }
    })();
  }, [id, at]);

  if (err) {
    return (
      <div className="min-h-screen flex items-center justify-center bg-slate-950 text-slate-200 p-8">
        <p className="text-sm">{err}</p>
      </div>
    );
  }
  if (!data) {
    return (
      <div className="min-h-screen flex items-center justify-center bg-slate-950 text-slate-200 p-8">
        <p className="text-sm">Checking…</p>
      </div>
    );
  }

  return (
    <div className="min-h-screen flex flex-col items-center justify-center bg-slate-950 text-slate-100 p-8">
      <h1 className="text-lg font-semibold mb-2">Label revision check</h1>
      <p className="text-sm text-slate-300 mb-1">
        <span className="text-slate-500">Design</span> {data.designName}
      </p>
      <p className="text-sm text-slate-300">
        Label printed at revision <span className="font-mono">{data.atRevision}</span> · current saved revision{' '}
        <span className="font-mono">{data.currentRevision}</span>
        {data.isStale ? ' (newer data exists on the server)' : ' (matches or newer than label)'}
      </p>
    </div>
  );
}
