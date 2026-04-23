import { useRef, useState } from 'react';
import {
  ArrowDownTrayIcon,
  ArrowUpTrayIcon,
  ArrowsRightLeftIcon,
} from '@heroicons/react/24/outline';
import { emitDxf, emitDrawingPack, parseDxf, dxfToSpace } from '@lamna/dwg';
import { designApi } from '../../../lib/api';
import { useDesignStore } from '../../../stores/design.store';
import { useWorkspaceStore } from '../../../stores/workspace.store';
import { useOptionalDesignId } from '../dock/DesignContext';
import { newId } from '../../../lib/ids';

/**
 * DXF interop panel. Exports the active design as an AutoCAD R12 ASCII
 * DXF (round-trippable through `@lamna/dwg`) and imports a DXF file as
 * a new room appended to the current design.
 *
 * The panel always supports the **client-side** path (download/import
 * driven entirely in the browser via `@lamna/dwg`). When the design has
 * been saved to the server it also exposes the **server-side** path,
 * which goes through `/v1/designs/:id/dxf` so the server's audit log +
 * version history pick up the round-trip.
 */
export function InteropPanel() {
  const designId = useOptionalDesignId();
  const displayLengthUnit = useWorkspaceStore((s) => s.displayLengthUnit);
  const state = useDesignStore((s) => s.state);
  const addRoom = useDesignStore((s) => s.addRoom);
  const fileInputRef = useRef<HTMLInputElement>(null);
  const [busy, setBusy] = useState<string | null>(null);
  const [status, setStatus] = useState<{ kind: 'ok' | 'err'; msg: string } | null>(null);

  const exportLocal = () => {
    setBusy('export');
    try {
      const text = emitDxf(state, { displayLengthUnit });
      const blob = new Blob([text], { type: 'application/dxf' });
      const url = URL.createObjectURL(blob);
      const safe = (state.designName || 'design').replace(/[^a-z0-9-_]+/gi, '_').slice(0, 80);
      const a = document.createElement('a');
      a.href = url;
      a.download = `${safe}.dxf`;
      document.body.appendChild(a);
      a.click();
      a.remove();
      URL.revokeObjectURL(url);
      setStatus({ kind: 'ok', msg: 'DXF downloaded.' });
    } catch (err) {
      setStatus({ kind: 'err', msg: err instanceof Error ? err.message : 'Export failed' });
    } finally {
      setBusy(null);
    }
  };

  const exportServer = async () => {
    if (!designId) return;
    setBusy('export-server');
    try {
      const res = await designApi.get(`/designs/${designId}/dxf`, {
        params: { displayLengthUnit },
        responseType: 'blob',
      });
      const url = URL.createObjectURL(res.data as Blob);
      const a = document.createElement('a');
      a.href = url;
      a.download = `${designId}.dxf`;
      document.body.appendChild(a);
      a.click();
      a.remove();
      URL.revokeObjectURL(url);
      setStatus({ kind: 'ok', msg: 'Server-rendered DXF downloaded.' });
    } catch (err) {
      const m = err instanceof Error ? err.message : 'Server export failed';
      setStatus({ kind: 'err', msg: m });
    } finally {
      setBusy(null);
    }
  };

  const onFile = async (file: File) => {
    setBusy('import');
    setStatus(null);
    try {
      const text = await file.text();
      const parsed = parseDxf(text);
      if (parsed.walls.length === 0 && parsed.modules.length === 0) {
        throw new Error('No LINE or LWPOLYLINE entities on a recognised wall/cabinet layer.');
      }
      const space = dxfToSpace(text, {
        name: file.name.replace(/\.dxf$/i, '') || 'Imported',
        idFactory: () => newId('dxf'),
      });
      addRoom(space);
      setStatus({
        kind: 'ok',
        msg: `Imported ${space.walls.length} walls + ${space.modules.length} cabinets into "${space.name}".`,
      });
    } catch (err) {
      setStatus({ kind: 'err', msg: err instanceof Error ? err.message : 'Import failed' });
    } finally {
      setBusy(null);
      if (fileInputRef.current) fileInputRef.current.value = '';
    }
  };

  return (
    <div className="p-3 space-y-3 text-xs">
      <div className="flex items-center gap-1.5 font-semibold">
        <ArrowsRightLeftIcon className="size-3.5" />
        DXF Interop
      </div>
      <p className="text-[10px] text-[color:var(--muted-foreground)] leading-snug">
        Round-trip walls, doors, windows, dimensions and cabinet footprints
        through AutoCAD R12 ASCII DXF. Imports add a new room — they
        never overwrite existing geometry.
      </p>

      <section className="space-y-1.5">
        <div className="text-[10px] uppercase tracking-wide text-[color:var(--muted-foreground)]">
          Export
        </div>
        <button
          type="button"
          disabled={busy !== null}
          onClick={exportLocal}
          className="w-full inline-flex items-center justify-center gap-1.5 rounded-md border border-[color:var(--border)] px-2 py-1.5 hover:bg-[color:var(--muted)] disabled:opacity-50"
        >
          <ArrowDownTrayIcon className="size-3.5" />
          Download from current state
        </button>
        <button
          type="button"
          disabled={busy !== null}
          onClick={() => {
            setBusy('export-pack');
            try {
              const text = emitDrawingPack(state, { displayLengthUnit });
              const blob = new Blob([text], { type: 'application/dxf' });
              const url = URL.createObjectURL(blob);
              const safe = (state.designName || 'design').replace(/[^a-z0-9-_]+/gi, '_').slice(0, 80);
              const a = document.createElement('a');
              a.href = url;
              a.download = `${safe}-drawing-pack.dxf`;
              document.body.appendChild(a);
              a.click();
              a.remove();
              URL.revokeObjectURL(url);
              setStatus({ kind: 'ok', msg: 'Drawing-pack DXF downloaded (plan + elevations + cutlist).' });
            } catch (err) {
              setStatus({ kind: 'err', msg: err instanceof Error ? err.message : 'Export failed' });
            } finally {
              setBusy(null);
            }
          }}
          className="w-full inline-flex items-center justify-center gap-1.5 rounded-md border border-[color:var(--border)] px-2 py-1.5 hover:bg-[color:var(--muted)] disabled:opacity-50"
          title="Multi-sheet DXF: PLAN + ELEVATIONS + CUTLIST in one file"
        >
          <ArrowDownTrayIcon className="size-3.5" />
          Drawing pack (plan + elev + cutlist)
        </button>
        {designId && (
          <button
            type="button"
            disabled={busy !== null}
            onClick={exportServer}
            className="w-full inline-flex items-center justify-center gap-1.5 rounded-md border border-[color:var(--border)] px-2 py-1.5 hover:bg-[color:var(--muted)] disabled:opacity-50"
          >
            <ArrowDownTrayIcon className="size-3.5" />
            Download from server (logged)
          </button>
        )}
      </section>

      <section className="space-y-1.5">
        <div className="text-[10px] uppercase tracking-wide text-[color:var(--muted-foreground)]">
          Import
        </div>
        <input
          ref={fileInputRef}
          type="file"
          accept=".dxf,application/dxf,image/vnd.dxf,text/plain"
          onChange={(e) => {
            const f = e.target.files?.[0];
            if (f) void onFile(f);
          }}
          disabled={busy !== null}
          className="block w-full text-[10px] file:mr-2 file:rounded-md file:border file:border-[color:var(--border)] file:bg-[color:var(--background)] file:px-2 file:py-1 file:text-[10px]"
        />
        <p className="text-[10px] text-[color:var(--muted-foreground)]">
          <ArrowUpTrayIcon className="inline size-3 mr-1" />
          Walls land at default 100mm thickness × 2700mm height — tweak
          per-wall after import if needed.
        </p>
      </section>

      <section className="space-y-1.5">
        <div className="text-[10px] uppercase tracking-wide text-[color:var(--muted-foreground)]">
          IFC export (BIM round-trip)
        </div>
        <button
          type="button"
          disabled={!designId || busy !== null}
          onClick={async () => {
            if (!designId) return;
            setBusy('ifc');
            try {
              const res = await designApi.get(`/designs/${designId}/export.ifc`, {
                params: { displayLengthUnit },
                responseType: 'blob',
              });
              const url = URL.createObjectURL(res.data as Blob);
              const a = document.createElement('a');
              a.href = url;
              a.download = `${(state.designName || designId).replace(/[^\w-]+/g, '_')}.ifc`;
              document.body.appendChild(a);
              a.click();
              a.remove();
              URL.revokeObjectURL(url);
              setStatus({ kind: 'ok', msg: 'IFC4 STEP file downloaded — opens in Revit / ArchiCAD / Solibri.' });
            } catch (err) {
              setStatus({ kind: 'err', msg: err instanceof Error ? err.message : 'IFC export failed' });
            } finally {
              setBusy(null);
            }
          }}
          className="w-full inline-flex items-center justify-center gap-1.5 rounded-md border border-[color:var(--border)] px-2 py-1.5 hover:bg-[color:var(--muted)] disabled:opacity-50"
          title={designId ? 'Server-side IFC4 export (walls + slab + storey)' : 'Save the design first'}
        >
          <ArrowDownTrayIcon className="size-3.5" />
          Download .ifc (IFC4)
        </button>
        <button
          type="button"
          disabled={!designId || busy !== null}
          onClick={async () => {
            if (!designId) return;
            setBusy('blend');
            try {
              const res = await designApi.get(`/designs/${designId}/export.blend`, { responseType: 'blob' });
              const url = URL.createObjectURL(res.data as Blob);
              const a = document.createElement('a');
              a.href = url;
              a.download = `${(state.designName || designId).replace(/[^\w-]+/g, '_')}.blend`;
              document.body.appendChild(a);
              a.click();
              a.remove();
              URL.revokeObjectURL(url);
              setStatus({ kind: 'ok', msg: '.blend snapshot downloaded — opens in Blender 3.x+.' });
            } catch (err) {
              setStatus({ kind: 'err', msg: err instanceof Error ? err.message : '.blend export failed (Blender not configured?)' });
            } finally {
              setBusy(null);
            }
          }}
          className="w-full inline-flex items-center justify-center gap-1.5 rounded-md border border-[color:var(--border)] px-2 py-1.5 hover:bg-[color:var(--muted)] disabled:opacity-50"
          title={designId ? 'Server-side .blend export via Blender headless' : 'Save the design first'}
        >
          <ArrowDownTrayIcon className="size-3.5" />
          Download .blend (Blender)
        </button>
      </section>

      <section className="space-y-1.5">
        <div className="text-[10px] uppercase tracking-wide text-[color:var(--muted-foreground)]">
          SketchUp / Blender import
        </div>
        <input
          type="file"
          accept=".skp,.blend,.glb,.gltf"
          onChange={async (e) => {
            const f = e.target.files?.[0];
            if (!f) return;
            setBusy('asset-import');
            try {
              const fd = new FormData();
              fd.append('file', f);
              if (designId) fd.append('designId', designId);
              const res = await designApi.post<{ jobId: string; status: string; outputUrl: string | null; message: string }>(
                '/imports',
                fd,
                { headers: { 'Content-Type': 'multipart/form-data' } }
              );
              setStatus({ kind: 'ok', msg: res.data.message });
            } catch (err) {
              setStatus({ kind: 'err', msg: err instanceof Error ? err.message : 'Import failed' });
            } finally {
              setBusy(null);
              e.target.value = '';
            }
          }}
          disabled={busy !== null}
          className="block w-full text-[10px] file:mr-2 file:rounded-md file:border file:border-[color:var(--border)] file:bg-[color:var(--background)] file:px-2 file:py-1 file:text-[10px]"
        />
        <p className="text-[10px] text-[color:var(--muted-foreground)]">
          .skp / .blend are converted to .glb by the Blender worker.
          .glb / .gltf are accepted directly.
        </p>
      </section>

      {status && (
        <div
          role="status"
          className={`rounded-md border px-2 py-1.5 text-[11px] ${
            status.kind === 'ok'
              ? 'border-emerald-500/40 bg-emerald-500/10 text-emerald-700'
              : 'border-red-500/40 bg-red-500/10 text-red-700'
          }`}
        >
          {status.msg}
        </div>
      )}
    </div>
  );
}
