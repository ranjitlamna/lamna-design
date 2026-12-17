import { toast } from 'sonner';
import { FixtureSpecification } from '../RenderAppearanceControls';
import { useState } from 'react';
import { usePlaceLight } from '../../../hooks/usePlaceLight';
import { PlusIcon, TrashIcon } from '@heroicons/react/24/outline';
import { useDesignStore } from '../../../stores/design.store';
import { useWorkspaceStore } from '../../../stores/workspace.store';
import { LUX_LEGEND, LIGHTING_CATALOG, architecturalLightGeometry, architecturalLightTarget, fixtureBeamDegrees, furnitureLampSettings, furnitureModelFit, supportsPendantGlobeFinish, supportsPendantPhotometry, isDirectionalLinearProfile, isHangingFixture, luxRampColor, placedFurnitureModel } from '@lamna/parametric';
import { newId } from '../../../lib/ids';
import { readIesPhotometry } from '../../../lib/iesPhotometry';
import { ceilingFixtureHeightAt, closedRoomBoundary, falseCeilingHeightMm, falseCeilingPolygon, initialFixturePosition, LIGHT_DEFAULTS, makeFixture, planRecessedGrid, spotConeAtConstantBeam, wallWashSetbackMm } from '@lamna/parametric';
import type { LightFixture } from '@lamna/types';
import { catalogueLightAt, worktopTaskStrips } from '../../../lib/placeCatalogLight';
import { currentBeamImpact, currentSurfaceTarget } from '../../../lib/previewSurfaceTarget';
import elcoWallWash from '../../../assets/photometry/E811L6035H2.ies?raw';
import elcoKotoDownlight from '../../../assets/photometry/ELK0930-60D.ies?raw';
import { Field, NumberField } from '../inspector/Field';

const KINDS: LightFixture['kind'][] = ['recessed', 'pendant', 'spot', 'cove', 'wall-wash', 'strip', 'track'];
// Published LM-63 distributions. Fixture output and colour temperature remain editable.
// https://assets.elcolighting.com/s3fs-public/dl-resource/files/E811L6035H2.ies
// https://assets.elcolighting.com/s3fs-public/ELK0930-60D.ies
const iesDataUrl = (text: string) => 'data:application/octet-stream;base64,' + btoa(text.replace(/\r\n/g, '\n'));
const opticalProfiles = [
  { id: 'elco', article: 'E811L6035H2', label: 'wall wash', url: iesDataUrl(elcoWallWash) },
  { id: 'elco-koto', article: 'ELK0930-60D', label: 'Koto wide downlight', url: iesDataUrl(elcoKotoDownlight) },
];

/**
 * Lighting design panel — manage placeable `LightFixture` entities.
 *
 * Each fixture carries an IES preset slug and beam/lumen/kelvin overrides.
 * The Blender render worker reads these via `toBlenderLights()` and substitutes
 * the matching `.ies` profile when one is bundled (see `server/scripts/ies/`).
 */
