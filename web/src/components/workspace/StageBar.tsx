import { useMemo } from 'react';
import {
  BuildingOffice2Icon,
  CubeTransparentIcon,
  PaintBrushIcon,
  PresentationChartLineIcon,
  RectangleGroupIcon,
  WrenchScrewdriverIcon,
} from '@heroicons/react/24/outline';
import { useSearchParams } from 'react-router-dom';
import { useWorkspace, useWorkspaceStore, type WorkspaceStage } from '../../stores/workspace.store';
import { SalesFunnelStrip } from './SalesFunnelStrip';
import { SalesModeToggle, useSalesModeOn } from './SalesModeToggle';
import { useCutlistRuleHealth } from '../../hooks/useCutlistRuleHealth';

/**
 * StageBar — visible "designer journey" indicator that mirrors the workflow
 * Infurnia teaches across its 330-video tutorial corpus:
 *   Site → Design → Customize → Visualize → Present → Produce.
 *
 * Clicking a stage updates `activeStage`, swaps the docked `layout` via
 * per-stage snapshots in the workspace store, and writes `?stage=` into
 * the URL for deep-linking (IV-S0).
 */

interface Stage {
  id: WorkspaceStage;
  label: string;
  Icon: React.ComponentType<{ className?: string }>;
  hint: string;
}

const STAGES: Stage[] = [
  { id: 'site', label: 'Site', Icon: BuildingOffice2Icon, hint: 'Buildings, floors, rooms, tracing base' },
  { id: 'design', label: 'Design', Icon: RectangleGroupIcon, hint: 'Walls, doors, windows, structure' },
  { id: 'customize', label: 'Customize', Icon: WrenchScrewdriverIcon, hint: 'Modules, materials, hardware, internals' },
  { id: 'visualize', label: 'Visualize', Icon: CubeTransparentIcon, hint: 'Lighting, render, tours, photometric' },
  { id: 'present', label: 'Present', Icon: PresentationChartLineIcon, hint: 'Sheets, deck, share, quote, comments' },
  { id: 'produce', label: 'Produce', Icon: PaintBrushIcon, hint: 'Production verify, cutlist, CNC, WO, MES' },
];

export function StageBar() {
  const active = useWorkspace((s) => s.activeStage);
  const setStage = useWorkspaceStore((s) => s.setActiveStage);
  const salesOn = useSalesModeOn();
  const [, setSearchParams] = useSearchParams();
  const cutlistHealth = useCutlistRuleHealth();

  const produceBadge = useMemo(() => {
    if (cutlistHealth.rowCount === 0) return null;
    if (cutlistHealth.publishBlocked > 0) {
      return { text: `${cutlistHealth.publishBlocked} blocked`, tone: 'warn' as const };
    }
    if (cutlistHealth.flagged > 0) {
      return { text: `${cutlistHealth.flagged} need attention`, tone: 'warn' as const };
    }
    return { text: 'Cutlist rows checked', tone: 'ok' as const };
  }, [cutlistHealth.rowCount, cutlistHealth.publishBlocked, cutlistHealth.flagged]);

  const selectStage = (id: WorkspaceStage) => {
    setStage(id);
    setSearchParams(
      (prev) => {
        const next = new URLSearchParams(prev);
        next.set('stage', id);
        return next;
      },
      { replace: true }
    );
  };

  return (
    <div className="flex flex-wrap items-center gap-1">
    <div
      className="flex items-center gap-0.5 rounded-lg border border-[color:var(--border)] bg-[color:var(--card)] p-0.5"
      role="tablist"
      aria-label="Designer workflow stage"
      data-tour="stage-bar"
    >
      {STAGES.map((s, i) => {
        const isActive = s.id === active;
        return (
          <button
            key={s.id}
            type="button"
            role="tab"
            aria-selected={isActive}
            title={`${i + 1}. ${s.label} — ${s.hint}`}
            onClick={() => selectStage(s.id)}
            className={`flex items-center gap-1 rounded-md px-2 py-1 text-[11px] font-medium transition ${
              isActive
                ? 'bg-[color:var(--ws-rail-active-bg)] text-[color:var(--ws-rail-active-fg)]'
                : 'text-[color:var(--muted-foreground)] hover:bg-[color:var(--muted)] hover:text-[color:var(--foreground)]'
            }`}
          >
            <s.Icon className="size-3.5" />
            {/* Labels need ~300px; below 2xl show only the active stage's label. */}
            <span className={isActive ? 'inline' : 'hidden 2xl:inline'}>{s.label}</span>
            {s.id === 'produce' && produceBadge && (
              <span
                className={`hidden 2xl:inline rounded px-1 py-px text-[9px] font-semibold leading-none ${
                  produceBadge.tone === 'ok'
                    ? 'bg-emerald-500/15 text-emerald-900 dark:text-emerald-200'
                    : 'bg-amber-500/20 text-amber-950 dark:text-amber-100'
                }`}
              >
                {produceBadge.text}
              </span>
            )}
          </button>
        );
      })}
      <SalesModeToggle className="ml-1" />
    </div>
      {salesOn ? <SalesFunnelStrip /> : null}
    </div>
  );
}
