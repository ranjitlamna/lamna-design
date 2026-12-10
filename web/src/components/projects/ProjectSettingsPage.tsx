import { Combobox, ComboboxButton, ComboboxInput, ComboboxOption, ComboboxOptions } from '@headlessui/react';
import { drawerSystemFamilies, hingeFamilies, runnerFamilies } from '@lamna/parametric';
import { Dialog } from '../ui/Dialog';
import { FactoryTapeMappings } from './FactoryTapeMappings';
import { useId, useState } from 'react';
import { ChevronDownIcon, MagnifyingGlassIcon } from '@heroicons/react/24/outline';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { toast } from 'sonner';
import { CARCASE_CORE_OPTIONS, DEFAULT_SHUTTER_CORE, SHUTTER_CORE_OPTIONS, defaultProjectCarcaseCore, ProjectSettingsSchema, type ProjectSettings } from '@lamna/types';
import { projectSettingsUrl, useProjectSettings } from '../../hooks/useProjectSettings';
import { lpLaminateSwatchUrl, useLpLaminateCatalogue, type LpLaminateFinish } from '../../hooks/useLamnaPlus';
import { designApi } from '../../lib/api';


function laminateDisplayName(name: string, brand?: string | null): string {
  const maker = brand?.trim();
  if (!maker) return name;
  const normalized = name.trim().toLowerCase();
  const prefix = maker.toLowerCase();
  const suffix = normalized.slice(prefix.length);
  return normalized.startsWith(prefix) && (!suffix || /^[\s:–—-]/.test(suffix)) ? name : maker + ' · ' + name;
}

function LaminatePhoto({ url, alt, preview = false }: { url?: string; alt: string; preview?: boolean }) {
  const [failed, setFailed] = useState(false);
  return url && !failed ? (
    <img
      src={url}
      alt={alt}
      loading={preview ? 'eager' : 'lazy'}
      onError={() => setFailed(true)}
      className={preview
        ? 'mt-2 h-28 w-full rounded border border-[color:var(--border)] bg-[color:var(--muted)] object-contain'
        : 'size-9 shrink-0 rounded border border-[color:var(--border)] bg-[color:var(--muted)] object-cover'}
    />
  ) : preview ? (
    <p className="mt-2 text-[11px] text-[color:var(--muted-foreground)]">Catalogue image unavailable</p>
  ) : <span aria-hidden className="size-9 shrink-0 rounded border border-[color:var(--border)] bg-[color:var(--muted)]" />;
}

function useCatalogueLaminate(id?: number) {
  return useQuery({
    queryKey: ['lp', 'laminate-by-id', id],
    enabled: !!id,
    staleTime: 60_000,
    queryFn: async ({ signal }) => {
      const { data } = await designApi.get<{ data: LpLaminateFinish[] }>('/lamnaplus/laminate-catalogue', {
        signal, params: { id, page: 1, pageSize: 1 },
      });
      return data.data.find(item => item.id === id) ?? null;
    },
  });
}

export function LaminateSummary({ finish, panelInfo }: { finish: { id: number; name: string }; panelInfo: string }) {
  const { data } = useCatalogueLaminate(finish.id);
  const url = data ? lpLaminateSwatchUrl(data) : undefined;
  const name = laminateDisplayName(finish.name, data?.brand);
  return <div className="flex min-w-0 items-center gap-2">
    <LaminatePhoto key={url ?? ''} url={url} alt="" />
    <div className="min-w-0 leading-4">
      <p className="truncate font-medium" title={name}>{name}</p>
      <p className="truncate text-[11px] text-[color:var(--muted-foreground)]" title={panelInfo}>{panelInfo}</p>
    </div>
  </div>;
}

