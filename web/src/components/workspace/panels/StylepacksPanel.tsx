import { useState } from 'react';
import { toast } from 'sonner';
import { useOptionalDesignId } from '../dock/DesignContext';
import {
  useApplyStylepack,
  useDeleteStylepack,
  useStylepacks,
  useUpsertStylepack,
  type DecorAnchor,
  type DecorKind,
  type DecorPlacement,
  type Stylepack,
  type UpsertStylepackInput,
} from '../../../hooks/useStylepacks';

const BLANK_DRAFT: UpsertStylepackInput = {
  slug: '',
  name: '',
  payload: {
    description: '',
    swatch: '#cccccc',
    wallPaint: '#f3f1ec',
    cabinetMaterial: 'White Laminate',
    lighting: { daylightHour: 12, lightsOn: false },
  },
};

export function StylepacksPanel() {
  const designId = useOptionalDesignId();
  const list = useStylepacks();
  const apply = useApplyStylepack(designId);
  const upsert = useUpsertStylepack();
  const del = useDeleteStylepack();
  const [activeId, setActiveId] = useState<string | null>(null);
  const [editorOpen, setEditorOpen] = useState(false);
  const [draft, setDraft] = useState<UpsertStylepackInput>(BLANK_DRAFT);

  const onApply = (pack: Stylepack) => {
    if (!designId) {
      toast.error('Open a design first.');
      return;
    }
    setActiveId(pack.id);
    apply.mutate(pack.id, {
      onSuccess: (data) => {
        toast.success(
          `${data.pack.name} applied · ${data.result.changedWalls} walls · ${data.result.changedModules} modules · ${data.result.placedDecor} decor`
        );
      },
      onError: (e) => toast.error(e instanceof Error ? e.message : 'Failed to apply'),
      onSettled: () => setActiveId(null),
    });
  };

  const editPack = (p: Stylepack) => {
    setDraft({
      slug: p.id,
      name: p.name,
      payload: {
        description: p.description,
        swatch: p.swatch,
        ...(p.wallPaint !== undefined ? { wallPaint: p.wallPaint } : {}),
        ...(p.floor !== undefined ? { floor: p.floor } : {}),
        ...(p.cabinetMaterial !== undefined ? { cabinetMaterial: p.cabinetMaterial } : {}),
        ...(p.lighting !== undefined ? { lighting: p.lighting } : {}),
        ...(p.decor !== undefined ? { decor: p.decor } : {}),
      },
    });
    setEditorOpen(true);
  };

  const onSaveDraft = async () => {
    if (!draft.slug || !draft.name) {
      toast.error('Slug + name are required');
      return;
    }
    try {
      const pack = await upsert.mutateAsync(draft);
      toast.success(`Saved “${pack.name}”`);
      setEditorOpen(false);
      setDraft(BLANK_DRAFT);
    } catch (e) {
      toast.error(e instanceof Error ? e.message : 'Failed to save stylepack');
    }
  };

  const onDelete = async (slug: string) => {
    if (!confirm(`Delete org override for '${slug}'? Built-in pack (if any) will be restored.`)) return;
    try {
      await del.mutateAsync(slug);
      toast.success('Deleted');
    } catch (e) {
      toast.error(e instanceof Error ? e.message : 'Failed to delete');
    }
  };

  return (
    <div className="p-3 space-y-2">
      <div className="flex items-center justify-between">
        <p className="text-[11px] text-[color:var(--muted-foreground)] flex-1 pr-2">
          Stylepacks recolor walls, floors, cabinets and drop in decor — only touching surfaces you haven't styled.
        </p>
        <button
          type="button"
          onClick={() => {
            setDraft(BLANK_DRAFT);
            setEditorOpen((x) => !x);
          }}
          className="text-[11px] px-2 py-1 rounded border border-[color:var(--border)] hover:bg-[color:var(--muted)]"
        >
          {editorOpen ? 'Close editor' : 'New pack'}
        </button>
      </div>

      {editorOpen && (
        <div className="rounded border border-[color:var(--border)] p-2 space-y-2 bg-[color:var(--muted)]/30">
          <Field label="Slug">
            <input
              value={draft.slug}
              onChange={(e) => setDraft({ ...draft, slug: e.target.value.toLowerCase() })}
              placeholder="cosy-cottage"
              className="w-full text-[11px] px-2 py-1 rounded border border-[color:var(--border)] bg-[color:var(--background)] font-mono"
            />
          </Field>
          <Field label="Name">
            <input
              value={draft.name}
              onChange={(e) => setDraft({ ...draft, name: e.target.value })}
              placeholder="Cosy Cottage"
              className="w-full text-[11px] px-2 py-1 rounded border border-[color:var(--border)] bg-[color:var(--background)]"
            />
          </Field>
          <Field label="Description">
            <input
              value={draft.payload.description}
              onChange={(e) => setDraft({ ...draft, payload: { ...draft.payload, description: e.target.value } })}
              placeholder="Warm woods, soft cream walls."
              className="w-full text-[11px] px-2 py-1 rounded border border-[color:var(--border)] bg-[color:var(--background)]"
            />
          </Field>
          <div className="grid grid-cols-3 gap-2">
            <ColorField
              label="Swatch"
              value={draft.payload.swatch}
              onChange={(v) => setDraft({ ...draft, payload: { ...draft.payload, swatch: v } })}
            />
            <ColorField
              label="Wall paint"
              value={draft.payload.wallPaint ?? '#ffffff'}
              onChange={(v) => setDraft({ ...draft, payload: { ...draft.payload, wallPaint: v } })}
            />
            <ColorField
              label="Floor"
              value={draft.payload.floor?.color ?? '#cccccc'}
              onChange={(v) =>
                setDraft({
                  ...draft,
                  payload: {
                    ...draft.payload,
                    floor: { color: v, tileWidth: draft.payload.floor?.tileWidth ?? 200, tileHeight: draft.payload.floor?.tileHeight ?? 1200, grout: draft.payload.floor?.grout ?? 2 },
                  },
                })
              }
            />
          </div>
          <Field label="Cabinet material">
            <input
              value={draft.payload.cabinetMaterial ?? ''}
              onChange={(e) => setDraft({ ...draft, payload: { ...draft.payload, cabinetMaterial: e.target.value } })}
              placeholder="White Laminate"
              className="w-full text-[11px] px-2 py-1 rounded border border-[color:var(--border)] bg-[color:var(--background)]"
            />
          </Field>
          <DecorEditor
            decor={draft.payload.decor ?? []}
            onChange={(decor) => setDraft({ ...draft, payload: { ...draft.payload, decor } })}
          />
          <div className="flex justify-end gap-2 pt-1">
            <button
              type="button"
              onClick={() => setEditorOpen(false)}
              className="text-[11px] px-2 py-1 rounded border border-[color:var(--border)] hover:bg-[color:var(--muted)]"
            >
              Cancel
            </button>
            <button
              type="button"
              onClick={onSaveDraft}
              disabled={upsert.isPending}
              className="text-[11px] px-3 py-1 rounded bg-[color:var(--primary)] text-[color:var(--primary-foreground)] disabled:opacity-50"
            >
              {upsert.isPending ? 'Saving…' : 'Save'}
            </button>
          </div>
        </div>
      )}

      {list.isLoading && <p className="text-xs">Loading…</p>}
      {list.error && <p className="text-xs text-red-600">Failed to load stylepacks.</p>}
      <ul className="space-y-2">
        {list.data?.map((p) => {
          const busy = apply.isPending && activeId === p.id;
          return (
            <li key={p.id} className="rounded border border-[color:var(--border)] overflow-hidden">
              <div className="flex">
                <div className="w-14 shrink-0" style={{ background: p.swatch }} />
                <div className="flex-1 p-2 min-w-0">
                  <div className="flex items-center justify-between gap-2">
                    <span className="text-xs font-medium truncate">
                      {p.name}{' '}
                      {p.source === 'org' && (
                        <span className="ml-1 text-[9px] uppercase text-[color:var(--primary)]">org</span>
                      )}
                    </span>
                    <span className="flex items-center gap-1">
                      <button
                        type="button"
                        onClick={() => editPack(p)}
                        title="Edit / override"
                        className="text-[11px] px-2 py-0.5 rounded border border-[color:var(--border)] hover:bg-[color:var(--muted)]"
                      >
                        Edit
                      </button>
                      {p.source === 'org' && (
                        <button
                          type="button"
                          onClick={() => onDelete(p.id)}
                          title="Delete org override"
                          className="text-[11px] px-2 py-0.5 rounded border border-[color:var(--border)] hover:bg-red-50 text-red-600"
                        >
                          ×
                        </button>
                      )}
                      <button
                        type="button"
                        disabled={busy || !designId}
                        onClick={() => onApply(p)}
                        className="text-[11px] px-2 py-0.5 rounded bg-[color:var(--primary)] text-[color:var(--primary-foreground)] disabled:opacity-50"
                      >
                        {busy ? 'Applying…' : 'Apply'}
                      </button>
                    </span>
                  </div>
                  <p className="text-[11px] text-[color:var(--muted-foreground)] truncate">{p.description}</p>
                  <div className="mt-1 flex flex-wrap gap-1 text-[10px] text-[color:var(--muted-foreground)]">
                    {p.cabinetMaterial && <span className="px-1.5 py-0.5 bg-[color:var(--muted)] rounded">{p.cabinetMaterial}</span>}
                    {p.decor && p.decor.length > 0 && (
                      <span className="px-1.5 py-0.5 bg-[color:var(--muted)] rounded">{p.decor.length} decor</span>
                    )}
                    {p.lighting?.hdri && <span className="px-1.5 py-0.5 bg-[color:var(--muted)] rounded truncate max-w-[140px]">{p.lighting.hdri}</span>}
                    {p.lighting?.daylightHour !== undefined && (
                      <span className="px-1.5 py-0.5 bg-[color:var(--muted)] rounded">{p.lighting.daylightHour}:00</span>
                    )}
                  </div>
                </div>
              </div>
            </li>
          );
        })}
      </ul>
    </div>
  );
}

