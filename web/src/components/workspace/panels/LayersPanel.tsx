import { useEffect, useState } from 'react';
import {
  EyeIcon,
  EyeSlashIcon,
  LightBulbIcon,
  LockClosedIcon,
  LockOpenIcon,
  PlusIcon,
  Squares2X2Icon,
  TrashIcon,
} from '@heroicons/react/24/outline';
import { useDesignStore } from '../../../stores/design.store';
import { useWorkspaceStore } from '../../../stores/workspace.store';
import { newId } from '../../../lib/ids';

/**
 * CAD-style Layers panel. Lists every drawing layer with quick visibility
 * and lock toggles, color/line-weight editors, and a layer-set switcher
 * along the top. Built-in layers can be hidden/locked/renamed but not
 * deleted (their `builtin` flag is enforced in the store).
 */
export function LayersPanel() {
  const layers = useDesignStore((s) => s.state.layers);
  const layerSets = useDesignStore((s) => s.state.layerSets);
  const activeSetId = useDesignStore((s) => s.state.activeLayerSetId);
  const ensureDefaults = useDesignStore((s) => s.ensureDefaultLayers);
  const addLayer = useDesignStore((s) => s.addLayer);
  const updateLayer = useDesignStore((s) => s.updateLayer);
  const removeLayer = useDesignStore((s) => s.removeLayer);
  const toggleVisible = useDesignStore((s) => s.toggleLayerVisible);
  const toggleLocked = useDesignStore((s) => s.toggleLayerLocked);
  const addSet = useDesignStore((s) => s.addLayerSet);
  const removeSet = useDesignStore((s) => s.removeLayerSet);
  const setActive = useDesignStore((s) => s.setActiveLayerSet);
  const updateSet = useDesignStore((s) => s.updateLayerSet);
  const [editingName, setEditingName] = useState<string | null>(null);
  const showConstraintOverlays = useWorkspaceStore((s) => s.showConstraintOverlays);
  const toggleConstraintOverlays = useWorkspaceStore((s) => s.toggleConstraintOverlays);

  useEffect(() => {
    if (!layers || layers.length === 0) ensureDefaults();
  }, [layers, ensureDefaults]);

  const list = layers ?? [];
  const sets = layerSets ?? [];
  const activeSet = sets.find((s) => s.id === activeSetId);

  const onAddLayer = () => {
    addLayer({
      id: newId('layer'),
      name: `Layer ${list.length + 1}`,
      color: '#1f2937',
      lineWidth: 1,
      visible: true,
      locked: false,
    });
  };
  const onAddSet = () => {
    const name = prompt('Layer set name?')?.trim();
    if (!name) return;
    const overrides: Record<string, { visible?: boolean; locked?: boolean }> = {};
    for (const l of list) overrides[l.id] = { visible: l.visible, locked: l.locked };
    const id = newId('layerset');
    addSet({ id, name, overrides });
    setActive(id);
  };

  const setOverride = (layerId: string, patch: { visible?: boolean; locked?: boolean }) => {
    if (!activeSet) return;
    const next = { ...activeSet.overrides, [layerId]: { ...activeSet.overrides[layerId], ...patch } };
    updateSet(activeSet.id, { overrides: next });
  };

  const visibleNow = (l: typeof list[number]) => {
    const ov = activeSet?.overrides?.[l.id];
    return ov?.visible ?? l.visible;
  };
  const isolatedId = (() => {
    const vis = list.filter(visibleNow);
    return vis.length === 1 ? vis[0]!.id : null;
  })();
  const isolate = (layerId: string) => {
    if (activeSet) {
      const next = { ...activeSet.overrides };
      for (const l of list) next[l.id] = { ...next[l.id], visible: l.id === layerId };
      updateSet(activeSet.id, { overrides: next });
    } else {
      for (const l of list) if (l.visible !== (l.id === layerId)) toggleVisible(l.id);
    }
  };
  const showAll = () => {
    if (activeSet) {
      const next = { ...activeSet.overrides };
      for (const l of list) next[l.id] = { ...next[l.id], visible: true };
      updateSet(activeSet.id, { overrides: next });
    } else {
      for (const l of list) if (!l.visible) toggleVisible(l.id);
    }
  };

  return (
    <div className="h-full flex flex-col text-xs">
      <div className="border-b border-[color:var(--border)] px-3 py-2 flex items-center gap-2">
        <Squares2X2Icon className="size-3.5" />
        <span className="font-semibold">Layers</span>
        <button
          type="button"
          onClick={onAddLayer}
          className="ml-auto inline-flex items-center gap-1 rounded-md border border-[color:var(--border)] px-1.5 py-0.5 text-[10px] hover:bg-[color:var(--background)]"
          title="Add layer"
        >
          <PlusIcon className="size-3" />
          Layer
        </button>
        {isolatedId && (
          <button
            type="button"
            onClick={showAll}
            className="rounded-md border border-amber-300 bg-amber-50 px-1.5 py-0.5 text-[10px] text-amber-800 hover:bg-amber-100"
            title="Show all layers"
          >
            Unisolate
          </button>
        )}
      </div>

      <div className="border-b border-[color:var(--border)] px-3 py-2">
        <label className="flex items-center gap-2 text-[10px] text-[color:var(--muted-foreground)] cursor-pointer select-none">
          <input
            type="checkbox"
            className="rounded border-[color:var(--border)]"
            checked={showConstraintOverlays}
            onChange={() => toggleConstraintOverlays()}
          />
          Show wall constraints on plan
        </label>
      </div>

      <div className="border-b border-[color:var(--border)] px-3 py-2 space-y-1.5">
        <div className="flex items-center gap-2">
          <span className="text-[10px] text-[color:var(--muted-foreground)] uppercase tracking-wide">
            Active set
          </span>
          <select
            value={activeSetId ?? ''}
            onChange={(e) => setActive(e.target.value || undefined)}
            className="ws-input h-6 flex-1 text-xs"
          >
            <option value="">— Layer defaults —</option>
            {sets.map((s) => (
              <option key={s.id} value={s.id}>
                {s.name}
              </option>
            ))}
          </select>
          <button
            type="button"
            onClick={onAddSet}
            className="rounded-md border border-[color:var(--border)] px-1.5 py-0.5 text-[10px] hover:bg-[color:var(--background)]"
            title="Snapshot current visibility/lock as a new set"
          >
            <PlusIcon className="size-3" />
          </button>
          {activeSet && (
            <button
              type="button"
              onClick={() => {
                if (confirm(`Delete set "${activeSet.name}"?`)) removeSet(activeSet.id);
              }}
              className="rounded-md border border-[color:var(--border)] px-1.5 py-0.5 text-[10px] hover:bg-red-50 hover:text-red-700"
              title="Delete active set"
            >
              <TrashIcon className="size-3" />
            </button>
          )}
        </div>
      </div>

      <ul className="flex-1 overflow-auto divide-y divide-[color:var(--border)]">
        {list.map((l) => {
          const ov = activeSet?.overrides?.[l.id];
          const visible = ov?.visible ?? l.visible;
          const locked = ov?.locked ?? l.locked;
          const isEditing = editingName === l.id;
          return (
            <li key={l.id} className="px-3 py-1.5 flex items-center gap-2">
              <button
                type="button"
                onClick={() => (activeSet ? setOverride(l.id, { visible: !visible }) : toggleVisible(l.id))}
                className="text-[color:var(--muted-foreground)] hover:text-[color:var(--foreground)]"
                title={visible ? 'Hide layer' : 'Show layer'}
              >
                {visible ? <EyeIcon className="size-4" /> : <EyeSlashIcon className="size-4 opacity-60" />}
              </button>
              <button
                type="button"
                onClick={() => (activeSet ? setOverride(l.id, { locked: !locked }) : toggleLocked(l.id))}
                className="text-[color:var(--muted-foreground)] hover:text-[color:var(--foreground)]"
                title={locked ? 'Unlock layer' : 'Lock layer'}
              >
                {locked ? <LockClosedIcon className="size-4" /> : <LockOpenIcon className="size-4 opacity-60" />}
              </button>
              <button
                type="button"
                onClick={() => (isolatedId === l.id ? showAll() : isolate(l.id))}
                className={`text-[color:var(--muted-foreground)] hover:text-amber-600 ${
                  isolatedId === l.id ? 'text-amber-600' : ''
                }`}
                title={isolatedId === l.id ? 'Unisolate (show all)' : 'Isolate this layer'}
              >
                <LightBulbIcon className="size-4" />
              </button>
              <input
                type="color"
                value={l.color}
                onChange={(e) => updateLayer(l.id, { color: e.target.value })}
                className="size-5 rounded border border-[color:var(--border)] bg-transparent"
                title="Layer color"
              />
              <div className="flex-1 min-w-0">
                {isEditing ? (
                  <input
                    autoFocus
                    defaultValue={l.name}
                    onBlur={(e) => {
                      const v = e.currentTarget.value.trim();
                      if (v) updateLayer(l.id, { name: v });
                      setEditingName(null);
                    }}
                    onKeyDown={(e) => {
                      if (e.key === 'Enter') (e.currentTarget as HTMLInputElement).blur();
                      if (e.key === 'Escape') setEditingName(null);
                    }}
                    className="ws-input h-5 text-xs w-full"
                  />
                ) : (
                  <button
                    type="button"
                    onDoubleClick={() => setEditingName(l.id)}
                    className={`block w-full text-left truncate ${visible ? '' : 'opacity-60'}`}
                    title="Double-click to rename"
                  >
                    {l.name}
                    {l.builtin && (
                      <span className="ml-1 text-[9px] text-[color:var(--muted-foreground)]">built-in</span>
                    )}
                  </button>
                )}
              </div>
              <input
                type="number"
                min={0.1}
                max={10}
                step={0.1}
                value={l.lineWidth}
                onChange={(e) => updateLayer(l.id, { lineWidth: Number(e.target.value) || 1 })}
                className="ws-input h-5 text-[10px] !w-12 shrink-0 tabular-nums"
                title="Line weight (mm)"
              />
              {!l.builtin && (
                <button
                  type="button"
                  onClick={() => {
                    if (confirm(`Delete layer "${l.name}"? Primitives keep their geometry but lose the layer tag.`)) {
                      removeLayer(l.id);
                    }
                  }}
                  className="text-[color:var(--muted-foreground)] hover:text-red-600"
                  title="Delete layer"
                >
                  <TrashIcon className="size-3.5" />
                </button>
              )}
            </li>
          );
        })}
      </ul>
    </div>
  );
}
