import { useState } from 'react';
import { useQueryClient } from '@tanstack/react-query';
import { CARCASE_CORE_OPTIONS, SHUTTER_CORE_OPTIONS, type PanelMaterials } from '@lamna/types';
import { FactoryBoardSetup } from '../../projects/FactoryBoardSetup';
import { FactoryTapeMappings } from '../../projects/FactoryTapeMappings';
import { LaminatePicker } from '../../projects/ProjectSettingsPage';
import { projectSettingsUrl, useDesignProjectSettingsId, useProjectSettings } from '../../../hooks/useProjectSettings';
import { useDesign } from '../../../hooks/useDesigns';
import { designApi } from '../../../lib/api';
import { useOptionalDesignId } from '../dock/DesignContext';

export function PanelMaterialsFields({ value, thickness, isShutter, onChange }: {
  value: PanelMaterials;
  thickness: number;
  isShutter: boolean;
  onChange: (patch: PanelMaterials) => void;
}) {
  const designId = useOptionalDesignId();
  const project = useDesign(designId).data?.projectId;
  const projectId = useDesignProjectSettingsId(designId, project);
  const settings = useProjectSettings(projectId);
  const cache = useQueryClient();
  const [code, setCode] = useState('');
  const [error, setError] = useState('');
  const [saving, setSaving] = useState(false);
  const match = value.outer ?? value.inner;
  const coreOptions = isShutter ? SHUTTER_CORE_OPTIONS : CARCASE_CORE_OPTIONS;
  const bands = settings.data?.bands.filter(band => band.laminate.id === value.outer?.id || band.laminate.id === value.inner?.id) ?? [];
  const selectedBand = bands.find(band => band.code === value.edgeBandCode);
  const saveBand = async () => {
    if (!projectId || !match || !/^[A-Z0-9-]{1,24}$/.test(code.trim())) return;
    setSaving(true);
    setError('');
    try {
      const response = await designApi.post(projectSettingsUrl(projectId) + '/bands', { code, laminate: match });
      cache.setQueryData(['project-design-settings', projectId], response.data);
      onChange({ edgeBandCode: code.trim() });
      setCode('');
    } catch {
      setError('Could not save the code. Check whether it already belongs to another laminate.');
    } finally {
      setSaving(false);
    }
  };

  return <fieldset className="space-y-2 rounded border p-2 text-xs" disabled={saving}>
    <legend>Panel materials</legend>
    <label className="block tray-wide-field">Core material
      <select className="ws-input w-full" value={value.core ?? ''} onChange={event => onChange({ core: event.target.value || undefined })}>
        <option value="">Use cabinet core</option>
        {value.core && !coreOptions.some(core => core === value.core) && <option>{value.core}</option>}
        {coreOptions.map(core => <option key={core}>{core}</option>)}
      </select>
    </label>
    <LaminatePicker purpose="external" label="Outer laminate" value={value.outer} onChange={outer => onChange({ outer, edgeBandCode: settings.data?.bands.find(band => band.laminate.id === (outer ?? value.inner)?.id)?.code ?? null })} />
    <LaminatePicker purpose="internal" label="Inner laminate" value={value.inner} onChange={inner => onChange({ inner, edgeBandCode: value.outer ? value.edgeBandCode : settings.data?.bands.find(band => band.laminate.id === inner?.id)?.code ?? null })} />
    <label className="block tray-wide-field">Edge banding
      <select aria-label="Edge banding" className="ws-input w-full" value={value.edgeBandCode ?? ''} onChange={event => onChange({ edgeBandCode: event.target.value || null })}>
        <option value="">None</option>
        {value.edgeBandCode && !bands.some(band => band.code === value.edgeBandCode) && <option>{value.edgeBandCode}</option>}
        {bands.map(band => <option key={band.code} value={band.code}>{band.code} · {band.laminate.name}</option>)}
      </select>
    </label>
    {projectId && match && <div className="flex gap-2">
      <input aria-label="New project edge-band code" className="ws-input min-w-0 flex-1" placeholder="C1 or IN" maxLength={24} value={code} onChange={event => setCode(event.target.value.toUpperCase())} />
      <button type="button" className="ws-input" disabled={!/^[A-Z0-9-]{1,24}$/.test(code.trim())} onClick={() => void saveBand()}>Link code</button>
    </div>}
    {projectId && selectedBand && <FactoryTapeMappings projectId={projectId} bands={[selectedBand]} />}
    {projectId && <FactoryBoardSetup projectId={projectId} value={value} thickness={thickness} />}
    {error && <p role="alert">{error}</p>}
  </fieldset>;
}
