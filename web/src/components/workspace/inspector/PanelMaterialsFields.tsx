import { useState, type ReactNode } from 'react';
import { useQueryClient } from '@tanstack/react-query';
import type { PanelMaterials } from '@lamna/types';
import { LaminatePicker } from '../../projects/ProjectSettingsPage';
import { projectSettingsUrl, useDesignProjectSettingsId, useProjectSettings } from '../../../hooks/useProjectSettings';
import { useDesign } from '../../../hooks/useDesigns';
import { designApi } from '../../../lib/api';
import { useOptionalDesignId } from '../dock/DesignContext';

type LaminateSide = 'inner' | 'outer';
type Finish = NonNullable<PanelMaterials[LaminateSide]>;

export function PanelMaterialsFields({ scope, cores, panels, onLaminateChange, onEdgeBandChange }: {
  scope: 'Cabinet materials' | 'Panel materials';
  cores: ReactNode;
  panels: readonly (PanelMaterials | undefined)[];
  onLaminateChange: (side: LaminateSide, finish: Finish | null) => void;
  onEdgeBandChange: (code: string | null) => void;
}) {
  const designId = useOptionalDesignId();
  const project = useDesign(designId).data?.projectId;
  const projectId = useDesignProjectSettingsId(designId, project);
  const settings = useProjectSettings(projectId);
  const cache = useQueryClient();
  const [code, setCode] = useState('');
  const [error, setError] = useState('');
  const [saving, setSaving] = useState(false);
  const [first] = panels;
  const edgeCode = first?.edgeBandCode ?? '';
  const mixedEdge = panels.some(panel => (panel?.edgeBandCode ?? '') !== edgeCode);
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
      return <fieldset key={side} className="min-w-0 rounded border p-2">
        <legend className="font-semibold">{label}</legend>
        <LaminatePicker purpose={side === 'outer' ? 'external' : 'internal'} label={label}
          value={mixed ? undefined : finish} hideLabel
          placeholder={mixed ? 'Mixed · search by name or code' : 'Search by name or code'}
          onChange={selection => onLaminateChange(side, selection)} />
      </fieldset>;
    })}
    <fieldset className="min-w-0 space-y-2 rounded border p-2">
      <legend className="font-semibold">Edge banding</legend>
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
    </fieldset>
  </fieldset>;
}
