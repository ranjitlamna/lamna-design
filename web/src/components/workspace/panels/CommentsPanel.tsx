import { useState } from 'react';
import { ChatBubbleLeftEllipsisIcon, CheckCircleIcon, TrashIcon } from '@heroicons/react/24/outline';
import { useOptionalDesignId } from '../dock/DesignContext';
import {
  useComments,
  useCreateComment,
  usePatchComment,
  useDeleteComment,
} from '../../../hooks/useComments';
import { useDesignStore } from '../../../stores/design.store';
import { useWorkspaceStore } from '../../../stores/workspace.store';
import { getPreviewCameraPoseOrNull } from '../../../lib/previewCameraBookmark';
import { applyCameraBookmark } from '../../../lib/previewCameraBookmark';
import type { CameraBookmark } from '@lamna/types';

/**
 * Right-dock comments thread for the open design. Comments can be anchored to
 * a 2D world point (via the live cursor) or to the currently selected module.
 */
export function CommentsPanel() {
  const designId = useOptionalDesignId();
  const list = useComments(designId);
  const create = useCreateComment();
  const patch = usePatchComment();
  const del = useDeleteComment();
  const cursorX = useWorkspaceStore((s) => s.cursorWorldX);
  const cursorY = useWorkspaceStore((s) => s.cursorWorldY);
  const selection = useWorkspaceStore((s) => s.selection);
  const selectedRoom = useDesignStore((s) => s.selectedRoomId);
  const selectedModuleId = useDesignStore((s) => s.selectedModuleId);
  const pendingAnchor = useWorkspaceStore((s) => s.pendingCommentAnchor);
  const setPendingAnchor = useWorkspaceStore((s) => s.setPendingCommentAnchor);
  const [draft, setDraft] = useState('');
  const [anchor, setAnchor] = useState<'cursor' | 'module' | 'none' | 'pin'>('none');
  const [cutlistPanel, setCutlistPanel] = useState('');
  const [workOrderId, setWorkOrderId] = useState('');
  const activeSceneId = useDesignStore((s) => {
    const scenes = s.state.cameraBookmarks ?? [];
    return scenes[scenes.length - 1]?.id;
  });

  // When the comment tool drops a pin we auto-arm the panel: the next
  // posted comment uses the pin's coordinates and the panel scrolls to
  // the composer. The user can still cancel by clearing the textarea.
  if (pendingAnchor && anchor !== 'pin') {
    setAnchor('pin');
  }

  if (!designId) {
    return (
      <p className="p-4 text-xs text-[color:var(--muted-foreground)]">
        Open a design to comment.
      </p>
    );
  }

  const onSubmit = async () => {
    if (!draft.trim()) return;
    const usePin = anchor === 'pin' && pendingAnchor;
    const pose = getPreviewCameraPoseOrNull();
    const cameraJson = pose ? JSON.stringify({ id: 'comment-cam', name: 'Comment view', ...pose }) : undefined;
    await create.mutateAsync({
      designId,
      body: draft.trim(),
      anchorRoomId:
        usePin
          ? pendingAnchor.roomId
          : anchor !== 'none'
            ? selectedRoom ?? undefined
            : undefined,
      anchorX: usePin ? pendingAnchor.x : anchor === 'cursor' ? cursorX : undefined,
      anchorY: usePin ? pendingAnchor.y : anchor === 'cursor' ? cursorY : undefined,
      anchorModuleId:
        anchor === 'module' && selection.kind === 'module'
          ? selection.id
          : anchor === 'module' &&
              (selection.kind === 'wardrobe-internal' ||
                selection.kind === 'module-face' ||
                selection.kind === 'module-door-leaf')
            ? selectedModuleId ?? undefined
            : undefined,
      sceneId: activeSceneId,
      cameraJson,
      anchorCutlistPanel: cutlistPanel.trim() || undefined,
      anchorWorkOrderId: workOrderId.trim() || undefined,
    });
    setDraft('');
    setAnchor('none');
    setCutlistPanel('');
    setWorkOrderId('');
    if (usePin) setPendingAnchor(null);
  };

  const jumpToComment = (c: { cameraJson?: string }) => {
    if (!c.cameraJson) return;
    try {
      applyCameraBookmark(JSON.parse(c.cameraJson) as CameraBookmark);
    } catch {
      /* ignore malformed */
    }
  };

  const items = list.data ?? [];
  const open = items.filter((c) => !c.resolved);
  const resolved = items.filter((c) => c.resolved);

  return (
    <div className="h-full flex flex-col">
      <div className="border-b border-[color:var(--border)] px-3 py-2 flex items-center gap-1.5">
        <ChatBubbleLeftEllipsisIcon className="size-3.5" />
        <span className="text-xs font-semibold">Comments</span>
        <span className="ml-auto text-[10px] text-[color:var(--muted-foreground)]">
          {open.length} open · {resolved.length} resolved
        </span>
      </div>
      <div className="flex-1 overflow-auto">
        {list.isLoading ? (
          <p className="p-3 text-xs text-[color:var(--muted-foreground)]">Loading…</p>
        ) : items.length === 0 ? (
          <p className="p-3 text-xs text-[color:var(--muted-foreground)]">No comments yet.</p>
        ) : (
          <ul className="divide-y divide-[color:var(--border)]">
            {[...open, ...resolved].map((c) => (
              <li
                key={c.id}
                className={`px-3 py-2 cursor-pointer hover:bg-[color:var(--muted)]/30 ${c.resolved ? 'opacity-60' : ''}`}
                onClick={() => jumpToComment(c)}
              >
                <div className="flex items-start gap-2">
                  <div className="flex-1 min-w-0">
                    <div className="text-[10px] text-[color:var(--muted-foreground)]">
                      {c.authorName ?? c.authorId} · {new Date(c.createdAt).toLocaleString()}
                    </div>
                    <p className="text-xs text-[color:var(--foreground)] whitespace-pre-wrap break-words">
                      {c.body}
                    </p>
                    {(c.anchorX !== undefined || c.anchorModuleId || c.anchorCutlistPanel || c.anchorWorkOrderId) && (
                      <div className="text-[10px] text-[color:var(--muted-foreground)] mt-0.5 space-y-0.5">
                        {c.anchorModuleId ? (
                          <div>@module {c.anchorModuleId.slice(0, 8)}…</div>
                        ) : c.anchorX !== undefined ? (
                          <div>@{Math.round(c.anchorX ?? 0)},{Math.round(c.anchorY ?? 0)}mm</div>
                        ) : null}
                        {c.anchorCutlistPanel ? <div>Panel: {c.anchorCutlistPanel}</div> : null}
                        {c.anchorWorkOrderId ? <div>WO: {c.anchorWorkOrderId.slice(0, 8)}…</div> : null}
                        {c.cameraJson ? <div className="text-sky-600">Has saved view</div> : null}
                      </div>
                    )}
                  </div>
                  <div className="flex items-center gap-0.5">
                    <button
                      type="button"
                      onClick={(e) => {
                        e.stopPropagation();
                        patch.mutate({ id: c.id, designId, resolved: !c.resolved });
                      }}
                      title={c.resolved ? 'Mark open' : 'Resolve'}
                      className="text-[color:var(--muted-foreground)] hover:text-emerald-600 p-0.5"
                    >
                      <CheckCircleIcon className="size-3.5" />
                    </button>
                    <button
                      type="button"
                      onClick={(e) => {
                        e.stopPropagation();
                        del.mutate({ id: c.id, designId });
                      }}
                      title="Delete"
                      className="text-[color:var(--muted-foreground)] hover:text-red-600 p-0.5"
                    >
                      <TrashIcon className="size-3.5" />
                    </button>
                  </div>
                </div>
              </li>
            ))}
          </ul>
        )}
      </div>
      <div className="border-t border-[color:var(--border)] p-2 space-y-1.5">
        <textarea
          rows={2}
          placeholder="Add a comment…"
          value={draft}
          onChange={(e) => setDraft(e.target.value)}
          onKeyDown={(e) => {
            if ((e.metaKey || e.ctrlKey) && e.key === 'Enter') onSubmit();
          }}
          className="ws-input text-xs w-full resize-none"
        />
        <div className="flex items-center gap-1">
          <select
            value={anchor}
            onChange={(e) => setAnchor(e.target.value as typeof anchor)}
            className="ws-input h-6 text-[10px]"
          >
            <option value="none">No anchor</option>
            <option value="cursor">Pin at cursor</option>
            <option
              value="module"
              disabled={
                (selection.kind !== 'module' &&
                  selection.kind !== 'wardrobe-internal' &&
                  selection.kind !== 'module-face' &&
                  selection.kind !== 'module-door-leaf') ||
                !selectedModuleId
              }
            >
              Pin to selected module
            </option>
            {pendingAnchor ? <option value="pin">Pin at dropped point</option> : null}
          </select>
        </div>
        <div className="grid grid-cols-2 gap-1">
          <input
            type="text"
            placeholder="Cutlist panel (optional)"
            value={cutlistPanel}
            onChange={(e) => setCutlistPanel(e.target.value)}
            className="ws-input h-6 text-[10px]"
          />
          <input
            type="text"
            placeholder="Work order id (optional)"
            value={workOrderId}
            onChange={(e) => setWorkOrderId(e.target.value)}
            className="ws-input h-6 text-[10px]"
          />
        </div>
        <div className="flex items-center gap-1">
          <button
            type="button"
            onClick={onSubmit}
            disabled={!draft.trim() || create.isPending}
            className="ml-auto rounded-md bg-[color:var(--primary)] px-2 py-0.5 text-[10px] font-semibold text-[color:var(--primary-foreground)] hover:bg-[color:var(--primary-dim)] disabled:opacity-50"
          >
            {create.isPending ? 'Posting…' : 'Post'}
          </button>
        </div>
      </div>
    </div>
  );
}