export function LaminatePicker({ value, onChange, purpose, label, placeholder = 'None', hideLabel = false, showPhotos = false }: {
  value?: { id: number; name: string } | null;
  onChange: (value: Pick<LpLaminateFinish, 'id' | 'name'> | null) => void;
  purpose?: 'internal' | 'external';
  label: string;
  placeholder?: string;
  hideLabel?: boolean;
  showPhotos?: boolean;
}) {
  const inputId = useId();
  const [search, setSearch] = useState('');
  const catalogue = useLpLaminateCatalogue(search, true, purpose);
  const choices = catalogue.data?.data?.filter(item => !purpose || item.purpose === purpose) ?? [];
  const selectedId = value?.id;
  const visibleSelection = choices.find(item => item.id === selectedId);
  const selectedPhoto = useCatalogueLaminate(visibleSelection ? undefined : selectedId);
  const selected = visibleSelection ?? selectedPhoto.data;
  const selectedName = value ? laminateDisplayName(value.name, selected?.brand) : '';
  const previewUrl = selected ? lpLaminateSwatchUrl(selected) : undefined;
  const nameCounts = new Map<string, number>();
  for (const item of choices) {
    const name = item.name.trim().toLowerCase();
    nameCounts.set(name, (nameCounts.get(name) ?? 0) + 1);
  }
  const noFinish = { id: 0, name: 'None' };

  return <div className={hideLabel ? undefined : 'tray-control-row'}>
    <label htmlFor={inputId} className={hideLabel ? 'sr-only' : 'block'}>{label}</label>
    <Combobox value={value ?? noFinish} by="id" onClose={() => setSearch('')}
      onChange={item => {
        if (item) onChange(item.id ? { id: item.id, name: item.name } : null);
      }}>
      <div className="tray-control relative">
        {hideLabel && <MagnifyingGlassIcon aria-hidden className="pointer-events-none absolute left-2 top-1/2 size-3.5 -translate-y-1/2 text-[color:var(--muted-foreground)]" />}
        <ComboboxInput id={inputId} className="ws-input w-full" style={{ paddingInlineEnd: '2rem', paddingInlineStart: hideLabel ? '1.75rem' : undefined }} autoComplete="off"
          displayValue={(item: { id: number; name: string }) => item?.id ? selectedName : ''}
          placeholder={placeholder} onChange={event => setSearch(event.target.value)} />
        <ComboboxButton type="button" aria-label={'Browse ' + label.toLowerCase()}
          className="absolute inset-y-0 right-0 grid w-8 place-items-center">
          <ChevronDownIcon aria-hidden className="size-4" />
        </ComboboxButton>
      </div>
      <ComboboxOptions anchor="bottom start"
        className="z-[60] max-h-60 w-[var(--input-width)] overflow-y-auto rounded-lg border border-[#deddd2] bg-white p-1 text-sm text-slate-900 shadow-lg [--anchor-gap:4px]">
        <ComboboxOption value={noFinish} className="cursor-pointer rounded px-2 py-1.5 data-[focus]:bg-[#e8eee7] data-[selected]:font-semibold">
          {noFinish.name}
        </ComboboxOption>
        {choices.map(item => <ComboboxOption key={item.id} value={item}
          className="flex cursor-pointer items-center gap-2 rounded px-2 py-1.5 data-[focus]:bg-[#e8eee7] data-[selected]:font-semibold">
          {showPhotos && <LaminatePhoto url={lpLaminateSwatchUrl(item)} alt="" />}
          <span className="min-w-0 break-words">{laminateDisplayName(item.name, item.brand)}
          {(nameCounts.get(item.name.trim().toLowerCase()) ?? 0) > 1 && <span className="block text-xs text-slate-600">
            {[item.code, item.subcode || 'Finish unspecified', item.thickness == null ? null : item.thickness + ' mm']
              .filter(Boolean).join(' · ')}
          </span>}
          </span>
        </ComboboxOption>)}
        {catalogue.isPending && <p role="status" className="px-2 py-1.5">Loading finishes…</p>}
        {catalogue.isSuccess && !choices.length && <p role="status" className="px-2 py-1.5">No matching finishes</p>}
        {catalogue.isError && <p role="alert" className="px-2 py-1.5">LamnaPlus catalogue unavailable</p>}
        {(catalogue.data?.total ?? 0) > choices.length && <p className="px-2 py-1.5 text-xs text-slate-600">Type a brand or code to narrow the results.</p>}
      </ComboboxOptions>
    </Combobox>
    {showPhotos && selectedName && <p className="mt-1 break-words text-[11px] font-medium">{selectedName}</p>}
    {showPhotos && value && (
      !selected && selectedPhoto.isFetching
        ? <p className="mt-2 text-[11px] text-[color:var(--muted-foreground)]" role="status">Loading catalogue image…</p>
        : <LaminatePhoto key={value.id + ':' + (previewUrl ?? '')} url={previewUrl} alt={value.name + ' laminate swatch'} preview />
    )}
  </div>;
}
const orgSettingsUrl = '/projects/organization/design-settings';
const orgSettingsKey = ['organization-design-settings'];

