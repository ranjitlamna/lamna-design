import { useState } from 'react';
import { RoomLightingPresetSchema, type Space, type WardrobeInternal } from '@lamna/types';
import { wardrobeLedStrip, drawingUnitNumbers } from '@lamna/parametric';
import { useDesignStore } from '../../../stores/design.store';
import { useWorkspaceStore } from '../../../stores/workspace.store';
import { newId } from '../../../lib/ids';
import { snapWardrobeOffsetMm } from '../../../lib/wardrobeUvSnap';
import { NumberField, TextField } from '../inspector/Field';

export function PreviewLighting({ room }: { room: Space }) {
  const hour = useWorkspaceStore(s => s.daylightHour);
  const setHour = useWorkspaceStore(s => s.setDaylightHour);
  const lightsOn = useWorkspaceStore(s => s.lightsOn);
  const toggleLights = useWorkspaceStore(s => s.toggleLights);
  const setRoomIbl = useDesignStore(s => s.setRoomIbl);
  const locked = useDesignStore(s => s.workflowLocked);
  const time = [Math.floor(hour), Math.round(hour % 1 * 60)].map(n => String(n).padStart(2, '0')).join(':');
  return <div className="space-y-2 text-xs">
    <p>These controls affect the live preview only.</p>
    <label className="flex items-center gap-2">Preview time
      <input type="range" min={0} max={24} step={.25} title="Time of day" className="min-w-0 flex-1"
        value={hour} onChange={e => setHour(Number(e.target.value))} />
      {time}
    </label>
    <label className="flex items-center gap-2">
      <input type="checkbox" checked={lightsOn} onChange={toggleLights} /> Walkthrough lights
    </label>
    <label>Preview lighting
      <select className="ws-input" disabled={locked} value={room.ibl?.presetOverride ?? ''}
        onChange={e => setRoomIbl(room.id, { ...room.ibl,
          presetOverride: e.target.value ? RoomLightingPresetSchema.parse(e.target.value) : undefined })}>
        <option value="">Room default</option>
        {RoomLightingPresetSchema.options.map(preset => <option key={preset} value={preset}>{preset}</option>)}
      </select>
    </label>
    <NumberField label="IBL intensity" disabled={locked} value={room.ibl?.intensity ?? 1} min={0} max={3} step={.1} unit="×"
      onChange={intensity => setRoomIbl(room.id, { ...room.ibl, intensity })} />
  </div>;
}

