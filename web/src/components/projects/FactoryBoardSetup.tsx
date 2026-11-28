import { useState } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import type { PanelMaterials } from '@lamna/types';
import { namedBoardCore } from '@lamna/parametric';
import { designApi } from '../../lib/api';
import { projectSettingsUrl } from '../../hooks/useProjectSettings';

export function FactoryBoardSetup({ projectId, value, thickness }: {
  projectId: string;
  value: PanelMaterials;
  thickness: number;
}) {
  const [open, setOpen] = useState(false);
  const [width, setWidth] = useState('');
  const [length, setLength] = useState('');
  const [grain, setGrain] = useState('');
  const cache = useQueryClient();
  const url = projectSettingsUrl(projectId) + '/factory-board';
  const spec = { outerId: value.outer?.id, innerId: value.inner?.id, core: value.core, thickness };
  const key = [url, spec];
  const board = useQuery({
    queryKey: key, enabled: open && Boolean(spec.outerId && spec.core && namedBoardCore(spec.core)),
    queryFn: async () => (await designApi.get<{ boards: { id: number; boardSize: string }[] }>(url, { params: spec })).data,
  });
  const save = useMutation({
    mutationFn: () => designApi.post(url, {
      ...spec, code: value.edgeBandCode, width: Number(width), length: Number(length), hasGrain: grain === 'yes',
    }),
    onSuccess: async () => {
      await Promise.all([
        cache.invalidateQueries({ queryKey: key }),
        cache.invalidateQueries({ queryKey: ['lp', 'materials'] }),
      ]);
    },
  });
  const error = (save.error as { response?: { data?: { error?: string | { message?: string } } } } | null)?.response?.data?.error;
  const errorMessage = typeof error === 'string' ? error : error?.message;
  const boards = board.data?.boards ?? [];
  return <section className="space-y-2 rounded border p-2">
    <button type="button" className="ws-input" aria-expanded={open} onClick={() => setOpen(!open)}>Factory board setup</button>
    {open && <>
      <p>{value.core || 'Choose a core'} · {thickness} mm</p>
      <p>Outer laminate · {value.outer?.name ?? 'Choose a finish'}</p>
      <p>Inner laminate · {value.inner?.name ?? 'None'}</p>
      {!spec.outerId || !spec.core || !namedBoardCore(spec.core) ? <p>Choose an outer laminate and a core that matches a LamnaPlus grade.</p>
        : board.isError ? <p role="alert">Could not check LamnaPlus project stock.</p>
        : board.isPending ? <p role="status">Checking LamnaPlus stock…</p>
        : boards.length > 1 ? <p role="alert">Multiple boards match this specification. Resolve the duplicate stock in LamnaPlus.</p>
        : boards.length === 1 ? <p role="status">Factory board ready · {boards[0]?.boardSize} mm</p>
        : <>
          <p>Enter the sheet size and grain of the board you plan to use. Map the edge-band code to its physical tape above.</p>
          <label className="block">Sheet width (mm)<input className="ws-input w-full" type="number" min="1" step="1" value={width} onChange={event => setWidth(event.target.value)} /></label>
          <label className="block">Sheet length (mm)<input className="ws-input w-full" type="number" min="1" step="1" value={length} onChange={event => setLength(event.target.value)} /></label>
          <label className="block">Sheet grain<select className="ws-input w-full" value={grain} onChange={event => setGrain(event.target.value)}>
            <option value="">Choose grain</option><option value="yes">Grained</option><option value="no">No grain</option>
          </select></label>
          <button className="ws-input" type="button" disabled={!value.edgeBandCode || !grain || !(Number(width) > 0 && Number(length) > 0) || save.isPending}
            onClick={() => save.mutate()}>Register factory board</button>
          {save.isError && <p role="alert">{errorMessage ?? 'Could not register the board in LamnaPlus.'}</p>}
        </>}
    </>}
  </section>;
}
