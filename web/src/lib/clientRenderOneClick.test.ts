import { expect, it, vi } from 'vitest';
import { designApi } from './api';
import { CLIENT_PRESENTATION_RENDER, ClientPresentationWorktopError, enqueueClientRender, renderAccessoryClearances } from './clientRenderOneClick';
import { CameraBookmarkSchema, SpaceSchema } from '@lamna/types';
import { buildWorktopFromModules, wardrobeGarmentPlacement } from '@lamna/parametric';

vi.mock('./api', () => ({ designApi: { post: vi.fn().mockResolvedValue({ data: {} }) } }));
vi.mock('../stores/workspace.store', () => ({ useWorkspaceStore: { getState: () => ({ viewMode: '3d' }) } }));
vi.mock('./previewCameraBookmark', () => ({
  getPreviewCameraPoseOrNull: () => ({ position: [2, 1.6, 3], target: [1, 1, 0], fov: 51 }),
}));

it('reports floating and buried worktop props while leaving seated items and unsupported openings alone', () => {
  const kettle = (id: string, z: number, x: number) => ({
    id, z, position: { x, y: 240 },
    catalogItemId: 'built-in:decor:studio-vintage-electric-kettle',
  });
  const room = SpaceSchema.parse({
    id: 'kitchen', name: 'Kitchen', walls: [], modules: [],
    worktops: [{
      id: 'counter', material: 'Quartz', thickness: 40, topZ: 915,
      polygon: [{ x: 0, y: 0 }, { x: 1800, y: 0 }, { x: 1800, y: 600 }, { x: 0, y: 600 }],
      cutouts: [[{ x: 1200, y: 100 }, { x: 1500, y: 100 }, { x: 1500, y: 450 }, { x: 1200, y: 450 }]],
    }],
    decor: [kettle('above', 930, 150), kettle('below', 903, 500), kettle('seated', 915, 950), kettle('cutout', 930, 1330)],
  });
  expect(renderAccessoryClearances(room).map(({ item, clearanceMm }) => [item.id, clearanceMm]))
    .toEqual([['above', 15], ['below', -12]]);
  expect(room.decor?.map(item => item.z)).toEqual([930, 903, 915, 930]);
});

it.each([
  { support: 'fitted', seatedZ: 1018, shelves: 2, wardrobeInternals: [] },
  { support: 'inserted', seatedZ: 1308, shelves: 0, wardrobeInternals: [{
    id: 'display-glass-shelf', moduleId: 'cabinet', kind: 'shelf', anchor: 'left',
    u: 0, v: 280, width: 564, height: 10, boardThicknessMm: 10, boardDepthMm: 300, clearGlassShelf: true,
  }] },
])('leaves a prop seated on an $support cabinet shelf out of the worktop warnings', ({ seatedZ, shelves, wardrobeInternals }) => {
  const room = SpaceSchema.parse({
    id: 'display', name: 'Display', walls: [],
    modules: [{
      id: 'cabinet', type: 'wall', x: 1000, y: 500, orientation: 90, mountBottomMm: 1000,
      width: 600, height: 900, depth: 400, thick: 18, shelves, drawers: 0, material: 'Natural Oak',
    }],
    worktops: [{
      id: 'counter', material: 'Quartz', thickness: 40, topZ: 900,
      polygon: [{ x: 500, y: 450 }, { x: 1250, y: 450 }, { x: 1250, y: 1200 }, { x: 500, y: 1200 }],
    }],
    wardrobeInternals,
    decor: [{
      id: 'vase', catalogItemId: 'built-in:decor:studio-ceramic-vase-02',
      position: { x: 800, y: 800 }, z: seatedZ, orientation: 0, scale: .5,
    }],
  });

  expect(renderAccessoryClearances(room)).toEqual([]);
  const vase = room.decor![0]!;
  const pastShelfEdge = { ...vase, position: { x: 965, y: 800 } };
  const tooTall = { ...vase, sizeFactors: { width: 1, depth: 1, height: 5 } };
  expect(renderAccessoryClearances({ ...room, decor: [pastShelfEdge] })).toEqual([
    { kind: 'surface', item: pastShelfEdge, clearanceMm: seatedZ - 900, fit: { z: 900 } },
  ]);
  expect(renderAccessoryClearances({ ...room, decor: [tooTall] })).toEqual([
    { kind: 'surface', item: tooTall, clearanceMm: seatedZ - 900, fit: { z: 900 } },
  ]);
  expect(vase.z).toBe(seatedZ);
});

