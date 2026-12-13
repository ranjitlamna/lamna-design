import { describe, expect, it } from 'vitest';
import { projectStateToScene, selectRenderRoom } from './blender-renderer.js';
import { DOWNWARD_GLOBE_IES, kelvinToRgbHex, makeFixture } from '@lamna/parametric';
import { LightFixtureSchema, type WindowOpening } from '@lamna/types';

it('keeps the saved module material binding for current renders and name binding for old proofs', () => {
  const module = {
    id: 'cladding', type: 'massing', material: 'Imported travertine', localMaterialId: 'material-local-id',
    x: 0, y: 0, width: 840, height: 880, depth: 22, thick: 18, shelves: 0, drawers: 0,
  };
  const state = JSON.stringify({ rooms: [{ id: 'kitchen', walls: [], modules: [module] }] });
  const [current] = projectStateToScene(state).rooms[0]!.modules;
  const [legacy] = projectStateToScene(state, undefined, false, true, false, 2, false).rooms[0]!.modules;
  expect(current).toMatchObject({ materialName: module.material, localMaterialId: module.localMaterialId });
  expect(legacy).not.toHaveProperty('localMaterialId');
  const { localMaterialId: _binding, ...unbound } = current!;
  const { cornerUvMetres, ...unwrapped } = unbound.geometry!;
  expect(cornerUvMetres?.length).toBeGreaterThan(0);
  expect(legacy).toEqual({ ...unbound, geometry: unwrapped });
});


it('exports massing roughness for plain and pitched bodies and preserves the default', () => {
  const block = { id: 'paver', type: 'massing', material: '#534d43', x: 0, y: 0, width: 900,
    depth: 600, height: 42, thick: 18, drawers: 0, shelves: 0 };
  const finish = (module: typeof block & { massingPitchDeg?: number; massingRoughness?: number }) =>
    projectStateToScene(JSON.stringify({ rooms: [{ id: 'patio', walls: [], modules: [module] }] })).rooms[0]!.modules[0]!;
  expect(finish(block).roughness).toBeUndefined();
  expect(finish({ ...block, massingRoughness: 0 }).roughness).toBe(0);
  expect(finish({ ...block, massingPitchDeg: 12, massingRoughness: .9 })).toMatchObject({
    roughness: .9, geometry: expect.any(Object),
  });
});

it('applies a finish tint only to a massing body with a linked material', () => {
  const block = { id: 'panel', type: 'massing', material: 'Scanned plaster', localMaterialId: 'linked-scan',
    x: 0, y: 0, width: 900, depth: 20, height: 1200, thick: 18, drawers: 0, shelves: 0 };
  const finish = (module: Omit<typeof block, 'localMaterialId'> & { localMaterialId?: string; massingFinishTint?: string }) =>
    projectStateToScene(JSON.stringify({ rooms: [{ id: 'room', walls: [], modules: [module] }] })).rooms[0]!.modules[0]!;
  const standard = finish(block);
  expect(standard).not.toHaveProperty('surfaceTint');
  expect(finish({ ...block, massingFinishTint: '#a8a2af' })).toEqual({ ...standard, surfaceTint: '#a8a2af' });
  expect(finish({ ...block, massingFinishTint: 'invalid' })).toEqual(standard);
  expect(finish({ ...block, localMaterialId: undefined, massingFinishTint: '#a8a2af' })).not.toHaveProperty('surfaceTint');
});

it('marks mapped surfaces only when the massing roughness has been overridden', () => {
  const block = { id: 'panel', type: 'massing', material: 'Scanned plaster', localMaterialId: 'linked-scan',
    x: 0, y: 0, width: 900, depth: 20, height: 1200, thick: 18, drawers: 0, shelves: 0 };
  const surface = (module: Omit<typeof block, 'localMaterialId'> & { localMaterialId?: string; massingRoughness?: number }) =>
    projectStateToScene(JSON.stringify({ rooms: [{ id: 'room', walls: [], modules: [module] }] })).rooms[0]!.modules[0]!;
  expect(surface(block)).not.toHaveProperty('overrideMappedRoughness');
  expect(surface({ ...block, localMaterialId: undefined, massingRoughness: .32 })).not.toHaveProperty('overrideMappedRoughness');
  expect(surface({ ...block, massingRoughness: 0 })).toMatchObject({ roughness: 0, overrideMappedRoughness: true });
});

