import { useCallback, useState } from 'react';
import { toast } from 'sonner';
import { useWorkspace } from '../../stores/workspace.store';
import {
  clearRenderCompareOverlay,
  exportRenderCompareComposite,
  refreshRenderCompareModelSnapshot,
} from '../../lib/renderCompareOverlay';

/** SketchUp-style render overlay on the live 3D viewport (rev 17 render gap). */
export function RenderCompareOverlay() {
  const overlay = useWorkspace((s) => s.renderCompareOverlay);
  const setOverlay = useWorkspace((s) => s.setRenderCompareOverlay);
  const [exportBusy, setExportBusy] = useState(false);

  const onOpacity = useCallback(
    (opacity: number) => {
      if (!overlay) return;
      setOverlay({ ...overlay, opacity });
    },
    [overlay, setOverlay]
  );

  if (!overlay) return null;

  return (
    <div
      className="pointer-events-none absolute inset-0 z-20 flex flex-col"
      data-testid="render-compare-overlay"
      aria-label="Render scene overlay"
    >
      <div className="relative flex-1 min-h-0">
        <img
          src={overlay.renderUrl}
          alt=""
          className="absolute inset-0 h-full w-full object-cover select-none"
          draggable={false}
        />
        {overlay.modelUrl ? (
          <img
            src={overlay.modelUrl}
            alt=""
            className="absolute inset-0 h-full w-full object-cover select-none"
            style={{ opacity: overlay.opacity / 100 }}
            draggable={false}
          />
        ) : null}
      </div>
      <div className="pointer-events-auto flex flex-wrap items-center gap-2 border-t border-black/20 bg-black/70 px-3 py-2 text-[11px] text-white backdrop-blur-sm">
        <span className="font-medium truncate max-w-[140px]">
          {overlay.sceneName ?? 'Render scene'}
        </span>
        <label className="flex items-center gap-1 flex-1 min-w-[120px]">
          Model
          <input
            type="range"
            min={0}
            max={100}
            step={5}
            value={overlay.opacity}
            onChange={(e) => onOpacity(Number(e.target.value))}
            className="flex-1"
            data-testid="render-overlay-opacity"
          />
          <span className="font-mono w-8 text-right">{overlay.opacity}%</span>
        </label>
        <button
          type="button"
          className="rounded border border-white/30 px-2 py-0.5 hover:bg-white/10"
          onClick={() => refreshRenderCompareModelSnapshot()}
          data-testid="render-overlay-refresh-model"
        >
          Refresh model
        </button>
        <button
          type="button"
          disabled={exportBusy}
          className="rounded border border-white/30 px-2 py-0.5 hover:bg-white/10 disabled:opacity-50"
          onClick={() => {
            setExportBusy(true);
            void exportRenderCompareComposite(overlay)
              .then(() => toast.success('Composite exported'))
              .catch(() => toast.error('Export failed'))
              .finally(() => setExportBusy(false));
          }}
          data-testid="render-overlay-export"
        >
          {exportBusy ? '…' : 'Export JPG'}
        </button>
        <button
          type="button"
          className="rounded border border-white/30 px-2 py-0.5 hover:bg-white/10"
          onClick={() => clearRenderCompareOverlay()}
          data-testid="render-overlay-dismiss"
        >
          Dismiss
        </button>
      </div>
    </div>
  );
}