export function LightingPanel({ pick, setPick }: { pick: string; setPick: (id: string) => void }) {
  const [kind, setKind] = useState<LightFixture['kind']>('recessed');
  const room = useDesignStore((s) => s.state.rooms.find((r) => r.id === s.selectedRoomId) ?? s.state.rooms[0]);
  const addLight = usePlaceLight();
  const updateLight = useDesignStore((s) => s.updateLight);
  const updateDecor = useDesignStore((s) => s.updateDecor);
  const workflowLocked = useDesignStore((s) => s.workflowLocked);
  const removeLight = useDesignStore((s) => s.removeLight);
  const [gridCount, setGridCount] = useState(4);
  const [placingGrid, setPlacingGrid] = useState(false);
  const [stripOutput, setStripOutput] = useState(120);
  const [placingStrips, setPlacingStrips] = useState(false);
  const [beamCheck, setBeamCheck] = useState<{ id: string; target: LightFixture['target']; text: string }>();
  const [beamWidthLocks, setBeamWidthLocks] = useState<Record<string, boolean>>({});

  if (!room) {
    return <p className="p-4 text-xs text-[color:var(--muted-foreground)]">No room selected.</p>;
  }

  const tables = (room.decor ?? []).filter(item => placedFurnitureModel(item)?.decorKind === 'dining');
  const seating = (room.decor ?? []).flatMap(item => {
    const model = placedFurnitureModel(item);
    if (model?.decorKind !== 'chair' && model?.decorKind !== 'sofa') return [];
    const fit = furnitureModelFit(item);
    if (!fit) return [];
    return [{ id: item.id, name: model.name, target: {
      ...item.position, z: Math.round(fit.bottom + fit.height * .76),
    } }];
  });
  const aimAtSurface = (fixture: LightFixture, apply: (target: NonNullable<LightFixture['target']>) => void) => {
    const target = currentSurfaceTarget(room.id);
    if (!target) { toast.info('Centre a visible room surface in the 3D view.'); return; }
    if (Math.hypot(target.x - fixture.x, target.y - fixture.y, target.z - fixture.z) < 1) {
      toast.info('Choose a surface away from the light.'); return;
    }
    apply(target);
  };

  const placeFixture = async (fixture: LightFixture) => {
    if (workflowLocked) return;
    if (await addLight(room.id, fixture)) setPick('fixture:' + fixture.id);
  };
  const onAdd = (kind: LightFixture['kind']) => {
    void placeFixture(makeFixture({
      id: newId('light'),
      kind,
      ...initialFixturePosition(room),
      ...(kind === 'recessed' && { z: falseCeilingHeightMm(room) }),
      ...(kind === 'rectangular-area' && { z: Math.max(0, falseCeilingHeightMm(room) - 100) }),
    }));
  };

  const addGrid = async () => {
    const ring = room.falseCeiling?.enabled ? falseCeilingPolygon(room) :
      closedRoomBoundary(room)?.map(([x, y]) => ({ x, y })) ?? [];
    if (ring.length < 3) { toast.info('Draw a closed room outline first.'); return; }
    const positions = planRecessedGrid(room, ring, gridCount, falseCeilingHeightMm(room), LIGHT_DEFAULTS['recessed-wide'].beamDeg);
    if (!positions.length) { toast.info('There is no clear ceiling space for this grid.'); return; }
    const pending = positions.filter(p => !room.lights?.some(l =>
      l.kind === 'recessed' && Math.hypot(l.x - p.x, l.y - p.y) < 100));
    if (!pending.length) { toast.info('Each grid position already has a downlight.'); return; }
    if ((room.lights?.length ?? 0) + pending.length > 200) { toast.error('This grid exceeds the room limit of 200 fixtures.'); return; }
    setPlacingGrid(true);
    try {
      for (const point of pending) {
        const placed = await addLight(room.id, makeFixture({ kind: 'recessed', id: newId('light'),
          x: point.x, y: point.y, z: ceilingFixtureHeightAt(room, point), iesPreset: 'recessed-wide',
          ...LIGHT_DEFAULTS['recessed-wide'] }));
        if (!placed) return;
      }
      toast.success(`Placed ${pending.length} downlights in ${room.name}.`);
    } finally { setPlacingGrid(false); }
  };

  const addWorktopStrips = async () => {
    const pending = worktopTaskStrips(room, stripOutput);
    if (!pending.length) {
      toast.info('No new cabinet undersides above a worktop can fit a strip.');
      return;
    }
    if ((room.lights?.length ?? 0) + pending.length > 200) {
      toast.error('These strips exceed the room limit of 200 fixtures.');
      return;
    }
    setPlacingStrips(true);
    try {
      for (const fixture of pending) {
        if (!await addLight(room.id, fixture)) return;
      }
      toast.success(`Placed ${pending.length} worktop task ${pending.length === 1 ? 'strip' : 'strips'}.`);
    } finally {
      setPlacingStrips(false);
    }
  };

  const placementTools = (
    <>
      <HeatmapToggle />
      <div className="flex flex-wrap items-end gap-2 border-b border-[color:var(--border)] p-2">
        <label className="min-w-0 text-xs">Downlights in grid
          <input className="ws-input block w-16" type="number" min={1} max={64} value={gridCount || ''}
            onChange={e => setGridCount(Number(e.target.value))} />
        </label>
        <button type="button" className="ws-input" onClick={() => void addGrid()}
          disabled={workflowLocked || placingGrid || placingStrips || !Number.isInteger(gridCount) || gridCount < 1 || gridCount > 64}>
          {placingGrid ? 'Placing…' : 'Place grid'}
        </button>
      </div>
      <div className="flex flex-wrap items-end gap-2 border-b border-[color:var(--border)] p-2">
        <label className="min-w-0 text-xs">Output per strip (lm)
          <input className="ws-input block w-20" type="number" min={1} max={380} value={stripOutput || ''}
            onChange={event => setStripOutput(Number(event.target.value))} />
        </label>
        <button type="button" className="ws-input" onClick={() => void addWorktopStrips()}
          disabled={workflowLocked || placingGrid || placingStrips || !Number.isInteger(stripOutput) || stripOutput < 1 || stripOutput > 380}>
          {placingStrips ? 'Placing strips…' : 'Place worktop task strips'}
        </button>
      </div>
    </>
  );
  const catalogue = (
    <div className="border-b border-[color:var(--border)] p-2 max-h-40 overflow-y-auto space-y-1">
      <p className="text-[10px] text-[color:var(--muted-foreground)]">Click to add at room centre or drag onto the plan. Drop task strips over a cabinet to fit them to its underside.</p>
      <div className="flex flex-col gap-0.5">
        {LIGHTING_CATALOG.map((row) => {
          const photometrics = {
            ...row, lumens: row.lumens ?? 800, kelvin: row.kelvin ?? 3000,
            mountZ: row.mountZ ?? (row.style ? undefined : row.kind === 'recessed' ? falseCeilingHeightMm(room) : 2700),
          };
          return (
          <button
            key={row.id}
            type="button"
            draggable={!workflowLocked}
            onDragStart={event => {
              event.dataTransfer.setData('application/x-lamna-catalog-item', JSON.stringify({ name: row.label, photometrics }));
              event.dataTransfer.effectAllowed = 'copy';
            }}
            disabled={workflowLocked}
            onClick={() => void placeFixture(catalogueLightAt(photometrics, initialFixturePosition(room), room))}
            className="cursor-grab text-left rounded border border-[color:var(--border)] px-1.5 py-1 hover:bg-[color:var(--muted)]"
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
          );
        })}
      </div>
    </div>
  );
  const fixtureControls = (selected: string) => (
      <ul className="flex-1 overflow-auto divide-y divide-[color:var(--border)]">
        {room.decor?.map(item => {
          if (selected !== 'lamp:' + item.id) return null;
          const lamp = furnitureLampSettings(item);
          if (!lamp) return null;
          return <li key={item.id} className="p-2 space-y-1">
            <NumberField label="Lamp X" value={item.position.x}
              onChange={x => updateDecor(room.id, item.id, { position: { ...item.position, x } })} />
            <NumberField label="Lamp Y" value={item.position.y}
              onChange={y => updateDecor(room.id, item.id, { position: { ...item.position, y } })} />
            {isHangingFixture(item.catalogItemId) && tables.length > 0 && <Field label="Place above table">
              <select className="ws-input w-full" disabled={workflowLocked} value="" onChange={event => {
                const table = tables.find(target => target.id === event.target.value);
                if (table) updateDecor(room.id, item.id, { position: { ...table.position } });
              }}>
                <option value="" disabled>Choose table</option>
                {tables.map((table, index) => <option key={table.id} value={table.id}>
                  {placedFurnitureModel(table)?.name} · {index + 1}
                </option>)}
              </select>
            </Field>}
            <NumberField label="Lamp elevation" value={item.z ?? 0}
              onChange={z => updateDecor(room.id, item.id, { z })} />
            <NumberField label="Lamp rotation" unit="°" min={-360} max={360} value={item.orientation ?? 0}
              onChange={orientation => updateDecor(room.id, item.id, { orientation })} />
            {supportsPendantGlobeFinish(item) && <Field label="Globe finish">
              <select className="ws-input" value={lamp.globeFinish ?? 'opal'} disabled={workflowLocked}
                onChange={event => {
                  const finish = event.target.value;
                  updateDecor(room.id, item.id, { lamp: { ...lamp,
                    globeFinish: finish === 'clear' || finish === 'etched' || finish === 'high-haze' ? finish : undefined } });
                }}>
                <option value="opal">Opal</option>
                <option value="clear">Clear glass with visible bulb</option>
                <option value="etched">Etched glass</option>
                <option value="high-haze">High-haze etched glass</option>
              </select>
            </Field>}
            {supportsPendantGlobeFinish(item) && <fieldset className="min-w-0">
              <legend>Light distribution</legend>
              <div className="min-w-0 space-y-1">
                {!lamp.globeDistribution &&
                  <span className="block break-words">{lamp.iesFileName || 'Fixture default'}</span>}
                <button type="button" className="ws-btn aria-pressed:border-blue-600 aria-pressed:bg-blue-50"
                  disabled={workflowLocked} aria-pressed={lamp.globeDistribution === 'downward'}
                  onClick={() => updateDecor(room.id, item.id, { lamp: { ...lamp, globeDistribution: 'downward',
                    iesUrl: undefined, iesFileName: undefined } })}>Downward-biased globe</button>
                {supportsPendantPhotometry(item) && <label className="ws-btn inline-block cursor-pointer">Upload IES
                  <input type="file" accept=".ies" aria-label="Pendant IES profile" className="sr-only"
                    onChange={async e => {
                      const file = e.currentTarget.files?.[0];
                      e.currentTarget.value = '';
                      if (!file) return;
                      const iesUrl = await readProfileFile(file, true);
                      if (iesUrl) updateDecor(room.id, item.id, { lamp: { ...lamp, globeDistribution: undefined,
                        iesUrl, iesFileName: file.name.slice(0, 255) } });
                    }} />
                </label>}
                {(lamp.iesUrl || lamp.globeDistribution) && <button type="button" className="ws-btn" onClick={() =>
                  updateDecor(room.id, item.id, { lamp: { ...lamp, globeDistribution: undefined,
                    iesUrl: undefined, iesFileName: undefined } })}>Reset distribution</button>}
                <small className="block">The globe preset sends about 74% of its light downward. Cycles keeps your lamp output.</small>
              </div>
            </fieldset>}
          </li>;
        })}
        {(room.lights ?? []).length === 0 && !room.decor?.some(item => furnitureLampSettings(item)) ? (
          <li className="p-3 text-[10px] text-[color:var(--muted-foreground)]">
            No fixtures placed. Add one above to start lighting design.
          </li>
        ) : (
          (room.lights ?? []).map((l) => {
            if (selected !== 'fixture:' + l.id) return null;
            const area = l.rectangularEmitter;
            if (area) {
              return <li key={l.id} className="p-2 space-y-2" aria-label="Rectangular area light">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <span className="text-xs font-medium">Rectangular area light{l.drawingNumber ? ` · L-${String(l.drawingNumber).padStart(2, '0')}` : ''}</span>
                  <button type="button" className="ws-btn" disabled={workflowLocked} aria-label="Remove rectangular area light"
                    onClick={() => removeLight(room.id, l.id)}><TrashIcon className="size-3" /></button>
                </div>
                <NumberField label="Centre X" value={l.x} disabled={workflowLocked} onChange={x => updateLight(room.id, l.id, { x })} />
                <NumberField label="Centre Y" value={l.y} disabled={workflowLocked} onChange={y => updateLight(room.id, l.id, { y })} />
                <NumberField label="Centre height" value={l.z} min={0} disabled={workflowLocked} onChange={z => updateLight(room.id, l.id, { z })} />
                {([
                  ['widthMm', 'Emitter width', 'mm', 10, 12000], ['heightMm', 'Emitter height', 'mm', 10, 12000],
                  ['azimuthDeg', 'Aim azimuth', '°', -360, 360], ['elevationDeg', 'Aim elevation', '°', -90, 90],
                  ['rollDeg', 'Emitter roll', '°', -360, 360],
                ] as const).map(([key, label, unit, min, max]) => <NumberField key={key} label={label} unit={unit}
                  value={area[key]} min={min} max={max} disabled={workflowLocked}
                  onChange={value => updateLight(room.id, l.id, { rectangularEmitter: { ...area, [key]: value } })} />)}
                <NumberField label="Native render spread" unit="°" value={area.spreadDeg ?? 180} min={5} max={180}
                  disabled={workflowLocked}
                  onChange={spreadDeg => updateLight(room.id, l.id, { rectangularEmitter: { ...area, spreadDeg } })} />
                <p className="text-[11px] text-[color:var(--muted-foreground)]">At 0° azimuth the light aims along plan +X. Elevation −90° points down and +90° points up. Roll turns the rectangle around its aim.</p>
              </li>;
            }
            const geometry = architecturalLightGeometry(l);
            const keepBeamWidth = beamWidthLocks[l.id] ?? false;
            const canConfigureWash = l.kind === 'wall-wash' && !geometry;
            const wash = canConfigureWash ? l.wallWash : undefined;
            const canAim = !wash && (geometry ? !geometry.area : fixtureBeamDegrees(l) !== undefined);
            const directionalProfile = isDirectionalLinearProfile(l.style);
            const upClearance = directionalProfile && l.profileDirection === 'up'
              ? ceilingFixtureHeightAt(room, l) - l.z : undefined;
            const def = (l.iesPreset ? LIGHT_DEFAULTS[l.iesPreset] : undefined) ?? {
              beamDeg: 60,
              lumens: 800,
              kelvin: 3000,
            };
            return (
              <li key={l.id} className="p-2 space-y-1">
                <div className="flex items-center gap-2">
                  {!geometry?.area && !wash && <span className="shrink-0 text-[11px]">IES preset</span>}
                  {!geometry?.area && !wash && <select
                    value={l.iesPreset ?? ''}
                    onChange={(e) => updateLight(room.id, l.id, { iesPreset: (e.target.value || undefined) as LightFixture['iesPreset'] })}
                    aria-label="IES preset"
                    className="ws-input min-w-0 flex-1"
                  >
                    <option value="">Fixture distribution</option>
                    {Object.keys(LIGHT_DEFAULTS).map((p) => (
                      <option key={p} value={p}>
                        {p}
                      </option>
                    ))}
                  </select>}
                  <button
                    type="button"
                    onClick={() => removeLight(room.id, l.id)}
                    className="text-[color:var(--muted-foreground)] hover:text-red-600"
                    title="Remove fixture"
                  >
                    <TrashIcon className="size-3.5" />
                  </button>
                </div>
                {l.panelMount && <div className="flex flex-wrap items-center justify-between gap-1">
                  <span>Follows cabinet panel</span>
                  <button type="button" className="ws-input" onClick={() => updateLight(room.id, l.id, { panelMount: undefined })}>Detach strip</button>
                </div>}
                <div className="grid grid-cols-[repeat(auto-fit,minmax(65px,1fr))] gap-1">
                  <NumField label="x mm" value={l.x} readOnly={!!l.panelMount} onChange={(v) => updateLight(room.id, l.id, { x: v })} />
                  <NumField label="y mm" value={l.y} readOnly={!!l.panelMount} onChange={(v) => updateLight(room.id, l.id, { y: v })} />
                  <NumField label="Mount height (mm)" value={l.z} readOnly={!!l.panelMount} onChange={(v) => updateLight(room.id, l.id, { z: v })} />
                  {!geometry?.area && !wash && !l.iesUrl?.startsWith('data:') && <NumField
                    label={geometry ? 'Outer cone (°)' : 'beam°'}
                    value={l.beamDeg ?? (geometry ? 36 : fixtureBeamDegrees(l) ?? def.beamDeg)}
                    onChange={(v) => updateLight(room.id, l.id, { beamDeg: v })}
                  />}
                  {l.length !== undefined && <NumField label="Length mm" value={l.length} readOnly={!!l.panelMount} onChange={v => {
                    if (v > 0) updateLight(room.id, l.id, { length: v });
                  }} />}
                  {(l.length !== undefined || geometry?.area) &&
                    <NumField label="Rotation °" value={l.rotationDeg ?? 0} readOnly={!!l.panelMount} onChange={v => updateLight(room.id, l.id, { rotationDeg: v % 360 })} />}
                </div>
                {directionalProfile && <Field label="Profile light direction">
                  <select className="ws-input" disabled={!!l.panelMount} value={l.profileDirection ?? 'down'} onChange={event =>
                    updateLight(room.id, l.id, { profileDirection: event.target.value as LightFixture['profileDirection'] })}>
                    <option value="down">Down to work surface</option>
                    <option value="up">Up to ceiling</option>
                    <option value="side">Side wash</option>
                    <option value="shallow-down">Shallow wash (15° from vertical)</option>
                    <option value="diagonal-down">Diagonal wash (45° down)</option>
                  </select>
                </Field>}
                {directionalProfile && <Field label="Profile optic">
                  <select className="ws-input" value={l.profileOptic ?? 'wide'} onChange={event =>
                    updateLight(room.id, l.id, { profileOptic: event.target.value === 'focused-60' ? 'focused-60' : undefined })}>
                    <option value="wide">Wide diffuser</option>
                    <option value="focused-60">Focused lens (60° across strip)</option>
                  </select>
                  {l.profileOptic && <p className="text-[11px] text-muted-foreground">Visible in native Cycles renders.</p>}
                </Field>}
                {upClearance !== undefined && upClearance < 50 && (
                  <p className="text-[11px] text-amber-700">Set the mount height below the ceiling so the upward light can spread.</p>
                )}
                {canAim && <div className="grid grid-cols-[repeat(auto-fit,minmax(80px,1fr))] gap-1">
                  <NumField label="Aim X mm" value={l.target?.x ?? l.x}
                    onChange={x => updateLight(room.id, l.id, { target: { ...l.target, x, y: l.target?.y ?? l.y } })} />
                  <NumField label="Aim Y mm" value={l.target?.y ?? l.y}
                    onChange={y => updateLight(room.id, l.id, { target: { ...l.target, x: l.target?.x ?? l.x, y } })} />
                  <NumField label="Aim height (mm)" value={l.target?.z ?? 0}
                    onChange={z => {
                      if (z >= 0 && z <= 100000) {
                        updateLight(room.id, l.id, { target: { x: l.target?.x ?? l.x, y: l.target?.y ?? l.y, z } });
                      }
                    }} />
                  <button type="button" className="ws-input self-end" title="Aim at the surface in the centre of the 3D view"
                    onClick={() => aimAtSurface(l, target => updateLight(room.id, l.id, { target }))}>Aim at view centre</button>
                  {l.target && <button type="button" className="ws-input self-end"
                    onClick={() => updateLight(room.id, l.id, { target: undefined })}>Aim down</button>}
                  {l.target && l.style !== 'magnetic-track' && l.on !== false && <button type="button" className="ws-input self-end"
                    onClick={() => {
                      const impact = currentBeamImpact(room.id, l.id);
                      let text = 'Wait for the 3D room to load and keep this spotlight switched on.';
                      if (impact && 'open' in impact) text = 'The beam centre leaves the visible room without hitting a surface.';
                      if (impact && 'offsetMm' in impact) {
                        const offset = impact.offsetMm;
                        text = Math.abs(offset) <= 50 ? 'The beam centre hits within 50 mm of the aim point.' :
                          `The beam centre hits a surface ${Math.abs(offset)} mm ${offset < 0 ? 'before' : 'past'} the aim point in 3D.`;
                      }
                      setBeamCheck({ id: l.id, target: l.target, text });
                    }}>Check beam target</button>}
                  {beamCheck?.id === l.id && beamCheck.target === l.target && l.on !== false &&
                    <p className="col-span-full text-[11px] text-[color:var(--muted-foreground)]" role="status">{beamCheck.text}</p>}
                </div>}
                {canAim && seating.length > 0 && <Field label="Aim at seating">
                  <select className="ws-input" value="" onChange={event => {
                    const subject = seating.find(item => item.id === event.target.value);
                    if (subject) updateLight(room.id, l.id, { target: subject.target });
                  }}>
                    <option value="">Choose a chair or sofa</option>
                    {seating.map((item, index) => <option value={item.id} key={item.id}>
                      {item.name} · {index + 1}
                    </option>)}
                  </select>
                </Field>}
                {!geometry && (canAim || l.kind === 'recessed' || l.kind === 'pendant') &&
                  <NumberField label="Emitting diameter" unit="mm" value={l.emitterDiameterMm ?? 0} min={0} max={1000}
                    onChange={emitterDiameterMm => updateLight(room.id, l.id, { emitterDiameterMm })} />}
                {geometry && !geometry.area && !l.iesUrl?.startsWith('data:') && <>
                  {!l.iesPreset && <label className="flex items-start gap-1.5 text-xs">
                    <input type="checkbox" checked={keepBeamWidth} onChange={event => {
                      const checked = event.target.checked;
                      setBeamWidthLocks(prior => ({ ...prior, [l.id]: checked }));
                    }}
                      className="mt-0.5 shrink-0" />
                    <span>Keep beam width when softening</span>
                  </label>}
                  <NumberField label="Beam edge softness" unit="%" value={l.beamEdgeSoftness ?? 36}
                    min={0} max={100} onChange={beamEdgeSoftness => {
                      if (!keepBeamWidth || l.iesPreset) {
                        updateLight(room.id, l.id, { beamEdgeSoftness });
                        return;
                      }
                      const beamDeg = spotConeAtConstantBeam(l.beamDeg ?? 36, l.beamEdgeSoftness ?? 36, beamEdgeSoftness);
                      if (beamDeg === undefined) {
                        toast.info('This softness would put the outer cone outside 1°–180°.');
                        return;
                      }
                      updateLight(room.id, l.id, { beamEdgeSoftness, beamDeg });
                    }} />
                </>}
                {l.style === 'magnetic-track' && geometry && (
                  <details className="space-y-1">
                    <summary className="cursor-pointer">Track heads</summary>
                    {l.target && <button type="button" className="ws-btn" onClick={() => {
                      const target = l.target!;
                      updateLight(room.id, l.id, { headTargets: geometry.points.map(point =>
                        ({ ...target, x: target.x + point.x, y: target.y + point.y })) });
                    }}>Spread aim along the rail</button>}
                    {geometry.points.map((point, i) => {
                      const target = architecturalLightTarget(l, i) ?? { x: l.x + point.x, y: l.y + point.y };
                      const setTarget = (next: LightFixture['target']) => {
                        const headTargets = geometry.points.map((_, head) => head === i ? next ?? null : l.headTargets?.[head] ?? null);
                        updateLight(room.id, l.id, { headTargets: headTargets.some(Boolean) ? headTargets : undefined });
                      };
                      return <fieldset key={i} className="space-y-1 rounded border border-[color:var(--border)] px-2">
                        <legend className="px-1">Head {i + 1}</legend>
                        <NumberField label="Light output" unit="%" value={l.headOutputPercent?.[i] ?? 100} min={0} max={100}
                          onChange={output => updateLight(room.id, l.id, { headOutputPercent: geometry.points.map((_, head) =>
                            head === i ? output : l.headOutputPercent?.[head] ?? 100) })} />
                        <NumberField label="Aim X" unit="mm" value={target.x} onChange={x => setTarget({ ...target, x })} />
                        <NumberField label="Aim Y" unit="mm" value={target.y} onChange={y => setTarget({ ...target, y })} />
                        <NumberField label="Aim height" unit="mm" value={target.z ?? 0} min={0}
                          onChange={z => setTarget({ ...target, z })} />
                        <button type="button" className="ws-btn" onClick={() => aimAtSurface(l, setTarget)}>Aim head at view centre</button>
                        {l.headTargets?.[i] && <button type="button" className="ws-btn" onClick={() => setTarget(undefined)}>Use fixture aim</button>}
                      </fieldset>;
                    })}
                  </details>
                )}
                {canConfigureWash && <fieldset className="space-y-1 rounded border border-slate-200 p-2">
                  <legend>Wall wash area</legend>
                  <label className="flex items-center gap-2">
                    <input type="checkbox" checked={!!wash} onChange={event => {
                      if (!event.target.checked) {
                        updateLight(room.id, l.id, { wallWash: undefined });
                        return;
                      }
                      const target = l.target?.z !== undefined ? l.target : { x: l.x, y: l.y - 700, z: Math.max(0, l.z - 1200) };
                      const angleDeg = Math.atan2(target.x - l.x, l.y - target.y) * 180 / Math.PI;
                      updateLight(room.id, l.id, { wallWash: { x: target.x, y: target.y, z: target.z ?? 0,
                        widthMm: 700, heightMm: 2200, angleDeg } });
                    }} />
                    Shape light to a rectangle
                  </label>
                  {wash && <>
                    <button type="button" className="ws-btn" onClick={() => {
                      const target = currentSurfaceTarget(room.id, undefined, true);
                      const normal = target?.surfaceNormal;
                      if (!target || !normal || Math.abs(normal.z) > .1) { toast.info('Switch to 3D and centre a vertical surface.'); return; }
                      const angleDeg = Math.round(Math.atan2(-normal.x, normal.y) * 18000 / Math.PI) / 100;
                      updateLight(room.id, l.id, { wallWash: { ...wash, x: target.x, y: target.y, z: target.z, angleDeg } });
                    }}>Centre wash on view</button>
                    <div className="space-y-1">
                      {([
                        ['x', 'Wash centre X', 'mm'], ['y', 'Wash centre Y', 'mm'],
                        ['z', 'Wash centre height', 'mm', 0],
                        ['widthMm', 'Wash width', 'mm', 100, 12000],
                        ['heightMm', 'Wash height', 'mm', 100, 12000],
                        ['angleDeg', 'Surface angle', '°', -360, 360],
                      ] as const).map(([key, label, unit, min, max]) => <NumberField key={key} label={label}
                        unit={unit} value={wash[key]} min={min} max={max}
                        onChange={value => updateLight(room.id, l.id, { wallWash: { ...wash, [key]: value } })} />)}
                    </div>
                    {(wallWashSetbackMm(l) ?? 0) < 50
                      ? <p role="status">Move the fixture at least 50 mm off the surface plane.</p>
                      : <p>Surface angle follows the rectangle’s horizontal edge in plan. The 3D preview uses an approximate beam.</p>}
                  </>}
                </fieldset>}
                {!geometry?.area && !wash && <IesUrlField
                  value={l.iesUrl ?? ''}
                  recessed={l.kind === 'recessed' || l.style === 'cob-downlight'}
                  onChange={(v) =>
                    updateLight(room.id, l.id, { iesUrl: v.trim() === '' ? undefined : v.trim() })
                  }
                />}
                {!geometry?.area && !wash && l.iesUrl && <NumberField label="IES rotation" unit="°"
                  value={l.iesRotationDeg ?? 0} min={0} max={360} precision={0}
                  onChange={iesRotationDeg => updateLight(room.id, l.id, { iesRotationDeg })} />}
              </li>
            );
          })
        )}
      </ul>
  );
  return (
    <fieldset disabled={workflowLocked} className="lamna-room-fixtures min-w-0 space-y-2 text-xs">
      <legend className="pt-2 font-semibold">Room fixtures</legend>
      <p className="text-[11px] text-slate-500">Fixture changes apply to the design. New lights start at the room centre.</p>
      <div className="flex items-center gap-2">
        <span className="text-[11px]">New</span>
        <select aria-label="Fixture type" className="ws-input min-w-0 flex-1 capitalize" value={kind}
          onChange={event => setKind(event.target.value as LightFixture['kind'])}>
          {KINDS.map(k => <option key={k} value={k}>{k.replaceAll('-', ' ')}</option>)}
          <option value="rectangular-area">Rectangular area</option>
        </select>
        <button type="button" className="ws-btn inline-flex items-center gap-1" onClick={() => onAdd(kind)}>
          <PlusIcon className="size-3" /> Add light
        </button>
      </div>
      <FixtureSpecification room={room} pick={pick} setPick={setPick}>
        {id => <details key={'advanced:' + id} className="rounded border border-slate-200 p-2">
          <summary className="cursor-pointer font-medium">Position & advanced fixture settings</summary>
          {fixtureControls(id)}
        </details>}
      </FixtureSpecification>
      <details className="rounded border border-slate-200 p-2">
        <summary className="cursor-pointer font-medium">Fixture catalogue</summary>
        {catalogue}
      </details>
      <details className="rounded border border-slate-200 p-2">
        <summary className="cursor-pointer font-medium">Grids, task strips & light analysis</summary>
        {placementTools}
      </details>
    </fieldset>
  );

}

