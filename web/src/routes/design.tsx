import { useCallback, useEffect, useState } from 'react';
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
import { useDesign } from '../hooks/useDesigns';
import { useDesignLock } from '../hooks/useDesignLock';
import { useDesignStore } from '../stores/design.store';
import { isWorkspaceStage, useWorkspaceStore } from '../stores/workspace.store';
import { useKeyboardShortcuts } from '../hooks/useKeyboardShortcuts';
import { useLayoutSync } from '../hooks/useLayoutSync';
import { useAutosave } from '../hooks/useAutosave';
import { useLiveSync } from '../hooks/useLiveSync';
import { useEnsureLpProjectLink } from '../hooks/useEnsureLpProjectLink';
import { toast } from 'sonner';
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
  const lockQ = useDesignLock(id ?? null);
  const hydrate = useDesignStore((s) => s.hydrateFromServer);
  const setWorkflowLocked = useDesignStore((s) => s.setWorkflowLocked);
  const workflowLocked = useDesignStore((s) => s.workflowLocked);
  const designName = useDesignStore((s) => s.state.designName);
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
    if (designQ.data) {
      hydrate(designQ.data.state, designQ.data.currentRevision);
    }
  }, [designQ.data, hydrate]);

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
        Loading design…
      </div>
    );
  }
  if (designQ.isError) {
    return (
      <div className="p-6 text-red-600">
        Failed to load design.{' '}
        <button onClick={() => designQ.refetch()} className="underline">
          Retry
        </button>
      </div>
    );
  }

  const lockReason = lockQ.data?.workflowLock === 'print' ? 'print' : 'review';
  const topBar = (
    <>
      {workflowLocked ? (
        <div
          role="status"
          className="border-b border-sky-600/30 bg-sky-500/10 px-3 py-1 text-center text-[11px] text-sky-900"
        >
          Locked for {lockReason}. Canvas edits, undo, and save stay frozen until the file is unlocked.
        </div>
      ) : null}
      <TopRibbon designId={id} designName={designName} />
    </>
  );
  const center = <CenterStage />;
  const layout =
    editorLayout === 'sketchup' ? (
      <SketchUpLayout topBar={topBar} center={center} />
    ) : (
      <StagedLayout topBar={topBar} center={center} />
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
