import { useMemo, useState, type ReactNode } from 'react';
import { LIGHT_DEFAULTS, drawingUnitNumbers, furnitureLampSettings, panelEdgeBandSurface, panelFinishKey, panelInnerFace, panelsOf, placedFurnitureModel, OAK_FRONT_FINISHES, oakFrontFinish, WALNUT_VENEER_FINISHES, walnutVeneerFinish } from '@lamna/parametric';
import { EdgeBandSheenSchema, PanelSheenSchema, type Space } from '@lamna/types';
import { useDesignStore } from '../../stores/design.store';
import { moduleDisplayName } from '../../lib/moduleDisplayName';
import { renderFixtureName } from '../../lib/renderStillComparison';
import { defaultPanelSheenLabel } from '../../lib/panelSheenLabel';
import { ColorField, Field, NumberField } from './inspector/Field';
import { useDesign } from '../../hooks/useDesigns';
import { useDesignProjectSettingsId, useProjectSettings } from '../../hooks/useProjectSettings';

export function FixtureSpecification({ room, pick, setPick, children }: {
  room: Space;
  pick: string;
  setPick: (id: string) => void;
  children?: (id: string) => ReactNode;
}) {
  const fixtures = room.lights?.filter(light => !light.hidden) ?? [];
  const lamps = (room.decor ?? []).filter(item => furnitureLampSettings(item));
  const options = [...fixtures.map((light, i) => ({ id: 'fixture:' + light.id, name: renderFixtureName(light, i) })),
    ...lamps.map((item, i) => ({ id: 'lamp:' + item.id, name: (placedFurnitureModel(item)?.name ?? 'Lamp') + ' ' + (i + 1) }))];
  const id = options.find(o => o.id === pick)?.id ?? options[0]?.id;
  const light = fixtures.find(item => 'fixture:' + item.id === id);
  const decor = lamps.find(item => 'lamp:' + item.id === id);
  const lamp = decor && furnitureLampSettings(decor);
  const defaults = light?.iesPreset ? LIGHT_DEFAULTS[light.iesPreset] : undefined;
  const lumens = light?.lumens ?? lamp?.lumens ?? defaults?.lumens ?? 800;
  const kelvin = light?.kelvin ?? lamp?.kelvin ?? defaults?.kelvin ?? 3000;
  const rating = light?.catalogueRating ?? (decor && furnitureLampSettings({ ...decor, lamp: undefined }));
  const change = (patch: { on?: boolean; lumens?: number; kelvin?: number }) => {
    const store = useDesignStore.getState();
    if (store.workflowLocked) return;
    if (light) store.updateLight(room.id, light.id, patch);
    if (decor && lamp) store.updateDecor(room.id, decor.id, { lamp: { ...lamp, ...patch } });
  };
  if (!options.length) return <p>No fixtures in this room.</p>;
  return <div className="space-y-1">
    <label>Fixture<select aria-label="Room fixture" className="ws-input block w-full" value={id} onChange={e => setPick(e.target.value)}>
      {options.map(o => <option key={o.id} value={o.id}>{o.name}</option>)}
    </select></label>
    <label className="flex items-center gap-2 py-1">
      <input type="checkbox" checked={light ? light.on !== false : !!lamp?.on}
        onChange={e => change({ on: e.target.checked })} />
      Fixture on
    </label>
    <div key={id}>
      <NumberField label="Fixture luminous output" unit="lm" value={lumens} min={1} max={lamp ? 5000 : 50000} onChange={lumens => change({ lumens })} />
      <NumberField label="Fixture colour temperature" unit="K" value={kelvin} min={lamp ? 1800 : 1500} max={lamp ? 6500 : 8000} onChange={kelvin => change({ kelvin })} />
    </div>
    {rating && <button type="button" className="ws-btn" disabled={lumens === rating.lumens && kelvin === rating.kelvin}
      onClick={() => change({ lumens: rating.lumens, kelvin: rating.kelvin })}>Restore rated light output and colour</button>}
    {id && children?.(id)}
  </div>;
}

