import { toast } from 'sonner';
import { usePlaceLight } from '../../../hooks/usePlaceLight';
import { LightBulbIcon, PlusIcon, TrashIcon } from '@heroicons/react/24/outline';
import { useDesignStore } from '../../../stores/design.store';
import { useWorkspaceStore } from '../../../stores/workspace.store';
import { LUX_LEGEND, LIGHTING_CATALOG, luxRampColor } from '@lamna/parametric';
import { newId } from '../../../lib/ids';
import { LIGHT_DEFAULTS, makeFixture } from '@lamna/parametric';
import type { LightFixture } from '@lamna/types';

const KINDS: LightFixture['kind'][] = ['recessed', 'pendant', 'spot', 'cove', 'wall-wash', 'strip', 'track'];

/**
 * Lighting design panel — manage placeable `LightFixture` entities.
 *
 * Each fixture carries an IES preset slug and beam/lumen/kelvin overrides.
 * The Blender render worker reads these via `toBlenderLights()` and substitutes
 * the matching `.ies` profile when one is bundled (see `server/scripts/ies/`).
 */
export function LightingPanel() {
  const room = useDesignStore((s) => s.state.rooms.find((r) => r.id === s.selectedRoomId) ?? s.state.rooms[0]);
  const addLight = usePlaceLight();
  const updateLight = useDesignStore((s) => s.updateLight);
  const removeLight = useDesignStore((s) => s.removeLight);

  if (!room) {
    return <p className="p-4 text-xs text-[color:var(--muted-foreground)]">No room selected.</p>;
  }

  const onAdd = (kind: LightFixture['kind']) => {
    addLight(
      room.id,
      makeFixture({
        id: newId('light'),
        kind,
        x: 0,
        y: 0,
      })
    );
  };

  return (
    <div className="h-full flex flex-col text-xs">
      <header className="border-b border-[color:var(--border)] px-3 py-2 flex items-center gap-2">
        <LightBulbIcon className="size-3.5" />
        <span className="font-semibold">Lighting</span>
      </header>
      <SunControls />
      <HeatmapToggle />
      <div className="border-b border-[color:var(--border)] p-2 flex flex-wrap gap-1">
        {KINDS.map((k) => (
          <button
            key={k}
            type="button"
            onClick={() => onAdd(k)}
            className="inline-flex items-center gap-1 rounded-md border border-[color:var(--border)] px-1.5 py-0.5 text-[10px] hover:bg-[color:var(--muted)]"
          >
            <PlusIcon className="size-3" />
            {k}
          </button>
        ))}
      </div>
      <div className="border-b border-[color:var(--border)] p-2 max-h-40 overflow-y-auto space-y-1">
        <p className="text-[9px] uppercase tracking-wider text-[color:var(--muted-foreground)]">IES catalog</p>
        <div className="flex flex-col gap-0.5">
          {LIGHTING_CATALOG.map((row) => (
            <button
              key={row.id}
              type="button"
              onClick={() =>
                addLight(
                  room.id,
                  makeFixture({
                    id: newId('light'),
                    kind: row.kind,
                    x: 0,
                    y: 0,
                    iesPreset: row.iesPreset,
                    lumens: row.lumens,
                    beamDeg: row.beamDeg,
                    kelvin: row.kelvin,
                  })
                )
              }
              className="text-left rounded border border-[color:var(--border)] px-1.5 py-1 hover:bg-[color:var(--muted)]"
            >
              <span className="text-[10px] font-medium text-[color:var(--foreground)]">{row.label}</span>
              <span className="block text-[9px] text-[color:var(--muted-foreground)] tabular-nums">
                {row.kind}
                {row.iesPreset ? ` · ${row.iesPreset}` : ''}
                {row.lumens ? ` · ${row.lumens} lm` : ''}
                {row.beamDeg ? ` · ${row.beamDeg}°` : ''}
                {row.kelvin ? ` · ${row.kelvin} K` : ''}
              </span>
            </button>
          ))}
        </div>
      </div>
      <ul className="flex-1 overflow-auto divide-y divide-[color:var(--border)]">
        {(room.lights ?? []).length === 0 ? (
          <li className="p-3 text-[10px] text-[color:var(--muted-foreground)]">
            No fixtures placed. Add one above to start lighting design.
          </li>
        ) : (
          (room.lights ?? []).map((l) => {
            const def = (l.iesPreset ? LIGHT_DEFAULTS[l.iesPreset] : undefined) ?? {
              beamDeg: 60,
              lumens: 800,
              kelvin: 3000,
            };
            return (
              <li key={l.id} className="p-2 space-y-1">
                <div className="flex items-center gap-2">
                  {l.drawingNumber && <span className="font-mono">L-{String(l.drawingNumber).padStart(2, '0')}</span>}
                  <span className="text-[11px] font-medium uppercase tracking-wider w-20 truncate">{l.kind}</span>
                  <select
                    value={l.iesPreset ?? ''}
                    onChange={(e) => updateLight(room.id, l.id, { iesPreset: e.target.value as LightFixture['iesPreset'] })}
                    className="ws-input h-6 text-[11px] flex-1"
                  >
                    {Object.keys(LIGHT_DEFAULTS).map((p) => (
                      <option key={p} value={p}>
                        {p}
                      </option>
                    ))}
                  </select>
                  <button
                    type="button"
                    onClick={() => updateLight(room.id, l.id, { on: l.on === false })}
                    className={`px-1.5 py-0.5 text-[10px] uppercase tracking-wider rounded ${
                      l.on === false ? 'bg-[color:var(--muted)] text-[color:var(--muted-foreground)]' : 'bg-amber-500 text-black'
                    }`}
                  >
                    {l.on === false ? 'off' : 'on'}
                  </button>
                  <button
                    type="button"
                    onClick={() => removeLight(room.id, l.id)}
                    className="text-[color:var(--muted-foreground)] hover:text-red-600"
                    title="Remove fixture"
                  >
                    <TrashIcon className="size-3.5" />
                  </button>
                </div>
                <div className="grid grid-cols-4 gap-1">
                  <NumField label="x mm" value={l.x} onChange={(v) => updateLight(room.id, l.id, { x: v })} />
                  <NumField label="y mm" value={l.y} onChange={(v) => updateLight(room.id, l.id, { y: v })} />
                  <NumField label="z mm" value={l.z} onChange={(v) => updateLight(room.id, l.id, { z: v })} />
                  <NumField
                    label="beam°"
                    value={l.beamDeg ?? def.beamDeg}
                    onChange={(v) => updateLight(room.id, l.id, { beamDeg: v })}
                  />
                  <NumField
                    label="lm"
                    value={l.lumens ?? def.lumens}
                    onChange={(v) => updateLight(room.id, l.id, { lumens: v })}
                  />
                  <NumField
                    label="K"
                    value={l.kelvin ?? def.kelvin}
                    onChange={(v) => updateLight(room.id, l.id, { kelvin: v })}
                  />
                </div>
                <IesUrlField
                  value={l.iesUrl ?? ''}
                  onChange={(v) =>
                    updateLight(room.id, l.id, { iesUrl: v.trim() === '' ? undefined : v.trim() })
                  }
                />
              </li>
            );
          })
        )}
      </ul>
    </div>
  );
}