// ---------------------------------------------------------------------------
// Decor authoring sub-editor (Phase 11 — r1). Renders a chip palette + an
// editable list of placements. Anchors are picked from a fixed set so the
// editor stays keyboard-friendly and idempotent on re-apply.
// ---------------------------------------------------------------------------

const DECOR_PALETTE: Array<{
  kind: DecorKind;
  label: string;
  color: string;
  width: number;
  depth: number;
  height: number;
  defaultAnchor: DecorAnchor;
}> = [
  { kind: 'plant', label: 'Plant', color: '#3d6a3a', width: 350, depth: 350, height: 1200, defaultAnchor: 'floor-corner' },
  { kind: 'vase', label: 'Vase', color: '#f5f5f5', width: 200, depth: 200, height: 280, defaultAnchor: 'surface-top' },
  { kind: 'frame', label: 'Frame', color: '#1c1c1c', width: 700, depth: 30, height: 900, defaultAnchor: 'wall-center' },
  { kind: 'rug', label: 'Rug', color: '#d8c8a6', width: 1800, depth: 1200, height: 10, defaultAnchor: 'floor-corner' },
  { kind: 'lamp', label: 'Lamp', color: '#c39a4f', width: 280, depth: 280, height: 480, defaultAnchor: 'surface-top' },
  { kind: 'book-stack', label: 'Books', color: '#222222', width: 280, depth: 200, height: 180, defaultAnchor: 'surface-top' },
  { kind: 'cushion', label: 'Cushion', color: '#c9963a', width: 450, depth: 450, height: 120, defaultAnchor: 'surface-top' },
];