const spaces = ['kitchen', 'bedroom', 'living', 'bath', 'dining', 'office', 'utility', 'outdoor', 'balcony', 'circulation', 'other'];
const spaceLabels: Record<string, string> = { living: 'Living room', bath: 'Bathroom', dining: 'Dining room' };

export function OrganizationSettingsDialog({ open, onClose }: { open: boolean; onClose: () => void }) {
  return open ? <DesignSettingsDialog onClose={onClose} /> : null;
}

export function ProjectSettingsDialog({ projectId, projectName, onClose }: {
  projectId: string; projectName: string; onClose: () => void;
}) {
  return <DesignSettingsDialog key={projectId} projectId={projectId} projectName={projectName} onClose={onClose} />;
}

function DesignSettingsDialog({ projectId, projectName, onClose }: {
  projectId?: string; projectName?: string; onClose: () => void;
}) {
  const formId = useId();
  const [saving, setSaving] = useState(false);
  const project = useProjectSettings(projectId);
  const organization = useQuery({
    queryKey: orgSettingsKey,
    enabled: !projectId,
    queryFn: async () => (await designApi.get<ProjectSettings>(orgSettingsUrl)).data,
  });
  const query = projectId ? project : organization;
  return <Dialog open onClose={onClose} size="xl" fitViewport
    eyebrow={projectName}
    title={projectId ? 'Project Settings' : 'Organization Design Defaults'}
    description={projectId
      ? 'New spaces in this project inherit these defaults. Choose outer laminates while designing.'
      : 'New projects start with these defaults. Each project keeps its own editable copy.'}
    footer={<>
      <button type="button" onClick={onClose} className="rounded-lg border px-3 py-2 text-sm font-medium hover:bg-slate-50">Done</button>
      <button type="submit" form={formId} disabled={!query.data || saving}
        className="rounded-lg bg-[#28534d] px-3 py-2 text-sm font-medium text-white hover:bg-[#1e403b] disabled:opacity-50">
        {saving ? 'Saving…' : projectId ? 'Save project settings' : 'Save organization defaults'}
      </button>
    </>}>
    {query.data ? <SettingsForm formId={formId} projectId={projectId} initial={query.data} setSaving={setSaving} />
      : query.isError ? <p role="alert">Settings could not be loaded. <button type="button" className="underline" onClick={() => void query.refetch()}>Retry</button></p>
        : <p role="status">Loading settings…</p>}
  </Dialog>;
}

function assignInnerBandCodes(rules: ProjectSettings['rules']): ProjectSettings['rules'] {
  const order = (code: string) => code === 'IN' ? 1 : /^IN[2-9]\d*$|^IN1\d+$/.test(code)
    ? Number(code.slice(2)) : Infinity;
  const codes = new Map<number, string>();
  for (const { inner } of [...rules].sort((a, b) => order(a.edgeBandCode) - order(b.edgeBandCode))) {
    if (inner && !codes.has(inner.id)) codes.set(inner.id, codes.size ? 'IN' + (codes.size + 1) : 'IN');
  }
  return rules.map(rule => ({ ...rule, edgeBandCode: rule.inner ? codes.get(rule.inner.id)! : '' }));
}