export function CabinetLighting({ room }: { room: Space }) {
  const selected = useDesignStore(s => s.selectedModuleId);
  const locked = useDesignStore(s => s.workflowLocked);
  const [choice, setChoice] = useState('');
  const roomId = room.id;
  const addWardrobeInternal = useDesignStore((s) => s.addWardrobeInternal);
  const updateWardrobeInternal = useDesignStore((s) => s.updateWardrobeInternal);
  const removeWardrobeInternal = useDesignStore((s) => s.removeWardrobeInternal);
  const mod = room.modules.find(m => m.id === choice) ?? room.modules.find(m => m.id === selected) ?? room.modules[0];
  if (!mod) return <p className="text-xs">Add a cabinet to place an LED strip.</p>;
  const moduleId = mod.id;
  const style = room.moduleStyles?.find(ms => ms.moduleId === moduleId);
  const numbers = drawingUnitNumbers(room);
  const strips = room.wardrobeInternals?.filter(w => w.moduleId === moduleId && w.kind === 'led-strip') ?? [];
  const shelfLight: WardrobeInternal = {
    id: moduleId,
    moduleId,
    kind: 'led-strip',
    anchor: 'shutter',
    u: 8,
    v: 0,
    width: mod.width - 2 * mod.thick - 16,
    height: 8,
    ledKelvin: 3500,
    ledLumensPerM: 300,
  };
  const canAddShelfLight = wardrobeLedStrip(mod, shelfLight, style) !== null;
  return <div className="space-y-2 text-xs">
    <label>Cabinet
      <select className="ws-input" value={moduleId} onChange={e => setChoice(e.target.value)}>
        {room.modules.map(m => <option key={m.id} value={m.id}>Unit {numbers.get(m.id)} · {m.type} {m.width} mm</option>)}
      </select>
    </label>
    {locked ? <p>Unlock the design to edit LED strips.</p> : <>
      {canAddShelfLight && <button
        type="button"
        data-testid="add-shelf-led-strip"
        className="w-full rounded-md border border-[color:var(--border)] px-2 py-1 text-[10px] font-medium hover:bg-[color:var(--muted)] mb-2"
        onClick={() => addWardrobeInternal(roomId, { ...shelfLight, id: newId('wint') })}
      >
        + Add shelf LED strip
      </button>}
      {!canAddShelfLight && <p>This cabinet cannot fit a shelf LED strip.</p>}
      {strips.map((w, index) => <details key={w.id} className="rounded border p-2">
        <summary className="cursor-pointer">LED strip {index + 1} · {w.ledLumensPerM ?? 900} lm/m</summary>
        <div className="mt-2 grid grid-cols-2 gap-2">
          <NumberField label="Strip length" value={w.width}
            onChange={width => updateWardrobeInternal(roomId, w.id, { width })} min={1} max={4000} step={1} />
          <label className="col-span-2">
            <span className="text-[9px] text-[color:var(--muted-foreground)]">Anchor face</span>
            <select
              className="ws-input w-full h-6 text-[10px]"
              value={w.anchor ?? 'shutter'}
              onChange={(e) =>
                updateWardrobeInternal(roomId, w.id, {
                  anchor: e.target.value as WardrobeInternal['anchor'],
                })
              }
            >
              {(['shutter', 'back', 'left', 'right', 'top', 'bottom'] as const).map((a) => (
                <option key={a} value={a}>
                  {a}
                </option>
              ))}
            </select>
          </label>
          <NumberField
            label={(w.anchor === 'left' || w.anchor === 'right' ? 'Height from bottom' : 'Offset from left')}
            value={w.u ?? 0}
            onChange={(u) => updateWardrobeInternal(roomId, w.id, { u: snapWardrobeOffsetMm(u) })}
            min={0}
            max={4000}
            step={32}
          />
          <NumberField
            label={(w.anchor === 'shutter' ? 'Drop from top' : w.anchor === 'back' ? 'Height from bottom' : 'Offset from back')}
            value={w.v ?? 0}
            onChange={(v) => updateWardrobeInternal(roomId, w.id, { v: w.anchor === 'shutter' ? v : snapWardrobeOffsetMm(v) })}
            min={0}
            max={4000}
            step={w.anchor === 'shutter' ? 1 : 32}
            unit={w.anchor === 'shutter' ? 'mm' : undefined}
          />
          {w.anchor === 'shutter' && <NumberField
            label="Inset from shelf front"
            unit="mm"
            value={w.ledInsetFromFrontMm ?? 0}
            onChange={(ledInsetFromFrontMm) => updateWardrobeInternal(roomId, w.id, {
              ledInsetFromFrontMm: ledInsetFromFrontMm || undefined,
            })}
            min={0}
            max={mod.depth}
          />}
          {w.anchor === 'shutter' && (
            <label className="inspector-field">
              <span>Light direction</span>
              <select
                className="ws-input w-full"
                value={w.ledAim ?? 'down'}
                onChange={event => updateWardrobeInternal(roomId, w.id, {
                  ledAim: event.target.value === 'down' ? undefined : event.target.value as WardrobeInternal['ledAim'],
                })}
              >
                <option value="down">Down</option>
                <option value="cabinet-back">Toward cabinet back</option>
                <option value="cabinet-back-shallow">Down toward cabinet back (15°)</option>
                <option value="cabinet-back-down">Down toward cabinet back (45°)</option>
              </select>
            </label>
          )}
          <label className="inspector-field col-span-2">
            <span>Profile optic</span>
            <select
              className="ws-input w-full"
              value={w.ledOptic ?? 'wide'}
              onChange={event => updateWardrobeInternal(roomId, w.id, {
                ledOptic: event.target.value === 'focused-60' ? 'focused-60' : undefined,
              })}
            >
              <option value="wide">Wide diffuser</option>
              <option value="focused-60">Focused lens (60° across strip)</option>
            </select>
            {w.ledOptic && <small>Visible in native Cycles renders.</small>}
          </label>
          <NumberField
            label="Color temperature"
            unit="K"
            value={w.ledKelvin ?? 4000}
            onChange={(ledKelvin) => updateWardrobeInternal(roomId, w.id, { ledKelvin })}
            min={2500}
            max={6500}
            step={100}
          />
          <NumberField
            label="Output (lm/m)"
            unit=""
            value={w.ledLumensPerM ?? 900}
            onChange={(ledLumensPerM) => updateWardrobeInternal(roomId, w.id, { ledLumensPerM })}
            min={50}
            max={5000}
            step={50}
          />
          <div className="col-span-2">
            <TextField
              label="Driver SKU"
              value={w.ledDriverSku ?? ''}
              onChange={(ledDriverSku) =>
                updateWardrobeInternal(roomId, w.id, { ledDriverSku: ledDriverSku || undefined })
              }
            />
          </div>
          <div className="col-span-2">
            <TextField
              label="Hardware SKU"
              value={w.hardwareSku ?? ''}
              onChange={(hardwareSku) =>
                updateWardrobeInternal(roomId, w.id, { hardwareSku: hardwareSku || undefined })
              }
            />
          </div>
            <button
              type="button"
              className="shrink-0 text-red-600 hover:underline"
              onClick={() => removeWardrobeInternal(roomId, w.id)}
            >
              Remove
            </button>
        </div>
      </details>)}
    </>}
  </div>;
}
