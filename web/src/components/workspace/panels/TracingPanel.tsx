import { useEffect, useRef, useState } from 'react';
import axios from 'axios';
import {
  PhotoIcon,
  LockClosedIcon,
  LockOpenIcon,
  TrashIcon,
  ArrowsPointingOutIcon,
  ArrowUpTrayIcon,
  DocumentTextIcon,
} from '@heroicons/react/24/outline';
import { toast } from 'sonner';
import { newId } from '../../../lib/ids';
import { designApi } from '../../../lib/api';
import { useDesignStore } from '../../../stores/design.store';
import { useWorkspaceStore } from '../../../stores/workspace.store';
import { isPdfFile, rasterizePdfFirstPage } from '../../../lib/pdfFirstPage';

function toastApiError(err: unknown, fallback: string) {
  if (axios.isAxiosError(err)) {
    const msg = (err.response?.data as { error?: { message?: string } })?.error?.message;
    toast.error(msg || fallback);
    return;
  }
  toast.error(fallback);
}

/**
 * Tracing / background panel (T-W2a + T-W2b). Image upload (PNG/JPEG/WebP),
 * DWG import (server opens via `@node-projects/acad-ts`, exports DXF + SVG
 * underlay, optional per-layer visibility), opacity, layer-set visibility, and
 * two-point scale calibration.
 */
