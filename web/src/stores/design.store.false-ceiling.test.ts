import { beforeEach, describe, expect, it } from 'vitest';
import { useDesignStore } from './design.store';
import { COVE_LIGHT_ID_PREFIX, coveLightsFromPolygon, mergeFalseCeiling } from '../lib/falseCeilingOps';

const POLY = [
  { x: 500, y: 500 },
  { x: 2500, y: 500 },
  { x: 2500, y: 2000 },
  { x: 500, y: 2000 },
];

describe('design.store false ceiling + wall mask (D6)', () => {
  beforeEach(() => {
    useDesignStore.getState().setState(
      {
        designName: 'd6',
        rooms: [
          {
            id: 'r1',
            name: 'Room',
            walls: [
              { id: 'w1', start: { x: 0, y: 0 }, end: { x: 4000, y: 0 }, thickness: 100, height: 2700 },
              { id: 'w2', start: { x: 4000, y: 0 }, end: { x: 4000, y: 3000 }, thickness: 100, height: 2700 },
              { id: 'w3', start: { x: 4000, y: 3000 }, end: { x: 0, y: 3000 }, thickness: 100, height: 2700 },
              { id: 'w4', start: { x: 0, y: 3000 }, end: { x: 0, y: 0 }, thickness: 100, height: 2700 },
            ],
            modules: [],
            lights: [{ id: 'user-1', kind: 'recessed', x: 200, y: 200, z: 2400 }],
          },
        ],
      },
      { resetHistory: true }
    );
  });

  it('setFalseCeiling persists polygon + cove when writing a merged patch', () => {
    const store = useDesignStore.getState();
    store.setFalseCeiling('r1', {
      enabled: true,
      dropMm: 200,
      polygon: POLY,
      coveHeightMm: 80,
    });
    store.setFalseCeiling(
      'r1',
      mergeFalseCeiling(useDesignStore.getState().state.rooms[0]!.falseCeiling, { dropMm: 320 })
    );
    const fc = useDesignStore.getState().state.rooms[0]!.falseCeiling;
    expect(fc?.dropMm).toBe(320);
    expect(fc?.polygon).toEqual(POLY);
    expect(fc?.coveHeightMm).toBe(80);
  });

  it.each(['cast-concrete', 'panel-formed-concrete'] as const)('keeps legacy cove lighting intact with %s', finish => {
    const store = useDesignStore.getState();
    const state = structuredClone(store.state);
    const room = state.rooms[0]!;
    room.falseCeiling = { enabled: true, dropMm: 200, polygon: POLY, coveHeightMm: 80 };
    store.setState(state, { resetHistory: true });

    store.setFalseCeilingFinish('r1', finish);

    expect(useDesignStore.getState().state.rooms[0]).toEqual({
      ...room,
      falseCeiling: { ...room.falseCeiling, finish },
    });
  });

  it('setLights replaces the room array (cove sync path)', () => {
    const cove = coveLightsFromPolygon(POLY, 2500);
    useDesignStore.getState().setLights('r1', [
      { id: 'user-1', kind: 'recessed', x: 200, y: 200, z: 2400 },
      ...cove,
    ]);
    const lights = useDesignStore.getState().state.rooms[0]!.lights ?? [];
    expect(lights.some((l) => l.id === 'user-1')).toBe(true);
    expect(lights.filter((l) => l.id.startsWith(COVE_LIGHT_ID_PREFIX))).toHaveLength(4);
  });

  it('keeps deleted cove fixtures absent through ceiling edits and restores them on re-enable', () => {
    const store = useDesignStore.getState();
    const ceiling = { enabled: true, dropMm: 200, polygon: POLY, coveHeightMm: 80 };
    store.setFalseCeiling('r1', ceiling);
    const room = () => useDesignStore.getState().state.rooms[0]!;
    for (const light of room().lights ?? []) {
      if (light.id.startsWith(COVE_LIGHT_ID_PREFIX)) store.removeLight('r1', light.id);
    }
    expect(room().falseCeiling?.coveFixtureBank).toBe(true);
    store.setFalseCeiling('r1', { ...ceiling, coveColor: '#efefef' });
    expect(room().lights?.map(light => light.id)).toEqual(['user-1']);
    store.setFalseCeiling('r1', { ...ceiling, coveHeightMm: undefined });
    store.setFalseCeiling('r1', ceiling);
    expect(room().lights?.filter(light => light.id.startsWith(COVE_LIGHT_ID_PREFIX))).toHaveLength(4);
  });

  it('setWallShapeMask writes a UV window without dropping paint', () => {
    const store = useDesignStore.getState();
    store.setWallPaint('r1', 'w1', '#ff00aa');
    store.setWallShapeMask('r1', 'w1', { u0: 0.1, u1: 0.4, v0: 0.2, v1: 0.8 });
    const t = useDesignStore.getState().state.rooms[0]!.wallTreatments?.find((x) => x.wallId === 'w1');
    expect(t?.paintColor).toBe('#ff00aa');
    expect(t?.shapeMask).toEqual({ u0: 0.1, u1: 0.4, v0: 0.2, v1: 0.8 });
  });

  it('clearing paint keeps a shape-mask-only treatment', () => {
    const store = useDesignStore.getState();
    store.setWallPaint('r1', 'w1', '#ff00aa');
    store.setWallShapeMask('r1', 'w1', { u0: 0, u1: 0.5, v0: 0, v1: 1 });
    store.setWallPaint('r1', 'w1', null);
    const t = useDesignStore.getState().state.rooms[0]!.wallTreatments?.find((x) => x.wallId === 'w1');
    expect(t).toBeDefined();
    expect(t?.paintColor).toBeUndefined();
    expect(t?.shapeMask).toEqual({ u0: 0, u1: 0.5, v0: 0, v1: 1 });
  });

  it('can edit or remove one backsplash independently of other regions and whole-wall tiles', () => {
    const store = useDesignStore.getState();
    const tile = { tileWidth: 600, tileHeight: 300, grout: 2, color: '#ffffff' };
    const first = { wallId: 'w1', shapeMask: { u0: .1, u1: .6, v0: .3, v1: .6 }, tilePattern: tile };
    const second = { ...first, shapeMask: { ...first.shapeMask, u0: .7, u1: 1 } };
    const regions = () => useDesignStore.getState().state.rooms[0]!.wallTreatments;
    store.saveWallFinishRegion('r1', 'w1', 'new', first);
    store.saveWallFinishRegion('r1', 'w1', 'new', second);
    store.setWallTilePattern('r1', 'w1', tile);
    expect(regions()).toHaveLength(3);
    store.setWallTilePattern('r1', 'w1', null);
    expect(regions()).toEqual([first, second]);
    const edited = { ...first, shapeMask: { ...first.shapeMask, v1: .8 } };
    store.saveWallFinishRegion('r1', 'w1', 0, edited);
    expect(regions()).toEqual([edited, second]);
    store.saveWallFinishRegion('r1', 'w1', 0, null);
    expect(regions()).toEqual([second]);
  });
});
