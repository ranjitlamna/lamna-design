import { useEffect, useState } from 'react';
import { useParams } from 'react-router-dom';
import { TopRibbon } from '../components/workspace/TopRibbon';
import { ToolRail } from '../components/workspace/ToolRail';
import { PanelRail } from '../components/workspace/PanelRail';
import { CenterStage } from '../components/workspace/CenterStage';
import { CommandPalette } from '../components/workspace/CommandPalette';
import { ShortcutsDialog } from '../components/workspace/ShortcutsDialog';
import { PresentMode } from '../components/workspace/PresentMode';
import { DockManager } from '../components/workspace/dock/DockManager';
import { registerWorkspacePanels } from '../components/workspace/dock/panels';
import { DesignIdContext } from '../components/workspace/dock/DesignContext';
import { useDesign } from '../hooks/useDesigns';
import { useDesignStore } from '../stores/design.store';
import { useKeyboardShortcuts } from '../hooks/useKeyboardShortcuts';
import { useLayoutSync } from '../hooks/useLayoutSync';
import { useAutosave } from '../hooks/useAutosave';
import { useLiveSync } from '../hooks/useLiveSync';
import { toast } from 'sonner';
import { OnboardingTour } from '../components/workspace/OnboardingTour';
import { WidePanelDialog } from '../components/workspace/WidePanelDialog';
import { KwDefaultsWizard } from '../components/workspace/panels/KwDefaultsWizard';

// Register the panels exactly once at module load time. Doing this here keeps
// the registry coupled to the design route bundle so panel implementations
// don't bloat the projects/login chunks.
registerWorkspacePanels();

export default function DesignRoute() {
  const { id } = useParams<{ id: string }>();
  const designQ = useDesign(id ?? null);
  const hydrate = useDesignStore((s) => s.hydrateFromServer);
  const designName = useDesignStore((s) => s.state.designName);
  const [kwWizardOpen, setKwWizardOpen] = useState(false);

  useKeyboardShortcuts();
  useLayoutSync();
  useAutosave(id);
  useLiveSync({
    designId: id ?? null,
    onMissingMaterial: (names) => {
      toast.warning(
        `Material${names.length === 1 ? '' : 's'} not in LamnaPlus: ${names.slice(0, 3).join(', ')}${names.length > 3 ? '…' : ''}. Open Materials panel to create.`,
        { id: 'lp-missing-materials', duration: 6000 }
      );
    },
  });

  useEffect(() => {
    if (designQ.data) {
      hydrate(designQ.data.state, designQ.data.currentRevision);
    }
  }, [designQ.data, hydrate]);

  useEffect(() => {
    if (!designQ.data || !id) return;
    const p = designQ.data.state.kwPrefs;
    if (!p || p.length === 0) {
      const key = `lamna-kw-wizard-dismissed-${id}`;
      if (!sessionStorage.getItem(key)) setKwWizardOpen(true);
    }
  }, [designQ.data, id]);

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

  return (
    <DesignIdContext.Provider value={id}>
      <DockManager
        topBar={<TopRibbon designId={id} designName={designName} />}
        leftRail={<ToolRail />}
        rightRail={<PanelRail />}
        center={<CenterStage />}
      />
      <WidePanelDialog />
      <CommandPalette />
      <ShortcutsDialog />
      <PresentMode />
      <OnboardingTour />
      {id ? <KwDefaultsWizard open={kwWizardOpen} onClose={() => setKwWizardOpen(false)} designId={id} /> : null}
    </DesignIdContext.Provider>
  );
}