async function readProfileFile(file: File, typeCOnly = false): Promise<string | undefined> {
  if (file.size > 224000) { toast.error('Choose an IES profile under 224 KB.'); return; }
  try {
    const text = await file.text();
    const profile = readIesPhotometry(text);
    if (!/^IES/i.test(text.trimStart()) || !profile) {
      toast.error('Choose an LM-63 IES file with TILT=NONE and a complete candela table.');
      return;
    }
    if (typeCOnly && profile.type !== 1) { toast.error('Choose Type C photometry for this pendant.'); return; }
    return await new Promise<string>((resolve, reject) => {
      const reader = new FileReader();
      reader.onload = () => resolve(String(reader.result));
      reader.onerror = () => reject(reader.error);
      reader.readAsDataURL(file);
    });
  } catch { toast.error('Could not read the IES file.'); }
}

function IesUrlField({ value, recessed, onChange }: { value: string; recessed: boolean; onChange: (v: string) => void }) {
  const selectedProfile = opticalProfiles.find(profile => profile.url === value);
  const availableProfiles = opticalProfiles.filter(profile => profile.id !== 'elco-koto' || recessed || profile === selectedProfile);
  const onPick = async (file: File | null) => {
    if (!file) return;
    const uri = await readProfileFile(file);
    if (uri) onChange(uri);
  };
  return (
    <div className="space-y-1">
      <Field label="Optical distribution">
        <select className="ws-input" value={selectedProfile?.id ?? (value ? 'custom' : 'fixture')}
          onChange={e => onChange(availableProfiles.find(profile => profile.id === e.target.value)?.url ?? '')}>
          <option value="fixture">Fixture default</option>
          {availableProfiles.map(profile => <option key={profile.id} value={profile.id}>ELCO {profile.article} · {profile.label}</option>)}
          {value && !selectedProfile && <option value="custom">Custom IES profile</option>}
        </select>
      </Field>
      <div className="flex items-center gap-1">
        <span className="text-[9px] uppercase tracking-wider text-[color:var(--muted-foreground)] w-10">
          IES
        </span>
        <input
          type="text"
          value={selectedProfile ? 'ELCO ' + selectedProfile.article : value.startsWith('data:') ? '(uploaded)' : value}
          readOnly={value.startsWith('data:')}
          placeholder="Preview URL or upload .ies" title="Upload an IES file to include its distribution in the Cycles render."
          onChange={(e) => onChange(e.target.value)}
          className="ws-input h-6 min-w-0 text-[10px] flex-1"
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

export function SunControls() {
  const world = useDesignStore(s => s.state.world);
  const locked = useDesignStore(s => s.workflowLocked);
  const sun = useDesignStore((s) => s.state.sun);
  const setSun = useDesignStore((s) => s.setSun);
  const cur = sun ?? {
    lat: world?.lat ?? 28.6,
    lon: world?.lon ?? 77.2,
    hour: 12,
    dayOfYear: 80,
    northRotationDeg: world?.northRotationDeg ?? 0,
    skyIntensity: 1,
    enabled: true,
  };
  const patch = (p: Partial<typeof cur>) => !locked && setSun({ ...cur, ...p });
  return (
    <div className="border-b border-[color:var(--border)] p-2 space-y-1">
      <div className="flex items-center justify-between">
        <span className="text-[10px] uppercase tracking-wider text-[color:var(--muted-foreground)]">
          Solar position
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
      <button type="button" className="ws-btn" disabled={locked || !world}
        onClick={() => patch({ lat: world?.lat ?? cur.lat, lon: world?.lon ?? cur.lon,
          northRotationDeg: world?.northRotationDeg ?? cur.northRotationDeg })}>
        Use project coordinates and north
      </button>
      <div className="grid grid-cols-3 gap-1">
        <NumField label="Latitude" value={cur.lat} onChange={(v) => patch({ lat: v })} />
        <NumField label="Longitude" value={cur.lon} onChange={(v) => patch({ lon: v })} />
        <NumField label="North °" value={cur.northRotationDeg} onChange={(v) => patch({ northRotationDeg: v })} />
        <NumField label="Hour" value={cur.hour} onChange={(v) => patch({ hour: v })} />
        <NumField label="Day of year" value={cur.dayOfYear} onChange={(v) => patch({ dayOfYear: v })} />
        <NumField label="Sky ×" value={cur.skyIntensity} onChange={(v) => patch({ skyIntensity: v })} />
      </div>
    </div>
  );
}

function NumField({ label, value, readOnly, onChange }: { label: string; value: number; readOnly?: boolean; onChange: (n: number) => void }) {
  return (
    <label className="flex flex-col gap-0.5">
      <span className="text-[9px] uppercase tracking-wider text-[color:var(--muted-foreground)]">{label}</span>
      <input
        type="number"
        readOnly={readOnly}
        value={value}
        onChange={(e) => onChange(Number(e.target.value))}
        className="ws-input h-6 text-[11px] tabular-nums"
      />
    </label>
  );
}
