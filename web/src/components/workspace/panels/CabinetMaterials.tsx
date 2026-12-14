import { useEffect, useMemo, useRef, useState } from 'react';
import { useQuery } from '@tanstack/react-query';
import { isAxiosError } from 'axios';
import { designApi } from '../../../lib/api';
import { parseSwatchSpanMm, readSwatchPhoto } from '../../../lib/swatchPhoto';
import { useAuthStore } from '../../../stores/auth.store';
import { MANUFACTURER_LAMINATES, matchFrontGrain, namedBoardCore, panelsOf, panelFinishKey, panelInnerFace, type PanelSolid } from '@lamna/parametric';
import { estimatedCatalogueSpan, sampleFromCatalogueCrop } from '../../../lib/cataloguePanelPreview';
import { defaultPanelSheenLabel } from '../../../lib/panelSheenLabel';
import { CARCASE_CORE_OPTIONS, SHUTTER_CORE_OPTIONS, PanelSheenSchema, StockCoreSchema, type LaminateSample, type Module, type PanelMaterials } from '@lamna/types';
import { toast } from 'sonner';
import { projectMaterialUnitType, useDesignStore } from '../../../stores/design.store';
import { isCabinetFaceKey, useWorkspaceStore, type CabinetFaceKey } from '../../../stores/workspace.store';
import { lpLaminateSwatchUrl, useLpLaminateCatalogue } from '../../../hooks/useLamnaPlus';
import { useMaterials } from '../../../hooks/useMaterials';
import { PanelMaterialsFields } from '../inspector/PanelMaterialsFields';
import { Button } from '../../ui/Button';
import { Field, NumberField, SectionHeader, TextField } from '../inspector/Field';