export function TracingPanel() {
  const room = useDesignStore((s) => {
    const id = s.selectedRoomId ?? s.state.rooms[0]?.id;
    return s.state.rooms.find((r) => r.id === id);
  });
  const setBackground = useDesignStore((s) => s.setBackground);
  const updateBackground = useDesignStore((s) => s.updateBackground);
  const fileRef = useRef<HTMLInputElement | null>(null);
  const dwgRef = useRef<HTMLInputElement | null>(null);
  const dxfRef = useRef<HTMLInputElement | null>(null);
  const [uploading, setUploading] = useState(false);
  const bg = room?.background ?? null;

  if (!room) {
    return (
      <div className="p-4 text-xs text-[color:var(--muted-foreground)]">
        Select a room first.
      </div>
    );
  }

  async function onImageFile(file: File) {
    if (!room) return;
    let upload = file;
    if (isPdfFile(file)) {
      try {
        const blob = await rasterizePdfFirstPage(file);
        upload = new File([blob], file.name.replace(/\.pdf$/i, '.png'), { type: 'image/png' });
      } catch {
        toast.error('Could not rasterise PDF first page — upload a PNG/JPEG scan instead.');
        return;
      }
    } else if (!file.type.startsWith('image/')) {
      toast.error('Use a PNG, JPEG, WebP, or PDF for tracing.');
      return;
    }
    setUploading(true);
    try {
      const fd = new FormData();
      fd.append('file', file);
      const { data } = await designApi.post<{ url: string; mime: string }>(
        '/tracing/upload',
        fd,
        { headers: { 'Content-Type': 'multipart/form-data' } }
      );
      const naturalSize = await readImageSize(file).catch(() => null);
      const widthMm = 5000;
      const heightMm = naturalSize ? widthMm * (naturalSize.h / naturalSize.w) : 5000;
      const sourcePixelWidth = naturalSize?.w;
      const sourcePixelHeight = naturalSize?.h;
      const mmPerPx =
        sourcePixelWidth && sourcePixelWidth > 0 ? widthMm / sourcePixelWidth : undefined;
      setBackground(room.id, {
        id: newId('bg'),
        src: data.url,
        mime: data.mime,
        sourcePixelWidth,
        sourcePixelHeight,
        mmPerPx,
        layerId: 'layer-tracing',
        x: 0,
        y: 0,
        widthMm,
        heightMm,
        rotation: 0,
        opacity: 0.5,
        locked: false,
      });
      toast.success('Reference uploaded');
    } catch (err) {
      console.error(err);
      toastApiError(err, 'Upload failed');
    } finally {
      setUploading(false);
    }
  }

  async function applyVectorUnderlay(data: {
    assetId: string;
    url: string;
    mime: string;
    vectorDxfUrl: string;
    layers: string[];
    sourcePixelWidth?: number;
    sourcePixelHeight?: number;
  }, label: string) {
    if (!room) return;
    const tracingLayers = data.layers.map((name) => ({ name, visible: true }));
    const pw = data.sourcePixelWidth;
    const ph = data.sourcePixelHeight;
    const widthMm = 5000;
    const heightMm = pw && ph && pw > 0 ? widthMm * (ph / pw) : 5000;
    const mmPerPx = pw && pw > 0 ? widthMm / pw : undefined;
    setBackground(room.id, {
      id: newId('bg'),
      src: data.url,
      mime: data.mime,
      tracingAssetId: data.assetId,
      vectorDxfUrl: data.vectorDxfUrl,
      tracingLayers,
      sourcePixelWidth: pw,
      sourcePixelHeight: ph,
      mmPerPx,
      layerId: 'layer-tracing',
      x: 0,
      y: 0,
      widthMm,
      heightMm,
      rotation: 0,
      opacity: 0.45,
      locked: false,
    });
    toast.success(label);
  }

  async function onDwgFile(file: File) {
    if (!room) return;
    if (!file.name.toLowerCase().endsWith('.dwg')) {
      toast.error('Choose a .dwg file.');
      return;
    }
    setUploading(true);
    try {
      const fd = new FormData();
      fd.append('file', file);
      const { data } = await designApi.post<{
        assetId: string;
        url: string;
        mime: string;
        vectorDxfUrl: string;
        layers: string[];
        sourcePixelWidth?: number;
        sourcePixelHeight?: number;
      }>('/tracing/dwg', fd, { headers: { 'Content-Type': 'multipart/form-data' } });
      await applyVectorUnderlay(data, 'DWG imported as tracing underlay');
    } catch (err) {
      console.error(err);
      toastApiError(
        err,
        'DWG import failed — try Save As ASCII DXF in CAD, or use a PNG/JPEG underlay.'
      );
    } finally {
      setUploading(false);
    }
  }

  async function onDxfFile(file: File) {
    if (!room) return;
    if (!file.name.toLowerCase().endsWith('.dxf')) {
      toast.error('Choose a .dxf file.');
      return;
    }
    setUploading(true);
    try {
      const fd = new FormData();
      fd.append('file', file);
      const { data } = await designApi.post<{
        assetId: string;
        url: string;
        mime: string;
        vectorDxfUrl: string;
        layers: string[];
        sourcePixelWidth?: number;
        sourcePixelHeight?: number;
      }>('/tracing/dxf', fd, { headers: { 'Content-Type': 'multipart/form-data' } });
      await applyVectorUnderlay(data, 'DXF imported as tracing underlay');
    } catch (err) {
      console.error(err);
      toastApiError(err, 'DXF import failed — re-save as ASCII DXF or use image upload.');
    } finally {
      setUploading(false);
    }
  }

  return (
    <div className="p-3 space-y-3 text-xs">
      {!bg ? (
        <div className="grid grid-cols-1 gap-2">
          <button
            type="button"
            className="ws-tool-btn w-full flex items-center justify-center gap-2 py-3 border border-dashed border-[color:var(--border)] rounded-md"
            onClick={() => fileRef.current?.click()}
          >
            <ArrowUpTrayIcon className="size-4" />
            {uploading ? 'Uploading…' : 'Upload image (PNG / JPEG / WebP)'}
          </button>
          <button
            type="button"
            className="ws-tool-btn w-full flex items-center justify-center gap-2 py-3 border border-dashed border-[color:var(--border)] rounded-md"
            onClick={() => dxfRef.current?.click()}
          >
            <DocumentTextIcon className="size-4" />
            {uploading ? 'Working…' : 'Import DXF tracing'}
          </button>
          <button
            type="button"
            className="ws-tool-btn w-full flex items-center justify-center gap-2 py-3 border border-dashed border-[color:var(--border)] rounded-md"
            onClick={() => dwgRef.current?.click()}
          >
            <DocumentTextIcon className="size-4" />
            {uploading ? 'Working…' : 'Import DWG tracing'}
          </button>
          <p className="text-[10px] text-[color:var(--muted-foreground)] leading-relaxed">
            DXF or DWG → server writes an <span className="font-medium">SVG underlay</span> plus ASCII{' '}
            <span className="font-medium">DXF</span> sidecar. Use the layer list to filter what appears on the plan.
            If DWG cannot be read, save as <span className="font-medium">ASCII DXF</span> or use{' '}
            <span className="font-medium">image upload</span>.
          </p>
        </div>
      ) : (
        <>
          <div className="flex items-center gap-2">
            <PhotoIcon className="size-4" />
            <span className="truncate flex-1">{bg.src.split('/').pop()}</span>
            <button
              type="button"
              className="ws-tool-btn p-1.5"
              onClick={() => updateBackground(room.id, { locked: !bg.locked })}
              title={bg.locked ? 'Unlock layer' : 'Lock layer'}
            >
              {bg.locked ? <LockClosedIcon className="size-4" /> : <LockOpenIcon className="size-4" />}
            </button>
            <button
              type="button"
              className="ws-tool-btn p-1.5"
              onClick={() => setBackground(room.id, null)}
              title="Remove background"
            >
              <TrashIcon className="size-4" />
            </button>
          </div>

          <p className="text-[color:var(--muted-foreground)] leading-relaxed">
            Visibility follows the <span className="font-medium text-[color:var(--foreground)]">Tracing Background</span>{' '}
            entry in the layer set (Layers panel).
          </p>

          {bg.vectorDxfUrl && (
            <a
              className="block text-[color:var(--primary)] underline truncate"
              href={bg.vectorDxfUrl}
              target="_blank"
              rel="noreferrer"
              title="Download sidecar ASCII DXF exported from the DWG"
            >
              Open exported DXF (sidecar)
            </a>
          )}

          {bg.tracingAssetId && (bg.tracingLayers?.length ?? 0) > 0 && (
            <DwgLayerVisibilityControls roomId={room.id} />
          )}

          <label className="block space-y-1">
            <span className="text-[color:var(--muted-foreground)]">Opacity</span>
            <input
              type="range"
              min={0}
              max={1}
              step={0.05}
              value={bg.opacity}
              onChange={(e) => updateBackground(room.id, { opacity: Number(e.target.value) })}
              className="w-full"
              disabled={bg.locked}
            />
          </label>

          {bg.mmPerPx != null && bg.sourcePixelWidth != null && (
            <div className="rounded border border-[color:var(--border)] px-2 py-1.5 text-[color:var(--muted-foreground)]">
              Scale:{' '}
              <span className="font-mono text-[color:var(--foreground)]">{bg.mmPerPx.toFixed(4)}</span> mm/px
              <span className="opacity-80"> ({bg.sourcePixelWidth}×{bg.sourcePixelHeight ?? '—'} px)</span>
            </div>
          )}

          <div className="grid grid-cols-2 gap-2">
            <label className="block space-y-1">
              <span className="text-[color:var(--muted-foreground)]">Width (mm)</span>
              <input
                type="number"
                value={Math.round(bg.widthMm)}
                onChange={(e) => {
                  const widthMm = Math.max(1, Number(e.target.value));
                  const pw = bg.sourcePixelWidth;
                  updateBackground(room.id, {
                    widthMm,
                    mmPerPx: pw && pw > 0 ? widthMm / pw : bg.mmPerPx,
                  });
                }}
                className="ws-input w-full"
                disabled={bg.locked}
              />
            </label>
            <label className="block space-y-1">
              <span className="text-[color:var(--muted-foreground)]">Height (mm)</span>
              <input
                type="number"
                value={Math.round(bg.heightMm)}
                onChange={(e) => updateBackground(room.id, { heightMm: Math.max(1, Number(e.target.value)) })}
                className="ws-input w-full"
                disabled={bg.locked}
              />
            </label>
          </div>

          <CalibrateButton roomId={room.id} disabled={bg.locked} />
          <div className="grid grid-cols-3 gap-2">
            <button
              type="button"
              className="ws-tool-btn w-full"
              onClick={() => fileRef.current?.click()}
            >
              Replace image
            </button>
            <button
              type="button"
              className="ws-tool-btn w-full"
              onClick={() => dxfRef.current?.click()}
            >
              Replace DXF
            </button>
            <button
              type="button"
              className="ws-tool-btn w-full"
              onClick={() => dwgRef.current?.click()}
            >
              Replace DWG
            </button>
          </div>
        </>
      )}

      <input
        ref={fileRef}
        type="file"
        className="hidden"
        accept="image/png,image/jpeg,image/webp,application/pdf,.pdf"
        onChange={(e) => {
          const f = e.target.files?.[0];
          if (f) void onImageFile(f);
          e.target.value = '';
        }}
      />
      <input
        ref={dxfRef}
        type="file"
        className="hidden"
        accept=".dxf,application/dxf,image/vnd.dxf"
        onChange={(e) => {
          const f = e.target.files?.[0];
          if (f) void onDxfFile(f);
          e.target.value = '';
        }}
      />
      <input
        ref={dwgRef}
        type="file"
        className="hidden"
        accept=".dwg,application/acad,image/vnd.dwg"
        onChange={(e) => {
          const f = e.target.files?.[0];
          if (f) void onDwgFile(f);
          e.target.value = '';
        }}
      />
    </div>
  );
}

