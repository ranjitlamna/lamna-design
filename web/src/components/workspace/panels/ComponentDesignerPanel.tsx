import { Fragment, useEffect, useMemo, useState } from 'react';
import { toast } from 'sonner';
import {
  PlusIcon,
  TrashIcon,
  DocumentDuplicateIcon,
  ArrowDownTrayIcon,
  ArrowUpTrayIcon,
  Squares2X2Icon,
} from '@heroicons/react/24/outline';
import {
  buildCarcassParamEnv,
  buildStandardCarcass,
  carcassStats,
  extrudeFootprintToCustomModule,
  resolveAllPanels,
} from '@lamna/parametric';
import { useDesignStore } from '../../../stores/design.store';
import type { CustomModule, CustomModuleParameter, PanelDefinition, PanelType } from '@lamna/types';
import {
  useCustomModules,
  useCreateCustomModule,
  useDeleteCustomModule,
  usePublishCustomModuleToCatalog,
} from '../../../hooks/useCustomModules';
import { newId } from '../../../lib/ids';

const PANEL_TYPES: PanelType[] = [
  'left',
  'right',
  'top',
  'bottom',
  'back',
  'shelf',
  'shelf_fixed',
  'shelf_adjustable',
  'drawer_front',
  'drawer_bottom',
  'drawer_side',
  'drawer_back',
  'shutter',
  'facia',
  'other',
];

interface DraftState {
  name: string;
  width: number;
  height: number;
  depth: number;
  thick: number;
  shelves: number;
  drawers: number;
  drawerHeight: number;
  material: string;
  panels: PanelDefinition[];
  parameters: CustomModuleParameter[];
}

const DEFAULT_DRAFT: DraftState = {
  name: 'New cabinet',
  width: 600,
  height: 720,
  depth: 580,
  thick: 18,
  shelves: 1,
  drawers: 0,
  drawerHeight: 150,
  material: 'MDF18',
  panels: [],
  parameters: [],
};

/**
 * Component Designer — author custom cabinets / modules from a structured
 * panel list. Mirrors Infurnia's "Component Editor" without a 3D scene
 * editor: a parametric carcass generator + a flat panel table is enough
 * coverage for >90% of real cabinet authoring jobs.
 */
