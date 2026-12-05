import { useRef, useState } from 'react';
import { toast } from 'sonner';
import { placeCatalogDecor } from '@lamna/parametric';
import { useUploadCatalogItem } from '../../../hooks/useCatalog';
import { formatUserFacingError } from '../../../lib/apiErrors';
import { CATALOG_MODEL_MAX_MB, prepareSketchUpModel } from '../../../lib/catalogModelUpload';
import { newId } from '../../../lib/ids';
import { boundsForRoom } from '../../../lib/planBounds';
import { useDesignStore } from '../../../stores/design.store';

export function SketchUpModelImport() {
  const [model, setModel] = useState<Awaited<ReturnType<typeof prepareSketchUpModel>>>();
  const [reading, setReading] = useState(false);
  const [name, setName] = useState('');
  const [error, setError] = useState('');
  const upload = useUploadCatalogItem();
  const roomId = useDesignStore(s => s.selectedRoomId);
  const roomName = useDesignStore(s => s.state.rooms.find(room => room.id === s.selectedRoomId)?.name);
  const input = useRef<HTMLInputElement>(null);
  const pick = useRef(0);

  async function selectFile(file?: File) {
    const token = ++pick.current;
    setModel(undefined);
    setError('');
    setName(file?.name.replace(/\.glb$/i, '').slice(0, 200) ?? '');
    setReading(!!file);
    if (!file) return;
    try {
      const prepared = await prepareSketchUpModel(file);
      if (token === pick.current) setModel(prepared);
    } catch (err) {
      if (token === pick.current) setError(formatUserFacingError(err, 'Could not read the model.'));
    } finally {
      if (token === pick.current) setReading(false);
    }
  }

  async function place() {
    if (!model || !roomId || !name.trim() || upload.isPending) return;
    setError('');
    try {
      const item = await upload.mutateAsync({file: model.file, ...model.size, name: name.trim(), type: 'custom',
        defaultThick: 18, domain: 'module', visibility: 'personal', category: 'decor-accessories',
        placementDefaults: JSON.stringify({decorKind:'art'})});
      const store = useDesignStore.getState();
      const room = store.state.rooms.find(r => r.id === roomId);
      if (!room) throw new Error('Model saved to your personal library. Open a room to place it.');
      const bounds = boundsForRoom(room);
      const center = bounds ? {x:(bounds.minX+bounds.maxX)/2, y:(bounds.minY+bounds.maxY)/2} : {x:0,y:0};
      store.addDecor(roomId, placeCatalogDecor(item, room, center, newId('decor')));
      toast.success(`${name.trim()} placed in ${room.name}`);
      setModel(undefined);
      setName('');
      if (input.current) input.current.value = '';
    } catch (err) {
      setError(formatUserFacingError(err, 'Could not import this model.'));
    }
  }

  return <details className="border-b border-[color:var(--border)] px-3 py-2 text-xs">
    <summary className="cursor-pointer font-medium">Import SketchUp model</summary>
    <div className="mt-2 grid gap-2">
      <p>In SketchUp, choose File → Export → 3D Model → GLTF Binary (.glb). Export the component or scene with embedded materials, up to {CATALOG_MODEL_MAX_MB} MB.</p>
      <input ref={input} type="file" accept=".glb" aria-label="SketchUp GLB file" disabled={upload.isPending}
        className="w-full min-w-0" onChange={e => void selectFile(e.target.files?.[0])} />
      {reading && <p role="status">Reading model dimensions…</p>}
      {model && <>
        <label>Model name<input className="ws-input w-full" value={name} maxLength={200}
          disabled={upload.isPending} onChange={e => setName(e.target.value)} /></label>
        <p>Width {model.size.defaultWidth} · depth {model.size.defaultDepth} · height {model.size.defaultHeight} mm</p>
        <p>The mesh goes into your personal library. Move and rotate the placed model in the room. Factory panel information is entered separately.</p>
        <button type="button" className="ws-btn" disabled={!roomId || !name.trim() || upload.isPending} onClick={() => void place()}>
          {upload.isPending ? 'Importing…' : roomId ? `Place in ${roomName}` : 'Select a room to place'}
        </button>
      </>}
      {error && <p className="text-red-700" role="alert">{error}</p>}
    </div>
  </details>;
}
