import { useId, useState, type ReactNode } from 'react';
import { PencilSquareIcon } from '@heroicons/react/24/outline';
import { useQueryClient } from '@tanstack/react-query';
import { EDGE_BAND_THICKNESSES_MM, type Module, type PanelMaterials } from '@lamna/types';
import { LaminatePicker, LaminateSummary } from '../../projects/ProjectSettingsPage';
import { projectSettingsUrl, useDesignProjectSettingsId, useProjectSettings } from '../../../hooks/useProjectSettings';
import { useDesign } from '../../../hooks/useDesigns';
import { designApi } from '../../../lib/api';
import { useOptionalDesignId } from '../dock/DesignContext';

type LaminateSide = 'inner' | 'outer';
type Finish = NonNullable<PanelMaterials[LaminateSide]>;
type MaterialTarget = { id: string; name: string; materials?: PanelMaterials; shutter: boolean };
type ChangeLaminate = (side: LaminateSide, finish: Finish | null, panelIds?: readonly string[]) => void;

function MixedFinishEditor({ targets, side, finish, onChange }: {
  targets: MaterialTarget[];
  side: LaminateSide;
  finish?: Finish;
  onChange: ChangeLaminate;
}) {
  const [open, setOpen] = useState(false);
  const [panelId, setPanelId] = useState('');
  const allPanels = panelId === 'all-matching-panels';
  const selected = targets.find(panel => panel.id === panelId) ?? (targets.length === 1 ? targets[0] : undefined);
  const affectedIds = allPanels ? targets.map(panel => panel.id) : selected ? [selected.id] : [];
  return <>
    <button type="button" aria-expanded={open} aria-label="Edit panel finish" title="Edit panel finish"
      className="absolute right-2 top-2 grid size-7 place-items-center rounded hover:bg-[color:var(--muted)] focus-visible:outline-2 focus-visible:outline-[color:var(--primary)]"
      onClick={() => setOpen(value => !value)}>
      <PencilSquareIcon aria-hidden className="size-4" />
    </button>
    {open && <div className="mt-2 space-y-2">
      {targets.length > 1 ? <div className="grid grid-cols-[minmax(0,1fr)_minmax(0,1.25fr)] items-center gap-2">
        <span>Panel to edit</span>
        <select aria-label="Panel to edit" className="ws-input w-full min-w-0" value={allPanels ? panelId : selected?.id ?? ''}
          onChange={event => setPanelId(event.target.value)}>
          <option value="">Choose a panel</option>
          <option value="all-matching-panels">All {targets.length} panels with this finish</option>
          {targets.map(panel => <option key={panel.id} value={panel.id}>{panel.name}</option>)}
        </select>
      </div> : <p>{selected?.name}</p>}
      {affectedIds.length > 0 && <LaminatePicker key={panelId} label={'New ' + side + ' laminate'}
        purpose={side === 'outer' ? 'external' : 'internal'} value={finish} hideLabel showPhotos
        placeholder="Search by name or code" onChange={replacement => {
          onChange(side, replacement, affectedIds);
          setOpen(false);
          setPanelId('');
        }} />}
    </div>}
  </>;
}

const exposureSides = ['left', 'right', 'top', 'bottom'] as const;
type Exposure = NonNullable<Module['edgeBanding']>['exposed'];