it('checks garment hooks against their rail and keeps them away from the cabinet-top fit action', () => {
  const room = SpaceSchema.parse({
    id: 'dressing', name: 'Dressing room', walls: [],
    modules: [{ id: 'cabinet', type: 'base', x: 1000, y: 800, width: 740,
      depth: 620, height: 2280, thick: 18, drawers: 0, shelves: 0, material: 'Walnut' }],
    wardrobeInternals: [{ id: 'rail', moduleId: 'cabinet', kind: 'hanger-rod', anchor: 'shutter',
      u: 0, v: 0, width: 740, height: 2000, rodHeightFromBottomMm: 1400, rodDiameterMm: 25 }],
    decor: [{ id: 'coat', catalogItemId: 'built-in:decor:studio-hanging-wool-coat',
      position: { x: 1370, y: 1110 }, z: 850, orientation: 52, scale: .61 }],
  });
  const coat = room.decor![0]!;
  const fit = wardrobeGarmentPlacement(room, coat)!;
  expect(fit).toBeDefined();
  const seated = { ...coat, ...fit };
  expect(renderAccessoryClearances({ ...room, decor: [seated] })).toEqual([]);
  const slipped = { ...seated, z: seated.z - 20 };
  expect(renderAccessoryClearances({ ...room, decor: [slipped] })).toEqual([
    { kind: 'rail', item: slipped, clearanceMm: 20, fit },
  ]);
  expect(renderAccessoryClearances({ ...room, decor: [slipped], wardrobeInternals: [] })).toEqual([]);
});

it('queues the selected lighting and camera together on the saved HD revision', async () => {
  const settings = { lighting: { timeOfDay: 'dusk' as const, exposure: -1 }, engine: 'cycles-cpu' as const,
    useProjectMaterials: false };
  await enqueueClientRender({ designId: 'kitchen', settings, setViewMode: vi.fn(),
    captureSnapshot: async () => ({ designRevision: 9, state: { designName: 'Kitchen', rooms: [] }, selectedRoomId: null }) });
  expect(designApi.post).toHaveBeenCalledWith('/render', expect.objectContaining({
    ...settings, designRevision: 9, kind: 'still_hd', camera: { pos: [2, 3, 1.6], target: [1, 0, 1], fovDeg: 51 },
  }));
});

it('queues the selected focus with the saved camera even when the viewport shows another angle', async () => {
  const setViewMode = vi.fn();
  const cameraBookmark = { id: 'view-kitchen', keepVerticals: true };
  const settings = { stillFocus: { apertureFStop: 2.8, distanceM: 1.2 } };
  await enqueueClientRender({ designId: 'kitchen', cameraBookmark, setViewMode, settings,
    captureSnapshot: async () => ({ designRevision: 10, state: { designName: 'Kitchen', rooms: [] }, selectedRoomId: null }) });
  expect(designApi.post).toHaveBeenLastCalledWith('/render', expect.objectContaining({
    designRevision: 10, cameraBookmark, kind: 'still_hd', ...settings,
  }));
  expect(vi.mocked(designApi.post).mock.lastCall?.[1]).not.toHaveProperty('camera');
  expect(setViewMode).not.toHaveBeenCalled();
});

