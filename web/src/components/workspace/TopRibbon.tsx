import { useNavigate } from 'react-router-dom';
import { useEffect, useRef, useState, type ReactNode } from 'react';
import { toast } from 'sonner';
import { autoDimensionRoom } from '@lamna/parametric';
import { runCsgBooleanFromSelection, runCsgBatchSubtractFromSelection } from '../../lib/csgSelection';
import { PatternArrayDialog } from './PatternArrayDialog';
import {
  ArrowLeftIcon,
  ArrowUturnLeftIcon,
  ArrowUturnRightIcon,
  ChevronDownIcon,
  CommandLineIcon,
  EllipsisHorizontalIcon,
  PaintBrushIcon,
  PaperAirplaneIcon,
  PresentationChartLineIcon,
  WrenchScrewdriverIcon,
} from '@heroicons/react/24/outline';
import { temporalStore, useDesignStore, useTemporal } from '../../stores/design.store';
import { useUpdateDesign } from '../../hooks/useDesigns';
import { usePublishToFactory } from '../../hooks/usePublishToFactory';
import { useAuthStore } from '../../stores/auth.store';
import { PortalSwitcher } from '../layout/PortalSwitcher';
import { useWorkspaceStore } from '../../stores/workspace.store';
import { PresenceBadge } from './PresenceBadge';
import { SyncStatusPill } from './SyncStatusPill';
import { NotificationBell } from './NotificationBell';
import { DesignLockBadge } from './DesignLockBadge';
import { WorkflowLockButton } from './WorkflowLockButton';
import { applyWorkflowLockBlock } from '../../lib/applyWorkflowLock';
import { downloadShortcutGuide } from '../../lib/shortcutGuide';
import { useAutoDesignLock } from '../../hooks/useAutoDesignLock';
import { useProjectsReturnPath } from '../../hooks/useProjectsReturnPath';
import { newId } from '../../lib/ids';
import { commitActiveDrafts } from '../../lib/commitDrafts';
import { clearLocalDraft, readLocalDraft, writeLocalDraft } from '../../lib/localDesignDraft';

interface TopRibbonProps {
  designId: string;
  designName: string;
  workspaceControls?: ReactNode;
}

