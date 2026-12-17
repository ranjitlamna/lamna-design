import { submitNativeRender } from './localRender';
import { cabinetShelfSupports, canRestOnBedding, closedRoomBoundary, inspectWardrobeGarmentPlacement, pointInPolygon, productionRoom, surfaceAccessoryElevation, worktopCabinetClearance, type BlenderCamera } from '@lamna/parametric';
import type { DecorInstance, Space } from '@lamna/types';
import type { useSavedDesignSnapshot } from '../hooks/useSavedDesignSnapshot';
import type { RenderCameraBookmark, RenderJob, RenderJobPayload } from '../hooks/useRender';
import { getPreviewCameraPoseOrNull } from './previewCameraBookmark';
import { stillAspect, viewportPoseToBlenderCamera } from './viewportBlenderCamera';
import { waitForPresentationFit } from './previewViewportSnapshot';
import { cabinetDetailView, furnishedLightingView, furnishedRoomView } from './sceneBounds3d';
import { useWorkspaceStore } from '../stores/workspace.store';

const QUICK_HD_STILL = {
  kind: 'still_hd' as const,
  engine: 'eevee' as const,
  useProjectMaterials: true,
  note: 'client-hd-preset',
};

export const CLIENT_PRESENTATION_RENDER = {
  engine: 'cycles-gpu',
  lighting: {
    timeOfDay: 'noon', exposure: .45, tone: 'balanced', eeveeIndirect: true, cyclesDetail: true,
    interiorProfile: 'photographic-v1',
    fixtureOutputPercent: 100, presentationFill: false, backdropHdri: 'park.hdr', backdropExposure: 0,
  },
} as const;

function firstPresentationLighting(room: Space | undefined, camera: BlenderCamera | undefined,
  nearClipM?: number): NonNullable<RenderJobPayload['lighting']> {
  const base = CLIENT_PRESENTATION_RENDER.lighting;
  if (!room || !camera) return base;
  const visibleRoom = productionRoom(room);
  // Frosted windows still transmit daylight even though the outside view is obscured.
  const windows = visibleRoom.windows?.some(window => !window.hidden &&
    visibleRoom.walls.some(wall => wall.id === window.wallId && !wall.hidden));
  if (!windows) return base;
  const boundary = closedRoomBoundary(visibleRoom)?.map(([x, y]) => ({ x, y }));
  const [x, y, z] = camera.pos;
  const height = Math.max(...visibleRoom.walls.filter(wall => !wall.hidden).map(wall => wall.height));
  if (!boundary) return base;
  if (z <= 0 || z * 1000 >= height || !pointInPolygon({ x: x * 1000, y: y * 1000 }, boundary)) {
    // The native scene can see which receivers actually remain past the saved clip plane.
    return (nearClipM ?? .05) > .05 ? { ...base, autoCutawayDaylight: true } : base;
  }
  return {
    ...base, hdri: base.backdropHdri, physicalWindowLight: true, balanceDaylight: true,
    meterWhiteBalance: true, autoExposure: true, independentBackdropExposure: true,
  };
}

export function renderWorktopClearances(room?: Space) {
  return room?.worktops?.flatMap((top, index) => {
    const clearance = worktopCabinetClearance(top, room);
    return clearance && Math.max(clearance.overlapMm, clearance.gapMm) > 0.5 ? [{ top, index, ...clearance }] : [];
  }) ?? [];
}

type RenderAccessoryClearance =
  | { kind: 'surface'; item: DecorInstance; clearanceMm: number; fit: { z: number } }
  | { kind: 'rail'; item: DecorInstance; clearanceMm: number; fit: Pick<DecorInstance, 'position' | 'z'> };

export function renderAccessoryClearance(room: Space, item: DecorInstance): RenderAccessoryClearance | undefined {
  const garment = inspectWardrobeGarmentPlacement(room, item);
  if (garment) {
    const fit = garment.placement;
    if (!fit) return;
    const distance = Math.hypot(item.position.x - fit.position.x, item.position.y - fit.position.y, item.z - fit.z);
    if (distance > .5) return { kind: 'rail', item, clearanceMm: distance, fit };
    return;
  }
  if (canRestOnBedding(item)) return;
  const elevation = surfaceAccessoryElevation(room, item);
  if (elevation === undefined || Math.abs(item.z - elevation) <= 0.5) return;
  if (cabinetShelfSupports(room, item).some(shelf => Math.abs(item.z - shelf.z) <= 0.5)) return;
  return { kind: 'surface', item, clearanceMm: item.z - elevation, fit: { z: elevation } };
}

export function renderAccessoryClearances(room?: Space) {
  return room?.decor?.flatMap(item => renderAccessoryClearance(room, item) ?? []) ?? [];
}

export class ClientPresentationWorktopError extends Error {
  constructor(count: number) {
    super(count === 1 ? 'Review the worktop fit before rendering.' : `Review the fit of ${count} worktops before rendering.`);
  }
}

