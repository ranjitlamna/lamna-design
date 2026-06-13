import { useMemo, useState } from 'react';
import { toast } from 'sonner';
import type { KitchenWardrobePrefs, ModuleStyle } from '@lamna/types';
import type { KwCategory } from '@lamna/parametric';
import {
  applyCatalogModuleDefaults,
  applyKwPrefs,
  catalogDropModuleStyle,
  categoryForCatalogItem,
  getKwPrefs,
} from '@lamna/parametric';
import { useDesignStore } from '../../../stores/design.store';
import { useWorkspace } from '../../../stores/workspace.store';
import { useCatalog } from '../../../hooks/useCatalog';
import { modulesOnSameWallRun, resolveModuleInDesign } from '../../../lib/resolveModuleSelection';

type ApplyScope = 'module' | 'wall-run' | 'selection';

const SHUTTER_STYLES = ['shaker', 'slab', 'raised', 'glass', 'open'] as const;
const HINGE_OPTIONS = [
  { sku: 'BLUM-110', label: 'Blum Clip-top 110°' },
  { sku: 'HETT-165', label: 'Hettich Sensys 165°' },
  { sku: 'HAF-270', label: 'Hafele 270°' },
];

/**
 * 3-step K&amp;W run wizard: shutter → hinge brand → laminate per run (R7-P1.2).
 */