it('uses the selected room lighting for client presentation, including an evening setup', async () => {
  const lighting = { timeOfDay: 'night' as const, fixtureOutputPercent: 48, exposure: 1.4,
    backdropHdri: 'night.hdr' as const, backdropReflections: true, cyclesProof: true };
  const room = SpaceSchema.parse({ id: 'bath', name: 'Bathroom', walls: [], modules: [],
    renderSetup: { engine: 'eevee', sunSource: 'project', lighting } });
  await enqueueClientRender({ designId: 'house', clientPresentation: true, setViewMode: vi.fn(),
    captureSnapshot: async () => ({ designRevision: 7, selectedRoomId: room.id,
      state: { designName: 'House', rooms: [{ ...room, id: 'kitchen', renderSetup: undefined }, room] } }) });
  expect(designApi.post).toHaveBeenLastCalledWith('/render', expect.objectContaining({
    designRevision: 7, roomId: 'bath', engine: 'cycles-gpu', kind: 'still_hd',
    lighting: { ...lighting, cyclesProof: undefined, cyclesDetail: true },
  }));
  expect((vi.mocked(designApi.post).mock.lastCall?.[1] as { lighting: unknown }).lighting).not.toHaveProperty('cyclesProof');
  expect((vi.mocked(designApi.post).mock.lastCall?.[1] as { lighting: unknown }).lighting).not.toHaveProperty('interiorProfile');
  expect(room.renderSetup?.lighting.cyclesProof).toBe(true);
});

it('retains the daylight presentation preset for a room without saved lighting', async () => {
  const room = SpaceSchema.parse({ id: 'kitchen', name: 'Kitchen', walls: [], modules: [] });
  await enqueueClientRender({ designId: 'house', clientPresentation: true, setViewMode: vi.fn(),
    captureSnapshot: async () => ({ designRevision: 2, selectedRoomId: room.id, state: { designName: 'House', rooms: [room] } }) });
  expect(designApi.post).toHaveBeenLastCalledWith('/render', expect.objectContaining({
    ...CLIENT_PRESENTATION_RENDER, roomId: room.id, kind: 'still_hd',
    lighting: expect.objectContaining({ cyclesDetail: true, interiorProfile: 'photographic-v1' }),
  }));
});

