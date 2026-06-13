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
import { useDesignStore } from '../stores/design.store';
import { isWorkspaceStage, useWorkspaceStore } from '../stores/workspace.store';
import { useKeyboardShortcuts } from '../hooks/useKeyboardShortcuts';
import { useLayoutSync } from '../hooks/useLayoutSync';
import { useAutosave } from '../hooks/useAutosave';
import { useLiveSync } from '../hooks/useLiveSync';
import { toast } from 'sonner';
import { OnboardingTour } from '../components/workspace/OnboardingTour';
import { WidePanelDialog } from '../components/workspace/WidePanelDialog';
import { KwDefaultsWizard } from '../components/workspace/panels/KwDefaultsWizard';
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
  const hydrate = useDesignStore((s) => s.hydrateFromServer);
  const designName = useDesignStore((s) => s.state.designName);
  const editorLayout = useWorkspaceStore((s) => s.editorLayout);
  const [kwWizardOpen, setKwWizardOpen] = useState(false);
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

  useEffect(() => {
    if (designQ.data) {
      hydrate(designQ.data.state, designQ.data.currentRevision);
    }
  }, [designQ.data, hydrate]);

  // Deep-link stage (?stage=site|design|…) — URL wins over persisted default on load.
  useEffect(() => {
    if (!id) return;
    if (!stageFromUrl || !isWorkspaceStage(stageFromUrl)) return;
    const cur = useWorkspaceStore.getState().activeStage;
    if (cur !== stageFromUrl) useWorkspaceStore.getState().setActiveStage(stageFromUrl);
  }, [id, stageFromUrl]);

  useEffect(() => {
    const fn = () => setKwWizardOpen(true);
    window.addEventListener('lamna-open-kw-wizard', fn);
    return () => window.removeEventListener('lamna-open-kw-wizard', fn);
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

  const topBar = <TopRibbon designId={id} designName={designName} />;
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
      </DesignPresenceProvider>
    </DesignIdContext.Provider>
  );
}