it('exports the centre, dimensions and rolled frame of an independently aimed area light', () => {
  const id = 'calibration-area';
  const fixture = LightFixtureSchema.parse(makeFixture({ id, kind: 'rectangular-area', x: 8100, y: 1200,
    z: 1177, lumens: 1500, kelvin: 6800, on: false, rectangularEmitter: {
      widthMm: 4500, heightMm: 930.09, azimuthDeg: 180, elevationDeg: 0, rollDeg: 90,
    } }));
  const scene = projectStateToScene(JSON.stringify({ rooms: [{ id: 'light-room', walls: [], modules: [], lights: [fixture] }] }));
  const room = scene.rooms[0]!;
  const light = room.lights?.[0];
  expect(room.lights).toHaveLength(1);
  expect(light).toMatchObject({ id, x: 8100, y: 1177, z: 1200, power: 5, kelvin: 6800, on: false,
    rectangularEmitter: { widthMm: 4500, heightMm: 930.09 } });
  expect(light?.ies).toBeUndefined();
  expect(light?.housing).toBeUndefined();
  for (const [axis, expected] of Object.entries({ normal: [-1, 0, 0], widthAxis: [0, 0, -1], heightAxis: [0, -1, 0] })) {
    const frame = light!.rectangularEmitter!;
    const actual = frame[axis as 'normal' | 'widthAxis' | 'heightAxis'];
    actual.forEach((value, index) => expect(value).toBeCloseTo(expected[index]!, 10));
  }
  expect(LightFixtureSchema.safeParse({ ...fixture, rectangularEmitter: undefined }).success).toBe(false);
});

it('owns a rotated shared wall once when opening a saved door into the hall', () => {
  const rotate = ([x, y]: [number, number]) => ({ x: .8 * x - .6 * y, y: .6 * x + .8 * y });
  const room = (id: string, points: Array<[number, number]>) => ({
    id, name: id, modules: [], walls: points.map((point, index) => ({
      id: id + index, start: rotate(point), end: rotate(points[(index + 1) % points.length]!),
      height: 2700, thickness: 120,
    })),
  });
  const source = { ...room('bedroom', [[0, 0], [4000, 0], [4000, 3000], [0, 3000]]),
    doors: [{ id: 'shared-door', wallId: 'bedroom0', position: 1000, width: 900, height: 2100, renderPassage: true }] };
  const hall = room('hall', [[-1200, -1500], [4700, -1500], [4700, 0], [-1200, 0]]);
  const scene = () => projectStateToScene(JSON.stringify({ rooms: [source, hall] }));
  const closed = scene();
  selectRenderRoom(closed, 'bedroom');
  expect(closed.rooms).toHaveLength(1);
  expect(closed.connectedPassage).toBeUndefined();
  expect(closed.rooms[0]?.trim?.some(part => part.key === 'shared-door')).toBe(true);
  const open = scene();
  selectRenderRoom(open, 'bedroom', 1);
  expect(open.connectedPassage).toBe(true);
  expect(open.rooms.map(candidate => candidate.id)).toEqual(['bedroom', 'hall']);
  expect(open.rooms[0]?.trim?.some(part => part.key === 'shared-door')).toBe(false);
  expect(open.rooms[0]?.trim?.some(part => part.key === 'shared-door-head')).toBe(true);
  expect(open.rooms[0]?.walls).toEqual(closed.rooms[0]?.walls);
  const wall = open.rooms[1]?.walls.filter(solid => solid.wallId === 'hall2');
  expect(wall).toHaveLength(2);
  expect(wall?.map(solid => Math.round(solid.length))).toEqual([700, 1200]);

  const fitted = projectStateToScene(JSON.stringify({ rooms: [
    { ...source, wallTreatments: [{ wallId: 'bedroom0', paintColor: '#394741' }] },
    { ...hall, wallTreatments: [{ wallId: 'hall2', paintColor: '#e0cab0', insideLaminate: {
      id: 150, name: 'Fine Touch 701 SF', sampleWidthMm: 1220, sampleHeightMm: 2440, renderRepeat: 'continuous',
    } }] },
  ] }));
  const legacy = structuredClone(fitted);
  selectRenderRoom(legacy, 'bedroom', 1);
  expect(legacy.rooms).toHaveLength(1);
  selectRenderRoom(fitted, 'bedroom', 2);
  expect(fitted.rooms).toHaveLength(2);
  const receiver = fitted.rooms[0]!.walls.filter(solid => solid.wallId === 'bedroom0');
  expect(receiver).toHaveLength(3);
  for (const solid of receiver) {
    expect(solid.color).toBe('#394741');
    const back = solid.finishes?.find(face => face.laminate?.id === 150);
    expect(back).toMatchObject({ side: -1, paintColor: '#e0cab0', from: 0, to: 1 });
    expect(back!.u - back!.uEnd!).toBeCloseTo(solid.length);
  }
  const retained = fitted.rooms[1]!.walls.filter(solid => solid.wallId === 'hall2');
  expect(retained.map(solid => Math.round(solid.finishes![0]!.u))).toEqual([0, 4700]);

  const unrelatedFloor = projectStateToScene(JSON.stringify({
    activeFloorId: 'ground', rooms: [source],
    floors: [{ id: 'ground', rooms: [source] }, { id: 'upstairs', rooms: [hall] }],
  }));
  selectRenderRoom(unrelatedFloor, 'bedroom', 1);
  expect(unrelatedFloor.rooms).toHaveLength(1);
  expect(unrelatedFloor.rooms[0]?.trim?.some(part => part.key === 'shared-door')).toBe(true);
});

