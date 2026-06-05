import { type Ref, useEffect, useRef, useState } from 'react';
import '@google/model-viewer';

/**
 * BI-V3 — phone AR using `<model-viewer>`: GLB for Android Scene Viewer,
 * optional USDZ for iOS Quick Look (when the server has a co-located .usdz).
 */
export function ShareInRoomAR({
  designId,
  shareToken,
  apiBase,
  label = 'View in your room',
}: {
  designId: string;
  shareToken: string;
  apiBase: string;
  label?: string;
}) {
  const t = encodeURIComponent(shareToken);
  const id = encodeURIComponent(designId);
  const base = apiBase.replace(/\/$/, '');
  const glb = `${base}/share/designs/${id}/ar.glb?t=${t}`;
  const usdz = `${base}/share/designs/${id}/ar.usdz?t=${t}`;
  const [usdzOk, setUsdzOk] = useState(false);
  const modelRef = useRef<HTMLElement | null>(null);

  useEffect(() => {
    let cancelled = false;
    (async () => {
      try {
        const r = await fetch(usdz, { method: 'HEAD' });
        if (!cancelled) setUsdzOk(r.ok);
      } catch {
        if (!cancelled) setUsdzOk(false);
      }
    })();
    return () => {
      cancelled = true;
    };
  }, [usdz]);

  useEffect(() => {
    const el = modelRef.current;
    if (!el) return;
    if (usdzOk) el.setAttribute('ios-src', usdz);
    else el.removeAttribute('ios-src');
  }, [usdz, usdzOk]);

  return (
    <div className="w-full max-w-md rounded-lg overflow-hidden border border-white/20 bg-slate-900/40">
      {/* @ts-expect-error custom element */}
      <model-viewer
        ref={modelRef as Ref<HTMLElement>}
        src={glb}
        ar
        ar-modes="webxr scene-viewer quick-look"
        camera-controls
        auto-rotate
        shadow-intensity="1"
        style={{ width: '100%', height: 'min(50vh, 360px)' }}
        alt="Design AR preview"
      />
      <p className="text-[10px] text-slate-400 px-2 py-1">
        {usdzOk ? 'iOS Quick Look + Android Scene Viewer' : 'GLB preview — iOS may use the same file in AR depending on browser'}
      </p>
      <a
        href={glb}
        download
        className="block text-center text-[10px] text-slate-500 py-1 hover:text-slate-300"
      >
        {label} (download .glb)
      </a>
    </div>
  );
}