it('meters the first windowed interior presentation and respects saved lighting and exterior shots', async () => {
  const room = SpaceSchema.parse({
    id: 'room', name: 'Bedroom', modules: [],
    walls: [
      { id: 'front', start: { x: 0, y: 0 }, end: { x: 4000, y: 0 }, height: 2700, thickness: 120 },
      { id: 'side-a', start: { x: 4000, y: 0 }, end: { x: 4000, y: 4000 }, height: 2700, thickness: 120 },
      { id: 'rear', start: { x: 4000, y: 4000 }, end: { x: 0, y: 4000 }, height: 2700, thickness: 120 },
      { id: 'side-b', start: { x: 0, y: 4000 }, end: { x: 0, y: 0 }, height: 2700, thickness: 120 },
    ],
    windows: [{ id: 'glass', wallId: 'front', position: 1100, width: 1400, height: 1200 }],
  });
  const outside = CameraBookmarkSchema.parse({ id: 'outside', name: 'Exterior', roomId: room.id,
    position: [7, 1.6, 7], target: [2, 1, 2], viewMode: 'perspective' });
  const capture = (selected = room) => async () => ({
    designRevision: 1, selectedRoomId: room.id,
    state: { designName: 'House', rooms: [selected], cameraBookmarks: [outside] },
  });
  const input = { designId: 'house', clientPresentation: true, setViewMode: vi.fn() };
  await enqueueClientRender({ ...input, captureSnapshot: capture() });
  expect(designApi.post).toHaveBeenLastCalledWith('/render', expect.objectContaining({
    lighting: expect.objectContaining({
      hdri: 'park.hdr', backdropHdri: 'park.hdr', physicalWindowLight: true,
      balanceDaylight: true, meterWhiteBalance: true, autoExposure: true, independentBackdropExposure: true,
    }),
  }));
  const clearRequest = vi.mocked(designApi.post).mock.lastCall?.[1];
  const frosted = { ...room, windows: [{ ...room.windows![0]!, glazing: 'frosted' as const }] };
  await enqueueClientRender({ ...input, captureSnapshot: capture(frosted) });
  expect(designApi.post).toHaveBeenLastCalledWith('/render', clearRequest);
  await enqueueClientRender({ ...input, captureSnapshot: capture(), cameraBookmark: { id: outside.id } });
  expect(designApi.post).toHaveBeenLastCalledWith('/render', expect.objectContaining({ lighting: CLIENT_PRESENTATION_RENDER.lighting }));
  await enqueueClientRender({ ...input, captureSnapshot: capture(frosted), cameraBookmark: { id: outside.id } });
  expect(designApi.post).toHaveBeenLastCalledWith('/render', expect.objectContaining({ lighting: CLIENT_PRESENTATION_RENDER.lighting }));
  await enqueueClientRender({ ...input, captureSnapshot: capture(frosted), cameraBookmark: { id: outside.id }, nearClipM: .05 });
  expect(designApi.post).toHaveBeenLastCalledWith('/render', expect.objectContaining({ lighting: CLIENT_PRESENTATION_RENDER.lighting }));
  const cutaway = { ...input, cameraBookmark: { id: outside.id }, nearClipM: 3.25 };
  await enqueueClientRender({ ...cutaway, captureSnapshot: capture(frosted) });
  expect(designApi.post).toHaveBeenLastCalledWith('/render', expect.objectContaining({ nearClipM: 3.25,
    lighting: { ...CLIENT_PRESENTATION_RENDER.lighting, autoCutawayDaylight: true },
  }));
  const framingOnly = { ...frosted, renderSetup: { engine: 'cycles-cpu' as const, sunSource: 'project' as const, lighting: {} } };
  await enqueueClientRender({ ...input, captureSnapshot: capture(framingOnly) });
  expect(designApi.post).toHaveBeenLastCalledWith('/render', clearRequest);
  await enqueueClientRender({ ...input, captureSnapshot: capture(framingOnly), cameraBookmark: { id: outside.id } });
  expect(designApi.post).toHaveBeenLastCalledWith('/render', expect.objectContaining({ lighting: CLIENT_PRESENTATION_RENDER.lighting }));
  await enqueueClientRender({ ...cutaway, captureSnapshot: capture(framingOnly) });
  expect(designApi.post).toHaveBeenLastCalledWith('/render', expect.objectContaining({ nearClipM: 3.25,
    lighting: { ...CLIENT_PRESENTATION_RENDER.lighting, autoCutawayDaylight: true },
  }));
  await enqueueClientRender({ ...cutaway, captureSnapshot: capture(frosted), settings: { lighting: { exposure: 1 } } });
  expect(designApi.post).toHaveBeenLastCalledWith('/render', expect.objectContaining({ lighting: { cyclesDetail: true, exposure: 1 } }));
  for (const patch of [
    { walls: room.walls.slice(0, 3) },
    { windows: [] },
    { windows: [{ ...frosted.windows[0]!, hidden: true }] },
  ]) {
    await enqueueClientRender({ ...input, captureSnapshot: capture({ ...room, ...patch }) });
    expect(designApi.post).toHaveBeenLastCalledWith('/render', expect.objectContaining({ lighting: CLIENT_PRESENTATION_RENDER.lighting }));
  }
  const lighting = { timeOfDay: 'night' as const, exposure: 1.25, whiteBalanceKelvin: 4100 };
  await enqueueClientRender({ ...cutaway, captureSnapshot: capture({ ...frosted, renderSetup: { engine: 'cycles-cpu', sunSource: 'project', lighting } }) });
  expect(designApi.post).toHaveBeenLastCalledWith('/render', expect.objectContaining({ lighting: { ...lighting, cyclesDetail: true } }));
});