/** Capture the designer's framing at click time. Fit the room when starting outside a 3D view. */
export async function enqueueClientRender(input: {
  designId: string;
  fitFurniture?: boolean;
  clientPresentation?: boolean;
  localWorkerCode?: string;
  photograph?: boolean;
  fitLighting?: boolean;
  keepVerticals?: boolean;
  nearClipM?: number;
  cameraBookmark?: RenderCameraBookmark;
  settings?: Pick<RenderJobPayload, 'lighting' | 'engine' | 'stillFormat' | 'stillFocus' | 'useProjectMaterials' | 'stylePrompt' | 'referenceImageDataUrl'>;
  captureSnapshot: ReturnType<typeof useSavedDesignSnapshot>;
  setViewMode: (mode: 'plan' | '3d' | 'split' | 'elevation' | 'walkthrough') => void;
}): Promise<RenderJob> {
  const mode = useWorkspaceStore.getState().viewMode;
  const pose = !input.cameraBookmark && ['3d', 'split', 'triple', 'quad', 'walkthrough'].includes(mode)
    ? getPreviewCameraPoseOrNull() : null;
  let camera = pose ? viewportPoseToBlenderCamera(pose) : undefined;
  const { state, selectedRoomId, designRevision } = await input.captureSnapshot(input.designId);
  const room = state.rooms.find(r => r.id === selectedRoomId) ?? state.rooms[0];
  if (input.clientPresentation) {
    // Keep small join corrections in the Render panel without interrupting the shortcut.
    const worktops = renderWorktopClearances(room).filter(({ overlapMm, gapMm }) => Math.max(overlapMm, gapMm) > 2);
    if (worktops.length) throw new ClientPresentationWorktopError(worktops.length);
  }
  const framing = input.clientPresentation && !input.cameraBookmark ? room?.renderSetup?.stillFraming : undefined;
  const nearClipM = input.nearClipM ?? framing?.nearClipM;
  const savedId = framing?.camera.startsWith('saved:') ? framing.camera.slice(6) : undefined;
  const savedView = savedId && state.cameraBookmarks?.find(view => view.id === savedId && (!view.roomId || view.roomId === room?.id));
  const keepVerticals = framing?.keepVerticals ?? input.keepVerticals;
  const cameraBookmark = input.cameraBookmark ?? (savedView ? { id: savedView.id, keepVerticals } : undefined);
  const stillFormat = input.settings?.stillFormat ?? framing?.format;
  const aspect = stillAspect(stillFormat);
  const cameraMode = framing?.camera;
  const fitRoom = cameraMode === 'photo' || cameraMode === 'furniture' || cameraMode === 'lighting';
  if (room && !cameraBookmark && cameraMode?.startsWith('detail:')) {
    camera = cabinetDetailView(productionRoom(room), cameraMode.slice(7), aspect) ?? camera;
  }
  if (room && (fitRoom || input.fitFurniture || !camera) && !cameraBookmark) {
    const visibleRoom = productionRoom(room);
    camera = (cameraMode === 'lighting' || input.fitLighting ? furnishedLightingView(visibleRoom, aspect)
      : furnishedRoomView(visibleRoom, aspect, framing ? cameraMode === 'photo' : input.photograph)) ?? camera;
  }
  if (!camera && !cameraBookmark) {
    input.setViewMode('3d');
    const fit = waitForPresentationFit(2500);
    useWorkspaceStore.getState().requestPresentationFit();
    await fit;
    const fitted = getPreviewCameraPoseOrNull();
    camera = fitted ? viewportPoseToBlenderCamera(fitted) : undefined;
  }
  const bookmarkedCamera = cameraBookmark && state.cameraBookmarks?.find(view =>
    view.id === cameraBookmark.id && (!view.roomId || view.roomId === room?.id));
  const savedLighting = room?.renderSetup?.lighting;
  const suggestedLighting: NonNullable<RenderJobPayload['lighting']> = input.clientPresentation ? firstPresentationLighting(room, cameraBookmark ?
    bookmarkedCamera && viewportPoseToBlenderCamera(bookmarkedCamera) : camera, nearClipM) : CLIENT_PRESENTATION_RENDER.lighting;
  const roomLighting = savedLighting && Object.keys(savedLighting).length ? savedLighting : undefined;
  const selectedLighting = input.settings?.lighting ?? roomLighting ?? suggestedLighting;
  const { cyclesProof: _proof, ...presentationLighting } = selectedLighting;
  return submitNativeRender({
    designId: input.designId,
    designRevision,
    ...QUICK_HD_STILL,
    ...(input.clientPresentation && {
      engine: CLIENT_PRESENTATION_RENDER.engine,
      ...(room?.renderSetup?.stillFocus && { stillFocus: room.renderSetup.stillFocus }),
    }),
    ...input.settings,
    ...(input.clientPresentation && { lighting: { ...presentationLighting, cyclesDetail: true } }),
    ...(stillFormat && { stillFormat }),
    ...(nearClipM !== undefined && { nearClipM }),
    roomId: room?.id,
    ...(cameraBookmark ? { cameraBookmark } : camera ? { camera: { ...camera, ...(keepVerticals && { keepVerticals: true }) } } : {}),
  }, input.localWorkerCode);
}
