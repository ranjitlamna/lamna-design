import { useQuery, useQueryClient } from '@tanstack/react-query';
import { designApi } from '../../../lib/api';
import { SharedMetalProfileEditor, type SharedMetalProfile } from './SharedMetalProfileEditor';
import { useState } from 'react';
import type { Module } from '@lamna/types';
import {
  bottleTemplate, componentFittingIssue, componentFittingOptions, drawerBayClearHeight, drawerSystemFamilies, drawerCavityDepth, fittingRef, resolveDrawerSystem, wireBottleSku, wireBottleSource,
} from '@lamna/parametric';

export function ComponentFittingPicker({ module, onChange }: { module: Module; onChange: (patch: Partial<Module>) => void }) {
  const isTandemBase = module.catalogItemId?.includes('ktandem-base-') ?? false;
  const queryClient = useQueryClient();
  const [editingProfile, setEditingProfile] = useState(false);
  const shared = useQuery({
    queryKey: ['platform-metal-drawer-profiles'], enabled: isTandemBase,
    queryFn: async () => (await designApi.get<{ items: SharedMetalProfile[] }>('/catalog/metal-drawer-profiles')).data.items ?? [],
  });
  const snapshots = (module.catalogAccessoryRefs ?? []).flatMap(ref =>
    ref.catalogItemId.startsWith('metal-profile-') && ref.metalDrawerProfile &&
    !shared.data?.some(item => item.id === ref.catalogItemId)
      ? [{ id: ref.catalogItemId, profile: ref.metalDrawerProfile }] : []);
  const options = componentFittingOptions(module, [...(shared.data ?? []), ...snapshots]);
  const fittingKey = (option: (typeof options)[number]) => option.id?.startsWith('metal-profile-') ? option.id : option.sku;
  const bottle = bottleTemplate(module.catalogItemId);
  const [candidate, setCandidate] = useState('');
  const active = module.catalogAccessoryRefs?.find(ref => options.some(option => (option.id ? option.id === ref.catalogItemId : option.sku === ref.hardwareSku)));
  const selected = options.find(option => candidate ? fittingKey(option) === candidate :
    option.id ? option.id === active?.catalogItemId : option.sku === active?.hardwareSku);
  const issue = componentFittingIssue(module, selected?.sku, selected?.profile);
  const applied = selected && (selected.id ? selected.id === active?.catalogItemId : selected.sku === active?.hardwareSku);
  const automaticFamily = drawerSystemFamilies.find(family => family.id === module.materialRule?.tandemSku);
  const automatic = module.catalogAccessoryRefs?.find(ref => ref.role === 'tandem-box' && ref.fittingFamily);
  const resolved = automatic && resolveDrawerSystem(module, automatic.fittingFamily!);
  if (!options.length && !bottle) return null;

  return <div className="mb-3 space-y-2 rounded-md border border-[color:var(--border)] p-2">
    <h4 className="text-xs font-semibold">Component fittings</h4>
    {isTandemBase && automaticFamily && (automatic && resolved
      ? <div className="text-xs">
        <p>{resolved.profile?.name ?? automaticFamily.label + ' · ' + resolved.length + ' mm'}
          {resolved.catalogue && ' · H' + resolved.catalogue.height} · {automatic.hardwareSku}</p>
        {resolved.catalogue && <a href={resolved.catalogue.source} target="_blank" rel="noreferrer" className="underline">Manufacturer catalogue</a>}
      </div>
      : !module.catalogAccessoryRefs?.some(ref => ref.role === 'tandem-box') &&
        <p className="text-xs text-amber-700">No supported {automaticFamily.label} kit fits. Each drawer has {drawerBayClearHeight(module).toFixed(1)} mm clear height and {drawerCavityDepth(module)} mm clear depth before the 40 mm allowance.</p>)}
    {bottle === 'wire' && <p className="text-xs">
      {wireBottleSku(module.width) ?? 'No matching wire basket'} · Ebco two-tier set
      {' · '}<a href={wireBottleSource} target="_blank" rel="noreferrer" className="underline">Manufacturer range</a>
    </p>}
    {options.length > 0 && <>
      <label className="block text-xs tray-wide-field">Fitting
        <select aria-label="Fitting" className="ws-input mt-1 w-full" value={selected ? fittingKey(selected) : ''} onChange={event => setCandidate(event.target.value)}>
          <option value="">Choose fitting</option>
          {options.map(option => <option key={fittingKey(option)} value={fittingKey(option)}>{option.label}</option>)}
        </select>
      </label>
      {selected && <div className="flex items-center gap-2 text-xs">
        <button type="button" className="ws-input" disabled={Boolean(issue) || applied} onClick={() => {
          const roles = ['runner', 'slide', 'tandem-box', 'corner-pullout', 'narrow-tandem'];
          const remaining = (module.catalogAccessoryRefs ?? []).filter(ref => !roles.includes(ref.role ?? ''));
          const reference = fittingRef(selected.sku, selected.role,
            selected.role === 'corner-pullout' || selected.role === 'narrow-tandem' ? 1 : module.drawers, selected.id);
          onChange({ catalogAccessoryRefs: [...remaining, { ...reference, metalDrawerProfile: selected.profile }] });
        }}>{applied ? 'Fitting applied' : 'Apply fitting'}</button>
        <a href={selected.source} target="_blank" rel="noreferrer" className="underline">Manufacturer planning data</a>
      </div>}
    </>}
    {selected?.profile && <details className="text-xs">
      <summary>Fitting dimensions and mounting notes</summary>
      <p>Bottom: inside width minus {selected.profile.bottomDeduction} mm × {selected.profile.bottomLength} mm.</p>
      <p>Back: inside width minus {selected.profile.backDeduction} mm × {selected.profile.backHeight} mm. Both panels are {selected.profile.thickness} mm thick.</p>
      <p className="whitespace-pre-wrap">{selected.profile.mounting}</p>
      {selected.profile.mountingSource && <a href={selected.profile.mountingSource} target="_blank" rel="noreferrer" className="underline">Manufacturer mounting drawing</a>}
      {Boolean(selected.profile.holes?.length) && <ul className="list-disc pl-4">
        {selected.profile.holes?.map((hole, index) => <li key={index}>
          {hole.panel}, {hole.face} face · X {hole.x}, Y {hole.y}, Ø {hole.diameter}, depth {hole.depth} mm · {hole.datum}
        </li>)}
      </ul>}
      {selected.profile.modelSource && <a href={selected.profile.modelSource} target="_blank" rel="noreferrer" className="underline">Manufacturer CAD reference</a>}
      <p>Planning cuts only. Factory issue needs physical fit and drilling validation.</p>
    </details>}
    {isTandemBase && (editingProfile ? <SharedMetalProfileEditor onClose={() => setEditingProfile(false)} onSaved={item => {
      queryClient.setQueryData<SharedMetalProfile[]>(['platform-metal-drawer-profiles'], prior =>
        [...(prior ?? []).filter(existing => existing.id !== item.id), item]);
      setEditingProfile(false);
      setCandidate(item.id);
    }} /> : <button type="button" className="ws-input text-xs" onClick={() => setEditingProfile(true)}>Add shared drawer profile</button>)}
    {bottle === 'tandem' && !issue && <p className="text-xs text-amber-700">Planning fit only. The installation and panel cutting sheet is required for issue.</p>}
    {issue && <p role="status" className="text-xs text-amber-700">{issue}</p>}
  </div>;
}