it('exports the specified preset photometry when fields are absent, preserving explicit overrides', () => {
  const light = { id: 'track', kind: 'spot', iesPreset: 'spot-track', x: 200, y: 300, z: 2600 };
  const room = { walls: [], modules: [], lights: [light, { ...light, lumens: 1500, kelvin: 4800, beamDeg: 33 }] };
  const lights = projectStateToScene(JSON.stringify({ rooms: [room] })).rooms[0]!.lights;
  const rgb = (k: number) => '#' + kelvinToRgbHex(k).toString(16).padStart(6, '0');
  expect(lights[0]).toMatchObject({ power: 2, color: rgb(3500), ies: 'spot-track' });
  expect(lights[0]?.beamDeg).toBeUndefined();
  expect(lights[1]).toMatchObject({ power: 5, color: rgb(4800), beamDeg: 33 });
});

it('keeps the lamp geometry and power when applying the directional profile to each stock globe', () => {
  const source = JSON.parse(state);
  const lamp = { on: true, kelvin: 3000, lumens: 1200 };
  source.rooms[0].decor = ['lt-pendant-large', 'lt-chandelier-linear'].map((catalogItemId, index) => ({
    id: 'fixture-' + index, catalogItemId: 'built-in:decor:' + catalogItemId,
    position: { x: 1000, y: 1000 }, z: 1800, lamp,
  }));
  const exported = () => projectStateToScene(JSON.stringify(source)).rooms[0]!.furniture!;
  const before = exported();
  for (const item of source.rooms[0].decor) item.lamp = { ...lamp, globeDistribution: 'downward' };
  const after = exported();
  expect(before.map(item => item.parts.filter(part => part.lightBulb).length)).toEqual([1, 5]);
  expect(after).toEqual(before.map(item => ({ ...item, iesText: DOWNWARD_GLOBE_IES })));
});

it('keeps roughness and sample dimensions on their own authored slab, including zero roughness', () => {
  const polygon = [{ x: 0, y: 0 }, { x: 700, y: 0 }, { x: 700, y: 400 }, { x: 0, y: 400 }];
  const top = { polygon, material: 'White Marble', thickness: 30, topZ: 900 };
  const source = JSON.parse(state);
  source.rooms[0].worktops = [
    { ...top, id: 'mirror-polish', renderRoughness: 0, finishRotationDeg: 60, finishRepeat: { widthMm: 1800, heightMm: 650 } },
    { ...top, id: 'original', polygon: polygon.map(pt => ({ ...pt, x: pt.x + 1000 })) },
  ];
  const tops = projectStateToScene(JSON.stringify(source)).rooms[0]!.worktops!;
  expect(tops[0]).toMatchObject({ id: 'mirror-polish', renderRoughness: 0, finishRotationDeg: 60,
    finishRepeat: { widthMm: 1800, heightMm: 650 }, thickness: 30, topZ: 900 });
  expect(tops[1]?.renderRoughness).toBeUndefined();
});

const state = JSON.stringify({
  rooms: [
    {
      id: 'r1',
      name: 'Kitchen',
      walls: [
        { id: 'w1', start: { x: 0, y: 0 }, end: { x: 4000, y: 0 }, thickness: 120 },
        { id: 'w2', start: { x: 4000, y: 0 }, end: { x: 4000, y: 3000 }, thickness: 120 },
        { id: 'w3', start: { x: 4000, y: 3000 }, end: { x: 0, y: 3000 }, thickness: 120 },
        { id: 'w4', start: { x: 0, y: 3000 }, end: { x: 0, y: 0 }, thickness: 120 },
      ],
      modules: [
        {
          id: 'm1',
          type: 'base',
          x: 100,
          y: 200,
          width: 600,
          height: 720,
          depth: 580,
          thick: 18,
          shelves: 1,
          drawers: 0,
          material: 'White Laminate',
        },
      ],
    },
  ],
});