function CabinetFinish({ room, designId }: { room: Space; designId: string }) {
  const design = useDesign(designId);
  const projectId = useDesignProjectSettingsId(designId, design.data?.projectId);
  const settings = useProjectSettings(projectId);
  const [unitId, setUnitId] = useState('');
  const [partId, setPartId] = useState('');
  const units = room.modules.filter(m => !m.hidden && !m.excludedFromProduction && m.type !== 'massing' && !m.importMeshGeometry);
  const numbers = useMemo(() => drawingUnitNumbers(room), [room]);
  const unit = units.find(m => m.id === unitId) ?? units[0];
  const style = room.moduleStyles?.find(s => s.moduleId === unit?.id);
  const parts = useMemo(() => unit ? panelsOf(unit, undefined, { style }) : [], [unit, style]);
  const part = parts.find(p => p.id === partId) ?? parts.find(p => p.frontKey) ?? parts[0];
  if (!unit) return null;
  const key = part && panelFinishKey(part);
  const oak = part?.frontKey && !part.shutterFace && !part.localMaterialId &&
    !part.panelMaterials?.outer && !part.panelMaterials?.inner && (!style?.doorStyle || style.doorStyle === 'slab')
    ? oakFrontFinish(part.material) : undefined;
  const walnut = part && !part.frontKey && !part.localMaterialId && !part.panelMaterials?.outer && !part.panelMaterials?.inner
    ? walnutVeneerFinish(part.material) : undefined;
  const sides: Array<'outer' | 'inner' | 'edge'> = ['outer'];
  if (part && panelInnerFace(part.role, part.boxSize) !== undefined) sides.push('inner');
  const edge = part && panelEdgeBandSurface(part);
  const band = edge && settings.data?.bands.find(b => b.code === edge.code);
  if (band) sides.push('edge');
  const backingTint = unit.backPanelInnerTint ?? '#ffffff';
  const changeBackingTint = (tint: string) => {
    const store = useDesignStore.getState();
    if (store.workflowLocked || !/^#[0-9a-f]{6}$/i.test(tint)) return;
    const color = tint.toLowerCase();
    store.updateModule(room.id, unit.id, { backPanelInnerTint: color === '#ffffff' ? undefined : color });
  };
  return <div className="space-y-1">
    <label>Cabinet<select className="ws-input block w-full" value={unit.id} onChange={e => { setUnitId(e.target.value); setPartId(''); }}>
      {units.map(m => <option key={m.id} value={m.id}>Unit {numbers.get(m.id)} · {moduleDisplayName(m)}</option>)}
    </select></label>
    {part && key && <><label>Cabinet panel<select className="ws-input block w-full" value={part.id} onChange={e => setPartId(e.target.value)}>
      {parts.map(p => <option key={p.id} value={p.id}>{p.name}</option>)}
    </select></label>
    {oak && <label>Oak veneer finish
      <select aria-label="Oak veneer finish" className="ws-input block w-full" value={oak} onChange={event => {
        const store = useDesignStore.getState();
        if (store.workflowLocked) return;
        const material = event.target.value === 'longGrain' ? OAK_FRONT_FINISHES.longGrain : OAK_FRONT_FINISHES.standard;
        store.updateModule(room.id, unit.id, {
          panelFinishes: { ...unit.panelFinishes, [key]: { ...unit.panelFinishes?.[key], material } },
        });
      }}>
        <option value="standard">Natural oak</option>
        <option value="longGrain">Long grain oak veneer</option>
      </select>
    </label>}
    {walnut && <label>Walnut finish
      <select className="ws-input block w-full" value={walnut} onChange={event => {
        const store = useDesignStore.getState();
        if (store.workflowLocked) return;
        const material = event.target.value === 'smoked' ? WALNUT_VENEER_FINISHES.smoked : WALNUT_VENEER_FINISHES.natural;
        store.updateModule(room.id, unit.id, {
          panelFinishes: { ...unit.panelFinishes, [key]: { ...unit.panelFinishes?.[key], material } },
        });
      }}>
        <option value="natural">Natural walnut</option>
        <option value="smoked">Smoked walnut</option>
      </select>
    </label>}
    {key === 'back' && sides.includes('inner') && <div className="grid grid-cols-2 gap-2">
      <ColorField label="Backing colour filter" value={backingTint} onChange={changeBackingTint} />
      <Field label="Hex colour">
        <input key={backingTint} className="ws-input w-full" aria-label="Backing hex colour" defaultValue={backingTint}
          pattern="#[0-9A-Fa-f]{6}" maxLength={7} spellCheck={false}
          onBlur={(event) => {
            const input = event.currentTarget;
            if (input.validity.valid) changeBackingTint(input.value);
            else input.value = backingTint;
          }}
          onKeyDown={(event) => { if (event.key === 'Enter') event.currentTarget.blur(); }} />
      </Field>
    </div>}
    {sides.map(side => <label key={side} className="block">{side === 'edge' ? 'Edge band sheen' : side === 'outer' ? 'Outer finish sheen' : 'Inner finish sheen'}
      <select className="ws-input block w-full" value={unit.panelSheen?.[key]?.[side] ?? ''} onChange={e => {
        const store = useDesignStore.getState();
        if (store.workflowLocked) return;
        const all = { ...unit.panelSheen }, pair = { ...all[key] };
        if (e.target.value && side === 'edge') pair.edge = EdgeBandSheenSchema.parse(e.target.value);
        else if (e.target.value && side !== 'edge') pair[side] = PanelSheenSchema.parse(e.target.value);
        else delete pair[side];
        if (pair.outer || pair.inner || pair.edge) all[key] = pair;
        else delete all[key];
        store.updateModule(room.id, unit.id, { panelSheen: all });
      }}>
        <option value="">{side === 'edge' ? `Default tape finish · ${band?.code} · ${band?.laminate.name}` : (side === 'inner' && !part.panelMaterials?.inner ? 'Use outer finish' : defaultPanelSheenLabel(part.panelMaterials?.[side])) + ' · ' + (part.panelMaterials?.[side]?.name ?? part.material)}</option>
        <option value="matte">Matte</option>{side !== 'edge' && <option value="low-sheen">Low sheen</option>}<option value="satin">Satin</option>
        {side !== 'edge' && <option value="suede-hpl">Suede HPL (approximate)</option>}<option value="gloss">Gloss</option>
        {side !== 'edge' && <option value="filled-pore-gloss">Filled-pore gloss</option>}
        {side !== 'edge' && <option value="open-pore-gloss">Open-pore gloss</option>}
      </select>
    </label>)}
    {edge && !band && (design.isError || (projectId && settings.isError)
      ? <p role="status">Edge {edge.code}: project finish unavailable.</p>
      : design.isSuccess && (!projectId || settings.isSuccess)
        ? <p role="status">Edge {edge.code}: no project finish assigned. The render uses the panel finish.</p>
        : null)}</>}
  </div>;
}

export function RenderAppearanceControls({ room, locked, designId }: { room: Space; locked: boolean; designId: string }) {
  const [open, setOpen] = useState(false);
  return <details className="my-2 rounded border border-slate-200 p-2" onToggle={e => setOpen(e.currentTarget.open)}>
    <summary className="cursor-pointer text-xs font-medium">Cabinet finishes</summary>
    {open && <fieldset disabled={locked} className="mt-2 space-y-3 text-xs">
      <CabinetFinish room={room} designId={designId} />
    </fieldset>}
  </details>;
}