function DwgLayerVisibilityControls({ roomId }: { roomId: string }) {
  const updateBackground = useDesignStore((s) => s.updateBackground);
  const debounceRef = useRef<ReturnType<typeof setTimeout> | null>(null);

  const bg = useDesignStore((s) => {
    const r = s.state.rooms.find((x) => x.id === roomId);
    return r?.background;
  });

  useEffect(() => {
    return () => {
      if (debounceRef.current) clearTimeout(debounceRef.current);
    };
  }, []);

  if (!bg?.tracingAssetId || !bg.tracingLayers?.length) return null;

  function scheduleRerender(nextLayers: { name: string; visible: boolean }[]) {
    if (debounceRef.current) clearTimeout(debounceRef.current);
    debounceRef.current = setTimeout(async () => {
      const cur = useDesignStore.getState().state.rooms.find((r) => r.id === roomId)?.background;
      if (!cur?.tracingAssetId || cur.locked) return;
      const vis = nextLayers.filter((l) => l.visible).map((l) => l.name);
      const visibleLayers = vis.length > 0 ? vis : [nextLayers[0]!.name];
      try {
        const { data } = await designApi.post<{ url: string; mime: string }>('/tracing/dwg-render', {
          assetId: cur.tracingAssetId,
          visibleLayers,
        });
        updateBackground(roomId, { src: data.url, mime: data.mime });
      } catch (err) {
        console.error(err);
        toastApiError(err, 'Could not refresh vector layer view');
      }
    }, 450);
  }

  return (
    <div className="rounded border border-[color:var(--border)] p-2 space-y-1.5 max-h-44 overflow-y-auto">
      <div className="text-[10px] uppercase tracking-wider text-[color:var(--muted-foreground)]">Vector layers on underlay</div>
      {bg.tracingLayers.map((row, i) => (
        <label key={`${row.name}-${i}`} className="flex items-center gap-2 cursor-pointer select-none">
          <input
            type="checkbox"
            checked={row.visible}
            disabled={bg.locked}
            onChange={() => {
              const next = bg.tracingLayers!.map((r, j) =>
                j === i ? { ...r, visible: !r.visible } : r
              );
              updateBackground(roomId, { tracingLayers: next });
              scheduleRerender(next);
            }}
          />
          <span className="truncate font-mono text-[11px]">{row.name}</span>
        </label>
      ))}
    </div>
  );
}

