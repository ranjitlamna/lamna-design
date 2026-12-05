import { isAxiosError } from 'axios';
import { useRef, useState } from 'react';
import {
  ArrowDownTrayIcon,
  ArrowUpTrayIcon,
  ArrowsRightLeftIcon,
} from '@heroicons/react/24/outline';
import {
  emitDxf,
  emitDrawingPack,
  parseDxf,
  dxfToSpace,
  type DxfLayerConvention,
} from '@lamna/dwg';
import { POSTPROCESSORS, resolveWorkscopeRooms } from '@lamna/parametric';
import { designApi } from '../../../lib/api';
import { useDesignStore } from '../../../stores/design.store';
import { useWorkspaceStore } from '../../../stores/workspace.store';
import { useOptionalDesignId } from '../dock/DesignContext';
import { newId } from '../../../lib/ids';
import { SketchUpModelImport } from './SketchUpModelImport';
import { useSavedDesignSnapshot } from '../../../hooks/useSavedDesignSnapshot';

async function exportErrorMessage(error: unknown) {
  if (isAxiosError(error) && error.response?.data instanceof Blob) {
    const body = await error.response.data.text();
    try {
      const message = JSON.parse(body)?.error?.message;
      if (typeof message === 'string') return message;
    } catch { /* Non-JSON proxy response. Use the HTTP error below. */ }
  }
  return error instanceof Error ? error.message : 'Server export failed';
}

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
  const saveSnapshot = useSavedDesignSnapshot();
  const displayLengthUnit = useWorkspaceStore((s) => s.displayLengthUnit);
  const state = useDesignStore((s) => s.state);
  const addRoom = useDesignStore((s) => s.addRoom);
  const fileInputRef = useRef<HTMLInputElement>(null);
  const ifcInputRef = useRef<HTMLInputElement>(null);
  const [busy, setBusy] = useState<string | null>(null);
  const [status, setStatus] = useState<{ kind: 'ok' | 'err'; msg: string } | null>(null);
  const [dwgFallbackBanner, setDwgFallbackBanner] = useState<string | null>(null);
  const [layerConvention, setLayerConvention] = useState<DxfLayerConvention>('lamna');

  const scoped = { ...state, rooms: resolveWorkscopeRooms(state) };
  const exportLocal = () => {
    setBusy('export');
    try {
      const text = emitDxf(scoped, { displayLengthUnit, layerConvention });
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
        params: { displayLengthUnit, layerConvention },
        responseType: 'blob',
      });
      const url = URL.createObjectURL(res.data as Blob);
      const a = document.createElement('a');
      a.href = url;
      const safe = (state.designName || designId).replace(/[^a-z0-9-_]+/gi, '_').slice(0, 80);
      a.download = `${safe}.dxf`;
      document.body.appendChild(a);
      a.click();
      a.remove();
      URL.revokeObjectURL(url);
      setStatus({ kind: 'ok', msg: 'Server-rendered DXF downloaded.' });
    } catch (err) {
      const m = await exportErrorMessage(err);
      setStatus({ kind: 'err', msg: m });
    } finally {
      setBusy(null);
    }
  };

  const exportServerDwg = async () => {
    if (!designId) return;
    setBusy('export-dwg');
    setDwgFallbackBanner(null);
    try {
      const res = await designApi.get(`/designs/${designId}/dwg`, {
        params: { displayLengthUnit, layerConvention },
        responseType: 'blob',
        validateStatus: (s) => s === 200 || s === 503,
      });
      if (res.status === 503) {
        const raw = await (res.data as Blob).text();
        let msg = 'Native DWG export is not configured on this server.';
        try {
          const j = JSON.parse(raw) as { message?: string };
          if (j.message) msg = j.message;
        } catch {
          /* ignore */
        }
        setDwgFallbackBanner(msg);
        const dxfRes = await designApi.get(`/designs/${designId}/dxf`, {
          params: { displayLengthUnit, layerConvention },
          responseType: 'blob',
        });
        const url = URL.createObjectURL(dxfRes.data as Blob);
        const a = document.createElement('a');
        a.href = url;
        const safe = (state.designName || designId).replace(/[^a-z0-9-_]+/gi, '_').slice(0, 80);
        a.download = `${safe}.dxf`;
        document.body.appendChild(a);
        a.click();
        a.remove();
        URL.revokeObjectURL(url);
        setStatus({
          kind: 'ok',
          msg: 'DWG unavailable — downloaded DXF instead. Configure DWG_EXPORT_ODA_CMD for binary DWG.',
        });
        return;
      }
      const url = URL.createObjectURL(res.data as Blob);
      const a = document.createElement('a');
      a.href = url;
      const safe = (state.designName || designId).replace(/[^a-z0-9-_]+/gi, '_').slice(0, 80);
      a.download = `${safe}.dwg`;
      document.body.appendChild(a);
      a.click();
      a.remove();
      URL.revokeObjectURL(url);
      setStatus({ kind: 'ok', msg: 'Server DWG downloaded.' });
    } catch (err) {
      const m = await exportErrorMessage(err);
      setStatus({ kind: 'err', msg: m });
    } finally {
      setBusy(null);
    }
  };

  const onDwgFileServer = async (file: File) => {
    if (!designId) {
      setStatus({ kind: 'err', msg: 'Save the design first — DWG geometry import runs on the server.' });
      return;
    }
    setBusy('import-dwg');
    setStatus(null);
    try {
      const fd = new FormData();
      fd.append('file', file);
      const revision = useDesignStore.getState().revision;
      const res = await designApi.post<{
        design: { state: typeof state; currentRevision: number };
        summary: { walls: number; modules: number; dimensions: number; drafts: number };
      }>(`/designs/${designId}/dwg-import`, fd, {
        headers: {
          'Content-Type': 'multipart/form-data',
          'If-Match': `W/"${revision}"`,
        },
      });
      const s = res.data.summary;
      useDesignStore.getState().hydrateFromServer(res.data.design.state, res.data.design.currentRevision);
      setStatus({
        kind: 'ok',
        msg: `DWG imported ${s.walls} walls, ${s.modules} cabinets, ${s.dimensions} dims, ${s.drafts} drafts (native geometry, not tracing underlay).`,
      });
    } catch (err) {
      setStatus({ kind: 'err', msg: err instanceof Error ? err.message : 'DWG import failed' });
    } finally {
      setBusy(null);
    }
  };

  const onDxfFile = async (file: File) => {
    setBusy('import');
    setStatus(null);
    try {
      const text = await file.text();
      const parsed = parseDxf(text);
      if (
        parsed.walls.length === 0 &&
        parsed.modules.length === 0 &&
        parsed.dimensionHints.length === 0 &&
        parsed.hatchLoops.length === 0
      ) {
        throw new Error('No walls, cabinets, dimensions, or hatches on a recognised layer.');
      }
      const space = dxfToSpace(text, {
        name: file.name.replace(/\.dxf$/i, '') || 'Imported',
        idFactory: () => newId('dxf'),
      });
      addRoom(space);
      setStatus({
        kind: 'ok',
        msg: `Imported ${space.walls.length} walls, ${space.modules.length} cabinets, ${space.dimensions?.length ?? 0} dims, ${space.drafts?.length ?? 0} drafts into "${space.name}".`,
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
        CAD Interop (DXF / DWG)
      </div>
      <div
        className="rounded-md border border-[color:var(--border)] bg-[color:var(--muted)]/30 p-2 space-y-1.5"
        data-testid="interop-dwg-unified"
      >
        <p className="text-[10px] font-semibold uppercase tracking-wide text-[color:var(--muted-foreground)]">
          Import CAD file
        </p>
        <p className="text-[10px] text-[color:var(--muted-foreground)] leading-snug">
          <span className="font-medium">Geometry</span> merges walls/modules into the model (DWG server · DXF local).
          <span className="font-medium"> Underlay</span> is tracing-only — open the DXF tracing panel after import.
        </p>
        <ol className="list-decimal pl-4 text-[10px] text-[color:var(--muted-foreground)] space-y-0.5" data-testid="interop-dwg-workflow">
          <li>Save design — DWG import runs on server</li>
          <li>Import DWG geometry or download DXF/DWG export</li>
          <li>Review status line — fix layer/units if counts look wrong</li>
          <li>Re-export drawing pack or server DWG for round-trip check</li>
        </ol>
        {status ? (
          <p
            className={`text-[10px] ${status.kind === 'ok' ? 'text-emerald-700' : 'text-rose-700'}`}
            data-testid="interop-status-line"
          >
            {status.msg}
          </p>
        ) : null}
      </div>
      <p className="text-[10px] text-[color:var(--muted-foreground)] leading-snug">
        Round-trip walls, doors, windows, dimensions and cabinet footprints
        through AutoCAD R12 ASCII DXF. Imports add a new room — they
        never overwrite existing geometry.
      </p>
      {dwgFallbackBanner && (
        <div
          className="rounded-md border border-amber-500/40 bg-amber-500/10 px-2 py-1.5 text-[10px] text-amber-900"
          data-testid="dwg-roundtrip-fallback-banner"
        >
          {dwgFallbackBanner}
        </div>
      )}

      <section className="space-y-1.5">
        <div className="text-[10px] uppercase tracking-wide text-[color:var(--muted-foreground)]">
          Export
        </div>
        <p className="text-[10px] text-[color:var(--muted-foreground)]" data-testid="interop-cnc-formats">
          CNC: {Object.values(POSTPROCESSORS).map((p) => p.fileExt).join(' · ')}
        </p>
        <label className="flex items-center gap-2 text-[10px] text-[color:var(--muted-foreground)]">
          <span className="shrink-0">DXF layers</span>
          <select
            value={layerConvention}
            onChange={(e) => setLayerConvention(e.target.value as DxfLayerConvention)}
            className="min-w-0 flex-1 rounded border border-[color:var(--border)] bg-[color:var(--background)] px-1.5 py-1 text-[10px]"
          >
            <option value="lamna">Lamna (LMN_*)</option>
            <option value="aia">AIA-style (A-WALL, A-DOOR, …)</option>
          </select>
        </label>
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
              const text = emitDrawingPack(scoped, { displayLengthUnit, layerConvention });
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
          <>
            <button
              type="button"
              disabled={busy !== null}
              onClick={() => void exportServer()}
              className="w-full inline-flex items-center justify-center gap-1.5 rounded-md border border-[color:var(--border)] px-2 py-1.5 hover:bg-[color:var(--muted)] disabled:opacity-50"
            >
              <ArrowDownTrayIcon className="size-3.5" />
              Download from server (logged DXF)
            </button>
            <button
              type="button"
              disabled={busy !== null}
              onClick={() => void exportServerDwg()}
              className="w-full inline-flex items-center justify-center gap-1.5 rounded-md border border-[color:var(--border)] px-2 py-1.5 hover:bg-[color:var(--muted)] disabled:opacity-50"
              title="Binary DWG when the server has DWG_EXPORT_ODA_CMD configured; otherwise falls back to DXF with a banner."
            >
              <ArrowDownTrayIcon className="size-3.5" />
              Download DWG from server
            </button>
          </>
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
            if (f) void onDxfFile(f);
          }}
          disabled={busy !== null}
          className="block w-full text-[10px] file:mr-2 file:rounded-md file:border file:border-[color:var(--border)] file:bg-[color:var(--background)] file:px-2 file:py-1 file:text-[10px]"
        />
        {designId && (
          <input
            type="file"
            accept=".dwg,application/acad,application/x-acad"
            onChange={(e) => {
              const f = e.target.files?.[0];
              if (f) void onDwgFileServer(f);
              e.target.value = '';
            }}
            disabled={busy !== null}
            className="block w-full text-[10px] file:mr-2 file:rounded-md file:border border-dashed border-[color:var(--border)] file:bg-[color:var(--background)] file:px-2 file:py-1 file:text-[10px]"
            data-testid="interop-dwg-import"
          />
        )}
        <p className="text-[10px] text-[color:var(--muted-foreground)]">
          <ArrowUpTrayIcon className="inline size-3 mr-1" />
          DXF imports locally. <span className="font-medium">DWG</span> opens on the server and merges walls/modules into the saved design (not a tracing underlay).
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
        <input
          ref={ifcInputRef}
          type="file"
          accept=".ifc,.IFC"
          className="hidden"
          onChange={async (e) => {
            const file = e.target.files?.[0];
            e.target.value = '';
            if (!file || !designId) return;
            setBusy('ifc-import');
            try {
              const fd = new FormData();
              fd.append('file', file);
              const dry = await designApi.post(`/designs/${designId}/ifc-import?dryRun=1`, fd);
              const summary = (dry.data as { summary?: { walls: number; modules: number } }).summary;
              const ok = window.confirm(
                `Import preview: ${summary?.walls ?? 0} walls, ${summary?.modules ?? 0} modules. Merge into the first room?`
              );
              if (!ok) {
                setStatus({ kind: 'ok', msg: 'IFC import cancelled after preview.' });
                return;
              }
              const fd2 = new FormData();
              fd2.append('file', file);
              const { designRevision } = await saveSnapshot(designId);
              const res = await designApi.post<{
                design: { state: typeof state; currentRevision: number };
                summary: { walls: number; modules: number };
              }>(`/designs/${designId}/ifc-import`, fd2, {
                headers: {
                  'Content-Type': 'multipart/form-data',
                  'If-Match': `W/"${designRevision}"`,
                },
              });
              const s = res.data.summary;
              useDesignStore.getState().hydrateFromServer(res.data.design.state, res.data.design.currentRevision);
              setStatus({
                kind: 'ok',
                msg: `IFC4 imported ${s.walls} walls, ${s.modules} modules into the first room.`,
              });
            } catch (err) {
              setStatus({ kind: 'err', msg: err instanceof Error ? err.message : 'IFC import failed' });
            } finally {
              setBusy(null);
            }
          }}
        />
        <button
          type="button"
          disabled={!designId || busy !== null}
          onClick={() => ifcInputRef.current?.click()}
          className="w-full inline-flex items-center justify-center gap-1.5 rounded-md border border-[color:var(--border)] px-2 py-1.5 hover:bg-[color:var(--muted)] disabled:opacity-50"
          title={designId ? 'IFC4 import into first room (dry-run preview first)' : 'Save the design first'}
          data-testid="interop-ifc-import"
        >
          <ArrowUpTrayIcon className="size-3.5" />
          Import .ifc (IFC4)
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

      <SketchUpModelImport />
      <section className="space-y-1.5">
        <div className="text-[10px] uppercase tracking-wide text-[color:var(--muted-foreground)]">
          Convert 3D files
        </div>
        <input
          type="file"
          accept=".skp,.blend,.glb,.gltf,.obj,.fbx"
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
          This creates a converted file. Direct .skp conversion requires a SketchUp-capable worker.
          Use Import SketchUp model above to place a GLB in the room.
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
