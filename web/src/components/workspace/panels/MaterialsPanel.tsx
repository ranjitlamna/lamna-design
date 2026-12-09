import { CabinetMaterials } from './CabinetMaterials';
import { LaminatePicker } from '../../projects/ProjectSettingsPage';
import { resolveModuleInDesign } from '../../../lib/resolveModuleSelection';
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { useCabinetSurfaceMap, useDesignMaterials, useUploadMaterialAlbedo, type DesignMaterial } from '../../../hooks/useMaterials';
import { useCreateLpMaterial, useLpEdgeBandingMasters } from '../../../hooks/useLamnaPlus';
import { useDesignStore } from '../../../stores/design.store';
import { isCabinetFaceKey, useWorkspaceStore } from '../../../stores/workspace.store';
import { useOptionalDesignId } from '../dock/DesignContext';
import { PlusIcon, SwatchIcon, CloudIcon, ServerStackIcon } from '@heroicons/react/24/outline';
import { toast } from 'sonner';
import { applyMaterialToFront, applyMaterialToInsert, applyMaterialToModule, applyMaterialToModuleFace, applyMaterialToPanel } from '../../../lib/facePaint';
import { isFinishableWardrobeInsert, matchesProjectSheet, sheetDimensions, sheetScheduleKey } from '@lamna/parametric';
import { StockCoreSchema } from '@lamna/types';
import {
  colorForMaterialName,
  LAMNA_DESIGN_MATERIAL_MIME,
  type LamnaDesignMaterialDragPayload,
} from '../../../lib/materialDisplay';

function stockDetails(material: DesignMaterial): string {
  const gauge = material.thickness != null ? `${material.thickness} mm` : 'Gauge unset';
  const grain = material.hasGrain == null ? '' : material.hasGrain ? 'Grained' : 'No grain';
  return [material.stockCore, gauge, material.boardSize || 'Sheet unset', grain].filter(Boolean).join(' · ');
}

