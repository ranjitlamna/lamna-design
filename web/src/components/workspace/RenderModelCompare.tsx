import { useCallback, useEffect, useState } from 'react';
import { toast } from 'sonner';
import { captureViewportSnapshotDataUrl } from '../../lib/previewViewportSnapshot';
import { saveRenderCompareAsScene } from '../../lib/previewCameraBookmark';

/** SketchUp-style render ↔ model compare slider (rev 15 gap). */
export function RenderModelCompare({
  renderUrl,
  compact,
}: {
  renderUrl: string;
  compact?: boolean;
}) {
  const [modelUrl, setModelUrl] = useState<string | null>(null);
  const [opacity, setOpacity] = useState(35);

  const refreshModel = useCallback(() => {
    setModelUrl(captureViewportSnapshotDataUrl());
  }, []);

  useEffect(() => {
    refreshModel();
  }, [refreshModel, renderUrl]);

  const onSaveScene = () => {
    const result = saveRenderCompareAsScene({
      renderUrl,
      modelUrl,
      opacity,
    });
    if (result === 'no-camera') {
      toast.message('Open a 3D view first — scenes capture camera + overlay.');
      return;
    }
    toast.success('Render compare saved as scene');
  };

  return (
    <div className={compact ? 'space-y-1' : 'mt-1 pt-1 border-t border-slate-100 space-y-1'}>
      <div className="flex items-center justify-between gap-2">
        <p className="text-[10px] text-slate-500">Model overlay — blend render with live 3D view</p>
        <div className="flex gap-1 shrink-0">
          <button
            type="button"
            onClick={onSaveScene}
            className="text-[10px] px-1.5 py-0.5 rounded border border-emerald-300 text-emerald-800 hover:bg-emerald-50"
            data-testid="render-save-scene"
          >
            Save scene
          </button>
          <button
            type="button"
            onClick={refreshModel}
            className="text-[10px] px-1.5 py-0.5 rounded border border-slate-200 text-slate-600 hover:bg-slate-50"
            data-testid="render-model-refresh"
          >
            Refresh
          </button>
        </div>
      </div>
      <div
        className={`relative w-full ${compact ? 'aspect-[16/9]' : 'aspect-[16/9]'} rounded border border-slate-200 overflow-hidden bg-black`}
        data-testid="render-model-compare"
      >
        <img
          src={renderUrl}
          alt="Render output"
          className="absolute inset-0 w-full h-full object-cover select-none pointer-events-none"
          draggable={false}
        />
        {modelUrl ? (
          <img
            src={modelUrl}
            alt="Model snapshot"
            className="absolute inset-0 w-full h-full object-cover select-none pointer-events-none mix-blend-normal"
            style={{ opacity: opacity / 100 }}
            draggable={false}
          />
        ) : (
          <p className="absolute inset-0 flex items-center justify-center text-[10px] text-slate-400 px-2 text-center">
            Open 3D view to capture model overlay
          </p>
        )}
      </div>
      <label className="block text-[10px] text-slate-500">
        Model opacity: <span className="font-mono">{opacity}%</span>
        <input
          type="range"
          min={0}
          max={100}
          step={5}
          value={opacity}
          onChange={(e) => setOpacity(Number(e.target.value))}
          className="block w-full mt-0.5"
          data-testid="render-model-opacity"
        />
      </label>
    </div>
  );
}
