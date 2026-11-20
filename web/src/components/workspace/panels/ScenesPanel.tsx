import { useDesignStore } from '../../../stores/design.store';
import { useWorkspaceStore } from '../../../stores/workspace.store';
import {
  applyCameraBookmark,
  saveSceneOrToast,
  updateSceneFromCurrentView,
} from '../../../lib/previewCameraBookmark';

/** Bookmark list for the Default Tray — mirrors the scene tab strip. */
export function ScenesPanel() {
  const bookmarks = useDesignStore((s) => s.state.cameraBookmarks) ?? [];
  const removeBookmark = useDesignStore((s) => s.removeCameraBookmark);
  const moveBookmark = useDesignStore((s) => s.moveCameraBookmark);
  const setRenderSlideshowOpen = useWorkspaceStore((s) => s.setRenderSlideshowOpen);
  const renderSceneCount = bookmarks.filter((b) => b.renderCompareUrl).length;

  return (
    <div className="p-2 space-y-2 text-[11px]">
      <button
        type="button"
        onClick={() => saveSceneOrToast()}
        className="w-full rounded border border-dashed border-[color:var(--border)] px-2 py-1 text-[color:var(--muted-foreground)] hover:bg-[color:var(--muted)]"
      >
        + Add scene from current view
      </button>
      {renderSceneCount > 0 ? (
        <button
          type="button"
          onClick={() => setRenderSlideshowOpen(true)}
          className="w-full rounded border border-violet-300 bg-violet-50 px-2 py-1 text-violet-900 hover:bg-violet-100"
          data-testid="scenes-slideshow-open"
        >
          ▶ Present {renderSceneCount} render scene{renderSceneCount === 1 ? '' : 's'}
        </button>
      ) : null}
      {bookmarks.length === 0 ? (
        <p className="text-[color:var(--muted-foreground)]">No scenes yet.</p>
      ) : (
        <ul className="space-y-1">
          {bookmarks.map((b, i) => (
            <li
              key={b.id}
              className="flex items-center gap-1 rounded border border-[color:var(--border)] bg-[color:var(--background)] px-1 py-0.5"
            >
              <button
                type="button"
                className="flex-1 truncate text-left hover:underline"
                onClick={() => applyCameraBookmark(b)}
                title="Restore camera, layers, view mode, and render overlay"
              >
                {b.renderCompareUrl ? '🎨 ' : ''}
                {b.name}
              </button>
              <button
                type="button"
                className="shrink-0 px-1 text-[color:var(--muted-foreground)] hover:text-[color:var(--foreground)]"
                title="Update from current view"
                onClick={() => updateSceneFromCurrentView(b.id)}
              >
                ↻
              </button>
              <button
                type="button"
                disabled={i === 0}
                className="shrink-0 px-0.5 disabled:opacity-30"
                onClick={() => moveBookmark(b.id, -1)}
                aria-label="Move up"
              >
                ↑
              </button>
              <button
                type="button"
                disabled={i === bookmarks.length - 1}
                className="shrink-0 px-0.5 disabled:opacity-30"
                onClick={() => moveBookmark(b.id, 1)}
                aria-label="Move down"
              >
                ↓
              </button>
              <button
                type="button"
                className="shrink-0 px-1 text-red-600"
                onClick={() => removeBookmark(b.id)}
                aria-label="Delete scene"
              >
                ×
              </button>
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}