function swatchFinish(material: DesignMaterial): string {
  return material.outerFinishName ?? material.finishName ?? material.name;
}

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
  const specifiedSheets = useDesignStore(s => s.state.stockSelections);
  const specifySheet = useDesignStore(s => s.specifySheet);
  const selection = useWorkspaceStore((s) => s.selection);
  const activeTool = useWorkspaceStore((s) => s.activeTool);
  const paintMaterialName = useWorkspaceStore((s) => s.paintMaterialName);
  const paintLocalMaterialId = useWorkspaceStore((s) => s.paintLocalMaterialId);
  const setPaintMaterialName = useWorkspaceStore((s) => s.setPaintMaterialName);
  const selectedModuleId = useDesignStore((s) => s.selectedModuleId);
  const cabinetId = selection.kind === 'module' ? selection.id :
    ['none', 'module-panel', 'module-face', 'module-door-leaf'].includes(selection.kind) ? selectedModuleId : null;
  const selectedUnit = useDesignStore(s => cabinetId ? resolveModuleInDesign(s.state, cabinetId)?.module : undefined);
  const customBody = selectedUnit?.type === 'massing' || selectedUnit?.importMeshGeometry ? selectedUnit : undefined;
  const cabinet = customBody ? undefined : selectedUnit;
  const cabinetRoomId = useDesignStore(s => cabinetId ? resolveModuleInDesign(s.state, cabinetId)?.room.id : undefined);
  const [libraryCabinetId, setLibraryCabinetId] = useState<string | null>(null);
  useEffect(() => {
    return () => {
      const workspace = useWorkspaceStore.getState();
      if (workspace.interiorPreview?.moduleId === cabinetId) workspace.setInteriorPreview(null);
    };
  }, [cabinetId]);
  const insert = useDesignStore(s => selection.kind === 'wardrobe-internal'
    ? s.state.rooms.find(r => r.id === selection.parentId)?.wardrobeInternals?.find(w => w.id === selection.id) : undefined);
  const setWallPaint = useDesignStore((s) => s.setWallPaint);
  const [filter, setFilter] = useState('');
  const [showCreate, setShowCreate] = useState(false);
  const [focusMaterial, setFocusMaterial] = useState<DesignMaterial | null>(null);
  /** Suppresses one click after an HTML5 drag ends (avoids opening the editor when dropping on the plan). */
  const suppressSwatchClickRef = useRef(false);

  const filtered = useMemo(() => {
    const query = filter.trim().toLowerCase();
    return (matsQ.data ?? []).filter(material => {
      const haystack = [material.name, material.finishBrand, material.finishCode].filter(Boolean).join(' ').toLowerCase();
      if (material.finishBrand?.toLowerCase() === 'stylam') {
        const compactPrefix = (value: string) => value.replace(/\bh\s+(?=\d{4}\b)/g, 'h');
        return compactPrefix(haystack).includes(compactPrefix(query));
      }
      return haystack.includes(query);
    });
  }, [matsQ.data, filter]);

  const apply = useCallback(
    (m: DesignMaterial) => {
      const finish = swatchFinish(m);
      if (selection.kind === 'module' && selection.parentId) {
        applyMaterialToModule(selection.parentId, selection.id, finish, m.stockCore, m.laminateMasterId, m.source === 'local' ? m.id : undefined);
      } else if (
        selection.kind === 'module-face' &&
        selection.parentId &&
        selectedModuleId &&
        isCabinetFaceKey(selection.id)
      ) {
        applyMaterialToModuleFace(selection.parentId, selectedModuleId, selection.id, finish, m.laminateMasterId, m.source === 'local' ? m.id : undefined);
      } else if (selection.kind === 'module-panel' && selection.parentId && selectedModuleId) {
        return applyMaterialToPanel(selection.parentId, selectedModuleId, selection.id, finish, m.stockCore, m.laminateMasterId, m.source === 'local' ? m.id : undefined);
      } else if (selection.kind === 'module-door-leaf' && selection.parentId && selectedModuleId) {
        return applyMaterialToFront(selection.parentId, selectedModuleId, selection.id, finish, m.stockCore, m.laminateMasterId, m.source === 'local' ? m.id : undefined);
      } else if (selection.kind === 'wardrobe-internal' && selection.parentId) {
        return applyMaterialToInsert(selection.parentId, selection.id, m.finishName ?? m.name, m.stockCore);
      } else if (selection.kind === 'wall' && selection.parentId) {
        setWallPaint(selection.parentId, selection.id, colorForMaterialName(m.name));
      } else return false;
      return true;
    },
    [selection, selectedModuleId, setWallPaint]
  );

  const hasSelection =
    selection.kind === 'module' ||
    selection.kind === 'module-face' ||
    selection.kind === 'module-panel' ||
    selection.kind === 'module-door-leaf' ||
    Boolean(insert && isFinishableWardrobeInsert(insert.kind)) ||
    selection.kind === 'wall';
  const isLp = matsQ.source === 'lamnaplus';

  const onDragStartSwatch = (e: React.DragEvent, m: DesignMaterial) => {
    const payload: LamnaDesignMaterialDragPayload = { name: swatchFinish(m), id: m.id,
      stockCore: m.stockCore, laminateMasterId: m.laminateMasterId, localMaterialId: m.source === 'local' ? m.id : undefined };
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
      setPaintMaterialName(swatchFinish(m), m.laminateMasterId, m.source === 'local' ? m.id : undefined);
      toast.message(`Paint: ${m.name}`, { description: 'Click a cabinet face in 3D to apply.' });
    }
  };

  const showSideColumn = showCreate || focusMaterial !== null;

  if (cabinet && cabinetRoomId && libraryCabinetId !== cabinet.id) {
    return <div className="h-full min-h-0 overflow-auto">
      <CabinetMaterials key={cabinet.id} mod={cabinet} roomId={cabinetRoomId} />
      <div className="p-2"><button type="button" className="ws-input" onClick={() => setLibraryCabinetId(cabinet.id)}>Project stock and swatches</button></div>
    </div>;
  }

  return (
    <div className="flex h-full min-h-0 flex-row">
      <div className="flex min-h-0 min-w-0 flex-1 flex-col">
        <div className="space-y-1.5 border-b border-[color:var(--border)] px-3 py-2">
          {customBody && cabinetRoomId && <LaminatePicker key={customBody.id}
            label="Body laminate" value={customBody.outerLaminate}
            onChange={finish => useDesignStore.getState().updateModule(cabinetRoomId, customBody.id,
              { outerLaminate: finish ?? undefined })} />}
          {cabinet && <button type="button" className="ws-input text-xs" onClick={() => {
            setLibraryCabinetId(null);
            setShowCreate(false);
            setFocusMaterial(null);
          }}>Back to cabinet materials</button>}
          <div className="flex items-center gap-2">
            <input
              type="text"
              placeholder="Filter materials…"
              value={filter}
              onChange={(e) => setFilter(e.target.value)}
              className="ws-input h-7 flex-1 text-xs"
            />
            {isLp && !matsQ.loadFailed && matsQ.lamnaPlusProjectId && (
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
          {!!specifiedSheets?.length && (
            <details className="mb-2 text-[11px]">
              <summary className="cursor-pointer">Specified project sheets ({specifiedSheets.length})</summary>
              <ul className="space-y-1 pt-1">
                {specifiedSheets.map(sheet => (
                  <li key={sheetScheduleKey(sheet.finish, sheet.core, sheet.thick)} className="flex items-start justify-between gap-2">
                    <span>#{sheet.materialId} · {sheet.catalogueName} · {sheet.thick} mm · {sheet.width} × {sheet.length} mm</span>
                    <button type="button" className="underline" aria-label={`Clear sheet ${sheet.materialId} from this design`}
                      onClick={() => specifySheet(sheet, true)}>Clear</button>
                  </li>
                ))}
              </ul>
            </details>
          )}
          {matsQ.loadFailed ? (
            <div role="alert" className="space-y-1 p-2 text-xs">
              <p>{isLp ? 'Could not load project materials from LamnaPlus.' : 'Could not verify the linked project.'}</p>
              <button type="button" onClick={matsQ.retry} className="underline">Retry material list</button>
            </div>
          ) : matsQ.isLoading ? (
            <p className="text-xs text-[color:var(--muted-foreground)]">Loading…</p>
          ) : filtered.length === 0 ? (
            <p className="text-xs text-[color:var(--muted-foreground)] p-2">
              {filter.trim() ? 'No materials match this filter.' : isLp ? 'No project materials. Click “New” to add one.' : 'Link a project from the LamnaPlus panel to browse its stock.'}
            </p>
          ) : (
            <ul className="grid grid-cols-3 gap-2">
              {filtered.map((m) => {
                const color = colorForMaterialName(m.name);
                const active = focusMaterial?.id === m.id;
                const paintActive = activeTool === 'tile' && (m.source === 'local'
                  ? paintLocalMaterialId === m.id : paintMaterialName === swatchFinish(m));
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
                      title={m.source === 'lamnaplus' ? `${m.name} · ${stockDetails(m)}` : m.name}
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
                          backgroundColor: color,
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
                      {m.source === 'lamnaplus' && <span className="px-1.5 pb-1 text-[10px] text-[color:var(--muted-foreground)]">{stockDetails(m)}</span>}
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
              key={focusMaterial.id}
              material={focusMaterial}
              projectId={matsQ.lamnaPlusProjectId}
              hasSelection={hasSelection}
              onApply={() => {
                if (!apply(focusMaterial)) return;
                const updated = selection.kind === "module" && selection.parentId
                  ? useDesignStore.getState().state.rooms.find(room => room.id === selection.parentId)
                    ?.modules.find(mod => mod.id === selection.id) : undefined;
                if (updated) {
                  const core = updated.stockCore ?? updated.materialRule?.carcassCore;
                  toast.success("Applied finish “" + swatchFinish(focusMaterial) + "”", {
                    description: core ? "Cabinet stock core: " + core + "." : "Check the board stock in Cabinet materials.",
                  });
                } else toast.success("Applied “" + focusMaterial.name + "”");
              }}
              onClose={() => setFocusMaterial(null)}
              onUpdated={updated => setFocusMaterial(current =>
                current?.id === updated.id && current.source === updated.source
                  ? { ...current, pbr: updated.pbr, cabinetRoughness: updated.cabinetRoughness, cabinetNormal: updated.cabinetNormal }
                  : current
              )}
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
  projectId,
  hasSelection,
  onApply,
  onClose,
  onUpdated,
}: {
  material: DesignMaterial;
  projectId: number | null;
  hasSelection: boolean;
  onApply: () => void;
  onClose: () => void;
  onUpdated?: (m: DesignMaterial) => void;
}) {
  const color = colorForMaterialName(material.name);
  const specifySheet = useDesignStore(s => s.specifySheet);
  const sheets = useDesignStore(s => s.state.stockSelections);
  const size = sheetDimensions(material.boardSize);
  const finish = material.finishName ?? material.name;
  const sheet = projectId && material.lpMaterialId && material.stockCore && material.thickness && size && material.hasGrain != null
    ? { projectId, materialId: material.lpMaterialId, catalogueName: material.name, finish, core: material.stockCore, thick: material.thickness, ...size, hasGrain: material.hasGrain } : undefined;
  const specified = sheet && sheets?.find(item => sheetScheduleKey(item.finish, item.core, item.thick) === sheetScheduleKey(finish, sheet.core, sheet.thick));
  const current = specified && matchesProjectSheet({ ...material, id: material.lpMaterialId, woodType: material.stockCore }, specified, projectId ?? undefined);
  const uploadAlbedo = useUploadMaterialAlbedo();
  const surfaceMap = useCabinetSurfaceMap();
  const canUpload = material.source === 'local' && !material.id.startsWith('m-default-');
  const [sampleWidth, setSampleWidth] = useState('');
  const [sampleHeight, setSampleHeight] = useState('');
  const fillSampleSizes = useDesignStore(s => s.fillLaminateSampleSizes);
  const validSample = [sampleWidth, sampleHeight].every(value => Number(value) >= 1 && Number(value) <= 100000);
  const saveMap = (kind: 'roughness' | 'normal', file?: File) => surfaceMap.mutate({ materialId: material.id, kind, file }, {
    onSuccess: row => onUpdated?.({ ...material, cabinetRoughness: row.cabinetRoughness, cabinetNormal: row.cabinetNormal }),
    onError: () => toast.error(file ? `Cabinet ${kind} upload failed` : `Could not remove cabinet ${kind}`),
  });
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
          backgroundColor: color,
          backgroundImage: material.pbr?.albedo ? `url(${material.pbr.albedo})` : undefined,
        }}
        data-testid="material-albedo-preview"
      />
      <p className="text-center text-[11px] font-medium leading-tight text-[color:var(--foreground)]">
        {material.name}
      </p>
      {material.finishCode && (
        <p className="text-center text-[10px] text-[color:var(--muted-foreground)]">
          {[material.finishBrand, material.finishCode].filter(Boolean).join(' ')}
        </p>
      )}
      {(material.source === 'lamnaplus' || material.thickness != null) && (
        <p className="text-center text-[10px] text-[color:var(--muted-foreground)]">{material.source === 'lamnaplus' ? stockDetails(material) : `${material.thickness} mm`}</p>
      )}
      {sheet && (
        <div className="space-y-1 text-[10px]">
          <p aria-live="polite">{specified
            ? `Matching parts use sheet #${specified.materialId}, ${specified.catalogueName} (${specified.width} × ${specified.length} mm).`
            : 'Specify which project sheet to cut for all parts with this finish, core and thickness.'}</p>
          <button type="button" className="ws-button w-full" onClick={() => specifySheet(sheet, Boolean(current))}>
            {current ? 'Clear specified sheet' : specified
              ? `Replace sheet #${specified.materialId} with #${sheet.materialId}`
              : 'Specify sheet for matching parts'}
          </button>
        </div>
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
      {canUpload && (['roughness', 'normal'] as const).map(kind => <div key={kind} className="flex flex-col gap-1">
        <label className="text-[10px]">
          {kind === 'roughness' ? 'Surface roughness PNG' : 'Surface normal PNG (OpenGL)'}
          <input type="file" accept="image/png,.png" className="w-full" disabled={surfaceMap.isPending}
            onChange={e => { const file = e.currentTarget.files?.[0]; if (file) saveMap(kind, file); e.currentTarget.value = ''; }} />
        </label>
        {(kind === 'roughness' ? material.cabinetRoughness : material.cabinetNormal) && <button className="ws-btn self-start" type="button"
          disabled={surfaceMap.isPending} onClick={() => saveMap(kind)}>Remove {kind} map</button>}
      </div>)}
      {canUpload && (material.pbr?.albedo || material.cabinetNormal || material.cabinetRoughness) && (
        <form className="space-y-1" onSubmit={event => {
          event.preventDefault();
          if (!validSample) return;
          const count = fillSampleSizes({ kind: 'local', id: material.id }, 'outer', {
            widthMm: Number(sampleWidth), heightMm: Number(sampleHeight), rotationDeg: 0, offsetXmm: 0, offsetYmm: 0,
          });
          toast(count ? `Sample size set on ${count} cabinet fronts.` : 'No matching unscaled cabinet fronts.');
        }}>
          <div className="grid grid-cols-2 gap-1">
            <label className="min-w-0 text-[10px]">Sample width (mm)
              <input className="ws-input w-full" type="number" min={1} max={100000} step="any" value={sampleWidth}
                onChange={event => setSampleWidth(event.currentTarget.value)} />
            </label>
            <label className="min-w-0 text-[10px]">Sample height (mm)
              <input className="ws-input w-full" type="number" min={1} max={100000} step="any" value={sampleHeight}
                onChange={event => setSampleHeight(event.currentTarget.value)} />
            </label>
          </div>
          <button type="submit" className="ws-btn" disabled={!validSample}>Size unscaled fronts</button>
        </form>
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
  const [woodType, setWoodType] = useState<(typeof StockCoreSchema.options)[number] | 'PLY' | 'PB' | 'BLOCKBOARD' | 'PARTICLE'>('BWP');
  const [thickness, setThickness] = useState<string>('18');
  const [sheetWidth, setSheetWidth] = useState('');
  const [sheetLength, setSheetLength] = useState('');
  const [hasGrain, setHasGrain] = useState(true);
  const validSheet = (!sheetWidth && !sheetLength) || (Number(sheetWidth) > 0 && Number(sheetLength) > 0);
  const [ebmId, setEbmId] = useState<string>('');
  const create = useCreateLpMaterial();
  const ebmQ = useLpEdgeBandingMasters(lamnaPlusProjectId);

  const previewName = useMemo(() => {
    const inner = innerLaminateName.trim() ? ` / ${innerLaminateName.trim()}` : '';
    return `${laminateName.trim()}${inner} ${woodType} ${thickness}`.replace(/\s+/g, ' ').trim();
  }, [laminateName, innerLaminateName, woodType, thickness]);

  function submit() {
    if (!laminateName.trim() || !validSheet || !(Number(thickness) > 0)) return;
    create.mutate({
      lamnaPlusProjectId,
      laminateName: laminateName.trim(),
      innerLaminateName: innerLaminateName.trim() || undefined,
      woodType,
      thickness: thickness ? Number(thickness) : undefined,
      sheetSizeMm: sheetWidth ? { width: Number(sheetWidth), length: Number(sheetLength) } : undefined,
      hasGrain,
      edgeBandingMasterId: ebmId ? Number(ebmId) : undefined,
    }, {
      onSuccess: (res) => {
        if (res.succeeded) toast.success(`Created "${previewName}" in LamnaPlus`);
        else if (res.outboxId) toast.warning('Queued for LamnaPlus');
        else { toast.error(res.error ?? 'Failed to create material'); return; }
        onClose();
      },
      onError: () => toast.error('Could not save the material to LamnaPlus.'),
    });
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
          placeholder="e.g. MERINO 14540 SF"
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
            {[...StockCoreSchema.options, 'PLY', 'PB', 'BLOCKBOARD', 'PARTICLE'].map((w) => (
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
      <div className="grid grid-cols-2 gap-2 text-[10px]">
        <label>Sheet width (mm)<input type="number" min="0" step="any" value={sheetWidth} onChange={e => setSheetWidth(e.target.value)} className="ws-input h-7 w-full text-xs" /></label>
        <label>Sheet length (mm)<input type="number" min="0" step="any" value={sheetLength} onChange={e => setSheetLength(e.target.value)} className="ws-input h-7 w-full text-xs" /></label>
      </div>
      {(!sheetWidth || !sheetLength) && <p className="text-[10px] text-[color:var(--muted-foreground)]">Enter both sheet dimensions to use this board for cutting.</p>}
      <label className="flex items-center gap-1 text-xs"><input type="checkbox" checked={hasGrain} onChange={e => setHasGrain(e.target.checked)} />Directional grain</label>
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
          disabled={!laminateName.trim() || !validSheet || !(Number(thickness) > 0) || create.isPending}
          className="rounded-md bg-[color:var(--primary)] px-2 py-1 text-xs font-semibold text-[color:var(--primary-foreground)] hover:bg-[color:var(--primary-dim)] disabled:opacity-50"
        >
          {create.isPending ? 'Creating…' : 'Create'}
        </button>
      </div>
    </div>
  );
}