function CalibrateButton({ roomId, disabled }: { roomId: string; disabled?: boolean }) {
  const [picking, setPicking] = useState<null | { p1?: { x: number; y: number } }>(null);
  const updateBackground = useDesignStore((s) => s.updateBackground);
  const setHud = useWorkspaceStore((s) => s.setHud);

  useEffect(() => {
    if (!picking) return;
    const onClick = (e: MouseEvent) => {
      const target = e.target as HTMLElement;
      if (!target.closest('.konvajs-content')) return;
      const cursorX = useWorkspaceStore.getState().cursorWorldX;
      const cursorY = useWorkspaceStore.getState().cursorWorldY;
      const point = { x: cursorX, y: cursorY };
      if (!picking.p1) {
        setPicking({ p1: point });
        setHud({ snap: 'Pick second point' });
        return;
      }
      const dxScreen = point.x - picking.p1.x;
      const dyScreen = point.y - picking.p1.y;
      const measuredMm = Math.hypot(dxScreen, dyScreen);
      const knownStr = window.prompt(
        `Real-world distance between the two points (mm)?\n(Plan currently measures this segment as ${Math.round(measuredMm)} mm.)`,
        '1000'
      );
      const known = Number(knownStr);
      if (Number.isFinite(known) && known > 0 && measuredMm > 0) {
        const room = useDesignStore.getState().state.rooms.find((r) => r.id === roomId);
        if (room?.background) {
          const factor = known / measuredMm;
          const nw = room.background.widthMm * factor;
          const nh = room.background.heightMm * factor;
          const pw = room.background.sourcePixelWidth;
          updateBackground(roomId, {
            widthMm: nw,
            heightMm: nh,
            mmPerPx: pw && pw > 0 ? nw / pw : room.background.mmPerPx,
          });
        }
      }
      setPicking(null);
      setHud({ snap: null });
    };
    const onEsc = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        setPicking(null);
        setHud({ snap: null });
      }
    };
    window.addEventListener('click', onClick);
    window.addEventListener('keydown', onEsc);
    return () => {
      window.removeEventListener('click', onClick);
      window.removeEventListener('keydown', onEsc);
    };
  }, [picking, roomId, setHud, updateBackground]);

  return (
    <button
      type="button"
      className="ws-tool-btn w-full flex items-center justify-center gap-2"
      onClick={() => {
        if (picking) {
          setPicking(null);
          setHud({ snap: null });
        } else {
          setPicking({});
          setHud({ snap: 'Pick first point' });
        }
      }}
      disabled={disabled}
    >
      <ArrowsPointingOutIcon className="size-4" />
      {picking ? (picking.p1 ? 'Pick second point…' : 'Pick first point…') : 'Calibrate scale (2 pts)'}
    </button>
  );
}

function readImageSize(file: File): Promise<{ w: number; h: number }> {
  return new Promise((resolve, reject) => {
    if (!file.type.startsWith('image/')) {
      reject(new Error('Not an image'));
      return;
    }
    const url = URL.createObjectURL(file);
    const img = new Image();
    img.onload = () => {
      resolve({ w: img.naturalWidth, h: img.naturalHeight });
      URL.revokeObjectURL(url);
    };
    img.onerror = () => {
      reject(new Error('failed'));
      URL.revokeObjectURL(url);
    };
    img.src = url;
  });
}
