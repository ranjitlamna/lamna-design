import { useState } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { designApi } from '../../../lib/api';
import { Dialog } from '../../ui/Dialog';

const mapKinds = ['roughness', 'normal'] as const;
type MapKind = typeof mapKinds[number];
type MapStatus = Record<MapKind, boolean> & { photo: string };

export function LaminateRenderMaps({ finishId, finishName }: { finishId: number; finishName: string }) {
  const [open, setOpen] = useState(false);
  return <>
    <button type="button" className="ws-btn mt-1 w-full whitespace-normal" onClick={() => setOpen(true)}>Surface maps</button>
    {open && <Dialog open onClose={() => setOpen(false)} title="Render surface maps" description={finishName} size="sm" fitViewport>
      <SurfaceMapEditor finishId={finishId} />
    </Dialog>}
  </>;
}

function SurfaceMapEditor({ finishId }: { finishId: number }) {
  const url = `/lamnaplus/laminate-catalogue/${finishId}/surface-maps`;
  const queryKey = ['lp', 'laminate-surface-maps', finishId];
  const cache = useQueryClient();
  const status = useQuery({ queryKey, queryFn: async () => (await designApi.get<MapStatus>(url)).data });
  const update = useMutation({
    mutationFn: async ({ kind, photo, file }: { kind: MapKind; photo: string; file?: File }) => {
      if (!file) return (await designApi.delete<MapStatus>(`${url}/${kind}`, { params: { photo } })).data;
      const form = new FormData();
      form.append('file', file);
      form.append('photo', photo);
      return (await designApi.post<MapStatus>(`${url}/${kind}`, form)).data;
    },
    onSuccess: data => cache.setQueryData(queryKey, data),
  });
  if (status.isPending) return <p role="status">Loading surface maps…</p>;
  if (status.isError) return <button type="button" className="ws-btn" onClick={() => void status.refetch()}>Retry loading maps</button>;
  return <div className="space-y-4 break-words text-sm">
    <p>Align the PNG maps to the <a className="underline" href={designApi.getUri({url: `/lamnaplus/laminate-catalogue/${finishId}/swatch?rendition=render`})}
      target="_blank" rel="noreferrer">render photo</a>. These maps affect native renders for your organisation.</p>
    {mapKinds.map(kind => <div key={kind} className="space-y-1">
      <label className="block font-medium">
        {kind === 'roughness' ? 'Roughness PNG' : 'Normal PNG (OpenGL)'}
        <input type="file" accept="image/png,.png" className="ws-input mt-1 block w-full font-normal" disabled={update.isPending} onChange={event => {
          const file = event.currentTarget.files?.[0];
          if (file) update.mutate({ kind, photo: status.data.photo, file });
          event.currentTarget.value = '';
        }} />
      </label>
      {status.data[kind] && <button type="button" className="ws-btn" disabled={update.isPending}
        onClick={() => update.mutate({ kind, photo: status.data.photo })}>Remove {kind} map</button>}
    </div>)}
    {update.isError && <p role="alert">{(update.error as { response?: { data?: { error?: { message?: string } } } }).response?.data?.error?.message
      ?? 'Could not update the map. Check the PNG or reopen the finish to reload its render photo.'}</p>}
    {update.isSuccess && <p role="status">Surface map updated.</p>}
  </div>;
}
