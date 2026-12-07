import { useState } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { designApi } from '../../../lib/api';
import { notifyCataloguePhotoChanged, parseSwatchSpanMm, readSwatchPhoto } from '../../../lib/swatchPhoto';
import { useAuthStore } from '../../../stores/auth.store';
import { Dialog } from '../../ui/Dialog';

const mapKinds = ['roughness', 'normal'] as const;
type MapKind = typeof mapKinds[number];
type MapStatus = Record<MapKind, boolean> & { photo: string };

export function LaminateRenderMaps({ finishId, finishName }: { finishId: number; finishName: string }) {
  const [open, setOpen] = useState(false);
  return <>
    <button type="button" className="ws-btn mt-1 w-full whitespace-normal" onClick={() => setOpen(true)}>Render photo and maps</button>
    {open && <Dialog open onClose={() => setOpen(false)} title="Render photo and maps" description={finishName} size="sm" fitViewport>
      <SurfaceMapEditor finishId={finishId} />
    </Dialog>}
  </>;
}

function SurfaceMapEditor({ finishId }: { finishId: number }) {
  const orgId = useAuthStore(s => s.user?.orgId);
  const url = `/lamnaplus/laminate-catalogue/${finishId}/surface-maps`;
  const queryKey = ['lp', 'laminate-surface-maps', orgId, finishId];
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
    <PhotoSpanEditor finishId={finishId} orgId={orgId} />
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

function PhotoSpanEditor({ finishId, orgId }: { finishId: number; orgId?: string }) {
  const url = `/lamnaplus/laminate-catalogue/${finishId}`;
  const key = ['lp', 'photo-span-editor', orgId, finishId];
  const cache = useQueryClient();
  const photo = useQuery({
    queryKey: key,
    queryFn: async ({ signal }) => {
      const { data, headers } = await designApi.get<Blob>(`${url}/swatch?rendition=render`, { responseType: 'blob', signal });
      const { canvas } = await readSwatchPhoto(data);
      return { canvas, id: String(headers['x-lamna-photo-id'] ?? ''), span: parseSwatchSpanMm(headers['x-lamna-photo-span-mm']),
        measured: headers['x-lamna-photo-span-source'] === 'measured' };
    },
  });
  const save = useMutation({
    mutationFn: async ({ id, span }: { id: string; span: readonly [number, number] }) => {
      await designApi.put(`${url}/photo-span`, { photo: id, spanMm: span });
      return { id, span };
    },
    onSuccess: ({ id, span }) => {
      cache.setQueryData<typeof photo.data>(key, current =>
        current?.id === id ? { ...current, span, measured: true } : current);
      void cache.invalidateQueries({ queryKey: ['lp', 'render-photo-size', orgId, finishId] });
      notifyCataloguePhotoChanged();
    },
  });
  if (photo.isPending) return <p role="status">Loading render photo…</p>;
  if (!photo.data || photo.isError) return <button type="button" className="ws-btn" onClick={() => void photo.refetch()}>Retry loading render photo</button>;
  return <PhotoSpanForm key={photo.data.id} photo={photo.data} pending={save.isPending || photo.isFetching}
    apply={span => save.mutate({ id: photo.data.id, span })}
    reload={() => { save.reset(); void photo.refetch(); }}
    message={save.isError ? (save.error as { response?: { data?: { error?: { message?: string } } } })
      .response?.data?.error?.message ?? 'Could not save the photo span.' : undefined} />;
}

function PhotoSpanForm({ photo, pending, apply, reload, message }: {
  photo: { id: string; canvas: HTMLCanvasElement; span?: readonly [number, number]; measured: boolean };
  pending: boolean; apply: (span: readonly [number, number]) => void; reload: () => void; message?: string;
}) {
  const [width, setWidth] = useState(photo.span?.[0].toString() ?? '');
  const [height, setHeight] = useState(photo.span?.[1].toString() ?? '');
  const span = [Number(width), Number(height)] as const;
  const valid = span.every(value => Number.isFinite(value) && value >= 1 && value <= 100000);
  const factor = 128 / Math.max(photo.canvas.width, photo.canvas.height);
  return <section className="space-y-2">
    <h3 className="font-medium">Measured photo span</h3>
    <div className="flex flex-wrap items-start gap-3">
      <canvas role="img" aria-label="Clean render photo" width={Math.max(1, Math.round(photo.canvas.width * factor))}
        height={Math.max(1, Math.round(photo.canvas.height * factor))}
        ref={canvas => { if (canvas) canvas.getContext('2d')?.drawImage(photo.canvas, 0, 0, canvas.width, canvas.height); }} />
      <div className="min-w-0 flex-1 space-y-2">
        <p>Enter the physical width and height shown in this crop. Applies to new renders and automatically sized cabinet finishes in your organisation.</p>
        <div className="grid grid-cols-2 gap-2">
          <label className="min-w-0">Photo width (mm)
            <input className="ws-input w-full" type="number" min={1} max={100000} step="any" value={width}
              onChange={e => setWidth(e.target.value)} />
          </label>
          <label className="min-w-0">Photo height (mm)
            <input className="ws-input w-full" type="number" min={1} max={100000} step="any" value={height}
              onChange={e => setHeight(e.target.value)} />
          </label>
        </div>
        <button type="button" className="ws-btn" disabled={pending || !photo.id || !valid ||
          (photo.measured && photo.span?.[0] === span[0] && photo.span?.[1] === span[1])}
          onClick={() => apply(span)}>Save measured span</button>
        {photo.measured && <p role="status">Measured span saved for this photo.</p>}
        {message && <div role="alert">{message} <button type="button" className="ws-btn" onClick={reload}>Reload render photo</button></div>}
      </div>
    </div>
  </section>;
}
