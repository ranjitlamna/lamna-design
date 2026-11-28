import { useEffect, useMemo, useRef, useState } from 'react';
import { MANUFACTURER_LAMINATES, namedBoardCore, panelsOf, panelFinishKey } from '@lamna/parametric';
import { StockCoreSchema, type Module } from '@lamna/types';
import { useDesignStore } from '../../../stores/design.store';
import { isCabinetFaceKey, useWorkspaceStore, type CabinetFaceKey } from '../../../stores/workspace.store';
import { lpLaminateSwatchUrl, useLpLaminateCatalogue } from '../../../hooks/useLamnaPlus';
import { PanelMaterialsFields } from '../inspector/PanelMaterialsFields';
import { SectionHeader, TextField } from '../inspector/Field';

export function CabinetMaterials({ mod, roomId }: { mod: Module; roomId: string }) {
  const moduleId = mod.id;
  const selection = useWorkspaceStore(s => s.selection);
  const updateModule = useDesignStore(s => s.updateModule);
  const style = useDesignStore(s => s.state.rooms.find(room => room.id === roomId)?.moduleStyles?.find(item => item.moduleId === moduleId));
  const panels = useMemo(() => panelsOf(mod, undefined, { style }), [mod, style]);
  const fronts = useMemo(() => panels.filter(panel => panel.frontKey), [panels]);
  const focusedDoorLeaf = fronts.findIndex(panel => panel.frontKey === (selection.kind === 'module-door-leaf' ? selection.id : undefined));
  const focusedFrontKey = fronts[focusedDoorLeaf]?.frontKey;
  const set = (patch: Partial<Module>) => updateModule(roomId, moduleId, patch);
  const focusedFace =
    selection.kind === 'module-face' && selection.parentId === roomId && isCabinetFaceKey(selection.id)
      ? selection.id
      : null;
  const facePaneRefs = useRef<Map<CabinetFaceKey, HTMLDivElement | null>>(new Map());
  const [pulseFace, setPulseFace] = useState<CabinetFaceKey | null>(null);
  const hiddenPanels = useWorkspaceStore(s => s.hiddenModulePanels);
  const pickedPanel = selection.parentId === roomId ? panels.find(panel =>
    (selection.kind === 'module-panel' && panel.id === selection.id) ||
    (selection.kind === 'module-door-leaf' && panel.frontKey === selection.id)
  ) : undefined;
  const interiorPreview = useWorkspaceStore(s => s.interiorPreview?.roomId === roomId && s.interiorPreview?.moduleId === moduleId);
  const panelMaterials = useMemo(() => [...new Set(panels.map(p => p.material))], [panels]);
  const [specifiedMaterial, setSpecifiedMaterial] = useState('');
  const materialToSpecify = panelMaterials.includes(specifiedMaterial) ? specifiedMaterial : panelMaterials[0];
  const reference = mod?.finishReferences?.find(ref => ref.material === materialToSpecify);
  const [laminateSearch, setLaminateSearch] = useState('');
  const laminateCatalogue = useLpLaminateCatalogue(laminateSearch.trim(), Boolean(materialToSpecify));
  const laminateOptions = (laminateCatalogue.data?.data ?? []).filter(item => item.brand && item.code);
  const sharedLaminate = laminateOptions.find(item => item.id === reference?.laminateMasterId);
  const sharedSwatch = sharedLaminate && lpLaminateSwatchUrl(sharedLaminate);
  const chosenLaminate = reference?.laminateMasterId ? undefined :
    MANUFACTURER_LAMINATES.find(i => i.code === reference?.catalogueCode && i.brand === reference?.manufacturer);
  useEffect(() => {
    if (!focusedFace) return;
    const el = facePaneRefs.current.get(focusedFace);
    el?.scrollIntoView({ block: 'nearest', behavior: 'smooth' });
  }, [focusedFace]);

  useEffect(() => {
    if (!focusedFace) return;
    setPulseFace(focusedFace);
    const t = window.setTimeout(() => setPulseFace(null), 1200);
    return () => clearTimeout(t);
  }, [focusedFace]);

  function setFinishReference(field: 'manufacturer' | 'catalogueCode', value: string) {
    if (!mod || !materialToSpecify) return;
    const refs = (mod.finishReferences ?? []).filter(ref => ref.material !== materialToSpecify);
    const updated = { ...reference, laminateMasterId: undefined, material: materialToSpecify, [field]: value || undefined };
    if (updated.manufacturer || updated.catalogueCode) refs.push(updated);
    set({ finishReferences: refs.length ? refs : undefined });
  }
  return <section className="space-y-2 p-2">
    <h3 className="text-xs font-semibold">Cabinet materials</h3>
    {mod.type === 'wall' && <label className="flex items-center gap-2 text-xs">
      <input type="checkbox" checked={mod.wallRo ?? false} onChange={event => set({ wallRo: event.target.checked })} />
      Wall RO Unit
    </label>}
      {!mod.importMeshGeometry && panels.length > 0 && <div className="mb-3 space-y-2">
        
        <label className="block text-[11px]">Select panel
          <select className="ws-input w-full" value={pickedPanel?.id ?? ''} onChange={event => {
            const panel = panels.find(part => part.id === event.target.value);
            useWorkspaceStore.getState().select(panel?.frontKey
              ? { kind: 'module-door-leaf', parentId: roomId, id: panel.frontKey }
              : { kind: panel ? 'module-panel' : 'module', parentId: roomId, id: panel?.id ?? moduleId });
          }}>
            <option value="">Whole module</option>
            {panels.map(panel => <option key={panel.id} value={panel.id}>
              {panel.name}{hiddenPanels[moduleId + ':' + panel.id] ? ' (hidden)' : ''}
            </option>)}
          </select>
        </label>
        {pickedPanel && <div className="flex items-center justify-between gap-2 text-[11px]">
          <span>Material · {pickedPanel.material}</span>
          <button type="button" className="ws-input text-xs" onClick={() => {
            const key = moduleId + ':' + pickedPanel.id;
            useWorkspaceStore.getState().setModulePanelHidden(key, !hiddenPanels[key]);
          }}>{hiddenPanels[moduleId + ':' + pickedPanel.id] ? 'Show panel' : 'Hide panel'}</button>
        </div>}
        {pickedPanel && <PanelMaterialsFields
          key={moduleId + ':' + pickedPanel.id}
          thickness={pickedPanel.thick}
          isShutter={Boolean(pickedPanel.frontKey)}
          value={{
            core: pickedPanel.panelMaterials?.core ?? (namedBoardCore(pickedPanel.material) ? pickedPanel.material : undefined),
            inner: mod.materialRule?.inner,
            edgeBandCode: mod.materialRule?.edgeBandCode,
            ...mod.panelMaterials?.[panelFinishKey(pickedPanel)],
          }}
          onChange={patch => {
            const current = useDesignStore.getState().state.rooms.find(room => room.id === roomId)?.modules.find(module => module.id === moduleId);
            if (current) set({ panelMaterials: {
              ...current.panelMaterials,
              [panelFinishKey(pickedPanel)]: { ...current.panelMaterials?.[panelFinishKey(pickedPanel)], ...patch },
            } });
          }}
        />}
        {fronts.length > 0 && <label className="flex items-center gap-2 text-[11px]">
          <input type="checkbox" checked={interiorPreview} onChange={event =>
            useWorkspaceStore.getState().setInteriorPreview(event.target.checked ? { roomId, moduleId } : null)} />
          Hide shutters and drawer fronts in 3D
        </label>}
      </div>}

    <details className="space-y-2 rounded border p-2 text-xs">
      <summary className="cursor-pointer">Cabinet finish overrides</summary>
      <TextField label="Material" value={mod.material} onChange={(material) => set({ material })} />
      <label className="flex items-center justify-between gap-2 text-xs">
        Board core
        <select className="ws-input" aria-label="Board core" value={namedBoardCore(mod.material) ?? mod.stockCore ?? ''}
          disabled={Boolean(namedBoardCore(mod.material))}
          onChange={e => set({ stockCore: StockCoreSchema.optional().parse(e.target.value || undefined) })}>
          <option value="">Unspecified</option>
          {StockCoreSchema.options.map(core => <option key={core} value={core}>{core}</option>)}
        </select>
      </label>

      <SectionHeader title="Per-face finish" />
      <div
        onMouseLeave={() => {
          const h = useWorkspaceStore.getState().modulePartHover;
          if (h?.part === 'face' && h.moduleId === moduleId && h.roomId === roomId) {
            useWorkspaceStore.getState().setModulePartHover(null);
          }
        }}
      >
        {(['front', 'back', 'left', 'right', 'top', 'bottom'] as const).map((face) => (
          <div
            key={face}
            ref={(el) => {
              if (el) facePaneRefs.current.set(face, el);
              else facePaneRefs.current.delete(face);
            }}
            onMouseEnter={() =>
              useWorkspaceStore.getState().setModulePartHover({
                roomId,
                moduleId,
                part: 'face',
                face,
              })
            }
            className={`rounded px-0.5 py-0.5 -mx-0.5 ${
              focusedFace === face
                ? 'ring-1 ring-sky-500/50 bg-sky-500/5'
                : pulseFace === face
                  ? 'ring-2 ring-sky-400/55 animate-pulse'
                  : ''
            }`}
          >
            <TextField
              label={face[0]!.toUpperCase() + face.slice(1)}
              value={mod.faceFinish?.[face] ?? ''}
              onChange={(value) =>
                set({
                  faceFinish: {
                    ...(mod.faceFinish ?? {}),
                    [face]: value || undefined,
                  },
                })
              }
            />
          </div>
        ))}
      </div>
      <p className="text-[10px] text-[color:var(--muted-foreground)] leading-snug">
        Empty = inherit body material. Use slugs like <code>laminate-walnut</code>.
      </p>

      <SectionHeader title="Per-edge band" />
      {(['front', 'back', 'left', 'right'] as const).map((edge) => (
        <TextField
          key={edge}
          label={edge[0]!.toUpperCase() + edge.slice(1)}
          value={mod.edgeBands?.[edge] ?? ''}
          onChange={(value) =>
            set({
              edgeBands: {
                ...(mod.edgeBands ?? {}),
                [edge]: value || undefined,
              },
            })
          }
        />
      ))}
      <p className="text-[10px] text-[color:var(--muted-foreground)] leading-snug">
        Notation like <code>pvc-2mm</code>. Set <code>none</code> to suppress on that edge.
      </p>

      {fronts.length > 0 && <label className="mb-2 block text-[10px]">
        Finish target
        <select className="ws-input mt-1 w-full" value={fronts[focusedDoorLeaf]?.frontKey ?? ''} onChange={e => {
          const key = e.target.value;
          useWorkspaceStore.getState().select(key ? { kind: 'module-door-leaf', id: key, parentId: roomId }
            : { kind: 'module', id: moduleId, parentId: roomId });
        }}>
          <option value="">Whole cabinet</option>
          {fronts.map(p => <option key={p.frontKey} value={p.frontKey}>{p.name} — {p.material}</option>)}
        </select>
      </label>}
        {focusedFrontKey && mod.frontFinishes?.[focusedFrontKey] &&
        <button type="button" className="text-[10px] underline" onClick={() => {
          const finishes = { ...mod.frontFinishes };
            delete finishes[focusedFrontKey];
          set({ frontFinishes: Object.keys(finishes).length ? finishes : undefined });
        }}>Use cabinet finish</button>}
      <TextField label="Inside finish" testId="module-inside-finish" value={mod.innerFinish ?? ''}
        onChange={value => set({ innerFinish: value || undefined })} />
      {materialToSpecify && <>
        <SectionHeader title="Panel finish specification" />
        <label className="block text-xs">Finish to specify
          <select className="ws-input w-full" value={materialToSpecify} onChange={e => setSpecifiedMaterial(e.target.value)}>
            {panelMaterials.map(name => <option key={name}>{name}</option>)}
          </select>
        </label>
        <label className="block text-xs">Find laminate
          <input className="ws-input w-full" value={laminateSearch} onChange={e => setLaminateSearch(e.target.value)} maxLength={120} />
        </label>
        {reference?.catalogueCode && !reference.laminateMasterId && (
          <button type="button" className="text-xs underline"
            onClick={() => setLaminateSearch([reference.catalogueCode, reference.manufacturer].filter(Boolean).join(' ').slice(0, 120))}>
            Find published variants
          </button>
        )}
        <label className="block text-xs">Manufacturer laminate
          <select aria-label="Manufacturer laminate" className="ws-input w-full" value={reference?.laminateMasterId ?? ''}
            onChange={e => {
              const item = laminateOptions.find(i => i.id === Number(e.target.value));
              if (!item?.brand || !item.code) return;
              const suffix = item.subcode?.trim();
              const code = suffix && suffix !== '-' && !item.code.toLowerCase().endsWith(' ' + suffix.toLowerCase())
                ? item.code + ' ' + suffix : item.code;
              set({ finishReferences: [...(mod.finishReferences ?? []).filter(r => r.material !== materialToSpecify),
                { material: materialToSpecify, manufacturer: item.brand, catalogueCode: code, laminateMasterId: item.id }] });
            }}>
            <option value="" disabled>Select a published finish</option>
            {reference?.laminateMasterId && !sharedLaminate &&
              <option value={reference.laminateMasterId}>{reference.manufacturer} {reference.catalogueCode}</option>}
            {laminateOptions.map(i =>
              <option key={i.id} value={i.id}>{i.name}{i.inStock === 0 ? ' · Out of stock' : ''}</option>)}
          </select>
        </label>
        {laminateCatalogue.isError && <p role="status">LamnaPlus laminate catalogue is unavailable.</p>}
        {laminateCatalogue.data?.data && laminateCatalogue.data.total > laminateCatalogue.data.data.length &&
          <p className="text-xs">Refine the search to see more matches.</p>}
        {sharedLaminate && sharedSwatch && <img width="144" height="120" alt={sharedLaminate.name} src={sharedSwatch} />}
        {chosenLaminate?.swatchUrl && <img width="144" height="120" alt={chosenLaminate.name}
          src={chosenLaminate.swatchUrl} />}
        {chosenLaminate && <a className="text-xs underline" href={chosenLaminate.source} target="_blank" rel="noreferrer">Supplier catalogue</a>}
        <TextField label="Finish manufacturer" value={reference?.manufacturer ?? ''}
          onChange={value => setFinishReference('manufacturer', value.slice(0, 120))} />
        <TextField label="Finish catalogue code" value={reference?.catalogueCode ?? ''}
          onChange={value => setFinishReference('catalogueCode', value.slice(0, 120))} />
      </>}
    </details>
  </section>;
}
