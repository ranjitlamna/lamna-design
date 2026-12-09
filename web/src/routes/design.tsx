import { useCallback, useEffect, useState, type ReactNode } from 'react';
import { useParams, useSearchParams } from 'react-router-dom';
import { TopRibbon } from '../components/workspace/TopRibbon';
import { CenterStage } from '../components/workspace/CenterStage';
import { CommandPalette } from '../components/workspace/CommandPalette';
import { ShortcutsDialog } from '../components/workspace/ShortcutsDialog';
import { PresentMode } from '../components/workspace/PresentMode';
import { SketchUpLayout } from '../components/workspace/sketchup/SketchUpLayout';
import { StagedLayout } from '../components/workspace/sketchup/StagedLayout';
import { registerWorkspacePanels } from '../components/workspace/dock/panels';
import { DesignIdContext } from '../components/workspace/dock/DesignContext';
import { useDesignProjectSettingsId, useProjectSettings } from '../hooks/useProjectSettings';
import { useCreateDesign, useDesign } from '../hooks/useDesigns';
import { useDesignLock } from '../hooks/useDesignLock';
import { useDesignStore } from '../stores/design.store';
import { isWorkspaceStage, useWorkspaceStore } from '../stores/workspace.store';
import { useKeyboardShortcuts } from '../hooks/useKeyboardShortcuts';
import { useLayoutSync } from '../hooks/useLayoutSync';
import { useAutosave } from '../hooks/useAutosave';
import { useLiveSync } from '../hooks/useLiveSync';
import { useEnsureLpProjectLink } from '../hooks/useEnsureLpProjectLink';
import { toast } from 'sonner';
import { archiveLocalDraft, archivedDraft, clearArchivedDraft, clearLocalDraft, draftMatchesServer, readLocalDraft, type LocalDesignDraft } from '../lib/localDesignDraft';
import { OnboardingTour } from '../components/workspace/OnboardingTour';
import { WidePanelDialog } from '../components/workspace/WidePanelDialog';
import { KwDefaultsWizard } from '../components/workspace/panels/KwDefaultsWizard';
import { KwRunApplyDialog } from '../components/workspace/panels/KwRunApplyDialog';
import { KW_WIZARD_OPEN_EVENT, resolveKwWizardDialog } from '../lib/kwWizardPrompt';
import { DesignPresenceProvider } from '../components/collab/DesignPresenceContext';

// Register the panels exactly once at module load time. Doing this here keeps
// the registry coupled to the design route bundle so panel implementations
// don't bloat the projects/login chunks.
registerWorkspacePanels();

