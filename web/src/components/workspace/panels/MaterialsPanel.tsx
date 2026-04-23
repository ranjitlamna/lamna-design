import { useMemo, useState } from 'react';
import { useDesignMaterials, type DesignMaterial } from '../../../hooks/useMaterials';
import { useCreateLpMaterial, useLpEdgeBandingMasters } from '../../../hooks/useLamnaPlus';
import { useDesignStore } from '../../../stores/design.store';
import { useWorkspaceStore } from '../../../stores/workspace.store';
import { useOptionalDesignId } from '../dock/DesignContext';
import { PlusIcon, SwatchIcon, CloudIcon, ServerStackIcon } from '@heroicons/react/24/outline';
import { toast } from 'sonner';

/**
 * Materials swatch panel — LamnaPlus-first.
 *
 * When the design is linked to a LamnaPlus project, the list comes live from
 * LP's `/materials?project_id=…`. Creating a new material opens an inline
 * dialog that POSTs to LP, so designers never have to leave the canvas.
 *
 * When no LP project is linked, falls back to the deprecated local material
 * list so the panel doesn't go empty.
 */
export function MaterialsPanel() {
  const designId = useOptionalDesignId();
  const matsQ = useDesignMaterials(designId);
  const selection = useWorkspaceStore((s) => s.selection);
  const selectedModuleId = useDesignStore((s) => s.selectedModuleId);
  const updateModule = useDesignStore((s) => s.updateModule);
  const setWallPaint = useDesignStore((s) => s.setWallPaint);
  const [filter, setFilter] = useState('');
  const [showCreate, setShowCreate] = useState(false);

  const items = matsQ.data ?? [];
  const filtered = useMemo(
    () => items.filter((m) => !filter || m.name.toLowerCase().includes(filter.toLowerCase())),
    [items, filter]
  );

  const apply = (m: DesignMaterial) => {
    if (selection.kind === 'module' && selection.parentId) {
      updateModule(selection.parentId, selection.id, { material: m.name });
    } else if (selection.kind === 'wardrobe-internal' && selection.parentId && selectedModuleId) {
      updateModule(selection.parentId, selectedModuleId, { material: m.name });
    } else if (selection.kind === 'wall' && selection.parentId) {
      setWallPaint(selection.parentId, selection.id, colorForMaterial(m.name));
    }
  };

  const hasSelection =
    selection.kind === 'module' ||
    selection.kind === 'wardrobe-internal' ||
    selection.kind === 'wall';
  const isLp = matsQ.source === 'lamnaplus';

  return (
    <div className="h-full flex flex-col">
      <div className="border-b border-[color:var(--border)] px-3 py-2 space-y-1.5">
        <div className="flex items-center gap-2">
          <input
            type="text"
            placeholder="Filter materials…"
            value={filter}
            onChange={(e) => setFilter(e.target.value)}
            className="ws-input h-7 text-xs flex-1"
          />
          {isLp && matsQ.lamnaPlusProjectId && (
            <button
              type="button"
              onClick={() => setShowCreate(true)}
              title="Create a new material in LamnaPlus"
              className="inline-flex items-center gap-1 rounded-md border border-[color:var(--border)] px-2 h-7 text-xs hover:bg-[color:var(--muted)]"
            >
              <PlusIcon className="size-3.5" />
              New
            </button>
          )}
        </div>
        <div className="flex items-center justify-between gap-2">
          <SourceBadge source={matsQ.source} />
          {!hasSelection && (
            <p className="text-[10px] text-[color:var(--muted-foreground)]">
              Select a module, wardrobe insert, or wall to apply.
            </p>
          )}
        </div>
      </div>
      <div className="flex-1 overflow-auto p-2">
        {matsQ.isLoading ? (
          <p className="text-xs text-[color:var(--muted-foreground)]">Loading…</p>
        ) : filtered.length === 0 ? (
          <p className="text-xs text-[color:var(--muted-foreground)] p-2">
            No materials. {isLp ? 'Click "New" to add one.' : 'Link a LamnaPlus project from the LamnaPlus panel.'}
          </p>
        ) : (
          <ul className="grid grid-cols-3 gap-2">
            {filtered.map((m) => {
              const color = colorForMaterial(m.name);
              return (
                <li key={m.id}>
                  <button
                    type="button"
                    onClick={() => apply(m)}
                    disabled={!hasSelection}
                    title={`${m.name}${m.thickness ? ` · ${m.thickness}mm` : ''}`}
                    className="group flex w-full flex-col items-stretch overflow-hidden rounded-md border border-[color:var(--border)] bg-[color:var(--card)] hover:border-[color:var(--primary)] disabled:opacity-50 disabled:cursor-not-allowed transition"
                  >
                    <div className="aspect-square w-full" style={{ background: color }}>
                      {!color && (
                        <div className="flex h-full items-center justify-center text-[color:var(--muted-foreground)]">
                          <SwatchIcon className="size-5" />
                        </div>
                      )}
                    </div>
                    <span className="block truncate px-1.5 py-1 text-[10px] text-[color:var(--foreground)]">
                      {m.name}
                    </span>
                  </button>
                </li>
              );
            })}
          </ul>
        )}
      </div>

      {showCreate && matsQ.lamnaPlusProjectId && (
        <CreateMaterialDialog
          lamnaPlusProjectId={matsQ.lamnaPlusProjectId}
          onClose={() => setShowCreate(false)}
        />
      )}
    </div>
  );
}

