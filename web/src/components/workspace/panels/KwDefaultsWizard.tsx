import { useCallback, useEffect, useState } from 'react';
import type { KitchenWardrobePrefs, KwCountertopPrefs } from '@lamna/types';
import { SANE_KW_PREFS_DEFAULTS } from '@lamna/parametric';
import { useDesignStore } from '../../../stores/design.store';

const EDGE_OPTS = ['square', 'eased', 'bullnose', 'mitred', 'ogee'] as const;

/**
 * T-W6b — one-screen first-open wizard + reachable from K&W prefs panel.
 */
export function KwDefaultsWizard({
  open,
  onClose,
  designId,
}: {
  open: boolean;
  onClose: () => void;
  designId: string;
}) {
  const setKwPrefs = useDesignStore((s) => s.setKwPrefs);
  const [kitchen, setKitchen] = useState<KitchenWardrobePrefs>(() =>
    structuredClone(SANE_KW_PREFS_DEFAULTS.find((p) => p.category === 'kitchen')!)
  );
  const [wardrobe, setWardrobe] = useState<KitchenWardrobePrefs>(() =>
    structuredClone(SANE_KW_PREFS_DEFAULTS.find((p) => p.category === 'wardrobe')!)
  );

  const dismissKey = `lamna-kw-wizard-dismissed-${designId}`;

  const applySkip = useCallback(() => {
    for (const row of SANE_KW_PREFS_DEFAULTS) {
      setKwPrefs(row.category, { ...row });
    }
    sessionStorage.setItem(dismissKey, '1');
    onClose();
  }, [dismissKey, onClose, setKwPrefs]);

  // Esc dismisses with sane defaults (UX-G19 fix). Without this, short
  // viewports where the action buttons clip below the fold trapped the user.
  useEffect(() => {
    if (!open) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        e.preventDefault();
        applySkip();
      }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [open, applySkip]);

  if (!open) return null;

  const applySave = () => {
    setKwPrefs('kitchen', { ...kitchen, category: 'kitchen' });
    setKwPrefs('wardrobe', { ...wardrobe, category: 'wardrobe' });
    sessionStorage.setItem(dismissKey, '1');
    onClose();
  };

  return (
    <div
      className="fixed inset-0 z-[200] flex items-start justify-center overflow-y-auto bg-black/40 p-4 sm:items-center"
      onClick={applySkip}
    >
      <div
        className="ws-scrollbar-none my-4 max-h-[calc(100vh-32px)] w-full max-w-lg overflow-y-auto rounded-lg border border-[color:var(--border)] bg-[color:var(--card)] p-4 text-xs shadow-xl space-y-3"
        role="dialog"
        aria-labelledby="kw-wizard-title"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="flex items-start justify-between gap-2">
          <h2 id="kw-wizard-title" className="text-sm font-semibold">
            Kitchen &amp; wardrobe defaults
          </h2>
          <button
            type="button"
            onClick={applySkip}
            className="rounded p-1 text-[color:var(--muted-foreground)] hover:bg-[color:var(--muted)] hover:text-[color:var(--foreground)]"
            aria-label="Close (apply sane defaults)"
            title="Close — applies sane defaults (Esc)"
          >
            ×
          </button>
        </div>
        <p className="text-[10px] text-[color:var(--muted-foreground)] leading-snug">
          Set carcass, finishes, countertop, and skirting once. You can reopen this from the K&amp;W prefs panel anytime.
        </p>

        <fieldset className="space-y-1.5 border border-[color:var(--border)] rounded p-2">
          <legend className="text-[10px] font-semibold uppercase px-1">Kitchen</legend>
          <LabeledInput
            label="Carcass"
            value={kitchen.carcassMaterial ?? ''}
            onChange={(v) => setKitchen((k) => ({ ...k, carcassMaterial: v || undefined }))}
          />
          <LabeledInput
            label="Countertop material"
            value={kitchen.countertopSpec?.material ?? kitchen.countertop ?? ''}
            onChange={(v) =>
              setKitchen((k) => ({
                ...k,
                countertop: v || undefined,
                countertopSpec: { ...k.countertopSpec, material: v || undefined },
              }))
            }
          />
          <label className="flex items-center gap-2 text-[10px]">
            <span className="w-28 shrink-0 text-[color:var(--muted-foreground)]">CT thick (mm)</span>
            <input
              type="number"
              className="ws-input flex-1 text-[11px]"
              value={kitchen.countertopSpec?.thicknessMm ?? ''}
              onChange={(e) =>
                setKitchen((k) => ({
                  ...k,
                  countertopSpec: {
                    ...k.countertopSpec,
                    thicknessMm: e.target.value === '' ? undefined : Number(e.target.value),
                  },
                }))
              }
            />
          </label>
          <label className="flex items-center gap-2 text-[10px]">
            <span className="w-28 shrink-0 text-[color:var(--muted-foreground)]">CT edge</span>
            <select
              className="ws-input flex-1 text-[11px]"
              value={kitchen.countertopSpec?.edgeProfile ?? ''}
              onChange={(e) =>
                setKitchen((k) => ({
                  ...k,
                  countertopSpec: {
                    ...k.countertopSpec,
                    edgeProfile: (e.target.value || undefined) as KwCountertopPrefs['edgeProfile'],
                  },
                }))
              }
            >
              <option value="">—</option>
              {EDGE_OPTS.map((o) => (
                <option key={o} value={o}>
                  {o}
                </option>
              ))}
            </select>
          </label>
          <LabeledInput
            label="Skirting mat."
            value={kitchen.skirtingSpec?.material ?? kitchen.skirtingMaterial ?? ''}
            onChange={(v) =>
              setKitchen((k) => ({
                ...k,
                skirtingMaterial: v || undefined,
                skirtingSpec: { ...k.skirtingSpec, material: v || undefined },
              }))
            }
          />
          <label className="flex items-center gap-2 text-[10px]">
            <span className="w-28 shrink-0 text-[color:var(--muted-foreground)]">Skirt thick</span>
            <input
              type="number"
              className="ws-input flex-1 text-[11px]"
              value={kitchen.skirtingSpec?.thicknessMm ?? ''}
              onChange={(e) =>
                setKitchen((k) => ({
                  ...k,
                  skirtingSpec: {
                    ...k.skirtingSpec,
                    thicknessMm: e.target.value === '' ? undefined : Number(e.target.value),
                  },
                }))
              }
            />
          </label>
        </fieldset>

        <fieldset className="space-y-1.5 border border-[color:var(--border)] rounded p-2">
          <legend className="text-[10px] font-semibold uppercase px-1">Wardrobe</legend>
          <LabeledInput
            label="Carcass"
            value={wardrobe.carcassMaterial ?? ''}
            onChange={(v) => setWardrobe((k) => ({ ...k, carcassMaterial: v || undefined }))}
          />
          <LabeledInput
            label="Skirting mat."
            value={wardrobe.skirtingSpec?.material ?? wardrobe.skirtingMaterial ?? ''}
            onChange={(v) =>
              setWardrobe((k) => ({
                ...k,
                skirtingMaterial: v || undefined,
                skirtingSpec: { ...k.skirtingSpec, material: v || undefined },
              }))
            }
          />
        </fieldset>

        <div className="flex justify-end gap-2 pt-1">
          <button
            type="button"
            className="rounded border border-[color:var(--border)] px-3 py-1.5 text-[11px]"
            onClick={applySkip}
          >
            Skip (sane defaults)
          </button>
          <button
            type="button"
            className="rounded bg-[color:var(--primary)] px-3 py-1.5 text-[11px] font-semibold text-[color:var(--primary-foreground)]"
            onClick={applySave}
          >
            Save &amp; continue
          </button>
        </div>
      </div>
    </div>
  );
}

function LabeledInput({
  label,
  value,
  onChange,
}: {
  label: string;
  value: string;
  onChange: (v: string) => void;
}) {
  return (
    <label className="flex items-center gap-2 text-[10px]">
      <span className="w-28 shrink-0 text-[color:var(--muted-foreground)]">{label}</span>
      <input className="ws-input flex-1 text-[11px]" value={value} onChange={(e) => onChange(e.target.value)} />
    </label>
  );
}