const ANCHOR_LABELS: Record<DecorAnchor, string> = {
  'floor-corner': 'Corner',
  'surface-top': 'On top',
  'wall-center': 'Wall',
};

function DecorEditor({
  decor,
  onChange,
}: {
  decor: DecorPlacement[];
  onChange: (next: DecorPlacement[]) => void;
}) {
  const addFromPalette = (preset: (typeof DECOR_PALETTE)[number]) => {
    // Stable id so re-applying a saved pack is idempotent.
    const id = `${preset.kind}-${Date.now().toString(36).slice(-5)}-${decor.length}`;
    onChange([
      ...decor,
      {
        id,
        label: preset.label,
        kind: preset.kind,
        color: preset.color,
        width: preset.width,
        depth: preset.depth,
        height: preset.height,
        anchor: preset.defaultAnchor,
      },
    ]);
  };

  const updateAt = (i: number, patch: Partial<DecorPlacement>) => {
    onChange(decor.map((d, idx) => (idx === i ? { ...d, ...patch } : d)));
  };

  const removeAt = (i: number) => onChange(decor.filter((_, idx) => idx !== i));

  const moveUp = (i: number) => {
    if (i === 0) return;
    const next = [...decor];
    [next[i - 1], next[i]] = [next[i]!, next[i - 1]!];
    onChange(next);
  };

  return (
    <div className="space-y-1.5">
      <div className="flex items-baseline justify-between">
        <span className="block text-[10px] uppercase tracking-wider text-[color:var(--muted-foreground)]">
          Decor ({decor.length})
        </span>
        <span className="text-[10px] text-[color:var(--muted-foreground)]">drop a chip to add</span>
      </div>

      <div className="flex flex-wrap gap-1">
        {DECOR_PALETTE.map((p) => (
          <button
            key={p.kind}
            type="button"
            onClick={() => addFromPalette(p)}
            className="flex items-center gap-1 text-[10px] px-2 py-0.5 rounded border border-[color:var(--border)] hover:bg-[color:var(--muted)]"
            title={`Add ${p.label} (${ANCHOR_LABELS[p.defaultAnchor]})`}
          >
            <span className="size-2 rounded-sm" style={{ background: p.color }} aria-hidden />
            {p.label}
          </button>
        ))}
      </div>

      {decor.length > 0 && <DecorMiniMap decor={decor} onChange={onChange} />}

      {decor.length > 0 && (
        <ul className="space-y-1 max-h-44 overflow-auto pr-1">
          {decor.map((d, i) => (
            <li
              key={d.id}
              className="rounded border border-[color:var(--border)] bg-[color:var(--background)] p-1.5 space-y-1"
            >
              <div className="flex items-center gap-1">
                <input
                  type="color"
                  value={d.color ?? '#cccccc'}
                  onChange={(e) => updateAt(i, { color: e.target.value })}
                  className="h-5 w-6 p-0 border border-[color:var(--border)] rounded"
                  aria-label="Color"
                />
                <input
                  type="text"
                  value={d.label}
                  onChange={(e) => updateAt(i, { label: e.target.value })}
                  className="flex-1 text-[10px] px-1.5 py-0.5 rounded border border-[color:var(--border)] bg-[color:var(--background)]"
                  aria-label="Label"
                />
                <select
                  value={d.kind}
                  onChange={(e) => updateAt(i, { kind: e.target.value as DecorKind })}
                  className="text-[10px] px-1 py-0.5 rounded border border-[color:var(--border)] bg-[color:var(--background)]"
                  aria-label="Kind"
                >
                  {DECOR_PALETTE.map((p) => (
                    <option key={p.kind} value={p.kind}>
                      {p.label}
                    </option>
                  ))}
                </select>
                <select
                  value={d.anchor}
                  onChange={(e) => updateAt(i, { anchor: e.target.value as DecorAnchor })}
                  className="text-[10px] px-1 py-0.5 rounded border border-[color:var(--border)] bg-[color:var(--background)]"
                  aria-label="Anchor"
                >
                  {(Object.keys(ANCHOR_LABELS) as DecorAnchor[]).map((a) => (
                    <option key={a} value={a}>
                      {ANCHOR_LABELS[a]}
                    </option>
                  ))}
                </select>
                <button
                  type="button"
                  onClick={() => moveUp(i)}
                  disabled={i === 0}
                  className="text-[10px] px-1 py-0.5 text-[color:var(--muted-foreground)] disabled:opacity-30 hover:text-[color:var(--foreground)]"
                  title="Move up"
                >
                  ↑
                </button>
                <button
                  type="button"
                  onClick={() => removeAt(i)}
                  className="text-[10px] px-1 py-0.5 text-[color:var(--muted-foreground)] hover:text-red-600"
                  title="Remove"
                >
                  ×
                </button>
              </div>
              <div className="grid grid-cols-3 gap-1">
                <DimField label="W" value={d.width ?? 0} onChange={(v) => updateAt(i, { width: v })} />
                <DimField label="D" value={d.depth ?? 0} onChange={(v) => updateAt(i, { depth: v })} />
                <DimField label="H" value={d.height ?? 0} onChange={(v) => updateAt(i, { height: v })} />
              </div>
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}

/**
 * Phase 11 — r2 — Decor mini-map. A 200×120 SVG plan that lets the author
 * drag chips around to pin each decor item to a specific spot in the
 * conceptual room. Positions are normalised to [0,1] so the stylepack
 * apply pass can scale to any actual room footprint.
 */
function DecorMiniMap({
  decor,
  onChange,
}: {
  decor: DecorPlacement[];
  onChange: (next: DecorPlacement[]) => void;
}) {
  const W = 200;
  const H = 120;
  const onPointerDown = (i: number) => (e: React.PointerEvent<SVGGElement>) => {
    e.preventDefault();
    const svg = e.currentTarget.ownerSVGElement;
    if (!svg) return;
    (e.target as Element).setPointerCapture?.(e.pointerId);
    const move = (ev: PointerEvent) => {
      const rect = svg.getBoundingClientRect();
      const x = Math.max(0, Math.min(1, (ev.clientX - rect.left) / rect.width));
      const y = Math.max(0, Math.min(1, (ev.clientY - rect.top) / rect.height));
      onChange(decor.map((d, idx) => (idx === i ? { ...d, position: { x, y } } : d)));
    };
    const up = () => {
      window.removeEventListener('pointermove', move);
      window.removeEventListener('pointerup', up);
    };
    window.addEventListener('pointermove', move);
    window.addEventListener('pointerup', up);
  };

  return (
    <div className="space-y-1">
      <div className="flex items-baseline justify-between">
        <span className="block text-[10px] uppercase tracking-wider text-[color:var(--muted-foreground)]">
          Mini-map
        </span>
        <span className="text-[10px] text-[color:var(--muted-foreground)]">drag chips to position</span>
      </div>
      <svg
        viewBox={`0 0 ${W} ${H}`}
        className="w-full rounded border border-[color:var(--border)] bg-[color:var(--background)] touch-none"
        style={{ aspectRatio: `${W} / ${H}` }}
      >
        <defs>
          <pattern id="decor-grid" width="20" height="20" patternUnits="userSpaceOnUse">
            <path d="M 20 0 L 0 0 0 20" fill="none" stroke="currentColor" strokeOpacity="0.08" strokeWidth="0.5" />
          </pattern>
        </defs>
        <rect width={W} height={H} fill="url(#decor-grid)" />
        <rect x={0.5} y={0.5} width={W - 1} height={H - 1} fill="none" stroke="currentColor" strokeOpacity="0.25" />
        {decor.map((d, i) => {
          const px = (d.position?.x ?? (i + 1) / (decor.length + 1)) * W;
          const py = (d.position?.y ?? 0.5) * H;
          return (
            <g
              key={d.id}
              transform={`translate(${px}, ${py})`}
              style={{ cursor: 'grab' }}
              onPointerDown={onPointerDown(i)}
            >
              <circle r={6} fill={d.color ?? '#cccccc'} stroke="currentColor" strokeOpacity="0.5" />
              <text x={0} y={-9} textAnchor="middle" fontSize={7} fill="currentColor" pointerEvents="none">
                {d.label.slice(0, 8)}
              </text>
            </g>
          );
        })}
      </svg>
    </div>
  );
}

function DimField({ label, value, onChange }: { label: string; value: number; onChange: (v: number) => void }) {
  return (
    <label className="flex items-center gap-1 text-[10px]">
      <span className="text-[color:var(--muted-foreground)] w-3">{label}</span>
      <input
        type="number"
        value={value || ''}
        onChange={(e) => onChange(Number(e.target.value) || 0)}
        className="flex-1 min-w-0 text-[10px] px-1 py-0.5 rounded border border-[color:var(--border)] bg-[color:var(--background)] font-mono"
      />
    </label>
  );
}

function Field({ label, children }: { label: string; children: React.ReactNode }) {
  return (
    <label className="block">
      <span className="block text-[10px] uppercase tracking-wider text-[color:var(--muted-foreground)] mb-0.5">
        {label}
      </span>
      {children}
    </label>
  );
}

function ColorField({ label, value, onChange }: { label: string; value: string; onChange: (v: string) => void }) {
  return (
    <Field label={label}>
      <div className="flex items-center gap-1">
        <input
          type="color"
          value={value}
          onChange={(e) => onChange(e.target.value)}
          className="h-7 w-9 p-0 border border-[color:var(--border)] rounded"
        />
        <input
          type="text"
          value={value}
          onChange={(e) => onChange(e.target.value)}
          className="flex-1 text-[11px] px-2 py-1 rounded border border-[color:var(--border)] bg-[color:var(--background)] font-mono"
        />
      </div>
    </Field>
  );
}