export default function DesignRoute() {
  const { id } = useParams<{ id: string }>();
  const [searchParams] = useSearchParams();
  const stageFromUrl = searchParams.get('stage');

  const designQ = useDesign(id ?? null);
  const settingsProjectId = useDesignProjectSettingsId(id, designQ.data?.projectId);
  const projectSettings = useProjectSettings(settingsProjectId);
  useEffect(() => {
    useDesignStore.setState({ projectSettings: projectSettings.data });
    return () => useDesignStore.setState({ projectSettings: undefined });
  }, [id, projectSettings.data]);
  const errorStatus = (designQ.error as { response?: { status?: number } } | null)?.response?.status;
  const canOpenOffline = errorStatus == null || errorStatus >= 500;
  const lockQ = useDesignLock(id ?? null);
  const hydrate = useDesignStore((s) => s.hydrateFromServer);
  const setWorkflowLocked = useDesignStore((s) => s.setWorkflowLocked);
  const workflowLocked = useDesignStore((s) => s.workflowLocked);
  const designName = useDesignStore((s) => s.state.designName);
  const pendingServerRevision = useDesignStore((s) => s.pendingServerRevision);
  const applyPendingServerState = useDesignStore((s) => s.applyPendingServerState);
  const createCopy = useCreateDesign();
  const [conflictingDraft, setConflictingDraft] = useState<LocalDesignDraft | null>(null);
  const [offlineCopy, setOfflineCopy] = useState(false);
  const editorLayout = useWorkspaceStore((s) => s.editorLayout);
  const [kwWizardOpen, setKwWizardOpen] = useState(false);
  const [kwRunOpen, setKwRunOpen] = useState(false);

  useEffect(() => {
    if (import.meta.env.VITE_QA_INSPECTOR === '1') {
      void import('../qa/installInspector').then((m) => m.installLamnaQaInspector());
    }
  }, []);
  const handleMissingMaterial = useCallback((names: string[]) => {
    toast.warning(
      `Material${names.length === 1 ? '' : 's'} not in LamnaPlus: ${names.slice(0, 3).join(', ')}${names.length > 3 ? '…' : ''}. Open Materials panel to create.`,
      { id: 'lp-missing-materials', duration: 6000 }
    );
  }, []);

  useKeyboardShortcuts();
  useLayoutSync();
  useAutosave(id);
  useLiveSync({
    designId: id ?? null,
    onMissingMaterial: handleMissingMaterial,
  });
  useEnsureLpProjectLink(id ?? null);

  useEffect(() => {
    if (!designQ.data || !id) return;
    hydrate(designQ.data.state, designQ.data.currentRevision);
    setConflictingDraft(archivedDraft(id));
    const ds = useDesignStore.getState();
    if (ds.revision !== 0 || ds.lastSavedRevision !== 0) return;
    const draft = readLocalDraft(id);
    if (!draft) return;
    if (!draftMatchesServer(draft, designQ.data.currentRevision)) {
      if (JSON.stringify(draft.state) !== JSON.stringify(designQ.data.state)) {
        archiveLocalDraft(draft);
        setConflictingDraft(draft);
      }
      return;
    }
    if (JSON.stringify(draft.state) === JSON.stringify(designQ.data.state)) return;
    useDesignStore.getState().restoreUnsavedDraft(draft.state);
    toast.message('Restored edits that had not reached the server.');
  }, [designQ.data, hydrate, id]);

  useEffect(() => {
    if (!id || !designQ.isError || !canOpenOffline) {
      if (designQ.data || !canOpenOffline) setOfflineCopy(false);
      return;
    }
    const draft = readLocalDraft(id);
    const ds = useDesignStore.getState();
    if (!draft || ds.revision > ds.lastSavedRevision) return;
    hydrate(draft.state, draft.serverRevision);
    useDesignStore.getState().restoreUnsavedDraft(draft.state);
    setOfflineCopy(true);
    toast.message('Offline. This computer still has the unsaved copy.');
  }, [designQ.isError, designQ.data, canOpenOffline, hydrate, id]);

  useEffect(() => {
    if (!lockQ.isSuccess) return;
    const reason = lockQ.data?.workflowLock;
    const locked = reason === 'review' || reason === 'print';
    setWorkflowLocked(locked);
    if (!locked || !designQ.data) return;
    const ds = useDesignStore.getState();
    if (ds.revision !== ds.lastSavedRevision) {
      hydrate(designQ.data.state, designQ.data.currentRevision);
    }
  }, [lockQ.isSuccess, lockQ.data, designQ.data, setWorkflowLocked, hydrate]);

  useEffect(() => {
    return () => {
      useDesignStore.getState().setWorkflowLocked(false);
      useWorkspaceStore.getState().clearSelection();
    };
  }, [id]);

  // Deep-link stage (?stage=site|design|…) — URL wins over persisted default on load.
  useEffect(() => {
    if (!id) return;
    if (!stageFromUrl || !isWorkspaceStage(stageFromUrl)) return;
    const cur = useWorkspaceStore.getState().activeStage;
    if (cur !== stageFromUrl) useWorkspaceStore.getState().setActiveStage(stageFromUrl);
  }, [id, stageFromUrl]);

  useEffect(() => {
    const fn = (e: Event) => {
      const reason = (e as CustomEvent<{ reason?: string }>).detail?.reason;
      if (resolveKwWizardDialog(reason) === 'apply-run') {
        setKwRunOpen(true);
      } else {
        setKwWizardOpen(true);
      }
    };
    window.addEventListener(KW_WIZARD_OPEN_EVENT, fn);
    return () => window.removeEventListener(KW_WIZARD_OPEN_EVENT, fn);
  }, []);

  if (!id) {
    return <div className="p-6">Missing design id.</div>;
  }
  if (designQ.isLoading) {
    return (
      <div className="h-screen grid place-items-center text-[color:var(--muted-foreground)]">
        {designQ.failureReason && 'response' in designQ.failureReason && (designQ.failureReason.response as {status?: number} | undefined)?.status === 429
          ? 'The server is busy. Your design will open when the request limit resets…' : 'Loading design…'}
      </div>
    );
  }
  if (designQ.isError && (!offlineCopy || !canOpenOffline)) {
    const draft = id ? readLocalDraft(id) : null;
    const ds = useDesignStore.getState();
    const openingSavedCopy = canOpenOffline && !!draft && ds.revision <= ds.lastSavedRevision;
    return (
      <div className="p-6 text-red-600">
        {openingSavedCopy ? 'Opening the copy saved on this computer…' : 'Failed to load design.'}{' '}
        <button onClick={() => designQ.refetch()} className="underline">
          Retry
        </button>
      </div>
    );
  }

  const recoveryNotice = (() => {
    if (conflictingDraft?.designId !== id || !designQ.data) return null;
    const draft = conflictingDraft;
    const finishDecision = () => {
      if (readLocalDraft(id)?.savedAt === draft.savedAt) clearLocalDraft(id);
      clearArchivedDraft(draft);
      setConflictingDraft(archivedDraft(id));
    };
    return <section role="status" className="flex items-center gap-3 border-b bg-amber-50 px-3 py-1 text-xs">
      <strong>Recover unsaved edits</strong>
      <p>This browser has edits from revision {draft.serverRevision}. The shared design is now at revision {designQ.data.currentRevision}. Save the local edits as a separate design to keep both versions.</p>
      <button className="ws-btn" disabled={createCopy.isPending} onClick={async () => {
        const name = (draft.state.designName.slice(0, 95) + ' (recovered)');
        try {
          const copy = await createCopy.mutateAsync({ name, projectId: designQ.data.projectId, state: { ...draft.state, designName: name } });
          finishDecision();
          window.location.assign('/design/' + encodeURIComponent(copy.id));
        } catch { toast.error('Could not save the recovered design. Your local draft is still available.'); }
      }}>Save recovered copy</button>
      <button className="ws-btn" disabled={createCopy.isPending} onClick={() => {
        if (window.confirm('Discard the local draft and open the shared design?')) finishDecision();
      }}>Discard local draft</button>
    </section>;
  })();
  const lockReason = lockQ.data?.workflowLock === 'print' ? 'print' : 'review';
  const topBar = (workspaceControls?: ReactNode) => (
    <>
      {recoveryNotice}
      {pendingServerRevision != null ? (
        <div
          role="status"
          className="flex items-center justify-center gap-3 border-b border-amber-600/30 bg-amber-500/10 px-3 py-1 text-center text-[11px] text-amber-950"
        >
          <span>A newer server copy arrived. Your unsaved edits are still on screen.</span>
          <button
            type="button"
            className="rounded border border-amber-700/40 px-2 py-0.5"
            onClick={() => {
              const ds = useDesignStore.getState();
              const draft = { designId: id, serverRevision: ds.serverRevision, clientRevision: ds.revision,
                savedAt: new Date().toISOString(), state: ds.state };
              if (!archiveLocalDraft(draft)) {
                toast.error('This computer could not keep a recovery copy. Save your edits before switching.');
                return;
              }
              setConflictingDraft(draft);
              applyPendingServerState();
            }}
          >
            Load server copy
          </button>
        </div>
      ) : null}
      {offlineCopy ? (
        <div
          role="status"
          className="border-b border-amber-600/30 bg-amber-500/10 px-3 py-1 text-center text-[11px] text-amber-950"
        >
          Offline. This computer is showing the unsaved copy.
        </div>
      ) : null}
      {workflowLocked ? (
        <div
          role="status"
          className="border-b border-sky-600/30 bg-sky-500/10 px-3 py-1 text-center text-[11px] text-sky-900"
        >
          Locked for {lockReason}. Canvas edits, undo, and save stay frozen until the file is unlocked.
        </div>
      ) : null}
      <TopRibbon designId={id} designName={designName} workspaceControls={workspaceControls} />
    </>
  );
  const center = <CenterStage floatingMeasurements={editorLayout !== 'sketchup'} />;
  const layout =
    editorLayout === 'sketchup' ? (
      <SketchUpLayout topBar={topBar} center={center} />
    ) : (
      <StagedLayout topBar={topBar()} center={center} />
    );

  return (
    <DesignIdContext.Provider value={id}>
      <DesignPresenceProvider>
      {layout}
      <WidePanelDialog />
      <CommandPalette />
      <ShortcutsDialog />
      <PresentMode />
      <OnboardingTour />
      {id ? <KwDefaultsWizard open={kwWizardOpen} onClose={() => setKwWizardOpen(false)} designId={id} /> : null}
      <KwRunApplyDialog open={kwRunOpen} onClose={() => setKwRunOpen(false)} />
      </DesignPresenceProvider>
    </DesignIdContext.Provider>
  );
}