it('exports a room filler at the saved rotated anchor with the named finish', () => {
  const source = JSON.parse(state);
  const filler = {
    id: 'scribed-end', position: { x: 1200, y: 900 }, width: 65, depth: 580,
    bottom: 120, top: 840, orientation: 90, material: 'stainless steel', scribed: true,
  };
  source.rooms[0].fillers = [
    filler,
    { ...filler, id: 'hidden', hidden: true },
    { ...filler, id: 'empty', top: filler.bottom },
  ];
  const rendered = projectStateToScene(JSON.stringify(source)).rooms[0]!;
  const fillers = rendered.modules.filter(module => module.key?.startsWith('filler:'));
  expect(fillers).toHaveLength(1);
  const box = fillers[0]!;
  expect(box).toMatchObject({
    key: 'filler:scribed-end', width: 65, depth: 580, height: 720, y: 480,
    rotation: 90, materialName: 'stainless steel', metallic: .8, roughness: .32,
  });
  expect(box.x + box.width / 2).toBeCloseTo(910);
  expect(box.z + box.depth / 2).toBeCloseTo(932.5);
  expect(rendered.modules.filter(module => !module.key)).toEqual(projectStateToScene(state).rooms[0]!.modules);
});

it('retains the automatic top on a moved base and a base in an authored opening', () => {
  const source = JSON.parse(state);
  const room = source.rooms[0];
  const base = room.modules[0];
  room.modules = [base, { ...base, id: 'moved', x: 1100 }, { ...base, id: 'opening', x: 2300 }];
  const rect = (x: number, y: number, width: number, depth: number) =>
    [{ x, y }, { x: x + width, y }, { x: x + width, y: y + depth }, { x, y: y + depth }];
  room.worktops = [
    { id: 'linked', polygon: rect(80, 180, 640, 620), sourceModuleIds: ['m1', 'moved'], material: 'White Marble', thickness: 40, topZ: 872 },
    { id: 'surround', polygon: rect(2150, 40, 900, 900), cutouts: [rect(2270, 170, 660, 640)], material: 'White Marble', thickness: 40, topZ: 872 },
  ];
  const compiled = projectStateToScene(JSON.stringify(source)).rooms[0]!;
  expect(compiled.worktops?.map(top => top.id)).toEqual(['linked', 'surround']);
  expect(compiled.modules.filter(part => part.materialName === 'countertop').map(part => part.x)).toEqual([1100, 2300]);
});

it('exports an automatic quartz countertop with its own colour and roughness', () => {
  const source = JSON.parse(state);
  Object.assign(source.rooms[0].modules[0], {
    color: '#743f24', countertopSpec: { material: 'white-quartz', thicknessMm: 30 },
  });
  const room = projectStateToScene(JSON.stringify(source)).rooms[0]!;
  const top = room.modules.find(part => part.materialName === 'white-quartz');
  expect(top).toMatchObject({ automaticCountertop: true, color: '#f5f5f4', roughness: .25, height: 30 });
  expect(room.modules.some(part => part.color === '#743f24')).toBe(true);
});

it('exports the cabinet worktop profile on a rotated automatic slab without duplicating covered slabs', () => {
  const source = JSON.parse(state);
  const room = source.rooms[0];
  Object.assign(room.modules[0], {
    orientation: 90, countertopSpec: { material: 'white-quartz', thicknessMm: 30, edgeProfile: 'bullnose' },
  });
  const compile = () => projectStateToScene(JSON.stringify(source)).rooms[0]!;
  const automatic = compile();
  expect(automatic.worktops).toHaveLength(1);
  const slab = automatic.worktops![0]!;
  expect(slab).toMatchObject({ id: 'automatic-profile-m1', edgeProfile: 'bullnose', topZ: 862,
    thickness: 30, material: 'white-quartz', color: '#f5f5f4' });
  expect(slab.polygon.map(p => [Math.round(p.x), Math.round(p.y)]).sort()).toEqual(
    [[-480, 200], [-480, 800], [100, 200], [100, 800]].sort());
  expect(slab.cutouts).toBeUndefined();
  expect(automatic.modules.some(part => part.automaticCountertop)).toBe(false);

  room.worktops = [{ ...slab, id: 'authored', edgeProfile: 'square', sourceModuleIds: ['m1'] }];
  expect(compile().worktops?.map(top => [top.id, top.edgeProfile])).toEqual([['authored', 'square']]);

  room.worktops = [];
  room.modules[0].countertopSpec.material = 'stainless steel';
  expect(compile().worktops?.[0]).toMatchObject({ edgeProfile: 'bullnose', metallic: .8, renderRoughness: .32 });
});

