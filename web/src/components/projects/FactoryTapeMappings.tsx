import { useState } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import type { ProjectSettings } from '@lamna/types';
import { designApi } from '../../lib/api';
import { projectSettingsUrl } from '../../hooks/useProjectSettings';

type FactoryTape = { id: number; name: string; notation?: string | null };

export function FactoryTapeMappings({ projectId, bands }: { projectId: string; bands: ProjectSettings['bands'] }) {
  const url = projectSettingsUrl(projectId) + '/factory-tapes';
  const cache = useQueryClient();
  const [choices, setChoices] = useState<Record<string, number>>({});
  const [message, setMessage] = useState('');
  const query = useQuery({
    queryKey: [url],
    enabled: bands.length > 0,
    queryFn: async () => (await designApi.get<{ tapes: FactoryTape[]; mappings: FactoryTape[] }>(url)).data,
  });
  const save = useMutation({
    mutationFn: (mapping: { code: string; masterId: number }) => designApi.put(url, mapping),
    onSuccess: async (_, mapping) => {
      await Promise.all([
        cache.invalidateQueries({ queryKey: [url] }),
        cache.invalidateQueries({ queryKey: ['lp', 'edge-banding-masters'] }),
      ]);
      setMessage(mapping.code + ' factory tape mapped.');
    },
    onError: () => setMessage('Mapping failed. Check your LamnaPlus cutlist settings permission and whether the code is already in use.'),
  });
  if (!bands.length) return null;
  return <section className="space-y-2 rounded border p-3">
    <h2 className="font-semibold">Factory edge tapes</h2>
    <p>Map each saved laminate code to the physical tape that LamnaPlus should use.</p>
    {query.isError && <p role="alert">Could not load LamnaPlus edge tapes.</p>}
    {bands.map(band => {
      const mapped = query.data?.mappings?.find(tape => tape.notation?.toUpperCase() === band.code);
      return <div key={band.code} className="flex items-end gap-2">
        <label className="flex-1">{band.code} · {band.laminate.name}
          <select className="ws-input w-full" value={mapped?.id ?? choices[band.code] ?? ''}
            disabled={Boolean(mapped) || query.isPending || query.isError || save.isPending}
            onChange={event => setChoices(current => ({ ...current, [band.code]: Number(event.target.value) }))}>
            <option value="">Choose a LamnaPlus tape</option>
            {query.data?.tapes?.map(tape => <option key={tape.id} value={tape.id}>{tape.notation || tape.name}</option>)}
          </select>
        </label>
        {mapped ? <span>Mapped</span> : <button type="button" className="ws-input"
          disabled={!choices[band.code] || save.isPending} onClick={() => {
            setMessage('');
            save.mutate({ code: band.code, masterId: choices[band.code]! });
          }}>Map {band.code}</button>}
      </div>;
    })}
    {message && <p role="status">{message}</p>}
  </section>;
}