export function ComponentDesignerPanel() {
  const customModulesQ = useCustomModules();
  const createMut = useCreateCustomModule();
  const deleteMut = useDeleteCustomModule();
  const publishMut = usePublishCustomModuleToCatalog();
  const [draft, setDraft] = useState<DraftState>(() => ({ ...DEFAULT_DRAFT }));
  const [autoBuilt, setAutoBuilt] = useState(true);
  /** Live slider values for custom {@link CustomModuleParameter}s (T-W4a). */
  const [paramOverrides, setParamOverrides] = useState<Record<string, number>>({});

  // Auto-rebuild the panel list whenever carcass dims change AND the user
  // hasn't manually edited the panels (autoBuilt flag).
  useEffect(() => {
    if (!autoBuilt) return;
    try {
      const panels = buildStandardCarcass({
        width: draft.width,
        height: draft.height,
        depth: draft.depth,
        thick: draft.thick,
        material: draft.material,
        shelves: draft.shelves,
        drawers: draft.drawers,
        drawerHeight: draft.drawerHeight,
      });
      setDraft((d) => ({ ...d, panels }));
    } catch {
      // Invalid dims → leave the existing panel list, the form will warn.
    }
     
  }, [
    draft.width,
    draft.height,
    draft.depth,
    draft.thick,
    draft.shelves,
    draft.drawers,
    draft.drawerHeight,
    draft.material,
    autoBuilt,
  ]);

  const resolvedEnv = useMemo(
    () =>
      buildCarcassParamEnv({
        width: draft.width,
        height: draft.height,
        depth: draft.depth,
        thick: draft.thick,
        shelves: draft.shelves,
        drawers: draft.drawers,
        drawerHeight: draft.drawerHeight,
        parameters: draft.parameters,
        parameterOverrides: paramOverrides,
      }),
    [draft, paramOverrides]
  );

  const resolvedPanels = useMemo(
    () => (draft.panels.length ? resolveAllPanels(draft.panels, resolvedEnv) : []),
    [draft.panels, resolvedEnv]
  );

  const stats = useMemo(() => carcassStats(resolvedPanels), [resolvedPanels]);

  const updatePanel = (idx: number, patch: Partial<PanelDefinition>) => {
    setAutoBuilt(false);
    setDraft((d) => {
      const panels = d.panels.slice();
      panels[idx] = { ...panels[idx]!, ...patch };
      return { ...d, panels };
    });
  };

  const addPanel = () => {
    setAutoBuilt(false);
    setDraft((d) => ({
      ...d,
      panels: [
        ...d.panels,
        {
          id: newId('p'),
          type: 'other',
          name: 'New panel',
          width: 300,
          length: 600,
          thick: d.thick,
          copies: 1,
          material: d.material,
          f: '',
          b: '',
          l: '',
          r: '',
        },
      ],
    }));
  };

  const removePanel = (idx: number) => {
    setAutoBuilt(false);
    setDraft((d) => ({ ...d, panels: d.panels.filter((_, i) => i !== idx) }));
  };

  const addParameter = () => {
    setAutoBuilt(false);
    const name = window.prompt('Parameter name (e.g. clearance)', 'clearance');
    if (!name || !/^[a-zA-Z_][a-zA-Z0-9_]*$/.test(name)) {
      toast.error('Invalid parameter name');
      return;
    }
    if (draft.parameters.some((p) => p.name === name)) {
      toast.error('Name already exists');
      return;
    }
    const row: CustomModuleParameter = {
      name,
      min: 0,
      max: 200,
      default: 50,
      unit: 'mm',
    };
    setDraft((d) => ({ ...d, parameters: [...d.parameters, row] }));
    setParamOverrides((o) => ({ ...o, [name]: row.default }));
  };

  const removeParameter = (name: string) => {
    setDraft((d) => ({ ...d, parameters: d.parameters.filter((p) => p.name !== name) }));
    setParamOverrides((o) => {
      const next = { ...o };
      delete next[name];
      return next;
    });
  };

  const resetToCarcass = () => {
    setAutoBuilt(true);
    setDraft((d) => ({ ...d }));
  };

  const handleSave = async () => {
    if (!draft.name.trim()) {
      toast.error('Name required');
      return;
    }
    if (draft.panels.length === 0) {
      toast.error('At least one panel required');
      return;
    }
    try {
      await createMut.mutateAsync({
        name: draft.name.trim(),
        panels: draft.panels,
        parameters: draft.parameters.length ? draft.parameters : undefined,
        defaultWidth: draft.width,
        defaultHeight: draft.height,
        defaultDepth: draft.depth,
      });
      toast.success(`Saved “${draft.name}” (${stats.count} panels)`);
      setDraft({ ...DEFAULT_DRAFT });
      setParamOverrides({});
      setAutoBuilt(true);
    } catch {
      toast.error('Could not save custom module');
    }
  };

  const handlePushToFloor = () => {
    const ds = useDesignStore.getState();
    const roomId = ds.selectedRoomId ?? ds.state.rooms[0]?.id;
    if (!roomId) {
      toast.error('No active room — create a room first');
      return;
    }
    try {
      const mod = extrudeFootprintToCustomModule({
        id: newId('mod'),
        x: 0,
        y: 0,
        width: draft.width,
        depth: draft.depth,
        height: draft.height,
        thick: draft.thick,
        material: draft.material,
      });
      ds.addModule(roomId, mod as never);
      toast.success(`Dropped “${draft.name}” on the active room`);
    } catch (e) {
      toast.error(e instanceof Error ? e.message : 'Push/pull failed');
    }
  };

  const handleEdit = (m: CustomModule) => {
    setAutoBuilt(false);
    setDraft({
      name: m.name,
      width: m.defaultWidth,
      height: m.defaultHeight,
      depth: m.defaultDepth,
      thick: m.panels[0]?.thick ?? 18,
      shelves: m.panels
        .filter((p) => p.type === 'shelf' || p.type === 'shelf_fixed' || p.type === 'shelf_adjustable')
        .reduce((n, p) => n + (p.copies ?? 1), 0),
      drawers: m.panels.find((p) => p.type === 'drawer_front')?.copies ?? 0,
      drawerHeight: m.panels.find((p) => p.type === 'drawer_front')?.length ?? 150,
      material: m.panels[0]?.material ?? 'MDF18',
      panels: m.panels.map((p) => ({ ...p, id: p.id || newId('p') })),
      parameters: m.parameters ?? [],
    });
    const nextOverrides: Record<string, number> = {};
    for (const p of m.parameters ?? []) nextOverrides[p.name] = p.default;
    setParamOverrides(nextOverrides);
  };

  const customModules = customModulesQ.data ?? [];

  return (
    <div className="p-3 space-y-3 text-xs">
      <div className="flex items-center justify-between">
        <h3 className="font-semibold text-sm">Component designer</h3>
        <span className="text-[10px] text-[color:var(--muted-foreground)]">
          {stats.count} panel{stats.count === 1 ? '' : 's'} · {stats.areaSqm.toFixed(2)} m²
        </span>
      </div>

      {/* ---- Carcass parameters --------------------------------------- */}
      <fieldset className="space-y-2 rounded-lg border border-[color:var(--border)] p-2">
        <legend className="px-1 text-[10px] uppercase tracking-wide text-[color:var(--muted-foreground)]">
          Carcass
        </legend>
        <label className="block">
          <span className="text-[10px]">Name</span>
          <input
            type="text"
            value={draft.name}
            onChange={(e) => setDraft({ ...draft, name: e.target.value })}
            className="w-full rounded-md border border-[color:var(--border)] bg-[color:var(--background)] px-2 py-1 text-[11px]"
          />
        </label>
        <div className="grid grid-cols-3 gap-1.5">
          <NumField label="W" value={draft.width} onChange={(v) => setDraft({ ...draft, width: v })} />
          <NumField label="H" value={draft.height} onChange={(v) => setDraft({ ...draft, height: v })} />
          <NumField label="D" value={draft.depth} onChange={(v) => setDraft({ ...draft, depth: v })} />
          <NumField label="Thick" value={draft.thick} onChange={(v) => setDraft({ ...draft, thick: v })} />
          <NumField label="Shelves" value={draft.shelves} onChange={(v) => setDraft({ ...draft, shelves: v })} integer />
          <NumField label="Drawers" value={draft.drawers} onChange={(v) => setDraft({ ...draft, drawers: v })} integer />
          {draft.drawers > 0 && (
            <NumField
              label="Drwr H"
              value={draft.drawerHeight}
              onChange={(v) => setDraft({ ...draft, drawerHeight: v })}
            />
          )}
        </div>
        <label className="block">
          <span className="text-[10px]">Default material</span>
          <input
            type="text"
            value={draft.material}
            onChange={(e) => setDraft({ ...draft, material: e.target.value })}
            className="w-full rounded-md border border-[color:var(--border)] bg-[color:var(--background)] px-2 py-1 text-[11px]"
          />
        </label>
        {!autoBuilt && (
          <button
            type="button"
            onClick={resetToCarcass}
            className="inline-flex items-center gap-1 rounded-md border border-[color:var(--border)] px-2 py-1 text-[10px] hover:bg-[color:var(--muted)]"
          >
            <Squares2X2Icon className="size-3" /> Regenerate from carcass
          </button>
        )}
      </fieldset>

      {/* ---- Author parameters (T-W4a) -------------------------------- */}
      <fieldset className="space-y-2 rounded-lg border border-[color:var(--border)] p-2">
        <legend className="px-1 text-[10px] uppercase tracking-wide text-[color:var(--muted-foreground)]">
          Parameters
        </legend>
        <p className="text-[10px] text-[color:var(--muted-foreground)] leading-snug">
          Use names in panel expressions (e.g. <code className="rounded bg-slate-800 px-0.5">width - 2*thick - clearance</code>).
        </p>
        {draft.parameters.map((p) => (
          <div key={p.name} className="flex flex-wrap items-end gap-1 rounded border border-[color:var(--border)] p-1.5">
            <label className="block min-w-[5rem] flex-1">
              <span className="text-[10px] font-medium text-[color:var(--foreground)]">{p.name}</span>
              <input
                type="range"
                min={p.min}
                max={p.max}
                value={paramOverrides[p.name] ?? p.default}
                onChange={(e) =>
                  setParamOverrides((o) => ({
                    ...o,
                    [p.name]: Number(e.target.value),
                  }))
                }
                className="w-full"
              />
            </label>
            <span className="text-[10px] tabular-nums text-[color:var(--muted-foreground)]">
              {paramOverrides[p.name] ?? p.default}
              {p.unit ? ` ${p.unit}` : ''}
            </span>
            <button
              type="button"
              className="text-[10px] text-red-600 hover:underline"
              onClick={() => removeParameter(p.name)}
            >
              Remove
            </button>
          </div>
        ))}
        <button
          type="button"
          onClick={addParameter}
          className="inline-flex items-center gap-1 rounded-md border border-[color:var(--border)] px-2 py-0.5 text-[10px] hover:bg-[color:var(--muted)]"
        >
          <PlusIcon className="size-3" /> Add parameter
        </button>
      </fieldset>

      {/* ---- Live wireframe preview ----------------------------------- */}
      <CarcassPreview
        width={draft.width}
        height={draft.height}
        depth={draft.depth}
        shelves={draft.shelves}
        drawers={draft.drawers}
        drawerHeight={draft.drawerHeight}
      />

      {/* ---- Panel table --------------------------------------------- */}
      <div className="space-y-1">
        <div className="flex items-center justify-between">
          <span className="text-[10px] uppercase tracking-wide text-[color:var(--muted-foreground)]">
            Panels
          </span>
          <button
            type="button"
            onClick={addPanel}
            className="inline-flex items-center gap-1 rounded-md border border-[color:var(--border)] px-2 py-0.5 text-[10px] hover:bg-[color:var(--muted)]"
          >
            <PlusIcon className="size-3" /> Add
          </button>
        </div>
        <div className="max-h-[260px] overflow-y-auto rounded-md border border-[color:var(--border)]">
          <table className="w-full text-[10px]">
            <thead className="bg-[color:var(--muted)] text-[10px] uppercase tracking-wide">
              <tr>
                <th className="text-left px-1.5 py-1">Type</th>
                <th className="text-left px-1.5 py-1">Name</th>
                <th className="text-right px-1.5 py-1">W</th>
                <th className="text-left px-0.5 py-1">W expr</th>
                <th className="text-right px-1.5 py-1">L</th>
                <th className="text-left px-0.5 py-1">L expr</th>
                <th className="text-right px-1.5 py-1">×</th>
                <th />
              </tr>
            </thead>
            <tbody>
              {draft.panels.map((p, i) => (
                <Fragment key={p.id}>
                <tr className="border-t border-[color:var(--border)]">
                  <td className="px-1 py-0.5">
                    <select
                      value={p.type}
                      onChange={(e) => updatePanel(i, { type: e.target.value as PanelType })}
                      className="w-full bg-transparent text-[10px]"
                    >
                      {PANEL_TYPES.map((t) => (
                        <option key={t} value={t}>
                          {t}
                        </option>
                      ))}
                    </select>
                  </td>
                  <td className="px-1 py-0.5">
                    <input
                      type="text"
                      value={p.name}
                      onChange={(e) => updatePanel(i, { name: e.target.value })}
                      className="w-full bg-transparent text-[10px]"
                    />
                  </td>
                  <td className="px-1 py-0.5">
                    <input
                      type="number"
                      value={p.width}
                      onChange={(e) => updatePanel(i, { width: Number(e.target.value) || 0 })}
                      className="w-14 bg-transparent text-right text-[10px]"
                    />
                  </td>
                  <td className="px-0.5 py-0.5">
                    <input
                      type="text"
                      placeholder="expr"
                      value={p.widthExpr ?? ''}
                      onChange={(e) => updatePanel(i, { widthExpr: e.target.value || undefined })}
                      className="w-16 bg-transparent text-[9px]"
                    />
                  </td>
                  <td className="px-1 py-0.5">
                    <input
                      type="number"
                      value={p.length}
                      onChange={(e) => updatePanel(i, { length: Number(e.target.value) || 0 })}
                      className="w-14 bg-transparent text-right text-[10px]"
                    />
                  </td>
                  <td className="px-0.5 py-0.5">
                    <input
                      type="text"
                      placeholder="expr"
                      value={p.lengthExpr ?? ''}
                      onChange={(e) => updatePanel(i, { lengthExpr: e.target.value || undefined })}
                      className="w-16 bg-transparent text-[9px]"
                    />
                  </td>
                  <td className="px-1 py-0.5">
                    <input
                      type="number"
                      value={p.copies}
                      onChange={(e) => updatePanel(i, { copies: Math.max(1, Number(e.target.value) || 1) })}
                      className="w-10 bg-transparent text-right text-[10px]"
                    />
                  </td>
                  <td className="px-1 py-0.5 text-right">
                    <button
                      type="button"
                      onClick={() => removePanel(i)}
                      title="Remove"
                      className="rounded p-0.5 hover:bg-[color:var(--muted)]"
                    >
                      <TrashIcon className="size-3 text-red-600" />
                    </button>
                  </td>
                </tr>
                <tr className="bg-[color:var(--card)]/80 text-[9px]">
                  <td colSpan={2} className="px-2 py-0.5 text-[color:var(--muted-foreground)] align-top">
                    edge bands
                  </td>
                  <td colSpan={6} className="px-1 py-0.5">
                    <div className="grid grid-cols-4 gap-0.5">
                      {(['top', 'left', 'bottom', 'right'] as const).map((edge) => (
                        <label key={edge} className="min-w-0">
                          <span className="block text-[8px] uppercase text-[color:var(--muted-foreground)]">
                            {edge[0]!.toUpperCase()}
                          </span>
                          <input
                            type="text"
                            className="w-full rounded border border-[color:var(--border)] bg-[color:var(--background)] px-0.5 py-0.5"
                            value={p.edgeBands?.[edge] ?? ''}
                            placeholder="inherit"
                            onChange={(e) => {
                              const v = e.target.value;
                              updatePanel(i, {
                                edgeBands: {
                                  ...(p.edgeBands ?? {}),
                                  [edge]: v || undefined,
                                },
                              });
                            }}
                          />
                        </label>
                      ))}
                    </div>
                  </td>
                </tr>
                </Fragment>
              ))}
              {draft.panels.length === 0 && (
                <tr>
                  <td colSpan={8} className="px-2 py-3 text-center text-[10px] text-[color:var(--muted-foreground)]">
                    No panels yet — set carcass dimensions above.
                  </td>
                </tr>
              )}
            </tbody>
          </table>
        </div>
      </div>

      <div className="flex gap-1">
        <button
          type="button"
          onClick={handleSave}
          disabled={createMut.isPending}
          className="inline-flex flex-1 items-center justify-center gap-1 rounded-md bg-[color:var(--primary)] px-2 py-1.5 text-[11px] font-medium text-[color:var(--primary-foreground)] disabled:opacity-50"
        >
          <ArrowDownTrayIcon className="size-3.5" />
          {createMut.isPending ? 'Saving…' : 'Save as custom module'}
        </button>
        <button
          type="button"
          onClick={handlePushToFloor}
          title="Sketch-3D push/pull: drop the current carcass on the active room as a custom module"
          className="inline-flex items-center justify-center gap-1 rounded-md border border-[color:var(--border)] bg-[color:var(--card)] px-2 py-1.5 text-[11px] font-medium hover:bg-[color:var(--muted)]"
        >
          <Squares2X2Icon className="size-3.5" />
          Push to floor
        </button>
      </div>

      {/* ---- Existing custom modules --------------------------------- */}
      <div className="space-y-1 pt-1">
        <span className="text-[10px] uppercase tracking-wide text-[color:var(--muted-foreground)]">
          Library ({customModules.length})
        </span>
        {customModulesQ.isLoading ? (
          <p className="text-[10px] text-[color:var(--muted-foreground)]">Loading…</p>
        ) : customModules.length === 0 ? (
          <p className="text-[10px] text-[color:var(--muted-foreground)]">
            No custom modules yet. Author one above and save.
          </p>
        ) : (
          <ul className="space-y-1 max-h-[160px] overflow-y-auto">
            {customModules.map((m) => (
              <li
                key={m.id}
                className="flex items-center justify-between rounded-md border border-[color:var(--border)] bg-[color:var(--card)] px-2 py-1"
              >
                <div className="min-w-0">
                  <div className="truncate text-[11px] font-medium">{m.name}</div>
                  <div className="text-[10px] text-[color:var(--muted-foreground)]">
                    {m.defaultWidth}×{m.defaultHeight}×{m.defaultDepth} mm · {m.panels.length} panels
                  </div>
                </div>
                <div className="flex items-center gap-0.5">
                  <button
                    type="button"
                    onClick={() => handleEdit(m)}
                    title="Load into editor"
                    className="rounded p-1 hover:bg-[color:var(--muted)]"
                  >
                    <DocumentDuplicateIcon className="size-3" />
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      void publishMut
                        .mutateAsync(m.id)
                        .then((out) => {
                          toast.success(`Added to catalog — you can place it like any SKU (id ${out.catalogItemId.slice(0, 8)}…)`);
                        })
                        .catch(() => toast.error('Could not publish to catalog'));
                    }}
                    disabled={publishMut.isPending}
                    title="Publish to your organisation catalog (same flow as Infurnia: save cabinet → drag from catalog)"
                    className="rounded p-1 hover:bg-[color:var(--muted)] disabled:opacity-40"
                  >
                    <ArrowUpTrayIcon className="size-3 text-emerald-700 dark:text-emerald-400" />
                  </button>
                  <button
                    type="button"
                    onClick={() => deleteMut.mutate(m.id)}
                    title="Delete"
                    className="rounded p-1 hover:bg-[color:var(--muted)]"
                  >
                    <TrashIcon className="size-3 text-red-600" />
                  </button>
                </div>
              </li>
            ))}
          </ul>
        )}
      </div>
    </div>
  );
}