it('carries a rotated cabinet cutout to its automatic slab and lets a drawn slab take precedence', () => {
  const source = JSON.parse(state);
  const room = source.rooms[0];
  Object.assign(room.modules[0], { orientation: 90, countertopSpec: { material: 'white-quartz', thicknessMm: 30 },
    worktopCutout: { reference: 'Template A', width: 400, depth: 350, leftMm: 80, backMm: 100 } });
  const compile = () => projectStateToScene(JSON.stringify(source)).rooms[0]!;
  const automatic = compile();
  expect(automatic.worktops).toHaveLength(1);
  const slab = automatic.worktops![0]!;
  expect(slab).toMatchObject({ id: 'automatic-cutout-m1', topZ: 862, thickness: 30, material: 'white-quartz' });
  expect(slab.cutouts?.[0]?.map(p => [Math.round(p.x), Math.round(p.y)])).toEqual([[0, 280], [0, 680], [-350, 680], [-350, 280]]);
  expect(automatic.modules.some(part => part.automaticCountertop)).toBe(false);
  room.modules[0].countertopSpec.edgeProfile = 'bullnose';
  expect(compile().worktops?.[0]).toMatchObject({ ...slab, edgeProfile: 'bullnose' });
  room.worktops = [{ ...slab, id: 'authored', sourceModuleIds: ['m1'], cutouts: [] }];
  expect(compile().worktops?.map(top => top.id)).toEqual(['authored']);
  room.worktops = [];
  room.modules[0].worktopCutout.width = 800;
  expect(compile().worktops).toEqual([]);
  expect(compile().modules.some(part => part.automaticCountertop)).toBe(true);
});

it('exports a solid worktop colour without changing the selected material identity', () => {
  const source = JSON.parse(state);
  const material = 'Custom mineral composite';
  source.rooms[0].worktops = [{
    id: 'solid-top', material, materialId: 'solid-library-id', topZ: 900, thickness: 32,
    polygon: [{ x: 0, y: 0 }, { x: 900, y: 0 }, { x: 900, y: 600 }, { x: 0, y: 600 }],
  }];
  const compile = () => projectStateToScene(JSON.stringify(source)).rooms[0]!.worktops!.find(top => top.id === 'solid-top')!;
  const original = compile();
  source.rooms[0].worktops[0].renderBaseColor = '#c9c3b6';
  expect(compile()).toEqual({ ...original, color: '#c9c3b6', renderBaseColor: '#c9c3b6' });
  delete source.rooms[0].worktops[0].renderBaseColor;
  expect(compile()).toEqual(original);
});

it('exports separate head targets and preserves explicitly supplied spot power', () => {
  const source = JSON.parse(state);
  const headTargets = [{ x: 800, y: 300, z: 900 }, null, { x: 1600, y: 300, z: 1200 }];
  const atCeiling = { x: 1200, y: 1400, z: 2700, lumens: 2400 };
  source.rooms[0].lights = [
    { ...atCeiling, kind: 'track', style: 'magnetic-track', headTargets, headOutputPercent: [25, 50, 0], beamEdgeSoftness: 85 },
    { ...atCeiling, kind: 'recessed', style: 'led-panel' },
    { ...atCeiling, kind: 'spot', style: 'mini-spot', power: 22 },
  ];
  const [track, panel, suppliedPower] = projectStateToScene(JSON.stringify(source)).rooms[0]!.lights!;
  expect(track).toMatchObject({ headTargets, headOutputPercent: [25, 50, 0], beamEdgeSoftness: 85, normalizeBeamFlux: true, power: 8 });
  expect(panel).toMatchObject({ normalizeBeamFlux: false, normalizeLuminousOutput: true, power: 8 });
  expect(suppliedPower).toMatchObject({ normalizeBeamFlux: false, power: 22 });
  expect(suppliedPower).not.toHaveProperty('normalizeLuminousOutput');
});

it('preserves the plan angle on plain linear emitters without overriding IES or housed fixtures', () => {
  const fixture = { kind: 'strip', x: 800, y: 900, z: 1100, length: 1350, rotationDeg: -35 };
  const source = { rooms: [{ lights: [fixture, { ...fixture, kind: 'cove' },
    { ...fixture, iesPreset: 'cove-strip', iesRotationDeg: 15 },
    { ...fixture, style: 'led-profile' }, { ...fixture, rotationDeg: undefined }] }] };
  const [strip, cove, ies, housing, legacy] = projectStateToScene(JSON.stringify(source)).rooms[0]!.lights;
  expect(strip).toMatchObject({ rotationDeg: -35, size: 1.35 });
  expect(cove).toMatchObject({ rotationDeg: -35 });
  expect(ies).toMatchObject({ ies: 'cove-strip', iesRotationDeg: 15 });
  expect(housing?.housing).toBeDefined();
  for (const light of [ies, housing, legacy]) expect(light).not.toHaveProperty('rotationDeg');
});