function SourceBadge({ source }: { source: 'lamnaplus' | 'local' | 'none' }) {
  if (source === 'lamnaplus') {
    return (
      <span className="inline-flex items-center gap-1 rounded bg-emerald-500/10 px-1.5 py-0.5 text-[10px] font-medium text-emerald-700">
        <CloudIcon className="size-3" />
        LamnaPlus
      </span>
    );
  }
  if (source === 'local') {
    return (
      <span className="inline-flex items-center gap-1 rounded bg-amber-500/10 px-1.5 py-0.5 text-[10px] font-medium text-amber-700">
        <ServerStackIcon className="size-3" />
        Local · link a project
      </span>
    );
  }
  return null;
}

function CreateMaterialDialog({
  lamnaPlusProjectId,
  onClose,
}: {
  lamnaPlusProjectId: number;
  onClose: () => void;
}) {
  const [name, setName] = useState('');
  const [thickness, setThickness] = useState<string>('18');
  const [category, setCategory] = useState<'laminate' | 'inner' | 'wood' | 'edge_band' | 'other'>(
    'laminate'
  );
  const [ebmId, setEbmId] = useState<string>('');
  const create = useCreateLpMaterial();
  const ebmQ = useLpEdgeBandingMasters(lamnaPlusProjectId);

  async function submit() {
    if (!name.trim()) return;
    const res = await create.mutateAsync({
      lamnaPlusProjectId,
      name: name.trim(),
      thickness: thickness ? Number(thickness) : undefined,
      category,
      edgeBandingMasterId: ebmId ? Number(ebmId) : undefined,
    });
    if (res.succeeded) {
      toast.success(`Created "${name}" in LamnaPlus`);
    } else if (res.outboxId) {
      toast.warning(`Queued for LamnaPlus (network busy)`);
    } else {
      toast.error(res.error ?? 'Failed to create material');
      return;
    }
    onClose();
  }

  return (
    <div className="absolute inset-0 z-20 grid place-items-center bg-black/30 p-4">
      <div className="w-full max-w-sm rounded-lg border border-[color:var(--border)] bg-[color:var(--card)] p-4 shadow-lg">
        <h3 className="text-sm font-semibold mb-3">New material in LamnaPlus</h3>
        <div className="space-y-2.5">
          <label className="block text-xs">
            <span className="block mb-0.5 text-[color:var(--muted-foreground)]">Name</span>
            <input
              autoFocus
              type="text"
              value={name}
              onChange={(e) => setName(e.target.value)}
              placeholder="e.g. Walnut Veneer 18mm"
              className="ws-input h-7 text-xs w-full"
            />
          </label>
          <div className="grid grid-cols-2 gap-2">
            <label className="block text-xs">
              <span className="block mb-0.5 text-[color:var(--muted-foreground)]">Thickness (mm)</span>
              <input
                type="number"
                min={1}
                value={thickness}
                onChange={(e) => setThickness(e.target.value)}
                className="ws-input h-7 text-xs w-full"
              />
            </label>
            <label className="block text-xs">
              <span className="block mb-0.5 text-[color:var(--muted-foreground)]">Category</span>
              <select
                value={category}
                onChange={(e) =>
                  setCategory(e.target.value as 'laminate' | 'inner' | 'wood' | 'edge_band' | 'other')
                }
                className="ws-input h-7 text-xs w-full"
              >
                <option value="laminate">Laminate</option>
                <option value="inner">Inner</option>
                <option value="wood">Wood</option>
                <option value="edge_band">Edge band</option>
                <option value="other">Other</option>
              </select>
            </label>
          </div>
          <label className="block text-xs">
            <span className="block mb-0.5 text-[color:var(--muted-foreground)]">
              Default edge banding {ebmQ.isLoading && <span className="opacity-60">· loading…</span>}
            </span>
            <select
              value={ebmId}
              onChange={(e) => setEbmId(e.target.value)}
              className="ws-input h-7 text-xs w-full"
              disabled={ebmQ.isLoading}
            >
              <option value="">— None —</option>
              {(ebmQ.data ?? []).map((e) => (
                <option key={e.id} value={e.id}>
                  {e.name}
                  {e.notation ? ` (${e.notation})` : ''}
                </option>
              ))}
            </select>
          </label>
        </div>
        <div className="mt-4 flex justify-end gap-2">
          <button
            type="button"
            onClick={onClose}
            className="rounded-md border border-[color:var(--border)] px-3 py-1 text-xs hover:bg-[color:var(--muted)]"
          >
            Cancel
          </button>
          <button
            type="button"
            onClick={submit}
            disabled={!name.trim() || create.isPending}
            className="rounded-md bg-[color:var(--primary)] px-3 py-1 text-xs font-semibold text-[color:var(--primary-foreground)] hover:bg-[color:var(--primary-dim)] disabled:opacity-50"
          >
            {create.isPending ? 'Creating…' : 'Create'}
          </button>
        </div>
      </div>
    </div>
  );
}

function colorForMaterial(name: string): string {
  const presets: Record<string, string> = {
    'white laminate': '#f5f5f4',
    'walnut veneer': '#6b3f25',
    'grey melamine': '#9ca3af',
    'oak veneer': '#c69c6d',
    'mdf-18': '#d4a373',
    plywood: '#deb887',
    glass: '#bae6fd',
    marble: '#e5e4e2',
    granite: '#3a3a3c',
  };
  const lower = name.toLowerCase();
  if (presets[lower]) return presets[lower];
  let h = 0;
  for (let i = 0; i < name.length; i++) h = (h * 31 + name.charCodeAt(i)) >>> 0;
  const hue = h % 360;
  return `hsl(${hue} 35% 65%)`;
}
