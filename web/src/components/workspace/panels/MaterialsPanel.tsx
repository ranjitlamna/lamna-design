import { useCallback, useMemo, useRef, useState } from 'react';
import { useDesignMaterials, useUploadMaterialAlbedo, type DesignMaterial } from '../../../hooks/useMaterials';
import { useCreateLpMaterial, useLpEdgeBandingMasters } from '../../../hooks/useLamnaPlus';
import { useDesignStore } from '../../../stores/design.store';
import { isCabinetFaceKey, useWorkspaceStore } from '../../../stores/workspace.store';
import { useOptionalDesignId } from '../dock/DesignContext';
import { PlusIcon, SwatchIcon, CloudIcon, ServerStackIcon } from '@heroicons/react/24/outline';
import { toast } from 'sonner';
import { applyMaterialToModuleFace } from '../../../lib/facePaint';
import {
  colorForMaterialName,
  LAMNA_DESIGN_MATERIAL_MIME,
  type LamnaDesignMaterialDragPayload,
} from '../../../lib/materialDisplay';

/**
 * Materials swatch panel — LamnaPlus-first (IV-C2).
 *
 * Swatches sit in a scrollable grid; clicking opens a **side editor** (never
 * covering the grid). Dragging a swatch onto the plan applies paint without
 * closing the tray. Customize stage forces tray presentation in the workspace store.
 */