function PanelSampleSize({ finishId, open, sample, onChange, side, panel, grainMatch }: {
  finishId?: number; open: boolean; sample?: LaminateSample; onChange: (value?: LaminateSample) => void; side: string;
  panel: Pick<PanelSolid, 'id' | 'boxSize'>;
  grainMatch?: { label: string; apply: (source: LaminateSample) => void };
}) {
  const orgId = useAuthStore(s => s.user?.orgId);
  const photo = useQuery({
    queryKey: ['lp', 'render-photo-size', orgId, finishId], staleTime: 60_000, retry: false,
    enabled: open && !!finishId,
    queryFn: async ({ signal }) => {
      const { data, headers } = await designApi.get<Blob>(`/lamnaplus/laminate-catalogue/${finishId}/swatch?rendition=render`,
        { responseType: 'blob', signal, timeout: 8000 });
      const { canvas, sourceWidth, sourceHeight } = await readSwatchPhoto(data);
      return { width: canvas.width, height: canvas.height, sourceWidth, sourceHeight,
        spanMm: parseSwatchSpanMm(headers['x-lamna-photo-span-mm']),
        measured: headers['x-lamna-photo-span-source'] === 'measured' };
    },
  });
  const missingPhoto = isAxiosError(photo.error) && photo.error.response?.status === 404;
  const estimatedSpan = photo.data && estimatedCatalogueSpan(photo.data.width, photo.data.height);
  const automaticSpan = photo.data?.spanMm ?? (estimatedSpan && [estimatedSpan[0] * 1000, estimatedSpan[1] * 1000] as const);
  const automaticSample = automaticSpan?.every(mm => Number.isFinite(mm) && mm >= 1 && mm <= 100000)
    ? sampleFromCatalogueCrop(panel.id, panel.boxSize, automaticSpan) : undefined;
  const grainSource = sample ?? automaticSample;
  function resize(widthMm: number, heightMm: number) {
    if (!sample) return;
    if (Math.min(widthMm, heightMm) < 1 || Math.max(widthMm, heightMm) > 100000) {
      toast.error('Both sample dimensions must be between 1 and 100,000 mm.'); return;
    }
    onChange({ ...sample, widthMm: Math.round(widthMm * 100) / 100, heightMm: Math.round(heightMm * 100) / 100 });
  }
  return <>
    <label className="flex items-center gap-2"><input type="checkbox" checked={!!sample}
      disabled={!sample && !!finishId && photo.isLoading}
      onChange={e => {
        if (!e.target.checked) { onChange(undefined); return; }
        onChange(automaticSample ?? { widthMm: 600, heightMm: 600, lockProportions: false,
          rotationDeg: 0, offsetXmm: 0, offsetYmm: 0 });
      }} />{side} custom sample size</label>
    {photo.data && !sample && <p className="text-xs text-[color:var(--muted-foreground)]">{side} native render scale: {photo.data.spanMm
      ? `${photo.data.spanMm.join(' × ')} mm (${photo.data.measured ? 'measured photo' : 'supplier-layout estimate'})` : 'estimated'}</p>}
    {photo.isError && !photo.data && <p className="text-xs text-amber-800" role="status">
      {missingPhoto ? `${side} catalogue photo unavailable. Finish appearance is approximate.`
        : `${side} photo could not be loaded. Its availability is unverified.`}
    </p>}
    {!sample && photo.isLoading && <span role="status" className="text-slate-500">Loading photo proportions…</span>}
    {grainMatch && grainSource && <button type="button" className="ws-input text-xs"
      title="Continue this sample across fronts on the same plane with the same outer laminate. Reapply after resizing."
      onClick={() => grainMatch.apply(grainSource)}>{grainMatch.label}</button>}
    {sample && <>
      {photo.data && <p>{side} source photo: {photo.data.sourceWidth} × {photo.data.sourceHeight} px</p>}
      <p>Sample size is the area shown in the photo, not the full sheet.</p>
      {finishId && <Field label={side + ' photo tiling'}>
        <select className="ws-input" value={sample.wrap ?? 'repeat'} onChange={e =>
          onChange({ ...sample, wrap: e.target.value === 'mirror' ? 'mirror' : 'repeat' })}>
          <option value="mirror">Mirror at edges</option>
          <option value="repeat">Repeat</option>
        </select>
      </Field>}
      <NumberField label={side + ' sample width'} value={sample.widthMm} min={1} max={100000}
        onChange={w => resize(w, sample.lockProportions ? w * sample.heightMm / sample.widthMm : sample.heightMm)} />
      <NumberField label={side + ' sample height'} value={sample.heightMm} min={1} max={100000}
        onChange={h => resize(sample.lockProportions ? h * sample.widthMm / sample.heightMm : sample.widthMm, h)} />
      <label className="flex items-center gap-2"><input type="checkbox" checked={!!sample.lockProportions}
        onChange={e => onChange({ ...sample, lockProportions: e.target.checked })} />{side} lock sample proportions</label>
      {finishId && <button type="button" className="ws-input text-xs" disabled={photo.isFetching}
        aria-label={side + ' match height to photo proportions'} onClick={() => {
          if (photo.data) resize(sample.widthMm, sample.widthMm * photo.data.height / photo.data.width);
          else void photo.refetch();
        }}>{photo.isError ? 'Retry loading photo proportions' : 'Match height to photo proportions'}</button>}
    </>}
  </>;
}

