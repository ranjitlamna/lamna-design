import { expect, it } from 'vitest';
import { projectStateToScene } from './blender-renderer.js';
import { kelvinToRgbHex } from '@lamna/parametric';
import { LightFixtureSchema, WardrobeInternalSchema, type WardrobeInternal } from '@lamna/types';

const shade = { id:'lamp', catalogItemId:'built-in:decor:lt-floor', position:{x:1250,y:700}, orientation:0,
  scale:1, z:0, lamp:{on:false, lumens:800, kelvin:3000} };
const room = (extra: Record<string, unknown>) =>
  projectStateToScene(JSON.stringify({rooms:[{id:'room',name:'Room',walls:[],modules:[],...extra}]})).rooms[0]!;

it('exports a rectangular fixture spread without changing its power, frame or legacy default', () => {
  const rectangularEmitter = { widthMm: 600, heightMm: 300, azimuthDeg: 15, elevationDeg: -40, rollDeg: 8 };
  const saved = { id: 'rectangle', kind: 'rectangular-area', x: 1000, y: 500, z: 1500, lumens: 350 };
  const legacy = LightFixtureSchema.parse({ ...saved, rectangularEmitter });
  const edited = LightFixtureSchema.parse({ ...saved, rectangularEmitter: { ...rectangularEmitter, spreadDeg: 125 } });
  const legacyExport = room({ lights: [legacy] }).lights![0]!;
  const editedExport = room({ lights: [edited] }).lights![0]!;
  expect(legacyExport.rectangularEmitter).not.toHaveProperty('spreadDeg');
  expect(editedExport).toEqual({
    ...legacyExport, rectangularEmitter: { ...legacyExport.rectangularEmitter, spreadDeg: 125 },
  });
  expect(LightFixtureSchema.safeParse({ ...saved, rectangularEmitter: { ...rectangularEmitter, spreadDeg: 0 } }).success)
    .toBe(false);
});

it('round-trips a focused optic only on linear profiles without changing the aperture or output', () => {
  const saved = LightFixtureSchema.parse({
    id: 'plinth', kind: 'strip', style: 'under-cabinet-strip', x: 1200, y: 550, z: 90,
    length: 1200, rotationDeg: 180, profileDirection: 'diagonal-down', lumens: 140,
  });
  const focused = LightFixtureSchema.parse({ ...saved, profileOptic: 'focused-60' });
  const legacyExport = room({ lights: [saved] }).lights[0]!;
  const focusedExport = room({ lights: [focused] }).lights[0]!;
  expect(legacyExport).not.toHaveProperty('profileOptic');
  expect(focusedExport).toEqual({ ...legacyExport, profileOptic: 'focused-60' });
  expect(room({ lights: [{ ...focused, kind: 'recessed', style: 'cob-downlight' }] }).lights[0])
    .not.toHaveProperty('profileOptic');
});