it('retains the emitter links of a switched-off ceiling bank without inventing legacy fixtures', () => {
  const polygon = [{ x: 0, y: 0 }, { x: 2000, y: 300 }, { x: 700, y: 1600 }];
  const room = { walls: [], modules: [], falseCeiling: { enabled: true, dropMm: 100, polygon, coveHeightMm: 80 } };
  const compile = (lights: unknown[], coveFixtureBank?: true) => projectStateToScene(JSON.stringify({
    rooms: [{ ...room, lights, falseCeiling: { ...room.falseCeiling, coveFixtureBank } }],
  })).rooms[0]!;
  const off = compile([{ id: 'fc-cove-0', kind: 'cove', on: false }]);
  expect(off.lights).toHaveLength(0);
  expect(off.ceiling?.cove.map(e => e.fixtureId)).toEqual(['fc-cove-0', 'fc-cove-1', 'fc-cove-2']);
  expect(compile([]).ceiling?.cove.every(e => e.fixtureId === undefined)).toBe(true);
  const deleted = compile([], true);
  expect(deleted.lights).toHaveLength(0);
  expect(deleted.hasAuthoredFixtures).toBe(true);
  expect(deleted.ceiling?.cove).toEqual(off.ceiling?.cove);
});

it('exports concealed cove optics only when the saved ceiling leaves an opening to the room', () => {
  const points = [{ x: 0, y: 0 }, { x: 3000, y: 0 }, { x: 3000, y: 2400 }, { x: 0, y: 2400 }];
  const panel = [{ x: 250, y: 250 }, { x: 2750, y: 250 }, { x: 2750, y: 2100 }, { x: 250, y: 2100 }];
  const walls = points.map((start, i) => ({ id: 'wall-' + i, start, end: points[(i + 1) % points.length],
    height: 2700, thickness: 120 }));
  const compile = (polygon: typeof panel, dropMm: number, coveProfile?: 'concealed-upward') =>
    projectStateToScene(JSON.stringify({ rooms: [{ walls, modules: [],
      falseCeiling: { enabled: true, dropMm, polygon, coveHeightMm: 80, coveFixtureBank: true, coveProfile },
    }] })).rooms[0]!.ceiling;
  const exposed = compile(panel, 200);
  expect(compile(panel, 200, 'concealed-upward')).toEqual({
    ...exposed, concealedCove: { trayThicknessMm: 18, emitterOffsetMm: 23 },
  });
  expect(compile(points, 200, 'concealed-upward')).not.toHaveProperty('concealedCove');
  expect(compile(panel, 20, 'concealed-upward')).not.toHaveProperty('concealedCove');
  expect(compile([{ x: -20, y: 250 }, ...panel.slice(1)], 200, 'concealed-upward')).not.toHaveProperty('concealedCove');
});

describe('projectStateToScene panelsOf', () => {
  it('emits carcass panel boxes instead of one AABB per module', () => {
    const scene = projectStateToScene(state);
    const mods = scene.rooms[0]?.modules ?? [];
    expect(mods.length).toBeGreaterThan(4);
    expect(mods.some((m) => Math.abs(m.width - 18) < 0.5)).toBe(true);
    expect(mods.some((m) => typeof m.y === 'number' && m.y !== m.height / 2)).toBe(true);
    const fronts = mods.filter(m => m.cabinetFront);
    expect(fronts).toHaveLength(1);
    expect(fronts[0]).toMatchObject({ width: 598, depth: 18 });
  });

  it('passes viewport camera through (E4)', () => {
    const cam = { pos: [1, 2, 1.7] as [number, number, number], target: [2, 1.5, 1] as [number, number, number], fovDeg: 42 };
    const scene = projectStateToScene(state, cam);
    expect(scene.camera).toEqual(cam);
  });

  it('exports the vertical optical thickness of a horizontal glass shelf', () => {
    const source = JSON.parse(state);
    const room = source.rooms[0];
    Object.assign(room.modules[0], { shelves: 1, clearGlassShelves: true });
    room.moduleStyles = [{ moduleId: room.modules[0].id, doorStyle: 'glass', glassFrameWidthMm: 24 }];
    const glass = projectStateToScene(JSON.stringify(source)).rooms[0]!.modules.filter(part => part.cabinetGlass);
    expect(glass).toHaveLength(2);
    const shelf = glass.find(part => part.cabinetGlassThicknessMm !== undefined);
    expect(shelf).toMatchObject({ height: 18, cabinetGlassThicknessMm: 18 });
    expect(shelf!.depth).toBeGreaterThan(shelf!.height);
  });

  it('exports optical tint only on glass fronts, with identical framed geometry', () => {
    const source = JSON.parse(state);
    const room = source.rooms[0];
    const moduleId = room.modules[0].id;
    const exportFronts = (doorStyle: string, glassTint?: 'smoke' | 'bronze') => {
      room.moduleStyles = [{ moduleId, doorStyle, glassFrameWidthMm: 24, glassTint }];
      return projectStateToScene(JSON.stringify(source)).rooms[0]!.modules.filter(part => part.cabinetGlass);
    };
    const clear = exportFronts('glass');
    expect(clear).toHaveLength(1);
    expect(clear[0]).not.toHaveProperty('cabinetGlassTint');
    const smoke = exportFronts('glass', 'smoke');
    const bronze = exportFronts('glass', 'bronze');
    const geometry = ({ x, y, z, width, depth, height, rotation }: typeof clear[number]) =>
      ({ x, y, z, width, depth, height, rotation });
    expect(smoke.map(geometry)).toEqual(clear.map(geometry));
    expect(bronze.map(geometry)).toEqual(clear.map(geometry));
    expect(smoke[0]?.cabinetGlassTint).toBe('#dbdee2');
    expect(bronze[0]?.cabinetGlassTint).toBe('#ecdec7');
    expect(exportFronts('open', 'bronze')).toEqual([]);
  });
});