function IesUrlField({ value, onChange }: { value: string; onChange: (v: string) => void }) {
  const onPick = async (file: File | null) => {
    if (!file) return;
    if (file.size > 224000) { toast.error('Choose an IES profile under 224 KB.'); return; }
    try {
      const text = await file.text();
      if (!/^IES/i.test(text.trimStart()) || !/^TILT=NONE\s*$/im.test(text)) {
        toast.error('Choose an LM-63 IES file with TILT=NONE.');
        return;
      }
      const reader = new FileReader();
      reader.onload = () => onChange(String(reader.result));
      reader.onerror = () => toast.error('Could not read the IES file.');
      reader.readAsDataURL(file);
    } catch { toast.error('Could not read the IES file.'); }
  };
  return (
    <div className="flex items-center gap-1">
      <span className="text-[9px] uppercase tracking-wider text-[color:var(--muted-foreground)] w-10">
        IES
      </span>
      <input
        type="text"
        value={value.startsWith('data:') ? '(uploaded)' : value}
        readOnly={value.startsWith('data:')}
        placeholder="Preview URL or upload .ies" title="Upload an IES file to include its distribution in the Cycles render."
        onChange={(e) => onChange(e.target.value)}
        className="ws-input h-6 text-[10px] flex-1"
      />
      <label className="px-1.5 py-0.5 text-[10px] uppercase tracking-wider rounded border border-[color:var(--border)] cursor-pointer hover:bg-[color:var(--muted)]">
        Upload
        <input
          type="file"
          accept=".ies,application/octet-stream"
          className="hidden"
          onChange={(e) => onPick(e.target.files?.[0] ?? null)}
        />
      </label>
      {value && (
        <button
          type="button"
          onClick={() => onChange('')}
          title="Clear custom IES profile"
          className="text-[color:var(--muted-foreground)] hover:text-red-600"
        >
          <TrashIcon className="size-3" />
        </button>
      )}
    </div>
  );
}