it('exports an integrated shelf light using its cabinet transform, length and saved output', () => {
  const cabinet = { id: 'wardrobe', type: 'base', x: 1000, y: 500, width: 700, depth: 600,
    height: 2200, thick: 18, orientation: 90 };
  const insert: WardrobeInternal = { id: 'shelf-led', moduleId: cabinet.id, kind: 'led-strip', anchor: 'shutter',
    u: 0, v: 96, width: 650, height: 4, ledKelvin: 3000, ledLumensPerM: 450 };
  const scene = (module = cabinet, shelf = insert) => room({ modules: [module], wardrobeInternals: [shelf] });
  const light = scene().lights![0]!;
  const unrotated = scene({ ...cabinet, orientation: 0 }).lights![0]!;
  expect(light).toMatchObject({
    id: insert.id, kind: 'strip', kelvin: 3000, normalizeLuminousOutput: true,
    color: '#' + kelvinToRgbHex(3000).toString(16).padStart(6, '0'),
    housing: { style: 'shelf-strip', width: 650, angle: Math.PI / 2 },
  });
  expect(light.power).toBeCloseTo(0.65 * 450 / 300);
  expect(light.y).toBe(unrotated.y);
  expect(light.z).not.toBe(unrotated.z);
  const recessed = scene(cabinet, { ...insert, ledInsetFromFrontMm: 60 }).lights![0]!;
  expect(recessed.x).toBeCloseTo(light.x + 60);
  expect(recessed.y).toBe(light.y);
  expect(recessed.z).toBeCloseTo(light.z);
  expect(recessed.power).toBe(light.power);
  const backFacing = scene(cabinet, { ...insert, ledAim: 'cabinet-back' }).lights![0]!;
  expect(backFacing).toMatchObject({ x: light.x, y: light.y, z: light.z, power: light.power });
  expect(backFacing.housing?.profileFace?.normal).toMatchObject({ z: 0 });
  expect(backFacing.housing?.profileFace?.normal.x).toBeCloseTo(1);
  expect(backFacing.housing?.profileFace?.normal.y).toBeCloseTo(0);
  const shallow = scene(cabinet, { ...insert, ledAim: 'cabinet-back-shallow' }).lights![0]!;
  const withOptic = WardrobeInternalSchema.parse({ ...insert,
    ledAim: 'cabinet-back-shallow', ledOptic: 'focused-60' });
  expect(shallow).not.toHaveProperty('profileOptic');
  expect(scene(cabinet, withOptic).lights[0]).toEqual({ ...shallow, profileOptic: 'focused-60' });
  const pitch = Math.PI / 12;
  expect(shallow.power).toBe(light.power);
  expect(shallow.y).toBe(light.y);
  expect(shallow.x - light.x).toBeCloseTo((14 * Math.cos(pitch) + 8 * Math.sin(pitch) - 14) / 2);
  expect(shallow.housing?.tiltedCasing?.centerZ).toBeCloseTo(-(14 * Math.sin(pitch) + 8 * Math.cos(pitch)) / 2);
  expect(shallow.housing?.profileFace?.normal.x).toBeCloseTo(Math.sin(pitch));
  expect(shallow.housing?.profileFace?.normal.z).toBeCloseTo(-Math.cos(pitch));
  const diagonal = scene(cabinet, { ...insert, ledAim: 'cabinet-back-down' }).lights![0]!;
  expect(diagonal.power).toBe(light.power);
  expect(diagonal.y).toBe(light.y);
  expect(diagonal.housing?.tiltedCasing?.tilt).toBe(-Math.PI / 4);
  expect(diagonal.housing?.profileFace?.normal.x).toBeCloseTo(Math.SQRT1_2);
  expect(diagonal.housing?.profileFace?.normal.y).toBeCloseTo(0);
  expect(diagonal.housing?.profileFace?.normal.z).toBeCloseTo(-Math.SQRT1_2);
  expect(room({ modules: [{ ...cabinet, hidden: true }], wardrobeInternals: [insert] }).lights).toEqual([]);
});

it('retains fixture intent even if a decorative lamp is off', () => {
  const off = room({decor:[shade]});
  expect(off.hasAuthoredFixtures).toBe(true);
  expect(off.furniture?.flatMap(f=>f.parts).some(p=>p.lightBulb)).toBe(false);
  expect(off.furniture?.[0]?.lampKelvin).toBeUndefined();
  const on = room({decor:[{...shade,lamp:{...shade.lamp,on:true}}]});
  expect(on.hasAuthoredFixtures).toBe(true);
  expect(on.furniture?.flatMap(f=>f.parts).some(p=>p.lightBulb?.lumens===800)).toBe(true);
  expect(on.furniture?.[0]?.lampKelvin).toBe(shade.lamp.kelvin);
});

it('honours a switched-off chandelier that uses the supplier model', () => {
  const chandelier = { ...shade, catalogItemId: 'built-in:decor:lt-chandelier-classic', z: 1700 };
  const off = room({ decor: [chandelier] });
  expect(off.hasAuthoredFixtures).toBe(true);
  expect(off.furniture?.[0]?.supplier?.url).toBe('/furniture/traditional-chandelier.glb');
  expect(off.furniture?.[0]?.lampOptics).toBeUndefined();
  expect(off.furniture?.[0]?.lampKelvin).toBeUndefined();

  const on = room({ decor: [{ ...chandelier, lamp: { ...chandelier.lamp, on: true } }] });
  expect(on.hasAuthoredFixtures).toBe(true);
  expect(on.furniture?.[0]?.lampOptics?.lumens).toBeCloseTo(800 / 6);
  expect(on.furniture?.[0]?.lampKelvin).toBe(chandelier.lamp.kelvin);
});