it('preserves fixture output, colour, aim and beam, and excludes hidden fixtures', () => {
  const source = JSON.parse(state);
  const lamp = { id: 'spot', kind: 'spot', x: 700, y: 400, z: 2400, lumens: 1200, beamDeg: 26,
    kelvin: 2700, target: { x: 1300, y: 500 } };
  source.rooms[0].lights = [lamp, { ...lamp, hidden: true }, { ...lamp, on: false }];
  const room = projectStateToScene(JSON.stringify(source)).rooms[0]!;
  expect(room.lights).toHaveLength(1);
  expect(room.lights[0]).toMatchObject({ id: 'spot', power: 4, beamDeg: 26, aim: { x: 600, y: -2400, z: 100 } });
  expect(room.lights[0]?.color).toMatch(/^#ff[0-9a-f]{4}$/);
});

it('keeps a selected floor finish inside the closed wall loop', () => {
  const source = JSON.parse(state);
  Object.assign(source.rooms[0], { floorFinishId: 'lp-7', floorFinishName: 'Walnut Veneer' });
  const project = () => projectStateToScene(JSON.stringify(source)).rooms[0]!;
  expect(project().floorFinish).toMatchObject({ materialId: 'lp-7', materialName: 'Walnut Veneer', color: '#6b3f25' });
  expect(project().floorFinish?.polygon).toHaveLength(4);
  source.rooms[0].walls.pop();
  expect(project().floorFinish).toBeUndefined();
});

it('clips a tiled wall mask around the window on the room-facing side of a reversed wall', () => {
  const source = JSON.parse(state);
  const room = source.rooms[0];
  const wall = room.walls[0];
  [wall.start, wall.end] = [wall.end, wall.start];
  room.windows = [{ id: 'window', wallId: wall.id, position: 1500, width: 1000, height: 900, sillHeight: 900 }];
  const tilePattern = { tileWidth: 300, tileHeight: 450, grout: 4, color: '#719996' };
  room.wallTreatments = [{ wallId: wall.id, tilePattern, shapeMask: { u0: .25, u1: .75, v0: .2, v1: .9 } }];
  const w = projectStateToScene(JSON.stringify(source)).rooms[0]!.walls;
  const faces = w.flatMap(part => part.finishes ?? []);
  expect(faces.map(({ side, width, bottom, top, u, v }) => [side, width, bottom, top, u, v])).toEqual([
    [-1, 500, 540, 2430, 0, 0],
    [-1, 1000, 540, 900, 500, 0],
    [-1, 1000, 1800, 2430, 500, 1260],
    [-1, 500, 540, 2430, 1500, 0],
  ]);
  expect(faces.map(face => face.tilePattern)).toEqual([tilePattern, tilePattern, tilePattern, tilePattern]);
});

it('passes the selected window glazing to the renderer without changing pane geometry', () => {
  const source = JSON.parse(state);
  const opening = { id: 'window', wallId: 'w1', position: 1500, width: 1000, height: 900, sillHeight: 900 };
  const pane = (window: typeof opening & { glazing?: WindowOpening['glazing'] }) => {
    source.rooms[0].windows = [window];
    return projectStateToScene(JSON.stringify(source)).rooms[0]!.trim?.find(part => part.kind === 'window');
  };
  const original = pane(opening);
  expect(original).toBeDefined();
  expect(original).not.toHaveProperty('glazing');
  expect(pane({ ...opening, glazing: 'frosted' })).toEqual({ ...original, glazing: 'frosted' });
  expect(pane({ ...opening, glazing: 'anti-reflective' })).toEqual({ ...original, glazing: 'anti-reflective' });
  expect(pane({ ...opening, glazing: 'low-reflection' })).toEqual({ ...original, glazing: 'low-reflection' });
  expect(pane({ ...opening, glazing: 'bronze-tinted' })).toEqual({ ...original, glazing: 'bronze-tinted' });
  expect(pane({ ...opening, glazing: 'rated-clear-t70-v1' })).toEqual({ ...original, glazing: 'rated-clear-t70-v1' });
});

it('keeps wall paint colour and applies its sheen to both the base wall and a side override', () => {
  const source = JSON.parse(state);
  const target = source.rooms[0];
  target.wallTreatments = [{ wallId: target.walls[0].id, paintColor: '#f1eee7', paintSheen: 'satin',
    inside: { paintColor: '#dddddd' } }];
  const wall = projectStateToScene(JSON.stringify(source)).rooms[0]!.walls.find(part => part.color === '#f1eee7');
  expect(wall).toMatchObject({ color: '#f1eee7', paintRoughness: .38,
    finishes: [expect.objectContaining({ paintColor: '#dddddd', paintRoughness: .38 })] });
});

it.each([['limewash', .96, 36], ['fine-plaster', .85, 24], ['trowelled-clay', .85, 42]] as const)(
  'preserves a saved %s finish on wall chords and painted side overrides', (paintSheen, paintRoughness, expectedVariation) => {
  const source = JSON.parse(state);
  const room = source.rooms[0];
  room.wallTreatments = [{ wallId: 'w1', paintColor: '#f1eee7', paintSheen, plasterVariationPercent: 24, clayTextureStrengthPercent: 42, limewashVariationPercent: 36,
    inside: { paintColor: '#dddddd' } }];
  room.windows = [{ id: 'window', wallId: 'w1', position: 1500, width: 1000, height: 900, sillHeight: 900 }];
  const walls = projectStateToScene(JSON.stringify(source)).rooms[0]!.walls;
  const painted = walls.filter(wall => wall.color === '#f1eee7');
  expect(painted.length).toBeGreaterThan(1);
  for (const wall of painted) {
    expect(wall.plasterVariationPercent).toBe(expectedVariation);
    expect(wall.finishes?.[0]?.plasterVariationPercent).toBe(expectedVariation);
    expect(wall).toMatchObject({ paintSheen, paintRoughness,
      finishes: [expect.objectContaining({ paintColor: '#dddddd', paintSheen, paintRoughness })] });
  }
  expect(walls.some(wall => !wall.color && wall.paintSheen === undefined)).toBe(true);
});

it('exports an inside laminate across solid wall chords with a continuous sample origin', () => {
  const source = JSON.parse(state);
  const room = source.rooms[0];
  const laminate = { id: 161, name: 'Levin 1538 SF Original Walnut', sampleWidthMm: 1100, sampleHeightMm: 2100 };
  const tile = { tileWidth: 300, tileHeight: 600, grout: 4, color: '#a8bdb8' };
  room.wallTreatments = [{ wallId: 'w1', insideLaminate: laminate, outside: { tilePattern: tile } }];
  room.windows = [{ id: 'window', wallId: 'w1', position: 1500, width: 1000, height: 900, sillHeight: 900 }];
  const faces = projectStateToScene(JSON.stringify(source)).rooms[0]!.walls.flatMap(wall => wall.finishes ?? []);
  const clad = faces.filter(face => face.laminate);
  expect(clad).toHaveLength(4);
  expect(clad.every(face => JSON.stringify(face.laminate) === JSON.stringify(laminate))).toBe(true);
  expect(clad.find(face => face.u === 1500 && face.v === 1800)).toMatchObject({ width: 1000, bottom: 1800 });
  expect(faces.filter(face => face.tilePattern)).toHaveLength(4);
});

it('projects the selected tile finish and grout colour on the intended wall side', () => {
  const source = JSON.parse(state);
  const room = source.rooms[0];
  const tile = { tileWidth: 300, tileHeight: 600, grout: 4, groutColor: '#b7a99d',
    color: '#a8bdb8', finish: 'polished', surfaceMaterial: 'white-marble', stoneRepeatMm: 1250 };
  room.wallTreatments = [{ wallId: room.walls[0].id, inside: { tilePattern: tile } }];
  const tiled = projectStateToScene(JSON.stringify(source)).rooms[0]!.walls
    .flatMap(wall => wall.finishes ?? []).filter(face => face.tilePattern);
  expect(tiled.length).toBeGreaterThan(0);
  expect(tiled.every(face => face.tilePattern?.finish === 'polished')).toBe(true);
  expect(tiled[0]!.tilePattern).toEqual(tile);
});