export function TopRibbon({ designId, designName, workspaceControls }: TopRibbonProps) {
  const navigate = useNavigate();
  const projectsReturnPath = useProjectsReturnPath();
  const undo = useTemporal((t) => t.undo);
  const redo = useTemporal((t) => t.redo);
  const pastStates = useTemporal((t) => t.pastStates);
  const futureStates = useTemporal((t) => t.futureStates);
  const state = useDesignStore((s) => s.state);
  const hasUnsaved = useDesignStore((s) => s.revision !== s.lastSavedRevision);
  const markSaved = useDesignStore((s) => s.markSaved);
  const updateDesign = useUpdateDesign();
  const togglePalette = useWorkspaceStore((s) => s.togglePalette);
  const setPresent = useWorkspaceStore((s) => s.setPresentMode);
  const keymap = useWorkspaceStore((s) => s.keymap);
  const setKeymap = useWorkspaceStore((s) => s.setKeymap);
  const editorLayout = useWorkspaceStore((s) => s.editorLayout);
  const setEditorLayout = useWorkspaceStore((s) => s.setEditorLayout);
  const { takeOver } = useAutoDesignLock(designId);
  const workflowLocked = useDesignStore((s) => s.workflowLocked);
  const canDesigner = useAuthStore((s) => s.hasRole('designer'));
  const publishToFactory = usePublishToFactory(designId);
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
    if (!replaceRoomLinearDimensions(room.id, next)) return;
    if (next.length === 0) toast.message('No dimensions generated (no walls?)');
    else
      toast.success(
        `Applied ${next.length} wall auto-dimension${next.length === 1 ? '' : 's'}`
      );
  };

  const [saveVersionOpen, setSaveVersionOpen] = useState(false);
  const [arrayDialogOpen, setArrayDialogOpen] = useState(false);
  const [versionName, setVersionName] = useState('');
  const [versionNote, setVersionNote] = useState('');
  const [handoffMode, setHandoffMode] = useState<'shared' | 'cloned'>('shared');
  const [openMenu, setOpenMenu] = useState<'edit' | 'handoff' | null>(null);
  const menuRef = useRef<HTMLDivElement | null>(null);
  const saveButtonRef = useRef<HTMLButtonElement | null>(null);

  useEffect(() => {
    const saveFromKeyboard = (event: KeyboardEvent) => {
      if (!(event.ctrlKey || event.metaKey) || event.altKey || event.shiftKey || event.key.toLowerCase() !== 's') return;
      event.preventDefault();
      if (!event.repeat && !event.isComposing) saveButtonRef.current?.click();
    };
    window.addEventListener('keydown', saveFromKeyboard, true);
    return () => window.removeEventListener('keydown', saveFromKeyboard, true);
  }, []);

  useEffect(() => {
    if (!openMenu) return;
    const onDoc = (event: MouseEvent) => {
      if (menuRef.current && !menuRef.current.contains(event.target as Node)) setOpenMenu(null);
    };
    document.addEventListener('mousedown', onDoc);
    return () => document.removeEventListener('mousedown', onDoc);
  }, [openMenu]);

  const onSave = async () => {
    commitActiveDrafts();
    const snap = useDesignStore.getState();
    const sentRevision = snap.revision;
    const sentDraft = readLocalDraft(designId);
    try {
      const updated = await updateDesign.mutateAsync({
        id: designId,
        state: snap.state,
        expectedRevision: snap.serverRevision,
      });
      markSaved(updated.currentRevision, sentRevision);
      const after = useDesignStore.getState();
      if (after.revision === after.lastSavedRevision) {
        if (sentDraft && readLocalDraft(designId)?.savedAt === sentDraft.savedAt && JSON.stringify(sentDraft.state) === JSON.stringify(snap.state)) clearLocalDraft(designId);
      }
      else {
        writeLocalDraft({
          designId,
          serverRevision: after.serverRevision,
          clientRevision: after.revision,
          state: after.state,
          savedAt: new Date().toISOString(),
        });
      }
      toast.success('Saved');
    } catch (err) {
       
      const status = (err as any)?.response?.status;
      if (status === 423) {
        await applyWorkflowLockBlock(designId);
      } else if (status === 412) {
        toast.error('Conflict: someone else updated this design. Refresh first.');
      } else {
        toast.error('Save failed');
      }
    }
  };

  const onPublishToFactory = async () => {
    try {
      const r = await publishToFactory.mutateAsync({ mode: handoffMode });
      if (r.release) {
        const plusOrigin = import.meta.env.VITE_LAMNAPLUS_WEB_URL || (import.meta.env.DEV ? 'https://localhost:5180' : '');
        const run = r.release.layoutRun?.layoutRunId;
        const project = r.release.lamnaPlusProjectId;
        const factoryUrl = plusOrigin && run && project
          ? new URL('/cutlist/production?projectId=' + project + '&runId=' + run, plusOrigin).href
          : undefined;
        toast.success(
          `Published to factory — WO …${r.release.workOrderId.slice(-6)} · ${r.release.labelCount} labels`,
          factoryUrl ? { action: { label: 'Open factory cutlist', onClick: () => window.open(factoryUrl, '_blank', 'noopener,noreferrer') } } : undefined,
        );
      } else if (r.releaseError) {
        toast.warning(`Handoff queued, but Plus release failed: ${r.releaseError}`);
      } else {
        toast.success(
          r.handoff.created
            ? 'Handoff queued — link LamnaPlus to push cutlist + labels'
            : 'Handoff refreshed to latest revision'
        );
      }
    } catch (err) {
      const msg = (err as any)?.response?.data?.error?.message ?? (err as Error)?.message;
      toast.error(typeof msg === 'string' ? msg : 'Publish to factory failed');
    }
  };

  const onSaveNamedVersion = async () => {
    const label = versionName.trim();
    if (!label) {
      toast.error('Enter a version name');
      return;
    }
    commitActiveDrafts();
    const snap = useDesignStore.getState();
    const sentRevision = snap.revision;
    const sentDraft = readLocalDraft(designId);
    try {
      const updated = await updateDesign.mutateAsync({
        id: designId,
        state: snap.state,
        expectedRevision: snap.serverRevision,
        versionLabel: label,
        message: versionNote.trim() || undefined,
      });
      markSaved(updated.currentRevision, sentRevision);
      const after = useDesignStore.getState();
      if (after.revision === after.lastSavedRevision) {
        if (sentDraft && readLocalDraft(designId)?.savedAt === sentDraft.savedAt && JSON.stringify(sentDraft.state) === JSON.stringify(snap.state)) clearLocalDraft(designId);
      }
      setSaveVersionOpen(false);
      setVersionName('');
      setVersionNote('');
      toast.success('Version saved');
    } catch (err) {
       
      const status = (err as any)?.response?.status;
      if (status === 423) {
        await applyWorkflowLockBlock(designId);
      } else if (status === 412) {
        toast.error('Conflict: refresh before saving a named version.');
      } else {
        toast.error('Save version failed');
      }
    }
  };

  return (
    <>
      <div className={workspaceControls ? "lamna-editor-header" : "flex min-h-10 w-full min-w-0 flex-wrap items-center gap-2 border-b border-[color:var(--border)] bg-[color:var(--card)] px-3 py-1 shadow-[var(--ws-shadow-soft)]"} data-testid={workspaceControls ? "editor-header" : undefined}>
        <div className="lamna-header-project flex min-w-0 shrink items-center gap-2">
          {!workspaceControls && <PortalSwitcher compact tone="workspace" />}
          <button
            onClick={() => navigate(projectsReturnPath)}
            className="inline-flex items-center gap-1 rounded-md px-2 py-1 text-xs font-medium text-[color:var(--muted-foreground)] hover:bg-[color:var(--muted)] hover:text-[color:var(--foreground)]"
            title="Back to projects"
          >
            <ArrowLeftIcon className="size-3.5" />
            <span className="lamna-project-label">Projects</span>
          </button>
          <div className="flex min-w-0 items-center gap-1.5">
            <div
              className="lamna-design-title min-w-0 max-w-[260px] truncate text-sm font-semibold text-[color:var(--foreground)]"
              title={designName}
            >
              {designName}
            </div>
            <div className="flex shrink-0 items-center gap-1.5">
              {hasUnsaved && (
                <span className="inline-flex items-center gap-1 rounded bg-amber-500/10 px-1.5 py-0.5 text-[10px] font-medium uppercase tracking-wider text-amber-600">
                  <span className="size-1.5 rounded-full bg-amber-500" />
                  Unsaved
                </span>
              )}
              {!workspaceControls && <>
                <DesignLockBadge designId={designId} onTakeOver={takeOver} />
                <WorkflowLockButton designId={designId} />
              </>}
            </div>
          </div>
        </div>

        <div className={workspaceControls ? "lamna-header-end" : "flex min-w-0 flex-1 flex-wrap items-center justify-end gap-1.5"} ref={menuRef}>
          {!workspaceControls && <>
            <SyncStatusPill designId={designId} />
            <PresenceBadge designId={designId} />
            <NotificationBell />
          </>}

          <div className="relative">
            <RibbonMenuButton
              label="Edit"
              icon={<EllipsisHorizontalIcon className="size-3.5" />}
              active={openMenu === 'edit'}
              onClick={() => setOpenMenu(openMenu === 'edit' ? null : 'edit')}
              tourId={workspaceControls ? undefined : "command-palette"}
              testId="top-ribbon-edit"
            />
            {openMenu === 'edit' ? (
              <RibbonMenu align={workspaceControls ? 'right' : undefined}>
                {workspaceControls && <div className="space-y-2 border-b border-[color:var(--border)] px-2 py-2">
                  <div className="flex flex-wrap items-center gap-2">
                    <PortalSwitcher compact tone="workspace" />
                    <SyncStatusPill designId={designId} />
                    <PresenceBadge designId={designId} />
                    <NotificationBell />
                  </div>
                  <div className="flex flex-wrap items-center gap-2">
                    <DesignLockBadge designId={designId} onTakeOver={takeOver} />
                    <WorkflowLockButton designId={designId} />
                  </div>
                </div>}
                {!workspaceControls && <MenuAction
                  icon={<CommandLineIcon className="size-4" />}
                  label="Command palette"
                  hint="Ctrl+K"
                  onClick={() => {
                    setOpenMenu(null);
                    togglePalette();
                  }}
                />}
                <MenuAction
                  icon={<ArrowUturnLeftIcon className="size-4" />}
                  label="Undo"
                  hint="Ctrl+Z"
                  disabled={workflowLocked || pastStates.length === 0}
                  onClick={() => undo()}
                />
                <MenuAction
                  icon={<ArrowUturnRightIcon className="size-4" />}
                  label="Redo"
                  hint="Ctrl+Shift+Z"
                  disabled={workflowLocked || futureStates.length === 0}
                  onClick={() => redo()}
                />
                <MenuAction
                  icon={<PaintBrushIcon className="size-4" />}
                  label="Clear undo history"
                  onClick={() => temporalStore.getState().clear()}
                />
                <MenuAction
                  label="Save named version"
                  onClick={() => {
                    setOpenMenu(null);
                    setSaveVersionOpen(true);
                  }}
                />
                <MenuAction
                  label="Auto-dimension walls"
                  hint="all walls"
                  onClick={() => {
                    setOpenMenu(null);
                    onAutoDimAllWalls();
                  }}
                />
                {!workspaceControls && <>
                  <MenuAction
                    label="Boolean subtract"
                    hint="2 solids selected"
                    onClick={() => {
                      setOpenMenu(null);
                      runCsgBooleanFromSelection('subtract');
                    }}
                  />
                  <MenuAction
                    label="Boolean union"
                    onClick={() => {
                      setOpenMenu(null);
                      runCsgBooleanFromSelection('union');
                    }}
                  />
                  <MenuAction
                    label="Boolean intersect"
                    onClick={() => {
                      setOpenMenu(null);
                      runCsgBooleanFromSelection('intersect');
                    }}
                  />
                  <MenuAction
                    label="Batch subtract"
                    hint="panel + N cutters"
                    onClick={() => {
                      setOpenMenu(null);
                      runCsgBatchSubtractFromSelection();
                    }}
                  />
                  <MenuAction
                    label="Pattern array…"
                    hint="grid / radial"
                    onClick={() => {
                      setOpenMenu(null);
                      setArrayDialogOpen(true);
                    }}
                  />
                  <MenuAction
                    label={`Keymap: ${keymap === 'sketchup' ? 'SketchUp keys' : 'Lamna keys'}`}
                    hint="switch"
                    onClick={() => setKeymap(keymap === 'sketchup' ? 'lamna' : 'sketchup')}
                  />
                  <MenuAction
                    label="Download keyboard shortcuts"
                    hint="PDF"
                    onClick={() => {
                      setOpenMenu(null);
                      downloadShortcutGuide();
                    }}
                  />
                  <MenuAction
                    label={`Layout: ${editorLayout === 'sketchup' ? 'SketchUp' : 'Staged'}`}
                    hint="toggle"
                    onClick={() => {
                      setEditorLayout(editorLayout === 'sketchup' ? 'staged' : 'sketchup');
                      setOpenMenu(null);
                    }}
                  />
                </>}
              </RibbonMenu>
            ) : null}
          </div>

          <div className="relative">
            <RibbonMenuButton
              label={workspaceControls ? "Factory" : "Build"}
              icon={<WrenchScrewdriverIcon className="size-3.5" />}
              active={openMenu === 'handoff'}
              onClick={() => setOpenMenu(openMenu === 'handoff' ? null : 'handoff')}
              testId="top-ribbon-build"
            />
            {openMenu === 'handoff' ? (
              <RibbonMenu align="right">
                <MenuAction
                  icon={<WrenchScrewdriverIcon className="size-4" />}
                  label="Manufacturing"
                  hint="Cutlist, BOQ, nesting"
                  onClick={() => {
                    setOpenMenu(null);
                    navigate(`/manufacturing/${designId}`);
                  }}
                />
                {canDesigner ? (
                  <>
                    <label className="block px-2 py-1 text-[10px] font-semibold uppercase tracking-wider text-[color:var(--muted-foreground)]">
                      Factory publish
                    </label>
                    <select
                      value={handoffMode}
                      onChange={(e) => setHandoffMode(e.target.value === 'cloned' ? 'cloned' : 'shared')}
                      className="mx-2 mb-1 w-[calc(100%-1rem)] rounded-md border border-[color:var(--border)] bg-[color:var(--background)] px-2 py-1 text-xs text-[color:var(--foreground)]"
                      title="Shared: WO follows live design with drift. Cloned: same pin today (reserved)."
                    >
                      <option value="shared">Shared pin</option>
                      <option value="cloned">Clone pin</option>
                    </select>
                    <MenuAction
                      icon={<PaperAirplaneIcon className="size-4" />}
                      label={publishToFactory.isPending ? 'Publishing…' : 'Publish to factory'}
                      disabled={publishToFactory.isPending}
                      onClick={() => void onPublishToFactory()}
                    />
                  </>
                ) : null}
              </RibbonMenu>
            ) : null}
          </div>

          {workspaceControls}
          <button
            type="button"
            onClick={() => setPresent(true)}
            className="inline-flex items-center gap-1.5 rounded-lg border border-[color:var(--border)] px-2.5 py-1 text-xs font-medium hover:bg-[color:var(--muted)]"
            title="Present mode"
            aria-label={workspaceControls ? "Review" : "Present"}
          >
            <PresentationChartLineIcon className="size-3.5" />
            <span className={workspaceControls ? "lamna-action-label" : "hidden sm:inline"}>{workspaceControls ? "Review" : "Present"}</span>
          </button>
          <button
            ref={saveButtonRef}
            onClick={onSave}
            title="Save design (Ctrl+S or Cmd+S)"
            aria-keyshortcuts="Control+S Meta+S"
            disabled={updateDesign.isPending}
            className="inline-flex items-center gap-1 rounded-lg bg-[color:var(--primary)] px-3 py-1 text-xs font-semibold text-[color:var(--primary-foreground)] hover:bg-[color:var(--primary-dim)] disabled:opacity-50"
          >
            {updateDesign.isPending ? 'Saving…' : 'Save'}
          </button>
        </div>
      </div>

      <PatternArrayDialog open={arrayDialogOpen} onClose={() => setArrayDialogOpen(false)} />
      {saveVersionOpen ? (
        <div className="fixed inset-0 z-[300] flex items-center justify-center bg-black/40 p-4">
          <div className="w-full max-w-sm space-y-2 rounded-lg border border-[color:var(--border)] bg-[color:var(--card)] p-4 text-xs shadow-xl">
            <div className="text-sm font-semibold">Save named version</div>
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
                className="ws-input min-h-[4rem] w-full resize-y"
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
    </>
  );
}

function RibbonMenuButton({
  label,
  icon,
  active,
  onClick,
  tourId,
  testId,
}: {
  label: string;
  icon: ReactNode;
  active: boolean;
  onClick: () => void;
  tourId?: string;
  testId?: string;
}) {
  return (
    <button
      type="button"
      onClick={onClick}
      data-testid={testId}
      data-tour={tourId}
      aria-label={label}
      title={label}
      aria-expanded={active}
      className={`inline-flex items-center gap-1.5 rounded-lg border px-2.5 py-1 text-xs font-medium ${
        active
          ? 'border-[color:var(--primary)] bg-[color:var(--ws-rail-active-bg)] text-[color:var(--primary)]'
          : 'border-[color:var(--border)] hover:bg-[color:var(--muted)]'
      }`}
    >
      {icon}
      <span className="hidden sm:inline">{label}</span>
      <ChevronDownIcon className="size-3" />
    </button>
  );
}

function RibbonMenu({
  children,
  align = 'left',
}: {
  children: ReactNode;
  align?: 'left' | 'right';
}) {
  return (
    <div
      className={`absolute top-full z-50 mt-2 min-w-[220px] rounded-xl border border-[color:var(--border)] bg-[color:var(--card)] p-1 text-xs shadow-[var(--ws-shadow-strong)] ${
        align === 'right' ? 'right-0' : 'left-0'
      }`}
    >
      {children}
    </div>
  );
}

function MenuAction({
  icon,
  label,
  hint,
  disabled,
  onClick,
}: {
  icon?: ReactNode;
  label: string;
  hint?: string;
  disabled?: boolean;
  onClick: () => void;
}) {
  return (
    <button
      type="button"
      onClick={onClick}
      disabled={disabled}
      className="flex w-full items-center justify-between gap-3 rounded-lg px-2 py-1.5 text-left text-[color:var(--foreground)] hover:bg-[color:var(--muted)] disabled:cursor-not-allowed disabled:opacity-40"
    >
      <span className="inline-flex items-center gap-2">
        {icon}
        {label}
      </span>
      {hint ? <span className="text-[10px] text-[color:var(--muted-foreground)]">{hint}</span> : null}
    </button>
  );
}
