import { useNavigate } from 'react-router-dom';
import { useState } from 'react';
import { toast } from 'sonner';
import { autoDimensionRoom } from '@lamna/parametric';
import {
  ArrowLeftIcon,
  ArrowUturnLeftIcon,
  ArrowUturnRightIcon,
  CommandLineIcon,
  PaintBrushIcon,
  PresentationChartLineIcon,
  WrenchScrewdriverIcon,
} from '@heroicons/react/24/outline';
import { temporalStore, useDesignStore, useTemporal } from '../../stores/design.store';
import { useUpdateDesign } from '../../hooks/useDesigns';
import { useWorkspaceStore } from '../../stores/workspace.store';
import { PresenceBadge } from './PresenceBadge';
import { SyncStatusPill } from './SyncStatusPill';
import { ViewModeSwitcher } from './ViewModeSwitcher';
import { NotificationBell } from './NotificationBell';
import { DesignLockBadge } from './DesignLockBadge';
import { useAutoDesignLock } from '../../hooks/useAutoDesignLock';
import { newId } from '../../lib/ids';

interface TopRibbonProps {
  designId: string;
  designName: string;
}

export function TopRibbon({ designId, designName }: TopRibbonProps) {
  const navigate = useNavigate();
  const undo = useTemporal((t) => t.undo);
  const redo = useTemporal((t) => t.redo);
  const pastStates = useTemporal((t) => t.pastStates);
  const futureStates = useTemporal((t) => t.futureStates);
  const state = useDesignStore((s) => s.state);
  const serverRevision = useDesignStore((s) => s.serverRevision);
  const hasUnsaved = useDesignStore((s) => s.revision !== s.lastSavedRevision);
  const markSaved = useDesignStore((s) => s.markSaved);
  const updateDesign = useUpdateDesign();
  const togglePalette = useWorkspaceStore((s) => s.togglePalette);
  const setPresent = useWorkspaceStore((s) => s.setPresentMode);
  const { takeOver } = useAutoDesignLock(designId);
  const selectedRoomId = useDesignStore((s) => s.selectedRoomId);
  const replaceRoomLinearDimensions = useDesignStore((s) => s.replaceRoomLinearDimensions);

  const onAutoDimAllWalls = () => {
    const room =
      state.rooms.find((r) => r.id === selectedRoomId) ?? state.rooms[0];
    if (!room) {
      toast.error('No room to dimension');
      return;
    }
    const dims = autoDimensionRoom(room.walls, room.doors ?? [], room.windows ?? []);
    const next = dims.map((d) => ({ ...d, id: newId('dim') }));
    replaceRoomLinearDimensions(room.id, next);
    if (next.length === 0) toast.message('No dimensions generated (no walls?)');
    else
      toast.success(
        `Applied ${next.length} wall auto-dimension${next.length === 1 ? '' : 's'} (replaced previous linear dimensions)`
      );
  };

  const [saveVersionOpen, setSaveVersionOpen] = useState(false);
  const [versionName, setVersionName] = useState('');
  const [versionNote, setVersionNote] = useState('');

  const onSave = async () => {
    try {
      const updated = await updateDesign.mutateAsync({
        id: designId,
        state,
        expectedRevision: serverRevision,
      });
      markSaved(updated.currentRevision);
      toast.success('Saved');
    } catch (err) {
      // eslint-disable-next-line @typescript-eslint/no-explicit-any
      const status = (err as any)?.response?.status;
      if (status === 412) {
        toast.error('Conflict: someone else updated this design. Refresh first.');
      } else {
        toast.error('Save failed');
      }
    }
  };

  const onSaveNamedVersion = async () => {
    const label = versionName.trim();
    if (!label) {
      toast.error('Enter a version name');
      return;
    }
    try {
      const updated = await updateDesign.mutateAsync({
        id: designId,
        state,
        expectedRevision: serverRevision,
        versionLabel: label,
        message: versionNote.trim() || undefined,
      });
      markSaved(updated.currentRevision);
      setSaveVersionOpen(false);
      setVersionName('');
      setVersionNote('');
      toast.success('Version saved');
    } catch (err) {
      // eslint-disable-next-line @typescript-eslint/no-explicit-any
      const status = (err as any)?.response?.status;
      if (status === 412) {
        toast.error('Conflict: refresh before saving a named version.');
      } else {
        toast.error('Save version failed');
      }
    }
  };

  return (
    <div className="flex items-center justify-between gap-3 h-12 px-3 bg-[color:var(--card)] border-b border-[color:var(--border)]">
      <div className="flex items-center gap-2 min-w-0">
        <button
          onClick={() => navigate('/projects')}
          className="inline-flex items-center gap-1 px-2 py-1 text-xs font-medium text-[color:var(--muted-foreground)] hover:text-[color:var(--foreground)] hover:bg-[color:var(--muted)] rounded-md"
          title="Back to projects"
        >
          <ArrowLeftIcon className="size-3.5" />
          Projects
        </button>
        <span className="text-[color:var(--border)]">/</span>
        <span className="text-sm font-semibold text-[color:var(--foreground)] truncate" title={designName}>
          {designName}
        </span>
        {hasUnsaved && (
          <span className="inline-flex items-center gap-1 text-[10px] font-medium uppercase tracking-wider text-amber-600 bg-amber-500/10 px-1.5 py-0.5 rounded">
            <span className="size-1.5 rounded-full bg-amber-500" />
            Unsaved
          </span>
        )}
        <DesignLockBadge designId={designId} onTakeOver={takeOver} />
      </div>

      <div className="flex items-center gap-2">
        <button
          type="button"
          onClick={onAutoDimAllWalls}
          className="hidden lg:inline-flex text-[11px] px-2 py-1 rounded border border-[color:var(--border)] text-[color:var(--muted-foreground)] hover:text-[color:var(--foreground)] hover:border-[color:var(--primary)]"
          title="Replace linear dimensions with overall + opening chains for every wall (WS-P2-16)"
        >
          Auto-dim walls
        </button>
        <ViewModeSwitcher />
      </div>

      <div className="flex items-center gap-1.5">
        <SyncStatusPill designId={designId} />
        <PresenceBadge designId={designId} />
        <NotificationBell />

        <button
          onClick={togglePalette}
          className="hidden md:inline-flex items-center gap-1.5 px-2 py-1 text-xs rounded-md border border-[color:var(--border)] bg-[color:var(--background)] text-[color:var(--muted-foreground)] hover:text-[color:var(--foreground)] hover:border-[color:var(--primary)]"
          title="Command palette (Ctrl+K)"
          data-tour="command-palette"
        >
          <CommandLineIcon className="size-3.5" />
          <span className="hidden lg:inline">Command…</span>
          <kbd className="rounded bg-[color:var(--muted)] px-1.5 py-0.5 text-[10px]">⌘K</kbd>
        </button>

        <button
          onClick={() => undo()}
          disabled={pastStates.length === 0}
          className="rounded-md p-1.5 text-[color:var(--muted-foreground)] hover:text-[color:var(--foreground)] hover:bg-[color:var(--muted)] disabled:opacity-30"
          title="Undo (Ctrl+Z)"
        >
          <ArrowUturnLeftIcon className="size-4" />
        </button>
        <button
          onClick={() => redo()}
          disabled={futureStates.length === 0}
          className="rounded-md p-1.5 text-[color:var(--muted-foreground)] hover:text-[color:var(--foreground)] hover:bg-[color:var(--muted)] disabled:opacity-30"
          title="Redo (Ctrl+Shift+Z)"
        >
          <ArrowUturnRightIcon className="size-4" />
        </button>

        <span className="mx-1 h-5 w-px bg-[color:var(--border)]" />

        <button
          onClick={() => navigate(`/manufacturing/${designId}`)}
          className="inline-flex items-center gap-1.5 rounded-md border border-[color:var(--border)] px-2 py-1 text-xs font-medium hover:bg-[color:var(--muted)]"
          title="Cutlist, BOQ, and board nesting"
        >
          <WrenchScrewdriverIcon className="size-3.5" />
          <span className="hidden md:inline">Manufacturing</span>
        </button>
        <button
          onClick={() => setPresent(true)}
          className="inline-flex items-center gap-1.5 rounded-md border border-[color:var(--border)] px-2 py-1 text-xs font-medium hover:bg-[color:var(--muted)]"
          title="Present mode"
        >
          <PresentationChartLineIcon className="size-3.5" />
          <span className="hidden md:inline">Present</span>
        </button>
        <button
          onClick={() => temporalStore.getState().clear()}
          className="hidden lg:inline-flex items-center gap-1.5 rounded-md border border-[color:var(--border)] px-2 py-1 text-xs hover:bg-[color:var(--muted)]"
          title="Clear undo history"
        >
          <PaintBrushIcon className="size-3.5" />
          Clear
        </button>

        <button
          type="button"
          onClick={() => setSaveVersionOpen(true)}
          className="hidden sm:inline-flex items-center gap-1 rounded-md border border-[color:var(--border)] px-2 py-1 text-xs hover:bg-[color:var(--muted)]"
        >
          Save version…
        </button>
        <button
          onClick={onSave}
          disabled={updateDesign.isPending}
          className="inline-flex items-center gap-1 rounded-md bg-[color:var(--primary)] px-3 py-1.5 text-xs font-semibold text-[color:var(--primary-foreground)] hover:bg-[color:var(--primary-dim)] disabled:opacity-50"
        >
          {updateDesign.isPending ? 'Saving…' : 'Save'}
        </button>
      </div>

      {saveVersionOpen ? (
        <div className="fixed inset-0 z-[300] flex items-center justify-center bg-black/40 p-4">
          <div className="w-full max-w-sm rounded-lg border border-[color:var(--border)] bg-[color:var(--card)] p-4 shadow-xl space-y-2 text-xs">
            <div className="font-semibold text-sm">Save named version</div>
            <label className="block space-y-0.5">
              <span className="text-[10px] text-[color:var(--muted-foreground)]">Name</span>
              <input
                className="ws-input w-full"
                value={versionName}
                onChange={(e) => setVersionName(e.target.value)}
                placeholder="e.g. Client review B"
                autoFocus
              />
            </label>
            <label className="block space-y-0.5">
              <span className="text-[10px] text-[color:var(--muted-foreground)]">Note (optional)</span>
              <textarea
                className="ws-input w-full min-h-[4rem] resize-y"
                value={versionNote}
                onChange={(e) => setVersionNote(e.target.value)}
                placeholder="What changed?"
              />
            </label>
            <div className="flex justify-end gap-2 pt-1">
              <button
                type="button"
                className="rounded border border-[color:var(--border)] px-2 py-1"
                onClick={() => setSaveVersionOpen(false)}
              >
                Cancel
              </button>
              <button
                type="button"
                className="rounded bg-[color:var(--primary)] px-2 py-1 font-semibold text-[color:var(--primary-foreground)]"
                onClick={() => void onSaveNamedVersion()}
                disabled={updateDesign.isPending}
              >
                Save version
              </button>
            </div>
          </div>
        </div>
      ) : null}
    </div>
  );
}