function SettingsForm({ formId, projectId, initial, setSaving }: {
  formId: string; projectId?: string; initial: ProjectSettings; setSaving: (saving: boolean) => void;
}) {
  const [draft, setDraft] = useState(() => ({ ...initial, rules: assignInnerBandCodes(initial.rules) }));
  const [status, setStatus] = useState('');
  const cache = useQueryClient();
  const save = async (settings: ProjectSettings) => {
    const checked = ProjectSettingsSchema.safeParse(settings);
    if (!checked.success) {
      setStatus(checked.error.issues[0]?.message ?? 'Check the settings.');
      return;
    }
    setSaving(true);
    setStatus('');
    try {
      const result = await designApi.put<ProjectSettings>(projectId ? projectSettingsUrl(projectId) : orgSettingsUrl, checked.data);
      cache.setQueryData(projectId ? ['project-design-settings', projectId] : orgSettingsKey, result.data);
      setDraft(result.data);
      toast.success(projectId ? 'Project settings saved.' : 'Organization settings saved.');
    } catch {
      setStatus(projectId ? 'Project settings could not be saved.' : 'Organization settings could not be saved.');
    } finally {
      setSaving(false);
    }
  };
  const addRule = (roomCategory: string) => setDraft(current => ({ ...current, rules: [...current.rules, {
    roomCategory, unitType: 'base', carcassCore: defaultProjectCarcaseCore(roomCategory, 'base'),
    shutterCore: DEFAULT_SHUTTER_CORE, inner: null, edgeBandCode: '', hingeSku: '',
  }] }));
  const spaceNames = [...new Set([...spaces, ...draft.rules.map(rule => rule.roomCategory)])];
  return <>
    <form id={formId} className="space-y-3" onSubmit={event => {
      event.preventDefault();
      const bands = draft.bands.filter(band => !initial.rules.some(rule =>
        rule.edgeBandCode.trim().toUpperCase() === band.code && rule.inner?.id === band.laminate.id));
      for (const rule of draft.rules) {
        const code = rule.edgeBandCode.trim();
        if (code && rule.inner && !bands.some(band => band.code === code && band.laminate.id === rule.inner?.id)) {
          bands.push({ code, laminate: rule.inner });
        }
      }
      void save({ ...draft, bands });
    }}>
      {status && <p role="status" className="sticky top-0 z-10 rounded-lg border bg-white px-3 py-2 text-sm">{status}</p>}
      {spaceNames.map(space => <details key={space} open className="group rounded-lg border border-[#deddd2] bg-white">
        <summary className="flex cursor-pointer list-none items-center justify-between rounded-lg bg-[#f7f4ee] px-4 py-2.5 text-sm font-semibold capitalize [&::-webkit-details-marker]:hidden">
          {spaceLabels[space] ?? space.charAt(0).toUpperCase() + space.slice(1)}
          <ChevronDownIcon aria-hidden className="size-4 group-open:rotate-180" />
        </summary>
        <div className="space-y-2 px-3 py-2">
        {draft.rules.map((rule, index) => {
          if (rule.roomCategory !== space) return null;
            const updateScope = (roomCategory: string, unitType: typeof rule.unitType) => {
              const previousDefault = defaultProjectCarcaseCore(rule.roomCategory, rule.unitType);
              const carcassCore = rule.carcassCore && rule.carcassCore !== previousDefault
                ? rule.carcassCore : defaultProjectCarcaseCore(roomCategory, unitType);
              update({ roomCategory, unitType, carcassCore });
            };
            const update = (patch: Partial<typeof rule>) => setDraft(current => ({
              ...current, rules: current.rules.map((item, position) => position === index ? { ...item, ...patch } : item),
            }));
            return <fieldset key={index} className="grid gap-2 rounded border p-3 sm:grid-cols-2">
              <legend>Unit default {index + 1}</legend>
              <label>Room type
                <select className="ws-input w-full" value={rule.roomCategory} onChange={event => updateScope(event.target.value, rule.unitType)}>
                  {spaceNames.map(value => <option key={value}>{value}</option>)}
                </select>
              </label>
              <label>Unit type
                <select className="ws-input w-full" value={rule.unitType} onChange={event => updateScope(rule.roomCategory, event.target.value as typeof rule.unitType)}>
                  {[
                    ['base', 'Base Unit'], ['wall', 'Wall Unit'], ['wall-ro', 'Wall RO Unit'],
                    ['loft', 'Loft Unit'], ['tall', 'Tall Unit'], ['corner', 'Corner Unit'], ['open', 'Open Unit'], ['custom', 'Custom Unit'], ['massing', 'Massing'],
                  ].map(([value, label]) => <option key={value} value={value}>{label}</option>)}
                </select>
              </label>
              <label>Carcase core
                <select className="ws-input w-full" value={rule.carcassCore} onChange={event => update({ carcassCore: event.target.value })}>
                  <option value="">Use unit core</option>
                  {rule.carcassCore && !CARCASE_CORE_OPTIONS.some(core => core === rule.carcassCore) && <option>{rule.carcassCore}</option>}
                  {CARCASE_CORE_OPTIONS.map(core => <option key={core}>{core}</option>)}
                </select>
              </label>
              <label>Shutter core
                <select className="ws-input w-full" value={rule.shutterCore || DEFAULT_SHUTTER_CORE} onChange={event => update({ shutterCore: event.target.value })}>
                  {rule.shutterCore && !SHUTTER_CORE_OPTIONS.some(core => core === rule.shutterCore) && <option>{rule.shutterCore}</option>}
                  {SHUTTER_CORE_OPTIONS.map(core => <option key={core}>{core}</option>)}
                </select>
              </label>
              <LaminatePicker purpose="internal" label="Inner laminate" value={rule.inner} onChange={inner =>
                setDraft(current => ({ ...current, rules: assignInnerBandCodes(current.rules.map((item, position) =>
                  position === index ? { ...item, inner, edgeBandCode: item.inner?.id === inner?.id ? item.edgeBandCode : '' } : item)) }))} />
              <label>Inner laminate edge-band code<input className="ws-input w-full" placeholder="Select a laminate" value={rule.edgeBandCode} readOnly /></label>
              <label>Preferred hinge
                <select className="ws-input w-full" value={rule.hingeSku} onChange={event => update({ hingeSku: event.target.value })}>
                  <option value="">Use unit hardware</option>
                  {rule.hingeSku && !hingeFamilies.some(item => item.id === rule.hingeSku) &&
                    <option value={rule.hingeSku}>{rule.hingeSku} · saved selection</option>}
                  {hingeFamilies.map(item => <option key={item.id} value={item.id}>{item.label}</option>)}
                </select>
              </label>
              <label>Preferred drawer runner
                <select className="ws-input w-full" value={rule.runnerSku ?? ''} onChange={event => update({ runnerSku: event.target.value })}>
                  <option value="">Use unit hardware</option>
                  {rule.runnerSku && !runnerFamilies.some(item => item.id === rule.runnerSku) &&
                    <option value={rule.runnerSku}>{rule.runnerSku} · saved selection</option>}
                  {runnerFamilies.map(item => <option key={item.id} value={item.id}>{item.label}</option>)}
                </select>
              </label>
              <label>Preferred metal drawer system
                <select className="ws-input w-full" value={rule.tandemSku ?? ''} onChange={event => update({ tandemSku: event.target.value })}>
                  <option value="">Use unit hardware</option>
                  {rule.tandemSku && !drawerSystemFamilies.some(item => item.id === rule.tandemSku) &&
                    <option value={rule.tandemSku}>{rule.tandemSku} · saved selection</option>}
                  {drawerSystemFamilies.map(item => <option key={item.id} value={item.id}>{item.label}</option>)}
                </select>
              </label>
              <button type="button" className="justify-self-start self-end rounded-md px-2 py-1 text-sm text-red-700 hover:bg-red-50" onClick={() => setDraft(current => ({
                ...current, rules: assignInnerBandCodes(current.rules.filter((_, position) => position !== index)),
              }))}>Remove rule</button>
            </fieldset>;
          })}
          <button type="button" className="rounded-md px-2 py-1 text-sm font-medium text-[#28534d] hover:bg-[#e8eee7]"
            onClick={() => addRule(space)}>{space === 'kitchen' ? 'Add unit default' : 'Add unit to ' + (spaceLabels[space] ?? space)}</button>
        </div>
      </details>)}
    </form>
    {projectId && <FactoryTapeMappings projectId={projectId} bands={initial.bands} />}
  </>;
}
