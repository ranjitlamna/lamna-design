import { useCallback, useEffect, useMemo, useState } from 'react';
import type { CameraBookmark } from '@lamna/types';
import { useDesignStore } from '../../stores/design.store';
import { applyCameraBookmark } from '../../lib/previewCameraBookmark';
import { useWorkspaceStore } from '../../stores/workspace.store';

function renderScenes(bookmarks: CameraBookmark[]): CameraBookmark[] {
  return bookmarks.filter((b) => b.renderCompareUrl);
}

/** Full-screen presentation of saved render scenes (rev 17). */
export function RenderSceneSlideshowHost() {
  const open = useWorkspaceStore((s) => s.renderSlideshowOpen);
  const close = useWorkspaceStore((s) => s.setRenderSlideshowOpen);
  const bookmarks = useDesignStore((s) => s.state.cameraBookmarks) ?? [];
  const scenes = useMemo(() => renderScenes(bookmarks), [bookmarks]);

  if (!open || scenes.length === 0) return null;

  return <RenderSceneSlideshow scenes={scenes} onClose={() => close(false)} />;
}

function RenderSceneSlideshow({
  scenes,
  onClose,
}: {
  scenes: CameraBookmark[];
  onClose: () => void;
}) {
  const [idx, setIdx] = useState(0);
  const [opacity, setOpacity] = useState(35);
  const [autoplay, setAutoplay] = useState(false);
  const scene = scenes[idx]!;

  const go = useCallback(
    (next: number) => {
      const clamped = ((next % scenes.length) + scenes.length) % scenes.length;
      setIdx(clamped);
      applyCameraBookmark(scenes[clamped]!);
      setOpacity(scenes[clamped]!.renderCompareOpacity ?? 35);
    },
    [scenes]
  );

  useEffect(() => {
    applyCameraBookmark(scene);
    setOpacity(scene.renderCompareOpacity ?? 35);
  }, [scene]);

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
      if (e.key === 'ArrowRight') go(idx + 1);
      if (e.key === 'ArrowLeft') go(idx - 1);
      if (e.key === ' ') {
        e.preventDefault();
        setAutoplay((v) => !v);
      }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [go, idx, onClose]);

  useEffect(() => {
    if (!autoplay) return;
    const t = window.setInterval(() => go(idx + 1), 5000);
    return () => window.clearInterval(t);
  }, [autoplay, go, idx]);

  return (
    <div
      className="fixed inset-0 z-[100] flex flex-col bg-black text-white"
      data-testid="render-scene-slideshow"
      role="dialog"
      aria-label="Render scene presentation"
    >
      <div className="relative flex-1 min-h-0">
        <img
          src={scene.renderCompareUrl!}
          alt=""
          className="absolute inset-0 h-full w-full object-contain bg-black select-none"
          draggable={false}
        />
        {scene.renderCompareModelUrl ? (
          <img
            src={scene.renderCompareModelUrl}
            alt=""
            className="absolute inset-0 h-full w-full object-contain select-none pointer-events-none"
            style={{ opacity: opacity / 100 }}
            draggable={false}
          />
        ) : null}
      </div>
      <div className="flex flex-wrap items-center gap-3 border-t border-white/20 bg-black/80 px-4 py-3 text-sm">
        <span className="font-medium truncate max-w-[40vw]">{scene.name}</span>
        <span className="text-white/60">
          {idx + 1} / {scenes.length}
        </span>
        <label className="flex items-center gap-2 flex-1 min-w-[140px]">
          Model
          <input
            type="range"
            min={0}
            max={100}
            step={5}
            value={opacity}
            onChange={(e) => setOpacity(Number(e.target.value))}
            className="flex-1"
          />
        </label>
        <button type="button" className="rounded border border-white/30 px-3 py-1" onClick={() => go(idx - 1)}>
          ← Prev
        </button>
        <button type="button" className="rounded border border-white/30 px-3 py-1" onClick={() => go(idx + 1)}>
          Next →
        </button>
        <button
          type="button"
          className={`rounded border px-3 py-1 ${autoplay ? 'bg-white text-black' : 'border-white/30'}`}
          onClick={() => setAutoplay((v) => !v)}
        >
          {autoplay ? 'Pause' : 'Autoplay'}
        </button>
        <button type="button" className="rounded bg-white/10 px-3 py-1" onClick={onClose}>
          Exit
        </button>
      </div>
    </div>
  );
}