export function KwRunApplyDialog({
  open,
  onClose,
}: {
  open: boolean;
  onClose: () => void;
}) {
  const state = useDesignStore((s) => s.state);
  const selectedModuleId = useDesignStore((s) => s.selectedModuleId);
  const updateModule = useDesignStore((s) => s.updateModule);
  const setModuleStyle = useDesignStore((s) => s.setModuleStyle);
  const setKwPrefs = useDesignStore((s) => s.setKwPrefs);
  const selectionMulti = useWorkspace((s) => s.selectionMulti);
  const catalogQ = useCatalog();

  const resolved = useMemo(
    () => resolveModuleInDesign(state, selectedModuleId),
    [state, selectedModuleId]
  );

  const multiModuleIds = useMemo(
    () => selectionMulti.filter((s) => s.kind === 'module').map((s) => s.id),
    [selectionMulti]
  );

  const wallRunCount = useMemo(
    () => (resolved ? modulesOnSameWallRun(resolved.room, resolved.module.id).length : 0),
    [resolved]
  );

  const defaultScope: ApplyScope =
    multiModuleIds.length > 1 ? 'selection' : wallRunCount > 1 ? 'wall-run' : 'module';

  const [scope, setScope] = useState<ApplyScope>(defaultScope);
  const [category, setCategory] = useState<KwCategory>('kitchen');
  const [step, setStep] = useState(0);

  const baseKw = getKwPrefs(state.kwPrefs, category);
  const [shutterStyle, setShutterStyle] = useState<KitchenWardrobePrefs['shutterStyle']>(
    baseKw?.shutterStyle ?? 'shaker'
  );
  const [hingeSku, setHingeSku] = useState(baseKw?.hingeSku ?? 'BLUM-110');
  const [extFinish, setExtFinish] = useState(baseKw?.extFinish ?? 'laminate-walnut');
  const [intFinish, setIntFinish] = useState(baseKw?.intFinish ?? 'laminate-white');

  if (!open) return null;

  const targetIds: Array<{ roomId: string; moduleId: string }> = [];
  if (scope === 'selection' && multiModuleIds.length > 0) {
    for (const id of multiModuleIds) {
      const hit = resolveModuleInDesign(state, id);
      if (hit) targetIds.push({ roomId: hit.room.id, moduleId: hit.module.id });
    }
  } else if (scope === 'wall-run' && resolved) {
    for (const mod of modulesOnSameWallRun(resolved.room, resolved.module.id)) {
      targetIds.push({ roomId: resolved.room.id, moduleId: mod.id });
    }
  } else if (resolved) {
    targetIds.push({ roomId: resolved.room.id, moduleId: resolved.module.id });
  }

  const wizardPrefs: KitchenWardrobePrefs = {
    category,
    ...(baseKw ?? {}),
    shutterStyle,
    hingeSku,
    extFinish,
    intFinish,
  };

  const onApply = () => {
    if (targetIds.length === 0) {
      toast.error('Select a module on the plan first.');
      return;
    }

    setKwPrefs(category, {
      shutterStyle,
      hingeSku,
      extFinish,
      intFinish,
    });

    let applied = 0;
    for (const { roomId, moduleId } of targetIds) {
      const room = state.rooms.find((r) => r.id === roomId);
      const mod = room?.modules.find((m) => m.id === moduleId);
      if (!mod) continue;

      const catalogItem = mod.catalogItemId
        ? catalogQ.data?.find((c) => c.id === mod.catalogItemId)
        : undefined;

      const appliedKw = applyKwPrefs(mod, wizardPrefs);
      let nextMod = appliedKw.module;
      if (catalogItem) {
        nextMod = applyCatalogModuleDefaults(catalogItem, nextMod);
      }
      updateModule(roomId, moduleId, nextMod);

      const styleRow: ModuleStyle | undefined = catalogItem
        ? catalogDropModuleStyle(catalogItem, moduleId, appliedKw.style)
        : appliedKw.style;
      if (styleRow) setModuleStyle(roomId, styleRow);

      applied++;
    }

    if (applied === 0) {
      toast.error('Nothing updated.');
      return;
    }
    toast.success(`Applied K&W wizard to ${applied} module(s) · hinge ${hingeSku} in schedule`);
    onClose();
  };

  const stepTitle = ['Shutter style', 'Hinge brand', 'Laminate per run'][step];

  return (
    <div
      className="fixed inset-0 z-[200] flex items-center justify-center bg-black/40 p-4"
      onClick={onClose}
    >
      <div
        className="w-full max-w-md rounded-lg border border-[color:var(--border)] bg-[color:var(--card)] p-4 text-xs shadow-xl space-y-3"
        role="dialog"
        aria-labelledby="kw-run-apply-title"
        data-testid="kw-run-wizard"
        onClick={(e) => e.stopPropagation()}
      >
        <h2 id="kw-run-apply-title" className="text-sm font-semibold">
          K&amp;W run wizard · step {step + 1}/3
        </h2>
        <p className="text-[10px] text-[color:var(--muted-foreground)]">{stepTitle}</p>

        {step === 0 ? (
          <fieldset className="space-y-2">
            <legend className="sr-only">Scope</legend>
            <label className="flex items-center gap-2">
              <input type="radio" name="kw-scope" checked={scope === 'module'} onChange={() => setScope('module')} disabled={!resolved} />
              This module
            </label>
            <label className="flex items-center gap-2">
              <input type="radio" name="kw-scope" checked={scope === 'wall-run'} onChange={() => setScope('wall-run')} disabled={!resolved || wallRunCount < 2} />
              Wall run ({wallRunCount || 0})
            </label>
            <label className="flex items-center gap-2">
              <input type="radio" name="kw-scope" checked={scope === 'selection'} onChange={() => setScope('selection')} disabled={multiModuleIds.length < 2} />
              Multi-select ({multiModuleIds.length})
            </label>
            <div className="pt-2 flex flex-wrap gap-1">
              {SHUTTER_STYLES.map((s) => (
                <button
                  key={s}
                  type="button"
                  onClick={() => setShutterStyle(s)}
                  className={`rounded border px-2 py-1 capitalize ${
                    shutterStyle === s
                      ? 'border-[color:var(--primary)] bg-[color:var(--primary)]/10'
                      : 'border-[color:var(--border)]'
                  }`}
                >
                  {s}
                </button>
              ))}
            </div>
          </fieldset>
        ) : null}

        {step === 1 ? (
          <fieldset className="space-y-1">
            {HINGE_OPTIONS.map((h) => (
              <label key={h.sku} className="flex items-center gap-2">
                <input type="radio" name="hinge" checked={hingeSku === h.sku} onChange={() => setHingeSku(h.sku)} />
                <span>{h.label}</span>
                <span className="font-mono text-[10px] opacity-70">{h.sku}</span>
              </label>
            ))}
          </fieldset>
        ) : null}

        {step === 2 ? (
          <div className="space-y-2">
            <label className="block">
              <span className="text-[10px] uppercase text-[color:var(--muted-foreground)]">External laminate</span>
              <input
                className="mt-0.5 w-full rounded border border-[color:var(--border)] bg-[color:var(--background)] px-2 py-1 font-mono text-[11px]"
                value={extFinish}
                onChange={(e) => setExtFinish(e.target.value)}
              />
            </label>
            <label className="block">
              <span className="text-[10px] uppercase text-[color:var(--muted-foreground)]">Internal laminate</span>
              <input
                className="mt-0.5 w-full rounded border border-[color:var(--border)] bg-[color:var(--background)] px-2 py-1 font-mono text-[11px]"
                value={intFinish}
                onChange={(e) => setIntFinish(e.target.value)}
              />
            </label>
            <p className="text-[10px] text-[color:var(--muted-foreground)]">
              Applies to {targetIds.length} module(s) · hinge SKU flows to hardware schedule CSV.
            </p>
          </div>
        ) : null}

        <div className="flex justify-between gap-2 pt-1">
          <button type="button" className="rounded border border-[color:var(--border)] px-3 py-1.5 text-[11px]" onClick={onClose}>
            Cancel
          </button>
          <div className="flex gap-2">
            {step > 0 ? (
              <button type="button" className="rounded border border-[color:var(--border)] px-3 py-1.5 text-[11px]" onClick={() => setStep(step - 1)}>
                Back
              </button>
            ) : null}
            {step < 2 ? (
              <button
                type="button"
                className="rounded bg-[color:var(--primary)] px-3 py-1.5 text-[11px] font-semibold text-[color:var(--primary-foreground)]"
                onClick={() => setStep(step + 1)}
              >
                Next
              </button>
            ) : (
              <button
                type="button"
                className="rounded bg-[color:var(--primary)] px-3 py-1.5 text-[11px] font-semibold text-[color:var(--primary-foreground)] disabled:opacity-50"
                disabled={targetIds.length === 0}
                onClick={onApply}
                data-testid="kw-wizard-apply"
              >
                Apply to run
              </button>
            )}
          </div>
        </div>
      </div>
    </div>
  );
}
