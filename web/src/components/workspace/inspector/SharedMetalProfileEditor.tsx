import { useState, type FormEvent } from 'react';
import { MetalDrawerProfileSchema, type MetalDrawerProfile } from '@lamna/types';
import { designApi } from '../../../lib/api';

const dimensions = [
  ['clearWidth', 'Minimum clear width', 'Inside distance between cabinet sides.'],
  ['depth', 'Minimum clear depth', 'Usable depth from cabinet front to inner face of the back.'],
  ['clearHeight', 'Minimum clear height per drawer', 'Vertical space available to one installed drawer.'],
  ['bottomDeduction', 'Bottom width deduction', 'If the sheet says “inside width minus 75”, enter 75.'],
  ['backDeduction', 'Back width deduction', 'Amount to subtract from inside width for the wooden rear panel.'],
  ['bottomLength', 'Bottom length', 'Finished front-to-back length for this exact runner size.'],
  ['backHeight', 'Wooden back height', 'Finished rear board height. It can differ from metal side height.'],
  ['thickness', 'Wooden panel thickness', 'Thickness specified for the bottom and back.'],
] as const;

export type SharedMetalProfile = { id: string; profile: MetalDrawerProfile };

export function SharedMetalProfileEditor({ onSaved, onClose }: { onSaved: (item: SharedMetalProfile) => void; onClose: () => void }) {
  const [holeIds, setHoleIds] = useState<number[]>([]);
  const [error, setError] = useState('');
  const [saving, setSaving] = useState(false);
  async function save(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    event.stopPropagation();
    const form = new FormData(event.currentTarget);
    const numbers = Object.fromEntries(dimensions.map(([key]) => [key, Number(form.get(key))]));
    const holes = holeIds.map(id => ({
      ...Object.fromEntries(['panel', 'face', 'datum'].map(key => [key, form.get('hole-' + id + '-' + key)])),
      ...Object.fromEntries(['x', 'y', 'diameter', 'depth'].map(key => [key, Number(form.get('hole-' + id + '-' + key))])),
    }));
    const result = MetalDrawerProfileSchema.safeParse({
      ...Object.fromEntries(form), ...numbers, holes, modelSource: form.get('modelSource') || undefined,
    });
    if (!result.success) { setError(result.error.issues[0]?.message ?? 'Check the dimensions.'); return; }
    setError('');
    setSaving(true);
    try {
      const response = await designApi.post<SharedMetalProfile>('/catalog/metal-drawer-profiles', result.data);
      onSaved(response.data);
    } catch (cause) {
      const apiMessage = (cause as { response?: { data?: { error?: string | { message?: string } } } }).response?.data?.error;
      setError(typeof apiMessage === 'string' ? apiMessage : apiMessage?.message ?? 'Could not save the shared hardware profile.');
    } finally { setSaving(false); }
  }

  return <form aria-label="Shared drawer profile" onSubmit={save} className="space-y-2 rounded border border-[color:var(--border)] p-2 text-xs">
    <p>Use the installation sheet for one exact article. Saved profiles are visible in every organisation and can be used for planning.</p>
    <label className="block">Manufacturer<input required name="brand" list="metal-drawer-manufacturers" className="ws-input w-full" maxLength={60} /></label>
    <datalist id="metal-drawer-manufacturers"><option>Hettich</option><option>Häfele</option><option>Ozone</option><option>Ebco</option><option>Blum</option></datalist>
    <label className="block">Article / SKU<input required name="sku" className="ws-input w-full" maxLength={100} /></label>
    <label className="block">Fitting name<input required name="name" placeholder="Series, side height and runner length" className="ws-input w-full" maxLength={120} /></label>
    <fieldset className="space-y-2">
      <legend className="font-medium">Fit and cut sizes in millimetres</legend>
      {dimensions.map(([key, label, hint]) => <label className="block" key={key}>
        {label}<input required name={key} type="number" min={0} step="any" className="ws-input w-full" />
        <span className="block text-[color:var(--muted-foreground)]">{hint}</span>
      </label>)}
    </fieldset>
    <label className="block">Manufacturer installation sheet<input required name="source" placeholder="https://…" type="url" className="ws-input w-full" /></label>
    <label className="block">Mounting and drilling notes
      <textarea required name="mounting" rows={4} maxLength={4000} className="ws-input w-full"
        placeholder="For each hole group, list target panel, mounting face, reference edges, positions, diameter and depth. Include screw specification and sheet page." />
    </label>
    <fieldset className="space-y-2">
      <legend className="font-medium">Drilling reference table (optional)</legend>
      <p>Copy only holes shown for this article. Describe the zero point and which way X and Y increase. Values are in millimetres.</p>
      {holeIds.map((id, index) => <fieldset key={id} className="space-y-1 rounded border p-2">
        <legend>Hole {index + 1}</legend>
        <label>Panel<select name={'hole-' + id + '-panel'} className="ws-input w-full">
          {['left cabinet side', 'right cabinet side', 'drawer front', 'drawer back', 'drawer bottom'].map(panel => <option key={panel}>{panel}</option>)}
        </select></label>
        <label>Face<select name={'hole-' + id + '-face'} className="ws-input w-full"><option>inside</option><option>outside</option></select></label>
        <label>Reference edges and axis directions
          <input name={'hole-' + id + '-datum'} className="ws-input w-full" required maxLength={120} placeholder="Example: X from front edge, Y up from runner reference line" />
        </label>
        <div className="grid grid-cols-2 gap-1">
          {['x', 'y', 'diameter', 'depth'].map(key => <label key={key}>{key.toUpperCase()} (mm)
            <input name={'hole-' + id + '-' + key} required type="number" min={0} step="any" className="ws-input w-full" />
          </label>)}
        </div>
        <button type="button" className="underline" onClick={() => setHoleIds(prior => prior.filter(item => item !== id))}>Remove hole</button>
      </fieldset>)}
      <button type="button" className="underline" disabled={holeIds.length >= 80}
        onClick={() => setHoleIds(prior => [...prior, Math.max(0, ...prior) + 1])}>Add drill hole</button>
    </fieldset>
    <label className="block">Manufacturer CAD link (optional)<input name="modelSource" type="url" className="ws-input w-full" /></label>
    <p>Cut sizes can be previewed immediately. Mounting notes are kept with the profile for review before CNC drilling or factory issue.</p>
    {error && <p role="alert" className="text-red-700">{error}</p>}
    <div className="flex gap-2">
      <button className="ws-input" type="submit" disabled={saving}>{saving ? 'Saving…' : 'Save shared profile'}</button>
      <button className="ws-input" type="button" onClick={onClose} disabled={saving}>Cancel</button>
    </div>
  </form>;
}