it('opens a review path for a misfit in the exact room selected for client presentation', async () => {
  const kitchen = SpaceSchema.parse({ id: 'kitchen', name: 'Kitchen', walls: [], modules: [{
    id: 'base', type: 'base', x: 0, y: 0, width: 600, depth: 580, height: 720,
    thick: 18, shelves: 0, drawers: 0, material: 'white',
  }] });
  const fitted = { ...buildWorktopFromModules(kitchen.modules)!, id: 'slab' };
  const misfit = { ...fitted, topZ: fitted.topZ - 25 };
  const selected = { ...kitchen, worktops: [misfit] };
  const living = SpaceSchema.parse({ id: 'living', name: 'Living room', walls: [], modules: [] });
  const setViewMode = vi.fn();
  const capture = (roomId: string, room = selected, designRevision = 15) => async () => ({
    designRevision, selectedRoomId: roomId, state: { designName: 'House', rooms: [room, living] },
  });
  vi.mocked(designApi.post).mockClear();
  const input = { designId: 'home', setViewMode, clientPresentation: true };
  await expect(enqueueClientRender({ ...input, captureSnapshot: capture('kitchen') }))
    .rejects.toBeInstanceOf(ClientPresentationWorktopError);
  expect(designApi.post).not.toHaveBeenCalled();
  expect(setViewMode).not.toHaveBeenCalled();
  expect(selected.worktops[0]).toBe(misfit);

  await enqueueClientRender({ ...input, captureSnapshot: capture('living') });
  expect(designApi.post).toHaveBeenLastCalledWith('/render', expect.objectContaining({ roomId: 'living' }));
  await enqueueClientRender({ ...input, captureSnapshot: capture('kitchen', { ...selected, worktops: [fitted] }, 16) });
  expect(designApi.post).toHaveBeenLastCalledWith('/render', expect.objectContaining({ roomId: 'kitchen', designRevision: 16 }));
  await enqueueClientRender({ ...input, captureSnapshot: capture('kitchen', {
    ...selected, worktops: [{ ...fitted, topZ: fitted.topZ - 2 }],
  }, 17) });
  expect(designApi.post).toHaveBeenLastCalledWith('/render', expect.objectContaining({ roomId: 'kitchen', designRevision: 17 }));
  await enqueueClientRender({ ...input, clientPresentation: false, captureSnapshot: capture('kitchen') });
  expect(designApi.post).toHaveBeenLastCalledWith('/render', expect.objectContaining({ engine: 'eevee', designRevision: 15 }));
});

it('uses saved focus for client presentation and allows an all-sharp override', async () => {
  const stillFocus = { apertureFStop: 4, distanceM: 2.3 };
  const room = SpaceSchema.parse({ id: 'kitchen', name: 'Kitchen', walls: [], modules: [],
    renderSetup: { engine: 'cycles-cpu', sunSource: 'diffuse', lighting: {}, stillFocus } });
  const input = { designId: 'house', clientPresentation: true, setViewMode: vi.fn(),
    captureSnapshot: async () => ({ designRevision: 8, selectedRoomId: room.id,
      state: { designName: 'House', rooms: [room] } }) };
  await enqueueClientRender(input);
  expect(designApi.post).toHaveBeenLastCalledWith('/render', expect.objectContaining({ stillFocus }));
  await enqueueClientRender({ ...input, settings: { stillFocus: undefined } });
  expect(designApi.post).toHaveBeenLastCalledWith('/render', expect.objectContaining({ stillFocus: undefined }));
});

it('uses the room’s saved bookmark, portrait format and explicit correction setting for client presentation', async () => {
  const room = SpaceSchema.parse({ id: 'kitchen', name: 'Kitchen', walls: [], modules: [], renderSetup: {
    engine: 'cycles-cpu', sunSource: 'project', lighting: {},
    stillFraming: { camera: 'saved:client-shot', format: 'portrait', keepVerticals: false },
  } });
  const view = CameraBookmarkSchema.parse({ id: 'client-shot', name: 'Client shot', roomId: room.id,
    position: [1, 1.5, 3], target: [0, 1, 0], fov: 48, viewMode: 'perspective' });
  const input = { designId: 'house', clientPresentation: true, keepVerticals: true, setViewMode: vi.fn() };
  await enqueueClientRender({ ...input, captureSnapshot: async () => ({ designRevision: 12, selectedRoomId: room.id,
    state: { designName: 'House', rooms: [room], cameraBookmarks: [view] } }) });
  expect(designApi.post).toHaveBeenLastCalledWith('/render', expect.objectContaining({
    stillFormat: 'portrait', cameraBookmark: { id: view.id, keepVerticals: false }, designRevision: 12,
  }));
  expect(vi.mocked(designApi.post).mock.lastCall?.[1]).not.toHaveProperty('camera');

  await enqueueClientRender({ ...input, captureSnapshot: async () => ({ designRevision: 13, selectedRoomId: room.id,
    state: { designName: 'House', rooms: [room], cameraBookmarks: [] } }) });
  expect(designApi.post).toHaveBeenLastCalledWith('/render', expect.objectContaining({
    stillFormat: 'portrait', designRevision: 13, camera: { pos: [2, 3, 1.6], target: [1, 0, 1], fovDeg: 51 },
  }));
  expect(vi.mocked(designApi.post).mock.lastCall?.[1]).not.toHaveProperty('cameraBookmark');
});