export function PanelMaterialsFields({ scope, cores, targets, moduleLaminates, exposed, onExposureChange,
  onEdgeModeChange, onContrastChange, onLaminateChange, onEdgeBandChange, onEdgeThicknessChange }: {
  scope: 'Cabinet materials' | 'Panel materials';
  cores: ReactNode;
  targets: readonly MaterialTarget[];
  moduleLaminates: readonly Finish[];
  exposed: Exposure;
  onExposureChange: (exposed: Exposure) => void;
  onEdgeModeChange: (mode: 'matching' | 'contrast') => void;
  onContrastChange: (finish: Finish | undefined) => void;
  onLaminateChange: ChangeLaminate;
  onEdgeBandChange: (code: string | null) => void;
  onEdgeThicknessChange: (thickness: PanelMaterials['edgeBandThicknessMm']) => void;
}) {
  const designId = useOptionalDesignId();
  const project = useDesign(designId).data?.projectId;
  const projectId = useDesignProjectSettingsId(designId, project);
  const settings = useProjectSettings(projectId);
  const cache = useQueryClient();
  const [code, setCode] = useState('');
  const [error, setError] = useState('');
  const [saving, setSaving] = useState(false);
  const finishRuleLabelId = useId();
  const panels = targets.map(target => target.materials);
  const [first] = panels;
  const mode = first?.edgeBandMode ?? 'matching';
  const mixedMode = panels.some(panel => (panel?.edgeBandMode ?? 'matching') !== mode);
  const contrastId = first?.edgeBandContrast?.id;
  const mixedContrast = panels.some(panel => panel?.edgeBandContrast?.id !== contrastId);
  const edgeCode = first?.edgeBandCode ?? '';
  const mixedEdge = panels.some(panel => (panel?.edgeBandCode ?? '') !== edgeCode);
  const thickness = first?.edgeBandThicknessMm;
  const mixedThickness = panels.some(panel => panel?.edgeBandThicknessMm !== thickness);
  const match = first?.outer ?? first?.inner;
  const canLinkBand = !!projectId && !!match &&
    panels.every(panel => (panel?.outer ?? panel?.inner)?.id === match.id);
  const bands = settings.data?.bands?.filter(band =>
    panels.every(panel => panel?.outer?.id === band.laminate.id || panel?.inner?.id === band.laminate.id)) ?? [];
  const validCode = /^[A-Z0-9-]{1,24}$/.test(code.trim());

  const saveBand = async () => {
    if (!projectId || !match || !canLinkBand || !validCode) return;
    setSaving(true);
    setError('');
    try {
      const response = await designApi.post(projectSettingsUrl(projectId) + '/bands', { code: code.trim(), laminate: match });
      cache.setQueryData(['project-design-settings', projectId], response.data);
      onEdgeBandChange(code.trim());
      setCode('');
    } catch {
      setError('Could not save the code. Check whether it already belongs to another laminate.');
    } finally {
      setSaving(false);
    }
  };

  return <fieldset aria-label={scope} className="min-w-0 space-y-3 text-xs" disabled={saving}>
    <fieldset className="min-w-0 rounded border p-2">
      <legend className="font-semibold">Core material</legend>
      {cores}
    </fieldset>
    {(['outer', 'inner'] as const).map(side => {
      const label = side === 'outer' ? 'Outer laminate' : 'Inner laminate';
      const finish = first?.[side];
      const mixed = panels.some(panel => panel?.[side]?.id !== finish?.id);
      const finishes = new Map<number | undefined, { finish?: Finish; shutters: number; panels: number; targets: MaterialTarget[] }>();
      if (mixed) for (const target of targets) {
        const laminate = target.materials?.[side] ?? undefined;
        const row = finishes.get(laminate?.id) ?? { finish: laminate, shutters: 0, panels: 0, targets: [] };
        if (target.shutter) row.shutters++;
        else row.panels++;
        row.targets.push(target);
        finishes.set(laminate?.id, row);
      }
      return <fieldset key={side} className="min-w-0 rounded border p-2">
        <legend className="font-semibold">{label}</legend>
        <LaminatePicker purpose={side === 'outer' ? 'external' : 'internal'} label={label}
          value={mixed ? undefined : finish} hideLabel showPhotos
          placeholder={mixed ? 'Mixed · search by name or code' : 'Search by name or code'}
          onChange={selection => onLaminateChange(side, selection)} />
        {mixed && <ul aria-label={label + ' in use'} className="mt-2 space-y-2">
          {Array.from(finishes.values()).map(row => {
              const panelInfo = [
                row.shutters ? row.shutters + (row.shutters === 1 ? ' shutter' : ' shutters') : '',
                row.panels ? row.panels + (row.panels === 1 ? ' other panel' : ' other panels') : '',
              ].filter(Boolean).join(' · ');
              return <li key={row.finish?.id ?? 'none'} className="relative rounded border border-[color:var(--border)] p-2">
                <div className="min-h-9 pr-9">
                  {row.finish ? <LaminateSummary finish={row.finish} panelInfo={panelInfo} /> : (
                    <div className="leading-4">
                      <p>No laminate selected</p>
                      <p className="text-[11px] text-[color:var(--muted-foreground)]">{panelInfo}</p>
                    </div>
                  )}
                </div>
                <MixedFinishEditor targets={row.targets} side={side} finish={row.finish} onChange={onLaminateChange} />
              </li>;
          })}
        </ul>}
      </fieldset>;
    })}
    {scope === 'Panel materials' && <fieldset className="min-w-0 space-y-2 rounded border p-2">
      <legend className="font-semibold">Edge banding</legend>
      <div>
        <span id={finishRuleLabelId} className="block">Finish rule</span>
        <select aria-labelledby={finishRuleLabelId} className="ws-input w-full" value={mixedMode ? '' : mode}
          onChange={event => onEdgeModeChange(event.target.value === 'contrast' ? 'contrast' : 'matching')}>
          {mixedMode && <option value="" disabled>Mixed finish rules</option>}
          <option value="matching">Matching</option>
          <option value="contrast">Contrast</option>
        </select>
      </div>
      {!mixedMode && mode === 'contrast' && <label className="block">Contrast laminate
        <select className="ws-input w-full" value={mixedContrast ? '__mixed__' : contrastId ?? ''}
          onChange={event => onContrastChange(moduleLaminates.find(finish => String(finish.id) === event.target.value))}>
          {mixedContrast && <option value="__mixed__" disabled>Mixed contrast laminates</option>}
          <option value="">Automatic</option>
          {contrastId && !moduleLaminates.some(finish => finish.id === contrastId)
            && <option value={contrastId}>{first?.edgeBandContrast?.name} (previous selection)</option>}
          {moduleLaminates.map(finish => <option key={finish.id} value={finish.id}>{finish.name}</option>)}
        </select>
      </label>}
      <fieldset className="flex flex-wrap gap-x-3 gap-y-1">
        <legend className="mb-1">Cabinet exposed sides</legend>
        {exposureSides.map(side => <label key={side} className="flex items-center gap-1 capitalize">
          <input type="checkbox" checked={exposed.includes(side)}
            onChange={event => onExposureChange(event.target.checked ? [...exposed, side] : exposed.filter(value => value !== side))} />
          {side}
        </label>)}
      </fieldset>
      {!mixedMode && mode === 'contrast' && contrastId && !mixedContrast
        && !settings.isLoading && !settings.data?.bands?.some(band => band.laminate.id === contrastId)
        && <p className="text-[color:var(--muted-foreground)]">Link this laminate to a project edge band before sending it to production.</p>}
      <select aria-label="Edge banding thickness" className="ws-input w-full"
        value={mixedThickness ? '__mixed__' : thickness ?? ''}
        onChange={event => {
          const choice = EDGE_BAND_THICKNESSES_MM.find(value => String(value) === event.target.value);
          onEdgeThicknessChange(choice);
        }}>
        {mixedThickness && <option value="__mixed__" disabled>Mixed thicknesses</option>}
        <option value="">Automatic thickness</option>
        {EDGE_BAND_THICKNESSES_MM.map(value => <option key={value} value={value}>{value} mm</option>)}
      </select>
      <details>
        <summary className="cursor-pointer text-[color:var(--muted-foreground)]">Project edge band code</summary>
        <select aria-label="Edge banding" className="ws-input w-full"
          value={mixedEdge ? '__mixed__' : edgeCode}
          onChange={event => onEdgeBandChange(event.target.value || null)}>
          {mixedEdge && <option value="__mixed__" disabled>Multiple edge bands</option>}
          <option value="">None</option>
          {!mixedEdge && edgeCode && !bands.some(band => band.code === edgeCode) && <option>{edgeCode}</option>}
          {bands.map(band => <option key={band.code} value={band.code}>{band.code} · {band.laminate.name}</option>)}
        </select>
        {canLinkBand && <details>
          <summary className="cursor-pointer text-[color:var(--muted-foreground)]">Link a project edge band</summary>
          <div className="mt-2 flex items-center gap-2">
            <input aria-label="New project edge-band code" className="ws-input min-w-0 flex-1" placeholder="C1 or IN"
              maxLength={24} value={code} onChange={event => setCode(event.target.value.toUpperCase())} />
            <button type="button" className="ws-input w-auto shrink-0" disabled={!validCode} onClick={() => void saveBand()}>Link code</button>
          </div>
          {error && <p role="alert">{error}</p>}
        </details>}
      </details>
    </fieldset>}
  </fieldset>;
}