function NumField({
  label,
  value,
  onChange,
  integer = false,
}: {
  label: string;
  value: number;
  onChange: (v: number) => void;
  integer?: boolean;
}) {
  return (
    <label className="block">
      <span className="text-[10px] text-[color:var(--muted-foreground)]">{label}</span>
      <input
        type="number"
        value={value}
        step={integer ? 1 : 1}
        onChange={(e) => {
          const n = Number(e.target.value);
          if (!Number.isFinite(n)) return;
          onChange(integer ? Math.max(0, Math.round(n)) : Math.max(0, n));
        }}
        className="w-full rounded-md border border-[color:var(--border)] bg-[color:var(--background)] px-1.5 py-1 text-[11px]"
      />
    </label>
  );
}

/**
 * Tiny SVG wireframe of the carcass: front view (left) + plan view (right).
 * Pure presentation — no Konva / Three.js dependency, so it stays cheap.
 */
function CarcassPreview({
  width,
  height,
  depth,
  shelves,
  drawers,
  drawerHeight,
}: {
  width: number;
  height: number;
  depth: number;
  shelves: number;
  drawers: number;
  drawerHeight: number;
}) {
  const PAD = 8;
  const VIEW_H = 110;
  const totalWmm = width + depth + 80; // 80 mm visual gap between views
  const scale = Math.min((220 - 2 * PAD) / totalWmm, (VIEW_H - 2 * PAD) / Math.max(height, depth));
  const fw = width * scale;
  const fh = height * scale;
  const pw = width * scale;
  const pd = depth * scale;
  const gap = 12;
  const x0 = PAD;
  const y0 = PAD + (VIEW_H - 2 * PAD - fh);

  const interiorTop = y0 + fh - 2; // a touch inside
  const interiorBottom = y0 + 2;
  const interiorH = interiorTop - interiorBottom;
  const drawerStackH = drawers * drawerHeight * scale;
  const shelfZone = interiorH - drawerStackH;
  const shelfStep = shelves > 0 ? shelfZone / (shelves + 1) : 0;

  return (
    <svg
      viewBox={`0 0 ${220} ${VIEW_H}`}
      className="w-full rounded-md border border-[color:var(--border)] bg-[color:var(--muted)]"
    >
      {/* Front view */}
      <g>
        <rect x={x0} y={y0} width={fw} height={fh} fill="none" stroke="currentColor" strokeWidth={1} />
        {Array.from({ length: shelves }).map((_, i) => {
          const yShelf = interiorTop - drawerStackH - shelfStep * (i + 1);
          return (
            <line
              key={`s${i}`}
              x1={x0 + 1}
              x2={x0 + fw - 1}
              y1={yShelf}
              y2={yShelf}
              stroke="currentColor"
              strokeOpacity={0.5}
              strokeDasharray="2 2"
            />
          );
        })}
        {Array.from({ length: drawers }).map((_, i) => {
          const yTop = interiorTop - (i + 1) * drawerHeight * scale;
          return (
            <rect
              key={`d${i}`}
              x={x0 + 1}
              y={yTop}
              width={fw - 2}
              height={drawerHeight * scale}
              fill="currentColor"
              fillOpacity={0.06}
              stroke="currentColor"
              strokeOpacity={0.5}
            />
          );
        })}
        <text x={x0} y={VIEW_H - 1} fontSize={7} fill="currentColor" opacity={0.6}>
          front
        </text>
      </g>
      {/* Plan view */}
      <g transform={`translate(${x0 + fw + gap}, 0)`}>
        <rect x={0} y={PAD} width={pw} height={pd} fill="none" stroke="currentColor" strokeWidth={1} />
        <text x={0} y={VIEW_H - 1} fontSize={7} fill="currentColor" opacity={0.6}>
          plan
        </text>
      </g>
    </svg>
  );
}
