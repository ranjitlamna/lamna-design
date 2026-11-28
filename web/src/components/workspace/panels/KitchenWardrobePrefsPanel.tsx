import { useDesignStore } from '../../../stores/design.store';
import type { KitchenWardrobePrefs, KwCountertopPrefs, KwSkirtingPrefs } from '@lamna/types';
import { useOptionalDesignId } from '../dock/DesignContext';

const EMPTY_KW_PREFS: KitchenWardrobePrefs[] = [];

/**
 * Global Kitchen + Wardrobe defaults editor. Mirrors Infurnia's "Global
 * preferences" panel: pick the carcass / back / external / internal / edge
 * band / shutter / handle once per category and every fresh module dropped
 * onto the canvas inherits these defaults via `applyKwPrefs()`.
 *
 * The two categories ('kitchen' and 'wardrobe') are kept as separate rows on
 * `DesignState.kwPrefs` so a designer can run different palettes for each.
 */
export function KitchenWardrobePrefsPanel() {
  const designId = useOptionalDesignId();
  const prefsRaw = useDesignStore((s) => s.state.kwPrefs);
  const prefs = prefsRaw ?? EMPTY_KW_PREFS;
  const setKwPrefs = useDesignStore((s) => s.setKwPrefs);

  return (
    <div className="p-3 space-y-3 text-xs">
      <div className="flex items-center justify-between gap-2">
        <div className="font-semibold">Kitchen &amp; Wardrobe defaults</div>
        {designId && (
          <button
            type="button"
            className="text-[10px] rounded border border-[color:var(--border)] px-1.5 py-0.5 hover:bg-[color:var(--muted)]"
            onClick={() => {
              sessionStorage.removeItem(`lamna-kw-wizard-dismissed-${designId}`);
              window.dispatchEvent(new Event('lamna-open-kw-wizard'));
            }}
          >
            Setup wizard…
          </button>
        )}
      </div>
      <p className="text-[10px] text-[color:var(--muted-foreground)] leading-snug">
        Set once per category. Every cabinet you drop from the catalog
        inherits these defaults; per-module edits still win.
      </p>
      <CategoryEditor category="kitchen" prefs={prefs.find((p) => p.category === 'kitchen')} onChange={(patch) => setKwPrefs('kitchen', patch)} />
      <CategoryEditor category="wardrobe" prefs={prefs.find((p) => p.category === 'wardrobe')} onChange={(patch) => setKwPrefs('wardrobe', patch)} />
    </div>
  );
}

