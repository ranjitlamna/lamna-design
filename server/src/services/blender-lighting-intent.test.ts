import { expect, it } from 'vitest';
import { projectStateToScene } from './blender-renderer.js';

const shade = { id:'lamp', catalogItemId:'built-in:decor:lt-floor', position:{x:1250,y:700}, orientation:0,
  scale:1, z:0, lamp:{on:false, lumens:800, kelvin:3000} };
const room = (extra: Record<string, unknown>) =>
  projectStateToScene(JSON.stringify({rooms:[{id:'room',name:'Room',walls:[],modules:[],...extra}]})).rooms[0]!;

it('retains fixture intent even if a decorative lamp is off', () => {
  const off = room({decor:[shade]});
  expect(off.hasAuthoredFixtures).toBe(true);
  expect(off.furniture?.flatMap(f=>f.parts).some(p=>p.lightBulb)).toBe(false);
  const on = room({decor:[{...shade,lamp:{...shade.lamp,on:true}}]});
  expect(on.hasAuthoredFixtures).toBe(true);
  expect(on.furniture?.flatMap(f=>f.parts).some(p=>p.lightBulb?.lumens===800)).toBe(true);
});

it('honours a switched-off chandelier that uses the supplier model', () => {
  const chandelier = { ...shade, catalogItemId: 'built-in:decor:lt-chandelier-classic', z: 1700 };
  const off = room({ decor: [chandelier] });
  expect(off.hasAuthoredFixtures).toBe(true);
  expect(off.furniture?.[0]?.supplier?.url).toBe('/furniture/traditional-chandelier.glb');
  expect(off.furniture?.[0]?.lampOptics).toBeUndefined();

  const on = room({ decor: [{ ...chandelier, lamp: { ...chandelier.lamp, on: true } }] });
  expect(on.hasAuthoredFixtures).toBe(true);
  expect(on.furniture?.[0]?.lampOptics?.lumens).toBeCloseTo(800 / 6);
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