it('keeps disabled legacy fixtures distinct from empty or hidden fixture layouts', () => {
  const light = {id:'legacy',kind:'recessed',x:100,y:100,z:2400,on:false};
  const off=room({lights:[light]});
  expect(off.lights).toMatchObject([{id:'legacy', on:false}]);
  expect(off.hasAuthoredFixtures).toBeUndefined();
  const offSpot=room({lights:[{...light,kind:'spot'}]});
  expect(offSpot.lights).toEqual([]);
  expect(offSpot.hasAuthoredFixtures).toBe(true);
  expect(room({lights:[{...light,hidden:true}]}).hasAuthoredFixtures).toBeUndefined();
  expect(room({decor:[{...shade,catalogItemId:'built-in:decor:chair-dining',lamp:undefined}]}).hasAuthoredFixtures).toBeUndefined();
  expect(room({lights:[{...light,on:true}]}).hasAuthoredFixtures).toBeUndefined();
});

it('exports embedded pendant photometry once and preserves the default after reset', () => {
  const text = 'IESNA:LM-63-2002\nTILT=NONE\n1 800 1 3 1 1 2 0 0 0 1 1 8\n0 90 180\n0\n100 40 10';
  const uri = 'data:application/octet-stream;base64,' + Buffer.from(text).toString('base64');
  const fixture = (slug: string, iesUrl?: string, on = true) => room({decor:[{
    ...shade, catalogItemId:'built-in:decor:lt-' + slug, lamp:{...shade.lamp,on,iesUrl}
  }]}).furniture![0]!;
  for (const slug of ['pendant-small','pendant-large']) {
    const measured = fixture(slug, uri);
    expect(measured.iesText).toBe(text);
    expect(measured.parts.filter(p => p.lightBulb)).toHaveLength(1);
    expect(measured.parts).toEqual(fixture(slug).parts);
    expect(fixture(slug).iesText).toBeUndefined();
    expect(fixture(slug, uri, false).parts.every(p => !p.lightBulb)).toBe(true);
    expect(fixture(slug, 'https://example.com/light.ies').iesText).toBeUndefined();
  }
  expect(fixture('pendant-cluster', uri).iesText).toBeUndefined();
});

it('preserves saved CCT for strips and spots while respecting RGB overrides', () => {
  const geometry = { x: 100, y: 100, z: 2400, lumens: 800 };
  const lights = room({ lights: [
    { ...geometry, id: 'strip', kind: 'strip', style: 'under-cabinet-strip', length: 1200, kelvin: 4400 },
    { ...geometry, id: 'spot', kind: 'spot', kelvin: 3200 },
    { ...geometry, id: 'accent', kind: 'spot', color: '#804080', kelvin: 3200 },
  ] }).lights!;
  expect(lights[0]).toMatchObject({ id: 'strip', kelvin: 4400 });
  expect(lights[1]).toMatchObject({ id: 'spot', kelvin: 3200 });
  expect(lights[2]).toMatchObject({ id: 'accent', color: '#804080' });
  expect(lights[2]).not.toHaveProperty('kelvin');
});
it('exports the authored wall wash with rated flux and keeps existing wall wash profiles intact', () => {
  const oldText = 'IESNA:LM-63-2002\nTILT=NONE\n1 -1 1 3 1 1 2 0 0 0 1 1 1\n0 90 180\n0\n100 40 0';
  const iesUrl = 'data:application/octet-stream;base64,' + Buffer.from(oldText).toString('base64');
  const fixture = LightFixtureSchema.parse({ id: 'front-wash', kind: 'wall-wash', x: 500, y: 1000, z: 2500,
    lumens: 100, kelvin: 3700, iesUrl, iesRotationDeg: 90, target: { x: 500, y: 0, z: 1100 } });
  const wallWash = { x: 500, y: 0, z: 1100, widthMm: 700, heightMm: 2100, angleDeg: 0 };
  const edited = LightFixtureSchema.parse({ ...fixture, wallWash });
  const native = room({ lights: [edited] }).lights[0]!;
  expect(native).toMatchObject({ power: 100 / 300, kelvin: 3700, normalizeBeamFlux: true, emitterDiameterMm: 0 });
  expect(native.iesText).toContain('Lamna analytic wall wash');
  expect(native.aim).toBeUndefined();
  expect(native.iesRotationDeg).toBeUndefined();
  expect(room({ lights: [fixture] }).lights[0]).toMatchObject({ iesText: oldText, iesRotationDeg: 90 });
  expect(room({ lights: [{ ...edited, y: 0 }] }).lights[0]).toMatchObject({ on: false });
  expect(room({ lights: [{ ...edited, on: false }] }).lights).toEqual([]);
});