function CategoryEditor({
  category,
  prefs,
  onChange,
}: {
  category: 'kitchen' | 'wardrobe';
  prefs: KitchenWardrobePrefs | undefined;
  onChange: (patch: Partial<KitchenWardrobePrefs> | null) => void;
}) {
  const v = prefs ?? { category };

  return (
    <section className="rounded-md border border-[color:var(--border)] p-2 space-y-1.5">
      <header className="flex items-center justify-between">
        <span className="text-[11px] font-semibold capitalize">{category}</span>
        {prefs && (
          <button
            type="button"
            onClick={() => onChange(null)}
            className="text-[10px] text-red-600 hover:underline"
          >
            Clear
          </button>
        )}
      </header>

      <Row label="Carcass">
        <Input value={v.carcassMaterial ?? ''} onChange={(s) => onChange({ carcassMaterial: s || undefined })} placeholder="bwr-ply-18" />
      </Row>
      <Row label="Back">
        <Input value={v.backMaterial ?? ''} onChange={(s) => onChange({ backMaterial: s || undefined, backThicknessMm: undefined })} placeholder="hdhmr-6" />
      </Row>
      <Row label="Back gauge (mm)">
        <input type="number" min={4} max={40} step="any" aria-label="Back board thickness in millimetres"
          className="ws-input w-full" key={v.backThicknessMm ?? ''} defaultValue={v.backThicknessMm ?? ''}
          onBlur={e => {
            const n = e.currentTarget.valueAsNumber;
            if (!e.currentTarget.value || (n >= 4 && n <= 40)) onChange({ backThicknessMm: Number.isFinite(n) ? n : undefined });
            else e.currentTarget.value = String(v.backThicknessMm ?? '');
          }} />
      </Row>
      <Row label="External finish">
        <Input value={v.extFinish ?? ''} onChange={(s) => onChange({ extFinish: s || undefined })} placeholder="laminate-walnut" />
      </Row>
      <Row label="Internal finish">
        <Input value={v.intFinish ?? ''} onChange={(s) => onChange({ intFinish: s || undefined })} placeholder="laminate-white" />
      </Row>
      <Row label="Edge band">
        <Input value={v.edgeBand ?? ''} onChange={(s) => onChange({ edgeBand: s || undefined })} placeholder="pvc-2mm" />
      </Row>
      <Row label="Shutter style">
        <select
          value={v.shutterStyle ?? ''}
          onChange={(e) =>
            onChange({
              shutterStyle: (e.target.value as KitchenWardrobePrefs['shutterStyle']) || undefined,
            })
          }
          className="ws-input w-full text-[11px]"
        >
          <option value="">— inherit —</option>
          <option value="slab">Slab</option>
          <option value="shaker">Shaker</option>
          <option value="raised">Raised panel</option>
          <option value="glass">Glass</option>
          <option value="open">Open</option>
        </select>
      </Row>
      <Row label="Handle SKU">
        <Input value={v.handleSku ?? ''} onChange={(s) => onChange({ handleSku: s || undefined })} placeholder="EBC-HBR-128" />
      </Row>
      {category === 'kitchen' && (
        <Row label="Worktop">
          <Input value={v.countertop ?? ''} onChange={(s) => onChange({ countertop: s || undefined })} placeholder="quartz-white" />
        </Row>
      )}
      {category === 'kitchen' && (
        <>
          <Row label="CT thick (mm)">
            <input
              type="number"
              min={8}
              max={120}
              step={1}
              value={v.countertopSpec?.thicknessMm ?? ''}
              onChange={(e) =>
                onChange({
                  countertopSpec: {
                    ...(v.countertopSpec ?? {}),
                    thicknessMm: e.target.value === '' ? undefined : Number(e.target.value),
                  } as KwCountertopPrefs,
                })
              }
              className="ws-input w-full text-[11px]"
              placeholder="40"
            />
          </Row>
          <Row label="CT edge">
            <select
              value={v.countertopSpec?.edgeProfile ?? ''}
              onChange={(e) =>
                onChange({
                  countertopSpec: {
                    ...(v.countertopSpec ?? {}),
                    edgeProfile: (e.target.value || undefined) as KwCountertopPrefs['edgeProfile'],
                  },
                })
              }
              className="ws-input w-full text-[11px]"
            >
              <option value="">— inherit —</option>
              <option value="square">square</option>
              <option value="eased">eased</option>
              <option value="bullnose">bullnose</option>
              <option value="mitred">mitred</option>
              <option value="ogee">ogee</option>
            </select>
          </Row>
        </>
      )}
      <Row label="Skirt thick (mm)">
        <input
          type="number"
          min={0}
          max={80}
          step={1}
          value={v.skirtingSpec?.thicknessMm ?? ''}
          onChange={(e) =>
            onChange({
              skirtingSpec: {
                ...(v.skirtingSpec ?? {}),
                thicknessMm: e.target.value === '' ? undefined : Number(e.target.value),
              } as KwSkirtingPrefs,
            })
          }
          className="ws-input w-full text-[11px]"
          placeholder="18"
        />
      </Row>
      <Row label="Skirt edge">
        <select
          value={v.skirtingSpec?.edgeProfile ?? ''}
          onChange={(e) =>
            onChange({
              skirtingSpec: {
                ...(v.skirtingSpec ?? {}),
                edgeProfile: (e.target.value || undefined) as KwSkirtingPrefs['edgeProfile'],
              },
            })
          }
          className="ws-input w-full text-[11px]"
        >
          <option value="">— inherit —</option>
          <option value="square">square</option>
          <option value="eased">eased</option>
          <option value="bullnose">bullnose</option>
          <option value="mitred">mitred</option>
          <option value="ogee">ogee</option>
        </select>
      </Row>
      <Row label="Toe height (mm)">
        <input
          type="number"
          min={0}
          max={300}
          step={5}
          value={v.skirtingHeightMm ?? ''}
          onChange={(e) =>
            onChange({
              skirtingHeightMm: e.target.value === '' ? undefined : Number(e.target.value),
            })
          }
          className="ws-input w-full text-[11px]"
          placeholder="100"
        />
      </Row>
      <Row label="Skirting finish">
        <Input value={v.skirtingMaterial ?? ''} onChange={(s) => onChange({ skirtingMaterial: s || undefined })} placeholder="ss-finish" />
      </Row>
    </section>
  );
}

function Row({ label, children }: { label: string; children: React.ReactNode }) {
  return (
    <label className="flex items-center gap-2">
      <span className="text-[10px] uppercase tracking-wider text-[color:var(--muted-foreground)] w-28 shrink-0">{label}</span>
      <span className="flex-1 min-w-0">{children}</span>
    </label>
  );
}

function Input({ value, onChange, placeholder }: { value: string; onChange: (v: string) => void; placeholder?: string }) {
  return (
    <input
      value={value}
      onChange={(e) => onChange(e.target.value)}
      placeholder={placeholder}
      className="ws-input w-full text-[11px]"
    />
  );
}
