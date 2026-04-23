import { useState } from 'react';
import { MapIcon } from '@heroicons/react/24/outline';
import { toast } from 'sonner';
import { firstSitePlotPolygon, parseDxf, parseGeoJsonPlotPolygon } from '@lamna/dwg';
import type { DisplayLengthUnit } from '../../../lib/lengthDisplay';
import { useDesignStore } from '../../../stores/design.store';
import { useWorkspaceStore } from '../../../stores/workspace.store';

/**
 * Phase A — site / world metadata (`DesignState.world`). Feeds multi-building
 * campus workflows and aligns solar studies with true north when combined
 * with the Lighting panel's sun model.
 */
export function WorldSitePanel() {
  const world = useDesignStore((s) => s.state.world);
  const patchWorld = useDesignStore((s) => s.patchWorld);
  const setWorld = useDesignStore((s) => s.setWorld);
  const setSun = useDesignStore((s) => s.setSun);
  const sun = useDesignStore((s) => s.state.sun);
  const displayLengthUnit = useWorkspaceStore((s) => s.displayLengthUnit);
  const setDisplayLengthUnit = useWorkspaceStore((s) => s.setDisplayLengthUnit);
  const [geoMode, setGeoMode] = useState<'wgs84' | 'mm'>('wgs84');

  const applyPlot = (points: { x: number; y: number }[], label: string) => {
    if (points.length < 3) {
      toast.error('Plot needs at least 3 vertices');
      return;
    }
    patchWorld({ plotPolygon: points });
    toast.success(`${label}: ${points.length} vertices`);
  };

  return (
    <div className="h-full flex flex-col text-xs">
      <div className="border-b border-[color:var(--border)] px-3 py-2 flex items-center gap-2">
        <MapIcon className="size-3.5" />
        <span className="font-semibold">Site &amp; world</span>
      </div>
      <div className="p-3 space-y-3 flex-1 overflow-auto">
        <p className="text-[10px] text-[color:var(--muted-foreground)] leading-snug">
          Import a <strong>plot footprint</strong> into <code className="text-[10px]">world.plotPolygon</code> (site-local mm).
          GeoJSON: Polygon or Feature with Polygon. DXF: closed <strong>LWPOLYLINE</strong> on a layer named like SITE, PLOT, or BOUNDARY.
        </p>

        <div className="rounded border border-[color:var(--border)] p-2 space-y-1.5">
          <div className="text-[10px] font-semibold uppercase tracking-wide text-[color:var(--muted-foreground)]">
            Workspace length labels
          </div>
          <p className="text-[10px] text-[color:var(--muted-foreground)] leading-snug">
            Plan scale bar, measurement HUD, and wall auto-dimensions. Geometry and saves stay in <strong>mm</strong>.
          </p>
          <select
            value={displayLengthUnit}
            onChange={(e) => setDisplayLengthUnit(e.target.value as DisplayLengthUnit)}
            className="w-full rounded border border-[color:var(--border)] bg-[color:var(--background)] px-2 py-1 text-[11px]"
          >
            <option value="mm">mm</option>
            <option value="cm">cm</option>
            <option value="m">m</option>
            <option value="ft-in">ft / in</option>
          </select>
        </div>

        <div className="rounded border border-[color:var(--border)] p-2 space-y-2">
          <div className="text-[10px] font-semibold uppercase tracking-wide text-[color:var(--muted-foreground)]">
            GeoJSON
          </div>
          <div className="flex gap-2 text-[10px]">
            <label className="flex items-center gap-1 cursor-pointer">
              <input type="radio" checked={geoMode === 'wgs84'} onChange={() => setGeoMode('wgs84')} />
              WGS84 (lon, lat)
            </label>
            <label className="flex items-center gap-1 cursor-pointer">
              <input type="radio" checked={geoMode === 'mm'} onChange={() => setGeoMode('mm')} />
              Already mm
            </label>
          </div>
          <input
            type="file"
            accept=".json,.geojson,application/geo+json"
            className="block w-full text-[10px] file:mr-2 file:rounded file:border file:border-[color:var(--border)] file:bg-[color:var(--muted)] file:px-2 file:py-0.5"
            onChange={async (e) => {
              const f = e.target.files?.[0];
              e.target.value = '';
              if (!f) return;
              try {
                const text = await f.text();
                const pts = parseGeoJsonPlotPolygon(text, geoMode);
                applyPlot(pts, 'GeoJSON');
              } catch (err) {
                toast.error(err instanceof Error ? err.message : 'GeoJSON import failed');
              }
            }}
          />
        </div>

        <div className="rounded border border-[color:var(--border)] p-2 space-y-2">
          <div className="text-[10px] font-semibold uppercase tracking-wide text-[color:var(--muted-foreground)]">
            DXF outline
          </div>
          <input
            type="file"
            accept=".dxf,text/plain"
            className="block w-full text-[10px] file:mr-2 file:rounded file:border file:border-[color:var(--border)] file:bg-[color:var(--muted)] file:px-2 file:py-0.5"
            onChange={async (e) => {
              const f = e.target.files?.[0];
              e.target.value = '';
              if (!f) return;
              try {
                const text = await f.text();
                if (!/ENTITIES/i.test(text)) {
                  toast.error('Not a valid ASCII DXF');
                  return;
                }
                const parsed = parseDxf(text);
                const poly = firstSitePlotPolygon(parsed);
                if (!poly) {
                  toast.error('No closed site/plot LWPOLYLINE found (name layer SITE, PLOT, BOUNDARY, …)');
                  return;
                }
                applyPlot(poly, 'DXF');
              } catch (err) {
                toast.error(err instanceof Error ? err.message : 'DXF import failed');
              }
            }}
          />
        </div>

        {world?.plotPolygon && world.plotPolygon.length > 0 ? (
          <div className="flex items-center justify-between gap-2 text-[10px] text-[color:var(--muted-foreground)]">
            <span>
              Plot: <strong className="text-[color:var(--foreground)]">{world.plotPolygon.length}</strong> vertices
            </span>
            <button
              type="button"
              onClick={() => patchWorld({ plotPolygon: undefined })}
              className="rounded border border-[color:var(--border)] px-2 py-0.5 hover:bg-[color:var(--muted)]"
            >
              Clear plot
            </button>
          </div>
        ) : null}

        <p className="text-[10px] text-[color:var(--muted-foreground)] leading-snug border-t border-[color:var(--border)] pt-2">
          Set <strong>geo</strong> and <strong>true north</strong> below for documentation and daylight.
        </p>

        <label className="block space-y-0.5">
          <span className="text-[10px] uppercase tracking-wide text-[color:var(--muted-foreground)]">Latitude °</span>
          <input
            type="number"
            step="0.0001"
            min={-90}
            max={90}
            value={world?.lat ?? ''}
            placeholder="e.g. 12.97"
            onChange={(e) => {
              const raw = e.target.value;
              if (raw === '') {
                patchWorld({ lat: undefined });
                return;
              }
              const v = Number(raw);
              patchWorld({ lat: Number.isFinite(v) ? v : undefined });
            }}
            className="w-full rounded border border-[color:var(--border)] bg-[color:var(--background)] px-2 py-1 text-[11px]"
          />
        </label>
        <label className="block space-y-0.5">
          <span className="text-[10px] uppercase tracking-wide text-[color:var(--muted-foreground)]">Longitude °</span>
          <input
            type="number"
            step="0.0001"
            min={-180}
            max={180}
            value={world?.lon ?? ''}
            placeholder="e.g. 77.59"
            onChange={(e) => {
              const raw = e.target.value;
              if (raw === '') {
                patchWorld({ lon: undefined });
                return;
              }
              const v = Number(raw);
              patchWorld({ lon: Number.isFinite(v) ? v : undefined });
            }}
            className="w-full rounded border border-[color:var(--border)] bg-[color:var(--background)] px-2 py-1 text-[11px]"
          />
        </label>

        <label className="block space-y-0.5">
          <span className="text-[10px] uppercase tracking-wide text-[color:var(--muted-foreground)]">
            North rotation (plan +Y vs true N, ° CCW)
          </span>
          <input
            type="range"
            min={-180}
            max={180}
            step={1}
            value={world?.northRotationDeg ?? 0}
            onChange={(e) => patchWorld({ northRotationDeg: Number(e.target.value) })}
            className="block w-full"
          />
          <div className="text-[10px] font-mono text-[color:var(--muted-foreground)]">
            {(world?.northRotationDeg ?? 0).toFixed(0)}°
          </div>
        </label>

        <label className="block space-y-0.5">
          <span className="text-[10px] uppercase tracking-wide text-[color:var(--muted-foreground)]">Site plan display unit</span>
          <select
            value={world?.unit ?? 'mm'}
            onChange={(e) =>
              patchWorld({
                unit: e.target.value as 'mm' | 'cm' | 'm' | 'ft-in',
              })
            }
            className="w-full rounded border border-[color:var(--border)] bg-[color:var(--background)] px-2 py-1 text-[11px]"
          >
            <option value="mm">mm</option>
            <option value="cm">cm</option>
            <option value="m">m</option>
            <option value="ft-in">ft / in</option>
          </select>
        </label>

        <button
          type="button"
          onClick={() => {
            if (world?.lat == null && world?.lon == null) return;
            setSun({
              lat: world?.lat ?? sun?.lat ?? 28.6,
              lon: world?.lon ?? sun?.lon ?? 77.2,
              hour: sun?.hour ?? 12,
              dayOfYear: sun?.dayOfYear ?? 80,
              northRotationDeg: world?.northRotationDeg ?? sun?.northRotationDeg ?? 0,
              skyIntensity: sun?.skyIntensity ?? 1,
              enabled: sun?.enabled ?? true,
            });
          }}
          disabled={world?.lat == null && world?.lon == null}
          className="w-full rounded border border-[color:var(--border)] px-2 py-1.5 text-[11px] hover:bg-[color:var(--muted)] disabled:opacity-40"
        >
          Copy geo + north → Sun (daylight panel)
        </button>
        <p className="text-[10px] text-[color:var(--muted-foreground)] leading-snug">
          Server Blender stills / panos merge the same fields automatically: when <code className="text-[10px]">sun</code>{' '}
          omits lat/lon or north, values from <code className="text-[10px]">world</code> fill in before computing sun angles.
        </p>

        <button
          type="button"
          onClick={() => setWorld(null)}
          className="w-full rounded border border-red-200 text-red-700 px-2 py-1 text-[11px] hover:bg-red-50"
        >
          Clear site metadata
        </button>
      </div>
    </div>
  );
}