export function CabinetMaterials({ mod, roomId, selectionForm = false }: { mod: Module; roomId: string; selectionForm?: boolean }) {
  const [appearanceOpen, setAppearanceOpen] = useState(false);
  const moduleId = mod.id;
  const selection = useWorkspaceStore(s => s.selection);
  const updateModule = useDesignStore(s => s.updateModule);
  const applyLaminateSheen = useDesignStore(s => s.applyLaminateSheen);
  const style = useDesignStore(s => s.state.rooms.find(room => room.id === roomId)?.moduleStyles?.find(item => item.moduleId === moduleId));
  const roomCategory = useDesignStore(s => s.state.rooms.find(room => room.id === roomId)?.category) ?? 'other';
  const roomRules = useDesignStore(s => s.state.rooms.find(room => room.id === roomId)?.projectMaterialRules);
  const projectSettings = useDesignStore(s => s.projectSettings);
  const unitType = projectMaterialUnitType(mod);
  const matchesRule = (rule: NonNullable<Module['materialRule']>) =>
    rule.roomCategory === roomCategory && rule.unitType === unitType;
  const projectRule = projectSettings?.rules?.find(matchesRule) ?? roomRules?.find(matchesRule);
  const panels = useMemo(() => panelsOf(mod, undefined, { style }), [mod, style]);
  const { data: localMaterials } = useMaterials();
  const unresolved = [...new Set(panels.flatMap(panel => {
    if (!panel.frontKey && !panel.localMaterialId) return [];
    if (panel.localMaterialId) return localMaterials && !localMaterials.some(item => item.id === panel.localMaterialId)
      ? [panel.material] : [];
    if (panel.panelMaterials?.outer || panel.panelMaterials?.inner) return [];
    return (localMaterials?.filter(item => item.name === panel.material).length ?? 0) > 1 ? [panel.material] : [];
  }))];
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
  const [choosingPanel, setChoosingPanel] = useState(false);
  const pickedPanel = selection.parentId === roomId ? panels.find(panel =>
    (selection.kind === 'module-panel' && panel.id === selection.id) ||
    (selection.kind === 'module-door-leaf' && panel.frontKey === selection.id)
  ) : undefined;
  const materialPanels = pickedPanel ? [pickedPanel] : panels;
  const bandSettings = (exposed = mod.edgeBanding?.exposed ?? []) => ({
    exposed,
    projectCodes: {
      ...mod.edgeBanding?.projectCodes,
      ...Object.fromEntries((projectSettings?.bands ?? []).map(band => [String(band.laminate.id), band.code])),
    },
  });
  const moduleLaminates = [...new Map(panels.flatMap(panel =>
    [panel.panelMaterials?.outer, panel.panelMaterials?.inner].flatMap(finish => finish ? [[finish.id, finish] as const] : [])
  )).values()].sort((a, b) => a.name.localeCompare(b.name));
  const updatePanelMaterials = (targets: PanelSolid[], update: (panel: PanelSolid, override: PanelMaterials) => PanelMaterials,
    edgeBanding?: Module['edgeBanding']) => {
    const current = useDesignStore.getState().state.rooms.find(room => room.id === roomId)?.modules.find(module => module.id === moduleId);
    if (!current) return;
    const overrides = { ...current.panelMaterials };
    for (const panel of targets) {
      const key = panelFinishKey(panel);
      const next = update(panel, overrides[key] ?? {});
      if (Object.keys(next).length) overrides[key] = next;
      else delete overrides[key];
    }
    set({ panelMaterials: overrides, ...(edgeBanding && { edgeBanding }) });
  };
  const applyLaminate = (side: 'inner' | 'outer', finish: NonNullable<PanelMaterials['inner']> | null, panelIds?: readonly string[]) => {
    const targets = panelIds ? materialPanels.filter(panel => panelIds.includes(panel.id)) : materialPanels;
    if (!targets.length) return;
    updatePanelMaterials(targets, (panel, override) => {
      const outer = side === 'outer' ? finish : panel.panelMaterials?.outer;
      if (side === 'inner' && outer) return { ...override, inner: finish };
      const exposed = outer ?? (side === 'inner' ? finish : panel.panelMaterials?.inner);
      const band = projectSettings?.bands?.find(item => item.laminate.id === exposed?.id);
      return { ...override, [side]: finish, edgeBandCode: band?.code ?? null };
    }, bandSettings());
  };
  const coreField = (targets: PanelSolid[], isShutter: boolean, label: string) => {
    if (!targets.length) return null;
    const projectCore = isShutter ? projectRule?.shutterCore : projectRule?.carcassCore;
    const readCore = (panel: PanelSolid) => panel.panelMaterials?.core ??
      (namedBoardCore(panel.material) ? panel.material : '');
    const current = readCore(targets[0]);
    const mixed = targets.some(panel => readCore(panel) !== current);
    const options: readonly string[] = projectCore ? [projectCore] : isShutter ? SHUTTER_CORE_OPTIONS : CARCASE_CORE_OPTIONS;
    return <Field label={label}>
      <select className="ws-input" value={mixed ? '__mixed__' : current} onChange={event => {
        const core = event.target.value;
        updatePanelMaterials(targets, (_, override) => {
          if (core) return { ...override, core };
          const next = { ...override };
          delete next.core;
          return next;
        });
      }}>
        {mixed && <option value="__mixed__" disabled>Multiple cores</option>}
        <option value="">Use cabinet defaults</option>
        {current && !mixed && !options.includes(current) && <option>{current}</option>}
        {options.map(option => <option value={option} key={option}>
          {option}{option === projectCore ? ' · Project setting' : ''}
        </option>)}
      </select>
    </Field>;
  };
  const [finishScope, setFinishScope] = useState('cabinet');
  const [laminateScope, setLaminateScope] = useState('cabinet');
  function fillMissingFinishes() {
    const source = pickedPanel?.panelMaterials;
    if (!pickedPanel || !source?.outer || !source.inner || !source.edgeBandCode) return;
    const ds = useDesignStore.getState();
    let count = 0;
    for (const room of ds.state.rooms) {
      if (finishScope !== 'design' && room.id !== roomId) continue;
      for (const unit of room.modules) {
        if (unit.type === 'massing' || unit.importMeshGeometry || (finishScope === 'cabinet' && unit.id !== moduleId)) continue;
        const unitStyle = room.moduleStyles?.find(row => row.moduleId === unit.id);
        const overrides = { ...unit.panelMaterials };
        let changed = false;
        for (const part of panelsOf(unit, undefined, { style: unitStyle })) {
          if (Boolean(part.frontKey) !== Boolean(pickedPanel.frontKey)) continue;
          const spec = part.panelMaterials;
          if ((spec?.outer && spec.outer.id !== source.outer.id) || (spec?.inner && spec.inner.id !== source.inner.id)) continue;
          if (spec?.outer && spec.inner && spec.edgeBandCode) continue;
          const key = panelFinishKey(part);
          overrides[key] = {
            ...overrides[key],
            ...(!spec?.outer && { outer: source.outer }),
            ...(!spec?.inner && { inner: source.inner }),
            ...(!spec?.edgeBandCode && { edgeBandCode: source.edgeBandCode }),
          };
          changed = true;
          count++;
        }
        if (changed) ds.updateModule(room.id, unit.id, { panelMaterials: overrides });
      }
    }
    toast.success(count ? `Filled missing finishes on ${count} panels.` : 'No matching panels need these finishes.');
  }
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
  const materialFields = (
    <PanelMaterialsFields
      key={pickedPanel?.id ?? moduleId}
      scope={pickedPanel ? 'Panel materials' : 'Cabinet materials'}
      targets={materialPanels.map(panel => ({ id: panel.id, name: panel.name, materials: panel.panelMaterials, shutter: Boolean(panel.frontKey) }))}
      moduleLaminates={moduleLaminates}
      exposed={mod.edgeBanding?.exposed ?? []}
      onExposureChange={exposed => set({ edgeBanding: bandSettings(exposed) })}
      onEdgeModeChange={edgeBandMode => updatePanelMaterials(materialPanels, (_, override) => ({ ...override, edgeBandMode }), bandSettings())}
      onContrastChange={edgeBandContrast => updatePanelMaterials(materialPanels, (_, override) => ({
        ...override, edgeBandMode: 'contrast', edgeBandContrast,
      }), bandSettings())}
      onLaminateChange={applyLaminate}
      onEdgeBandChange={edgeBandCode => updatePanelMaterials(materialPanels, (_, override) => ({ ...override, edgeBandCode }))}
      onEdgeThicknessChange={edgeBandThicknessMm => updatePanelMaterials(materialPanels, (_, override) => ({ ...override, edgeBandThicknessMm }))}
      cores={pickedPanel ? coreField([pickedPanel], Boolean(pickedPanel.frontKey), 'Core material') : <>
        {coreField(panels.filter(panel => !panel.frontKey), false, 'Carcass core')}
        {coreField(fronts, true, 'Shutter core')}
      </>}
    />
  );
  if (selectionForm) return materialFields;

  return <section className="space-y-2 p-2">
    {unresolved.length > 0 && <p role="alert" className="text-xs">
      Choose the intended swatch in Project stock and swatches for {unresolved.join(', ')}.
    </p>}
    <header className="flex items-center justify-between gap-2">
      <h3 className="min-w-0 text-xs font-semibold">Cabinet materials</h3>
      {!mod.importMeshGeometry && panels.length > 0 && !pickedPanel && (
        <Button size="sm" className="shrink-0" aria-expanded={choosingPanel}
          onClick={() => setChoosingPanel(open => !open)} type="button">
          Edit a panel…
        </Button>
      )}
    </header>
    {mod.type === 'wall' && <label className="flex items-center gap-2 text-xs">
      <input type="checkbox" checked={mod.wallRo ?? false} onChange={event => set({ wallRo: event.target.checked })} />
      Wall RO Unit
    </label>}
      {!mod.importMeshGeometry && panels.length > 0 && <div className="mb-3 space-y-2">
        {(pickedPanel || choosingPanel) && <Field label="Select panel">
          <select className="ws-input w-full" value={pickedPanel?.id ?? ''} onChange={event => {
            const panel = panels.find(part => part.id === event.target.value);
            setChoosingPanel(false);
            useWorkspaceStore.getState().select(panel?.frontKey
              ? { kind: 'module-door-leaf', parentId: roomId, id: panel.frontKey }
              : { kind: panel ? 'module-panel' : 'module', parentId: roomId, id: panel?.id ?? moduleId });
          }}>
            <option value="">Whole module</option>
            {panels.map(panel => <option key={panel.id} value={panel.id}>
              {panel.name}{hiddenPanels[moduleId + ':' + panel.id] ? ' (hidden)' : ''}
            </option>)}
          </select>
        </Field>}
        {!pickedPanel && <p className="text-[11px] text-[color:var(--muted-foreground)]">Changes apply to the current cabinet panels.</p>}
        {pickedPanel && <div className="flex items-center justify-between gap-2 text-[11px]">
          <span>Material · {pickedPanel.material}</span>
          <button type="button" className="ws-input text-xs" onClick={() => {
            const key = moduleId + ':' + pickedPanel.id;
            useWorkspaceStore.getState().setModulePanelHidden(key, !hiddenPanels[key]);
          }}>{hiddenPanels[moduleId + ':' + pickedPanel.id] ? 'Show panel' : 'Hide panel'}</button>
        </div>}
        {materialFields}
        {pickedPanel && <details className="rounded border p-2 text-xs" onToggle={e => setAppearanceOpen(e.currentTarget.open)}>
          <summary className="cursor-pointer">Render appearance</summary>
          {(pickedPanel.panelMaterials?.outer || pickedPanel.panelMaterials?.inner) && <Field label="Matching laminate scope">
            <select aria-label="Matching laminate scope" className="ws-input" value={laminateScope} onChange={event => setLaminateScope(event.target.value)}>
              <option value="cabinet">This cabinet</option>
              <option value="room">This room</option>
            </select>
          </Field>}
          {(panelInnerFace(pickedPanel.role, pickedPanel.boxSize) === undefined ? ['outer'] as const : ['outer', 'inner'] as const)
            .map(side => {
              const key = panelFinishKey(pickedPanel);
              const label = side === 'outer' ? 'Outer face sheen' : 'Inner face sheen';
              const finish = pickedPanel.panelMaterials?.[side];
              const sheen = mod.panelSheen?.[key]?.[side];
              const sample = mod.panelSamples?.[key]?.[side];
              const sampleLabel = side === 'outer' ? 'Outer' : 'Inner';
              const setSample = (value?: LaminateSample) => {
                const samples = { ...mod.panelSamples };
                const pair = { ...samples[key] };
                if (value) pair[side] = value;
                else delete pair[side];
                if (pair.outer || pair.inner) samples[key] = pair;
                else delete samples[key];
                set({ panelSamples: samples });
              };
              return <div key={side} className="space-y-1">
                <PanelSampleSize finishId={finish?.id} open={appearanceOpen} sample={sample} onChange={setSample}
                  side={sampleLabel} panel={pickedPanel}
                  grainMatch={side === 'outer' && finish && pickedPanel.frontKey ? {
                    label: laminateScope === 'room' ? 'Match grain across room fronts' : 'Match grain across cabinet fronts',
                    apply: source => {
                      if (laminateScope === 'room') {
                        const count = useDesignStore.getState().matchRoomFrontGrain(roomId, moduleId, pickedPanel.id, source);
                        toast(count ? `Updated grain on ${count} matching fronts.` : 'No matching fronts need alignment.');
                        return;
                      }
                      const match = matchFrontGrain(panels, pickedPanel, mod.panelSamples, source);
                      if (!match) { toast('No matching fronts in this cabinet.'); return; }
                      if (match.changed || !sample) {
                        match.samples[key] = { ...match.samples[key], outer: source };
                        set({ panelSamples: match.samples });
                      }
                      toast.success(match.changed ? `Matched grain on ${match.matches + 1} cabinet fronts.` : 'Cabinet fronts already aligned.');
                    },
                  } : undefined} />
                {sample && <div className="space-y-1">
                  {finish && <button type="button" className="ws-input text-xs"
                    title="Apply only the width and height to matching unscaled faces throughout this design."
                    onClick={() => {
                      const count = useDesignStore.getState().fillLaminateSampleSizes(finish.id, side, sample);
                      toast(count ? `Applied sample size to ${count} matching ${side} faces.` : 'No matching faces need a sample size.');
                    }}>Fill missing {sampleLabel.toLowerCase()} sample sizes in design</button>}
                  <NumberField label={sampleLabel + ' pattern rotation'} value={sample.rotationDeg} unit="°" min={-360} max={360} onChange={rotationDeg => setSample({ ...sample, rotationDeg })} />
                  <NumberField label={sampleLabel + ' pattern offset X'} value={sample.offsetXmm} precision={2} onChange={offsetXmm => setSample({ ...sample, offsetXmm })} />
                  <NumberField label={sampleLabel + ' pattern offset Y'} value={sample.offsetYmm} precision={2} onChange={offsetYmm => setSample({ ...sample, offsetYmm })} />
                </div>}
                <Field label={label}>
                  <select aria-label={label} className="ws-input" value={sheen ?? ''} onChange={event => {
                    const value = PanelSheenSchema.optional().parse(event.target.value || undefined);
                    set({ panelSheen: { ...mod.panelSheen, [key]: { ...mod.panelSheen?.[key], [side]: value } } });
                  }}>
                    <option value="">{defaultPanelSheenLabel(finish)}</option>
                    <option value="matte">Matte</option>
                    <option value="low-sheen">Low sheen</option>
                    <option value="satin">Satin</option>
                    <option value="suede-hpl">Suede HPL (approximate)</option>
                    <option value="gloss">Gloss</option>
                    <option value="filled-pore-gloss">Filled-pore gloss</option>
                    <option value="open-pore-gloss">Open-pore gloss</option>
                  </select>
                </Field>
                {sheen && finish && <button type="button" className="ws-input text-xs"
                  title={finish.name}
                  onClick={() => {
                    const count = applyLaminateSheen(roomId, finish.id, side, sheen, laminateScope === 'cabinet' ? moduleId : undefined);
                    toast.success(count ? `Updated sheen on ${count} matching ${side} faces.` : 'Matching faces already use this sheen.');
                  }}>
                  Apply {side} sheen to matching laminate
                </button>}
              </div>;
            })}
        </details>}
        {pickedPanel?.panelMaterials?.inner && pickedPanel.panelMaterials.outer && pickedPanel.panelMaterials.edgeBandCode && <div className="space-y-1 text-xs">
          <label className="block">Fill missing finishes on {pickedPanel.frontKey ? 'fronts' : 'body panels'}
            <select className="ws-input w-full" value={finishScope} onChange={e => setFinishScope(e.target.value)}>
              <option value="cabinet">This cabinet</option><option value="room">This room</option><option value="design">Entire design</option>
            </select>
          </label>
          <button type="button" className="ws-input" onClick={fillMissingFinishes}>Apply missing finishes</button>
        </div>}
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
              onChange={(value) => {
                const faceLocalMaterialIds = { ...mod.faceLocalMaterialIds };
                delete faceLocalMaterialIds[face];
                set({
                  faceLocalMaterialIds,
                  faceLaminate: { ...mod.faceLaminate, [face]: undefined },
                  faceFinish: {
                    ...(mod.faceFinish ?? {}),
                    [face]: value || undefined,
                  },
                });
              }}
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
