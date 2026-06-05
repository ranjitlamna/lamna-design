import { useMemo } from 'react';
import { PhotoIcon, WrenchScrewdriverIcon, RectangleGroupIcon } from '@heroicons/react/24/outline';
import { SANE_KW_PREFS_DEFAULTS } from '@lamna/parametric';
import { useDesignStore } from '../../../stores/design.store';
import { useWorkspace, useWorkspaceStore } from '../../../stores/workspace.store';
import { useDesignId } from '../dock/DesignContext';

/**
 * IV-S1 — Site-stage first-run card when the model is still empty (no walls,
 * no K&W prefs). Replaces the old auto-opening K&W modal so the first action
 * matches Infurnia-style "import or draw" tutorials.
 */
export function SiteWelcomeCard() {
  const designId = useDesignId();
  const activeStage = useWorkspace((s) => s.activeStage);
  const openPanel = useWorkspaceStore((s) => s.openPanel);
  const setTool = useWorkspaceStore((s) => s.setTool);
  const setActiveStage = useWorkspaceStore((s) => s.setActiveStage);
  const rooms = useDesignStore((s) => s.state.rooms);
  const kwPrefs = useDesignStore((s) => s.state.kwPrefs);
  const setKwPrefs = useDesignStore((s) => s.setKwPrefs);

  const wallCount = useMemo(
    () => rooms.reduce((n, r) => n + (r.walls?.length ?? 0), 0),
    [rooms]
  );

  const noKwPrefs = !kwPrefs || kwPrefs.length === 0;
  const show = activeStage === 'site' && wallCount === 0 && noKwPrefs;

  if (!show) return null;

  const dismissKey = `lamna-kw-wizard-dismissed-${designId}`;

  const applySaneKwDefaults = () => {
    for (const row of SANE_KW_PREFS_DEFAULTS) {
      setKwPrefs(row.category, { ...row });
    }
    sessionStorage.setItem(dismissKey, '1');
  };

  const onImportBase = () => {
    openPanel('tracing', { toggle: false });
  };

  const onStartBlank = () => {
    setActiveStage('design');
    setTool('wall');
  };

  const onApplyKwDefaults = () => {
    applySaneKwDefaults();
  };

  const openKwWizard = () => {
    window.dispatchEvent(new Event('lamna-open-kw-wizard'));
  };

  return (
    <div
      className="pointer-events-auto absolute left-1/2 top-3 z-[60] w-[min(42rem,calc(100%-2rem))] -translate-x-1/2 rounded-lg border border-[color:var(--border)] bg-[color:var(--card)]/95 p-3 text-xs shadow-lg backdrop-blur-sm"
      role="region"
      aria-label="Get started"
    >
      <div className="mb-2 text-[11px] font-semibold text-[color:var(--foreground)]">Start this project</div>
      <p className="mb-2.5 text-[10px] leading-snug text-[color:var(--muted-foreground)]">
        Import a base drawing, sketch walls from scratch, or apply kitchen &amp; wardrobe defaults. You can open the
        full defaults wizard anytime.
      </p>
      <div className="flex flex-wrap items-center gap-2">
        <button
          type="button"
          onClick={onImportBase}
          className="inline-flex items-center gap-1.5 rounded-md border border-[color:var(--border)] bg-[color:var(--muted)]/50 px-2.5 py-1.5 text-[11px] font-medium hover:bg-[color:var(--muted)]"
        >
          <PhotoIcon className="size-3.5 opacity-80" />
          Import base plan
        </button>
        <button
          type="button"
          onClick={onStartBlank}
          className="inline-flex items-center gap-1.5 rounded-md border border-[color:var(--border)] bg-[color:var(--muted)]/50 px-2.5 py-1.5 text-[11px] font-medium hover:bg-[color:var(--muted)]"
        >
          <RectangleGroupIcon className="size-3.5 opacity-80" />
          Start from blank
        </button>
        <button
          type="button"
          onClick={onApplyKwDefaults}
          className="inline-flex items-center gap-1.5 rounded-md bg-[color:var(--primary)] px-2.5 py-1.5 text-[11px] font-semibold text-[color:var(--primary-foreground)] hover:bg-[color:var(--primary-dim)]"
        >
          <WrenchScrewdriverIcon className="size-3.5 opacity-90" />
          Apply sane K&amp;W defaults
        </button>
      </div>
      <div className="mt-2 flex flex-wrap gap-x-3 gap-y-1 border-t border-[color:var(--border)]/60 pt-2 text-[10px] text-[color:var(--muted-foreground)]">
        <button type="button" className="underline hover:text-[color:var(--foreground)]" onClick={openKwWizard}>
          Full K&amp;W wizard
        </button>
        <button
          type="button"
          className="underline hover:text-[color:var(--foreground)]"
          onClick={() => openPanel('kw-prefs', { toggle: false })}
        >
          K&amp;W preferences panel
        </button>
      </div>
    </div>
  );
}