/**
 * Sun + daylight controls. Edits the design-wide `state.sun` so every
 * room's 3D preview shares the same solar position. Numbers are stored
 * verbatim; `Preview3D.SunLight` reads them via `sunDirection()` to
 * place a shadow-casting `directionalLight`.
 */
/**
 * Renders the lux-heatmap toggle and a simple legend strip. The toggle
 * flips `workspace.lights.heatmap` which the 3D preview observes to
 * mount the `LuxHeatmap` plane. We also publish a smooth gradient bar
 * driven by `luxRampColor()` and an Infurnia-style threshold ladder so
 * designers can read what each colour corresponds to.
 */
function HeatmapToggle() {
  const enabled = useWorkspaceStore((s) => s.lights.heatmap);
  const toggle = useWorkspaceStore((s) => s.toggleLuxHeatmap);
  const stops = Array.from({ length: 32 }, (_, i) => luxRampColor(i / 31));
  const grad = `linear-gradient(to right, ${stops.join(',')})`;
  return (
    <div className="border-b border-[color:var(--border)] p-2 space-y-1">
      <div className="flex items-center justify-between">
        <label className="text-[10px] uppercase tracking-wider text-[color:var(--muted-foreground)]">
          Lux heatmap
        </label>
        <button
          type="button"
          onClick={toggle}
          className={`text-[10px] rounded border border-[color:var(--border)] px-1.5 py-0.5 ${
            enabled ? 'bg-[color:var(--accent)] text-white' : 'hover:bg-[color:var(--muted)]'
          }`}
        >
          {enabled ? 'On' : 'Off'}
        </button>
      </div>
      {enabled && (
        <>
          <div style={{ background: grad, height: 6, borderRadius: 3 }} />
          <div className="flex justify-between text-[9px] text-[color:var(--muted-foreground)]">
            {LUX_LEGEND.map((l) => (
              <span key={l.label}>{l.lux}</span>
            ))}
          </div>
        </>
      )}
    </div>
  );
}

function SunControls() {
  const sun = useDesignStore((s) => s.state.sun);
  const setSun = useDesignStore((s) => s.setSun);
  const cur = sun ?? {
    lat: 28.6,
    lon: 77.2,
    hour: 12,
    dayOfYear: 80,
    northRotationDeg: 0,
    skyIntensity: 1,
    enabled: true,
  };
  const patch = (p: Partial<typeof cur>) => setSun({ ...cur, ...p });
  return (
    <div className="border-b border-[color:var(--border)] p-2 space-y-1">
      <div className="flex items-center justify-between">
        <span className="text-[10px] uppercase tracking-wider text-[color:var(--muted-foreground)]">
          Sun &amp; daylight
        </span>
        <label className="inline-flex items-center gap-1 text-[10px]">
          <input
            type="checkbox"
            checked={cur.enabled !== false}
            onChange={(e) => patch({ enabled: e.target.checked })}
          />
          enabled
        </label>
      </div>
      <div className="grid grid-cols-3 gap-1">
        <NumField label="Lat" value={cur.lat} onChange={(v) => patch({ lat: v })} />
        <NumField label="Lon" value={cur.lon} onChange={(v) => patch({ lon: v })} />
        <NumField label="N°" value={cur.northRotationDeg} onChange={(v) => patch({ northRotationDeg: v })} />
        <NumField label="Hour" value={cur.hour} onChange={(v) => patch({ hour: v })} />
        <NumField label="DOY" value={cur.dayOfYear} onChange={(v) => patch({ dayOfYear: v })} />
        <NumField label="Sky×" value={cur.skyIntensity} onChange={(v) => patch({ skyIntensity: v })} />
      </div>
    </div>
  );
}

function NumField({ label, value, onChange }: { label: string; value: number; onChange: (n: number) => void }) {
  return (
    <label className="flex flex-col gap-0.5">
      <span className="text-[9px] uppercase tracking-wider text-[color:var(--muted-foreground)]">{label}</span>
      <input
        type="number"
        value={value}
        onChange={(e) => onChange(Number(e.target.value))}
        className="ws-input h-6 text-[11px] tabular-nums"
      />
    </label>
  );
}