export function MaterialsPanel() {
  const designId = useOptionalDesignId();
  const matsQ = useDesignMaterials(designId);
  const selection = useWorkspaceStore((s) => s.selection);
  const activeTool = useWorkspaceStore((s) => s.activeTool);
  const paintMaterialName = useWorkspaceStore((s) => s.paintMaterialName);
  const setPaintMaterialName = useWorkspaceStore((s) => s.setPaintMaterialName);
  const selectedModuleId = useDesignStore((s) => s.selectedModuleId);
  const updateModule = useDesignStore((s) => s.updateModule);
  const setWallPaint = useDesignStore((s) => s.setWallPaint);
  const [filter, setFilter] = useState('');
  const [showCreate, setShowCreate] = useState(false);
  const [focusMaterial, setFocusMaterial] = useState<DesignMaterial | null>(null);
  /** Suppresses one click after an HTML5 drag ends (avoids opening the editor when dropping on the plan). */
  const suppressSwatchClickRef = useRef(false);

  const filtered = useMemo(
    () =>
      (matsQ.data ?? []).filter(
        (m) => !filter || m.name.toLowerCase().includes(filter.toLowerCase())
      ),
    [matsQ.data, filter]
  );

  const apply = useCallback(
    (m: DesignMaterial) => {
      if (selection.kind === 'module' && selection.parentId) {
        updateModule(selection.parentId, selection.id, { material: m.name });
      } else if (
        selection.kind === 'module-face' &&
        selection.parentId &&
        selectedModuleId &&
        isCabinetFaceKey(selection.id)
      ) {
        applyMaterialToModuleFace(selection.parentId, selectedModuleId, selection.id, m.name);
      } else if (selection.kind === 'module-door-leaf' && selection.parentId && selectedModuleId) {
        updateModule(selection.parentId, selectedModuleId, { material: m.name });
      } else if (selection.kind === 'wardrobe-internal' && selection.parentId && selectedModuleId) {
        updateModule(selection.parentId, selectedModuleId, { material: m.name });
      } else if (selection.kind === 'wall' && selection.parentId) {
        setWallPaint(selection.parentId, selection.id, colorForMaterialName(m.name));
      }
    },
    [selection, selectedModuleId, updateModule, setWallPaint]
  );

  const hasSelection =
    selection.kind === 'module' ||
    selection.kind === 'module-face' ||
    selection.kind === 'module-door-leaf' ||
    selection.kind === 'wardrobe-internal' ||
    selection.kind === 'wall';
  const isLp = matsQ.source === 'lamnaplus';

  const onDragStartSwatch = (e: React.DragEvent, m: DesignMaterial) => {
    const payload: LamnaDesignMaterialDragPayload = { name: m.name, id: m.id };
    e.dataTransfer.setData(LAMNA_DESIGN_MATERIAL_MIME, JSON.stringify(payload));
    e.dataTransfer.effectAllowed = 'copy';
  };

  const onDragEndSwatch = () => {
    suppressSwatchClickRef.current = true;
    window.setTimeout(() => {
      suppressSwatchClickRef.current = false;
    }, 120);
  };

  const onSwatchClick = (m: DesignMaterial) => {
    if (suppressSwatchClickRef.current) {
      suppressSwatchClickRef.current = false;
      return;
    }
    setShowCreate(false);
    setFocusMaterial(m);
    if (activeTool === 'tile') {
      setPaintMaterialName(m.name);
      toast.message(`Paint: ${m.name}`, { description: 'Click a cabinet face in 3D to apply.' });
    }
    if (hasSelection) apply(m);
  };

  const showSideColumn = showCreate || focusMaterial !== null;

  return (
    <div className="flex h-full min-h-0 flex-row">
      <div className="flex min-h-0 min-w-0 flex-1 flex-col">
        <div className="space-y-1.5 border-b border-[color:var(--border)] px-3 py-2">
          <div className="flex items-center gap-2">
            <input
              type="text"
              placeholder="Filter materials…"
              value={filter}
              onChange={(e) => setFilter(e.target.value)}
              className="ws-input h-7 flex-1 text-xs"
            />
            {isLp && matsQ.lamnaPlusProjectId && (
              <button
                type="button"
                onClick={() => {
                  setFocusMaterial(null);
                  setShowCreate(true);
                }}
                title="Create a new material in LamnaPlus"
                className="inline-flex h-7 items-center gap-1 rounded-md border border-[color:var(--border)] px-2 text-xs hover:bg-[color:var(--muted)]"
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
                Select a target, apply from the editor, or drag onto the plan.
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
                const color = colorForMaterialName(m.name);
                const active = focusMaterial?.id === m.id;
                const paintActive = activeTool === 'tile' && paintMaterialName === m.name;
                return (
                  <li key={m.id}>
                    <div
                      role="button"
                      tabIndex={0}
                      draggable
                      onDragStart={(e) => onDragStartSwatch(e, m)}
                      onDragEnd={onDragEndSwatch}
                      onClick={() => onSwatchClick(m)}
                      onKeyDown={(e) => {
                        if (e.key === 'Enter' || e.key === ' ') {
                          e.preventDefault();
                          onSwatchClick(m);
                        }
                      }}
                      data-testid={`material-swatch-${m.id}`}
                      title={`${m.name}${m.thickness ? ` · ${m.thickness}mm` : ''} — click to edit, drag to plan`}
                      className={`group flex w-full cursor-grab flex-col items-stretch overflow-hidden rounded-md border bg-[color:var(--card)] transition hover:border-[color:var(--primary)] active:cursor-grabbing ${
                        paintActive
                          ? 'border-[color:var(--primary)] ring-2 ring-[color:var(--primary)]/40'
                          : active
                          ? 'border-[color:var(--primary)] ring-1 ring-[color:var(--primary)]'
                          : 'border-[color:var(--border)]'
                      }`}
                    >
                      <div
                        className="aspect-square w-full bg-cover bg-center"
                        style={{
                          background: m.pbr?.albedo ? undefined : color,
                          backgroundImage: m.pbr?.albedo ? `url(${m.pbr.albedo})` : undefined,
                        }}
                      >
                        {!color && (
                          <div className="flex h-full items-center justify-center text-[color:var(--muted-foreground)]">
                            <SwatchIcon className="size-5" />
                          </div>
                        )}
                      </div>
                      <span className="block truncate px-1.5 py-1 text-[10px] text-[color:var(--foreground)]">
                        {m.name}
                      </span>
                    </div>
                  </li>
                );
              })}
            </ul>
          )}
        </div>
      </div>

      {showSideColumn && (
        <aside
          className="flex w-[min(220px,40%)] shrink-0 flex-col border-l border-[color:var(--border)] bg-[color:var(--muted)]/30"
          aria-label="Material editor"
        >
          {showCreate && matsQ.lamnaPlusProjectId ? (
            <CreateMaterialForm
              lamnaPlusProjectId={matsQ.lamnaPlusProjectId}
              onClose={() => setShowCreate(false)}
            />
          ) : focusMaterial ? (
            <MaterialSideEditor
              material={focusMaterial}
              hasSelection={hasSelection}
              onApply={() => {
                apply(focusMaterial);
                toast.success(`Applied “${focusMaterial.name}”`);
              }}
              onClose={() => setFocusMaterial(null)}
              onUpdated={setFocusMaterial}
            />
          ) : null}
        </aside>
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

function MaterialSideEditor({
  material,
  hasSelection,
  onApply,
  onClose,
  onUpdated,
}: {
  material: DesignMaterial;
  hasSelection: boolean;
  onApply: () => void;
  onClose: () => void;
  onUpdated?: (m: DesignMaterial) => void;
}) {
  const color = colorForMaterialName(material.name);
  const uploadAlbedo = useUploadMaterialAlbedo();
  const canUpload = material.source === 'local' && !material.id.startsWith('m-default-');
  return (
    <div className="flex min-h-0 flex-1 flex-col gap-2 p-2">
      <div className="flex items-center justify-between gap-1">
        <h3 className="text-xs font-semibold">Material</h3>
        <button
          type="button"
          onClick={onClose}
          className="rounded px-1.5 py-0.5 text-[10px] text-[color:var(--muted-foreground)] hover:bg-[color:var(--muted)]"
        >
          Close
        </button>
      </div>
      <div
        className="mx-auto aspect-square w-full max-w-[120px] rounded-md border border-[color:var(--border)] bg-cover bg-center"
        style={{
          background: material.pbr?.albedo ? undefined : color,
          backgroundImage: material.pbr?.albedo ? `url(${material.pbr.albedo})` : undefined,
        }}
        data-testid="material-albedo-preview"
      />
      <p className="text-center text-[11px] font-medium leading-tight text-[color:var(--foreground)]">
        {material.name}
      </p>
      {material.thickness != null && (
        <p className="text-center text-[10px] text-[color:var(--muted-foreground)]">{material.thickness} mm</p>
      )}
      {canUpload ? (
        <label className="block">
          <span className="text-[9px] text-[color:var(--muted-foreground)]">Albedo JPEG/PNG</span>
          <input
            data-testid="material-albedo-upload"
            type="file"
            accept="image/jpeg,image/png,.jpg,.jpeg,.png"
            className="mt-0.5 w-full text-[10px]"
            onChange={(e) => {
              const file = e.target.files?.[0];
              if (!file) return;
              uploadAlbedo.mutate(
                { materialId: material.id, file },
                {
                  onSuccess: (row) => {
                    toast.success('Albedo uploaded');
                    onUpdated?.({
                      ...material,
                      pbr: row.pbr,
                    });
                  },
                  onError: () => toast.error('Albedo upload failed'),
                }
              );
            }}
          />
        </label>
      ) : (
        <p className="text-[10px] text-[color:var(--muted-foreground)]">
          Texture upload is for local org materials. Link a LamnaPlus project to manage LP finishes there.
        </p>
      )}
      <button
        type="button"
        disabled={!hasSelection}
        onClick={onApply}
        className="mt-auto rounded-md bg-[color:var(--primary)] px-2 py-1.5 text-xs font-semibold text-[color:var(--primary-foreground)] hover:bg-[color:var(--primary-dim)] disabled:cursor-not-allowed disabled:opacity-50"
      >
        Apply to selection
      </button>
      {!hasSelection && (
        <p className="text-[10px] text-[color:var(--muted-foreground)]">
          Or drag the swatch from the grid onto a cabinet or wall on the plan.
        </p>
      )}
    </div>
  );
}

function CreateMaterialForm({
  lamnaPlusProjectId,
  onClose,
}: {
  lamnaPlusProjectId: number;
  onClose: () => void;
}) {
  const [laminateName, setLaminateName] = useState('');
  const [innerLaminateName, setInnerLaminateName] = useState('');
  const [woodType, setWoodType] = useState<'BWP' | 'HDHMR' | 'MDF' | 'PLY' | 'PB' | 'BLOCKBOARD' | 'PARTICLE'>('BWP');
  const [thickness, setThickness] = useState<string>('18');
  const [ebmId, setEbmId] = useState<string>('');
  const create = useCreateLpMaterial();
  const ebmQ = useLpEdgeBandingMasters(lamnaPlusProjectId);

  const previewName = useMemo(() => {
    const inner = innerLaminateName.trim() ? ` / ${innerLaminateName.trim()}` : '';
    return `${laminateName.trim()}${inner} ${woodType} ${thickness}`.replace(/\s+/g, ' ').trim();
  }, [laminateName, innerLaminateName, woodType, thickness]);

  async function submit() {
    if (!laminateName.trim()) return;
    const res = await create.mutateAsync({
      lamnaPlusProjectId,
      laminateName: laminateName.trim(),
      innerLaminateName: innerLaminateName.trim() || undefined,
      woodType,
      thickness: thickness ? Number(thickness) : undefined,
      edgeBandingMasterId: ebmId ? Number(ebmId) : undefined,
    });
    if (res.succeeded) {
      toast.success(`Created "${previewName}" in LamnaPlus`);
    } else if (res.outboxId) {
      toast.warning(`Queued for LamnaPlus (network busy)`);
    } else {
      toast.error(res.error ?? 'Failed to create material');
      return;
    }
    onClose();
  }

  return (
    <div className="flex min-h-0 flex-1 flex-col gap-2 overflow-y-auto p-2">
      <div className="flex items-center justify-between gap-1">
        <h3 className="text-xs font-semibold">New material</h3>
        <button
          type="button"
          onClick={onClose}
          className="rounded px-1.5 py-0.5 text-[10px] text-[color:var(--muted-foreground)] hover:bg-[color:var(--muted)]"
        >
          Cancel
        </button>
      </div>
      <label className="block text-[10px]">
        <span className="mb-0.5 block text-[color:var(--muted-foreground)]">Outer laminate</span>
        <input
          autoFocus
          type="text"
          value={laminateName}
          onChange={(e) => setLaminateName(e.target.value)}
          placeholder="e.g. Walnut Veneer"
          className="ws-input h-7 w-full text-xs"
        />
      </label>
      <label className="block text-[10px]">
        <span className="mb-0.5 block text-[color:var(--muted-foreground)]">Inner laminate (optional)</span>
        <input
          type="text"
          value={innerLaminateName}
          onChange={(e) => setInnerLaminateName(e.target.value)}
          placeholder="e.g. White — enables OSL"
          className="ws-input h-7 w-full text-xs"
        />
      </label>
      <div className="grid grid-cols-2 gap-2">
        <label className="block text-[10px]">
          <span className="mb-0.5 block text-[color:var(--muted-foreground)]">Core / wood type</span>
          <select
            value={woodType}
            onChange={(e) => setWoodType(e.target.value as typeof woodType)}
            className="ws-input h-7 w-full text-xs"
          >
            {(['BWP', 'HDHMR', 'MDF', 'PLY', 'PB', 'BLOCKBOARD', 'PARTICLE'] as const).map((w) => (
              <option key={w} value={w}>
                {w}
              </option>
            ))}
          </select>
        </label>
        <label className="block text-[10px]">
          <span className="mb-0.5 block text-[color:var(--muted-foreground)]">Thickness (mm)</span>
          <input
            type="number"
            min={1}
            value={thickness}
            onChange={(e) => setThickness(e.target.value)}
            className="ws-input h-7 w-full text-xs"
          />
        </label>
      </div>
      {previewName && (
        <p className="text-[10px] text-[color:var(--muted-foreground)]">
          Catalog name: <span className="font-medium text-[color:var(--foreground)]">{previewName}</span>
        </p>
      )}
      <label className="block text-[10px]">
        <span className="mb-0.5 block text-[color:var(--muted-foreground)]">
          Default edge banding {ebmQ.isLoading && <span className="opacity-60">· loading…</span>}
        </span>
        <select
          value={ebmId}
          onChange={(e) => setEbmId(e.target.value)}
          className="ws-input h-7 w-full text-xs"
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
      <div className="mt-auto flex justify-end gap-2 pt-2">
        <button
          type="button"
          onClick={onClose}
          className="rounded-md border border-[color:var(--border)] px-2 py-1 text-xs hover:bg-[color:var(--muted)]"
        >
          Cancel
        </button>
        <button
          type="button"
          onClick={submit}
          disabled={!laminateName.trim() || create.isPending}
          className="rounded-md bg-[color:var(--primary)] px-2 py-1 text-xs font-semibold text-[color:var(--primary-foreground)] hover:bg-[color:var(--primary-dim)] disabled:opacity-50"
        >
          {create.isPending ? 'Creating…' : 'Create'}
        </button>
      </div>
    </div>
  );
}
