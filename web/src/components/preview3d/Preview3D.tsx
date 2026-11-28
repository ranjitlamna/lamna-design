import type React from 'react';
import { moduleFittingPlacements, moduleRunnerPlacements, sensysPlatePreviews } from '@lamna/parametric';
import { PreviewEnvironment } from './PreviewEnvironment';
import { Component, Suspense, useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { Canvas, useFrame, useThree, type ThreeEvent } from '@react-three/fiber';
import {
  useGLTF,
  OrbitControls,
  RoundedBox,
  Edges,
  Grid,
  PointerLockControls,
  ContactShadows,
  TransformControls,
} from '@react-three/drei';
import { XR, createXRStore } from '@react-three/xr';
import { EffectComposer, SSAO, Bloom, ToneMapping } from '@react-three/postprocessing';
import { BlendFunction, ToneMappingMode } from 'postprocessing';
import * as THREE from 'three';
import { orbitMouseButtonsForKeymap, shouldPreventMiddleClickDefault } from '../../lib/sketchupMouse';
import {
  getCachedMaterial,
  getOrCreateTexture,
  pinCachedMaterial,
  setCachedMaterial,
  unpinCachedMaterial,
} from './gpuCache';

/**
 * IWER desktop XR emulation (metaQuest3 + @iwer/sem HDR JSON) is several MiB.
 * It only auto-injects on `localhost` in dev â€” but Vite still traced the
 * dynamic `import('./emulate.js')` into the client bundle. Turn emulation off
 * in production builds so real headsets use WebXR without shipping SEM data.
 */
/** Phase C â€” WebXR-first preview (Quest / desktop VR via browser; native Quest app deferred). */
const xrStore = createXRStore({
  controller: { teleportPointer: true },
  hand: { teleportPointer: true },
  // Emulator injects a floating "Enter XR" devtools pill over the UI, so it's
  // opt-in via VITE_XR_EMULATE=1 instead of always-on in dev.
  emulate: import.meta.env.DEV && import.meta.env.VITE_XR_EMULATE === '1',
});

export function enterVR() {
  xrStore.enterVR();
}
export function enterAR() {
  xrStore.enterAR();
}
import { PresenceLayer3D } from './PresenceLayer3D';
import { PresenceCameraPublisher } from '../collab/PresenceCameraPublisher';
import { JaaliCutoutMeshes } from './JaaliCutoutMeshes';
import { toast } from 'sonner';
import { temporalStore, useDesignStore } from '../../stores/design.store';
import { placeModule, placementWarningsField } from '../../lib/modulePlacement';
import { ensureThreeMeshBVH } from '../../lib/threeBvh';
import {
  useWorkspaceStore,
  isCabinetFaceKey,
  type CabinetFaceKey,
} from '../../stores/workspace.store';
import {
  registerPreviewCameraCapture,
  registerPreviewCameraApply,
} from '../../lib/previewCameraBookmark';
import {
  registerViewportSnapshotCapture,
  registerSupplierInstance,
  registerHiResViewportSnapshotCapture,
  registerPresentationCameraApply,
  applyPresentationCameraNow,
  notifyPresentationFitDone,
} from '../../lib/previewViewportSnapshot';
import {
  applyFitPerspectiveCamera,
  applyFurnishedRoomCamera,
  applyInteriorPresentationCamera,
  bounds3dForPresentation,
  bounds3dForRoom,
  nextCameraFitFrames,
} from '../../lib/sceneBounds3d';
import {
  orbitFpsMeter,
  publishOrbitFpsSnapshot,
} from '../../lib/viewportOrbitFps';
import { MassingGizmo } from './MassingGizmo';
import { ParametricDimGizmo } from './ParametricDimGizmo';
import { GltfCatalogModule } from './GltfCatalogModule';
import { catalogModuleViewport } from '../../lib/catalogViewport';
import { catalogFacePushPullEnabled, panelSolidsToMergedBoxSpecs } from '../../lib/catalogPushPull';
import { snapWardrobeOffsetMm } from '../../lib/wardrobeUvSnap';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import { MeshPushPullBody } from './MeshPushPullBody';
import { importMeshToBufferGeometry } from '../../lib/meshPushPull';
import { QaSceneProbe } from '../../qa/QaSceneProbe';
import { recomputeSmoothNormals } from '../../lib/meshEdit';
import { applyMaterialToInsert, applyMaterialToModuleFace, applyMaterialToPanel } from '../../lib/facePaint';
import { Sketch3DLayer, Sketch3DToolbar } from './Sketch3DLayer';
import { SceneInfer3dLayer } from './SceneInfer3dLayer';
import { Sweep3DLayer } from './Sweep3DLayer';
import { useLayerVisibility } from '../../hooks/useLayerVisibility';
import { useCatalog } from '../../hooks/useCatalog';
import { useMaterials } from '../../hooks/useMaterials';
import { isCoveLightId } from '../../lib/falseCeilingOps';
import { wallFaceOverlayMm } from '../../lib/wallTreatmentMask';
import type {
  Beam,
  Column,
  DecorInstance,
  Door,
  FalseCeiling,
  Filler,
  FloorTiling,
  LightFixture,
  Module,
  ModuleStyle,
  Roof,
  Slab,
  Space,
  Stair,
  SweepSolid,
  Wall,
  WallTreatment,
  WindowOpening,
  Worktop,
  WardrobeInternal,
  CameraBookmark,
} from '@lamna/types';
import {
  wallSolids,
  openingTrim,
  wardrobeBoard,
  modulePlanCenter,
  colorForMaterialName as colorForMaterial,
  stockSurface,
  shutterFaceSurfaces,
  buildRoof,
  catalogCandelaRatio,
  computeLuxGrid,
  computeStair,
  catalogFurnitureParts,
  luxRampColor,
  latheSolid,
  resolveSweepProfile,
  sweepProfile,
  sunDirection,
  wallLength,
  wallPointAtDistance,
  wardrobeLedStripsAsLightFixtures,
  explodePanelSolid,
  slidingLeafTravel,
  slidingWardrobeLayout,
  customBodyMesh,
  lCornerExtents,
  panelsOf,
  resolveBoundSweep,
  resolveCabinetStack,
  productionRoom,
  moduleCarcassCenterYMm,
  displayWorktopTopZ,
  pointInPolygon,
  DEFAULT_PANEL_KEYWORDS,
  type CabinetStack,
  tileJointOrigin,
  falseCeilingHeightMm, ceilingCoveEdges, ceilingDownlights,
  falseCeilingPolygon, closedRoomBoundary, kelvinToRgbHex,
} from '@lamna/parametric';

const M = 0.001; // mm -> metres

/**
 * Approximate "what colour reads as this construction layer in 3D"
 * lookup. The 2D section view uses real hatch patterns; the 3D
 * walkthrough doesn't have room for hatch lines so we collapse to a
 * representative tint per material. Unknown slugs fall back to a neutral
 * drywall grey.
 */
const HATCH_COLOR_BY_SLUG: Record<string, string> = {
  brick: '#a05a3a',
  concrete: '#9ca3af',
  insulation: '#fde68a',
  wood: '#8a6840',
  plywood: '#b88a55',
  drywall: '#e5e7eb',
  gypsum: '#e5e7eb',
  stone: '#6b7280',
  tile: '#cbd5e1',
  metal: '#94a3b8',
  rebar: '#475569',
  cmu: '#7b8794',
  diagonal: '#cbd5e1',
};

/**
 * Material cache. Accepts a richer descriptor so PBR materials drawn
 * from the catalog (`textureUrl`, roughness, metalness) render correctly.
 * Entries are capped; eviction disposes the GPU material.
 */
interface MatOpts {
  transparent?: boolean;
  opacity?: number;
  roughness?: number;
  metalness?: number;
  textureUrl?: string;
  /**
   * Full PBR map set (albedo/normal/roughness/metalness/ao/displacement +
   * tile repeat). Wins over `textureUrl` when present. Matches
   * `PbrMaps` in `@lamna/types`.
   */
  pbr?: import('@lamna/types').PbrMaps;
}

const TEX_LOADER = new THREE.TextureLoader();

/** Lazy texture loader. Pixels stream in async. Color maps are sRGB. The cache is capped. */
function loadTex(url: string, sRGB: boolean, repeat: number): THREE.Texture {
  const k = `${url}|${sRGB ? 's' : 'l'}|${repeat}`;
  return getOrCreateTexture(k, () => {
    const t = TEX_LOADER.load(url, () => {
      // Three triggers a render via the on-load callback; nothing else needed.
    });
    if (sRGB) t.colorSpace = THREE.SRGBColorSpace;
    t.wrapS = t.wrapT = THREE.RepeatWrapping;
    t.repeat.set(repeat, repeat);
    return t;
  });
}

function mat(color: string, opts?: MatOpts): THREE.MeshStandardMaterial {
  const pbr = opts?.pbr;
  const key = [
    color,
    opts?.transparent ?? false,
    opts?.opacity ?? 1,
    opts?.roughness ?? 0.7,
    opts?.metalness ?? 0.05,
    opts?.textureUrl ?? '',
    pbr?.albedo ?? '',
    pbr?.normal ?? '',
    pbr?.roughness ?? '',
    pbr?.metalness ?? '',
    pbr?.ao ?? '',
    pbr?.displacement ?? '',
    pbr?.repeat ?? '',
    pbr?.tint ?? '',
  ].join('|');
  let m = getCachedMaterial(key);
  if (!m) {
    const baseColor = pbr?.tint ?? color;
    m = new THREE.MeshStandardMaterial({
      color: baseColor,
      roughness: opts?.roughness ?? pbr?.roughnessScalar ?? 0.7,
      metalness: opts?.metalness ?? pbr?.metalnessScalar ?? 0.05,
      transparent: opts?.transparent ?? false,
      opacity: opts?.opacity ?? 1,
    });
    const repeat = pbr?.repeat ?? 1;
    if (pbr?.albedo) {
      const t = loadTex(pbr.albedo, true, repeat);
      m.map = t;
    } else if (opts?.textureUrl) {
      const t = loadTex(opts.textureUrl, true, repeat);
      m.map = t;
    }
    if (pbr?.normal) {
      const t = loadTex(pbr.normal, false, repeat);
      m.normalMap = t;
    }
    if (pbr?.roughness) {
      const t = loadTex(pbr.roughness, false, repeat);
      m.roughnessMap = t;
    }
    if (pbr?.metalness) {
      const t = loadTex(pbr.metalness, false, repeat);
      m.metalnessMap = t;
    }
    if (pbr?.ao) {
      const t = loadTex(pbr.ao, false, repeat);
      m.aoMap = t;
    }
    if (pbr?.displacement) {
      const t = loadTex(pbr.displacement, false, repeat);
      m.displacementMap = t;
      m.displacementScale = 0.005;
    }
    m.needsUpdate = true;
    setCachedMaterial(key, m);
  }
  return m;
}

/** Highlight without mutating the shared `mat()` cache (R-06). */
function withEmissive(base: THREE.MeshStandardMaterial, intensity: number): THREE.MeshStandardMaterial {
  const m = base.clone();
  m.userData.lamnaHighlightClone = true;
  m.emissive = new THREE.Color('#0ea5e9');
  m.emissiveIntensity = intensity;
  return m;
}

function disposeHighlightClones(mats: THREE.Material[]) {
  for (const m of mats) {
    if (m.userData?.lamnaHighlightClone) m.dispose();
  }
}

/**
 * Resolve a `Material` definition (from the design's reusable material
 * library) to a configured `MeshStandardMaterial`. Falls back to a
 * neutral grey when no PBR maps are present so the caller always gets a
 * working material instead of `null`.
 */
export function materialFromLibrary(
  material: import('@lamna/types').Material,
  fallbackColor = '#cbd5e1'
): THREE.MeshStandardMaterial {
  return mat(material.pbr?.tint ?? fallbackColor, material.pbr ? { pbr: material.pbr } : undefined);
}

/**
 * Map a 24-hour clock value to a believable sun direction, intensity, ambient
 * tint, environment preset, and background color. Driven by the day/night
 * slider in the 3D HUD; also feeds the "Lights" fixture brightness.
 */
type EnvPreset = 'sunset' | 'dawn' | 'night' | 'apartment' | 'city' | 'park' | 'studio' | 'warehouse' | 'forest' | 'lobby';

/**
 * Pick an IBL environment preset for the room based on `Space.category`.
 * Outdoor / circulation rooms keep the time-of-day driven sky preset
 * (passed in as `fallback`) so the daylight slider still influences the
 * walkthrough. Interior categories fall back to a studio-style HDRI
 * appropriate for the room programme. Categories without a confident
 * mapping return the fallback as well, so existing designs keep their
 * previous look.
 */
function iblPresetForRoom(room: import('@lamna/types').Space, fallback: EnvPreset): EnvPreset {
  if (room.ibl?.presetOverride) return room.ibl.presetOverride as EnvPreset;
  switch (room.category) {
    case 'kitchen':
    case 'dining':
      return 'apartment';
    case 'bath':
    case 'bedroom':
      return 'studio';
    case 'living':
      return 'lobby';
    case 'office':
      return 'city';
    case 'utility':
      return 'warehouse';
    case 'outdoor':
      return 'park';
    case 'circulation':
    case 'other':
    default:
      return fallback;
  }
}
function sunForHour(h: number): {
  sunPos: [number, number, number];
  sunIntensity: number;
  sunColor: string;
  ambient: number;
  ambientColor: string;
  envPreset: EnvPreset;
  bg: string;
} {
  // Map hour onto an arc: 6h = sunrise (east), 12h = noon (top), 18h = sunset (west).
  const phase = ((h - 6) / 12) * Math.PI; // 0..Ï€ over daytime
  const x = Math.cos(phase) * -10; // east -> west
  const y = Math.max(0.5, Math.sin(phase)) * 10;
  const z = 4;
  if (h < 5 || h > 21) {
    return {
      sunPos: [-3, 4, -2],
      sunIntensity: 0.05,
      sunColor: '#3a4a72',
      ambient: 0.12,
      ambientColor: '#1a2540',
      envPreset: 'night',
      bg: '#070b18',
    };
  }
  if (h < 7 || h > 19) {
    return {
      sunPos: [x, Math.max(1, y * 0.5), z],
      sunIntensity: 0.6,
      sunColor: '#ffb070',
      ambient: 0.35,
      ambientColor: '#ffd0b0',
      envPreset: h < 7 ? 'dawn' : 'sunset',
      bg: h < 7 ? '#2b1f30' : '#3a1a14',
    };
  }
  return {
    sunPos: [x, y, z],
    sunIntensity: 1.2,
    sunColor: '#ffffff',
    ambient: 0.45,
    ambientColor: '#ffffff',
    envPreset: 'city',
    bg: '#0f172a',
  };
}

/**
 * Cluster of warm fixtures sized to the active room. Visible only in
 * walk-through with the "Lights" toggle on.
 */
function InteriorLights() {
  const room = useDesignStore((s) => {
    const id = s.selectedRoomId ?? s.state.rooms[0]?.id;
    return s.state.rooms.find((r) => r.id === id);
  });
  if (!room) return null;
  let minX = Infinity, maxX = -Infinity, minY = Infinity, maxY = -Infinity, h = 0;
  for (const w of room.walls) {
    if (w.hidden) continue;
    for (const p of [w.start, w.end]) {
      if (p.x < minX) minX = p.x;
      if (p.x > maxX) maxX = p.x;
      if (p.y < minY) minY = p.y;
      if (p.y > maxY) maxY = p.y;
    }
    if (w.height && w.height > h) h = w.height;
  }
  if (!isFinite(minX) || h === 0) return null;
  const cx = ((minX + maxX) / 2) * M;
  const cz = ((minY + maxY) / 2) * M;
  const cy = (h - 100) * M;
  const dx = ((maxX - minX) / 4) * M;
  const dz = ((maxY - minY) / 4) * M;
  const positions: [number, number, number][] = [
    [cx - dx, cy, cz - dz],
    [cx + dx, cy, cz - dz],
    [cx - dx, cy, cz + dz],
    [cx + dx, cy, cz + dz],
  ];
  return (
    <group>
      {positions.map((p, i) => (
        <pointLight key={i} position={p} intensity={1.4} distance={6} decay={2} color="#fff2d5" castShadow />
      ))}
    </group>
  );
}


/**
 * Module-scoped reference to the live three.js camera + controls. The
 * camera bookmarks UI uses these to save and recall poses without
 * threading refs through the React tree. The bridge component inside
 * `<Canvas>` keeps them populated.
 */
/**
 * While middle-dragging in SketchUp keymap, flag orbit-nav so 3D tools (e.g.
 * Follow Me) yield to camera control until the button is released.
 */
function MiddleOrbitNavSync() {
  const keymap = useWorkspaceStore((s) => s.keymap);
  const setOrbitNavActive = useWorkspaceStore((s) => s.setOrbitNavActive);
  const { gl } = useThree();

  useEffect(() => {
    if (keymap !== 'sketchup') return;
    const el = gl.domElement;
    const onDown = (e: PointerEvent) => {
      if (e.button === 1) setOrbitNavActive(true);
    };
    const onUp = (e: PointerEvent) => {
      if (e.button === 1) setOrbitNavActive(false);
    };
    el.addEventListener('pointerdown', onDown);
    el.addEventListener('pointerup', onUp);
    el.addEventListener('pointercancel', onUp);
    return () => {
      el.removeEventListener('pointerdown', onDown);
      el.removeEventListener('pointerup', onUp);
      el.removeEventListener('pointercancel', onUp);
    };
  }, [keymap, gl, setOrbitNavActive]);

  return null;
}

function SketchUpOrbitControls() {
  const keymap = useWorkspaceStore((s) => s.keymap);
  const gizmoDragging = useWorkspaceStore((s) => s.gizmoDragging);
  const setOrbitFpsHud = useWorkspaceStore((s) => s.setOrbitFpsHud);
  const moduleCount = useDesignStore((s) => s.state.rooms.reduce((n, r) => n + r.modules.length, 0));
  const roomCount = useDesignStore((s) => s.state.rooms.length);
  const sketchup = keymap === 'sketchup';
  const [shiftHeld, setShiftHeld] = useState(false);

  const finishOrbitSample = useCallback(() => {
    const sample = orbitFpsMeter.end();
    if (!sample) return;
    const snap = publishOrbitFpsSnapshot(sample, moduleCount, roomCount);
    setOrbitFpsHud({
      fps: snap.fps,
      targetFps: snap.targetFps,
      tier: snap.tier,
    });
  }, [moduleCount, roomCount, setOrbitFpsHud]);

  useEffect(() => {
    if (!sketchup) {
      setShiftHeld(false);
      return;
    }
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Shift') setShiftHeld(true);
    };
    const onKeyUp = (e: KeyboardEvent) => {
      if (e.key === 'Shift') setShiftHeld(false);
    };
    const onBlur = () => setShiftHeld(false);
    window.addEventListener('keydown', onKeyDown);
    window.addEventListener('keyup', onKeyUp);
    window.addEventListener('blur', onBlur);
    return () => {
      window.removeEventListener('keydown', onKeyDown);
      window.removeEventListener('keyup', onKeyUp);
      window.removeEventListener('blur', onBlur);
    };
  }, [sketchup]);

  const mouseButtons = orbitMouseButtonsForKeymap(sketchup ? 'sketchup' : 'lamna', shiftHeld);

  return (
    <OrbitControls
      makeDefault
      enableDamping
      dampingFactor={0.08}
      enabled={!gizmoDragging}
      enableRotate={!gizmoDragging}
      enablePan={!gizmoDragging}
      enableZoom={!gizmoDragging}
      mouseButtons={mouseButtons}
      touches={{
        ONE: THREE.TOUCH.ROTATE,
        TWO: THREE.TOUCH.DOLLY_PAN,
      }}
      onUpdate={(self) => {
        cameraRefs.controls = self as unknown as { target: THREE.Vector3; update: () => void };
      }}
      onStart={() => orbitFpsMeter.begin()}
      onEnd={finishOrbitSample}
    />
  );
}

function OrbitFpsFrameTicker() {
  useFrame(() => orbitFpsMeter.tick());
  return null;
}

/** Registers JPEG/PNG/hi-res snapshot of the WebGL canvas for render compare + AI Render. */
function ViewportSnapshotRegistrar() {
  const { gl, scene, camera } = useThree();
  useEffect(() => {
    registerViewportSnapshotCapture(() => {
      try {
        return gl.domElement.toDataURL('image/jpeg', 0.72);
      } catch {
        return null;
      }
    }, 'jpeg');
    registerViewportSnapshotCapture(() => {
      try {
        return gl.domElement.toDataURL('image/png');
      } catch {
        return null;
      }
    }, 'png');
    registerHiResViewportSnapshotCapture(() => {
      if (cameraRefs.camera !== camera || gl.getContext().isContextLost() || !applyPresentationCameraNow()) return null;
      const pr = gl.getPixelRatio();
      try {
        const target = Math.min(2.5, Math.max(pr * 1.5, 2));
        gl.setPixelRatio(target);
        gl.render(scene, camera);
        gl.render(scene, camera);
        return gl.domElement.toDataURL('image/png');
      } catch {
        return null;
      } finally {
        gl.setPixelRatio(pr);
      }
    });
    registerPresentationCameraApply(() => fitPreviewCameraToActiveRoom(undefined, 'interior'));
    return () => {
      registerViewportSnapshotCapture(null, 'jpeg');
      registerViewportSnapshotCapture(null, 'png');
      registerHiResViewportSnapshotCapture(null);
      registerPresentationCameraApply(null);
    };
  }, [gl, scene, camera]);
  return null;
}

const cameraRefs: { camera: THREE.Camera | null; controls: { target?: THREE.Vector3; update?: () => void } | null } = {
  camera: null,
  controls: null,
};

function fitPreviewCameraToActiveRoom(
  roomId?: string,
  mode: 'orbit' | 'interior' = 'orbit'
): boolean {
  const ds = useDesignStore.getState();
  const activeRoom =
    ds.state.rooms.find((r) => r.id === (ds.selectedRoomId ?? roomId)) ?? ds.state.rooms[0];
  if (!activeRoom) return false;
  const cur = mode === 'interior' ? productionRoom(activeRoom) : activeRoom;
  const b = mode === 'interior' ? bounds3dForPresentation(cur) : bounds3dForRoom(cur);
  const cam = cameraRefs.camera as THREE.PerspectiveCamera | null;
  const ctrl = cameraRefs.controls as { target: THREE.Vector3; update: () => void } | null;
  if (!b || !cam || !ctrl?.target) return false;
  if (mode === 'interior') {
    const selection = useWorkspaceStore.getState().selection;
    const focus = selection.kind === 'decor' && selection.parentId === cur.id
      ? cur.decor?.find(item => item.id === selection.id) : undefined;
    const subjectRoom = focus ? { ...cur, modules: [], decor: [focus] } : cur;
    if (!applyFurnishedRoomCamera(subjectRoom, cam, ctrl)) applyInteriorPresentationCamera(b, cam, ctrl);
  }
  else applyFitPerspectiveCamera(b, cam, ctrl);
  return true;
}

/** Frame the active room when 3D mounts or view switches from plan-only layouts. */
function InitialCameraFit({ roomId }: { roomId?: string }) {
  const viewMode = useWorkspaceStore((s) => s.viewMode);
  const roomRevision = useDesignStore((s) => {
    const id = s.selectedRoomId ?? s.state.rooms[0]?.id;
    const room = s.state.rooms.find((r) => r.id === id);
    return `${room?.id ?? ''}:${room?.modules.some(m => !m.hidden) ? 'furnished' : 'empty'}:${room?.walls.length ?? 0}`;
  });
  const bookmark = useRef<import('@lamna/types').CameraBookmark | null>(null);
  useEffect(() => {
    registerPreviewCameraApply(pose => { bookmark.current = pose; });
    return () => registerPreviewCameraApply(null);
  }, []);
  const framesLeft = useRef(0);
  const lastTrigger = useRef('');

  useEffect(() => {
    if (viewMode !== '3d' && viewMode !== 'split' && viewMode !== 'walkthrough') return;
    const trigger = `${viewMode}:${roomRevision}:${roomId ?? ''}`;
    if (trigger === lastTrigger.current) return;
    lastTrigger.current = trigger;
    framesLeft.current = 120;
  }, [viewMode, roomRevision, roomId]);

  useFrame(() => {
    const pose = bookmark.current;
    if (pose) {
      const camera = cameraRefs.camera as THREE.PerspectiveCamera | null;
      const controls = cameraRefs.controls;
      if (!camera || (viewMode !== 'walkthrough' && !controls?.target)) return;
      camera.position.fromArray(pose.position);
      const target = new THREE.Vector3().fromArray(pose.target);
      camera.fov = pose.fov;
      camera.updateProjectionMatrix();
      camera.lookAt(target);
      if (viewMode !== 'walkthrough') {
        controls?.target?.copy(target);
        controls?.update?.();
      }
      bookmark.current = null;
      framesLeft.current = 0;
      return;
    }
    if (viewMode !== '3d' && viewMode !== 'split' && viewMode !== 'walkthrough') return;
    if (useWorkspaceStore.getState().aiViewportCaptureActive) return;
    if (framesLeft.current <= 0) return;
    const fitted = fitPreviewCameraToActiveRoom(roomId, viewMode === 'walkthrough' ? 'orbit' : 'interior');
    framesLeft.current = nextCameraFitFrames(framesLeft.current, fitted);
  });

  return null;
}

/**
 * Shift+Z zoom window for the 3D viewport. HTML overlay (outside the
 * Canvas) captures a drag box, then re-aims OrbitControls at the box
 * centre and dollies in proportionally to the box size.
 */
function ZoomWindowOverlay3D() {
  const active = useWorkspaceStore((s) => s.zoomWindowActive);
  const setActive = useWorkspaceStore((s) => s.setZoomWindowActive);
  const [rect, setRect] = useState<{ x0: number; y0: number; x1: number; y1: number } | null>(null);
  const ref = useRef<HTMLDivElement | null>(null);

  if (!active) return null;

  const finish = (r: { x0: number; y0: number; x1: number; y1: number }) => {
    setRect(null);
    setActive(false);
    const el = ref.current;
    const cam = cameraRefs.camera as THREE.PerspectiveCamera | null;
    const controls = cameraRefs.controls;
    if (!el || !cam || !controls?.target) return;
    const box = el.getBoundingClientRect();
    const w = Math.abs(r.x1 - r.x0);
    const h = Math.abs(r.y1 - r.y0);
    if (w < 8 || h < 8 || box.width === 0 || box.height === 0) return;
    const cx = (r.x0 + r.x1) / 2;
    const cy = (r.y0 + r.y1) / 2;
    const nx = (cx / box.width) * 2 - 1;
    const ny = -((cy / box.height) * 2 - 1);
    const dist = cam.position.distanceTo(controls.target);
    const dir = new THREE.Vector3(nx, ny, 0.5).unproject(cam).sub(cam.position).normalize();
    const newTarget = cam.position.clone().add(dir.clone().multiplyScalar(dist));
    const factor = Math.min(1, Math.max(0.05, Math.max(w / box.width, h / box.height)));
    cam.position.copy(newTarget.clone().sub(dir.multiplyScalar(dist * factor)));
    controls.target.copy(newTarget);
    controls.update?.();
  };

  return (
    <div
      ref={ref}
      style={{ position: 'absolute', inset: 0, zIndex: 20, cursor: 'crosshair' }}
      onPointerDown={(e) => {
        const box = ref.current?.getBoundingClientRect();
        if (!box) return;
        const x = e.clientX - box.left;
        const y = e.clientY - box.top;
        setRect({ x0: x, y0: y, x1: x, y1: y });
        (e.target as HTMLElement).setPointerCapture(e.pointerId);
      }}
      onPointerMove={(e) => {
        if (!rect) return;
        const box = ref.current?.getBoundingClientRect();
        if (!box) return;
        setRect({ ...rect, x1: e.clientX - box.left, y1: e.clientY - box.top });
      }}
      onPointerUp={() => {
        if (rect) finish(rect);
      }}
    >
      {rect ? (
        <div
          style={{
            position: 'absolute',
            left: Math.min(rect.x0, rect.x1),
            top: Math.min(rect.y0, rect.y1),
            width: Math.abs(rect.x1 - rect.x0),
            height: Math.abs(rect.y1 - rect.y0),
            border: '2px dashed #22c55e',
            background: 'rgba(34,197,94,0.12)',
            pointerEvents: 'none',
          }}
        />
      ) : null}
      <div
        style={{
          position: 'absolute',
          top: 8,
          left: '50%',
          transform: 'translateX(-50%)',
          background: 'rgba(15,18,18,0.75)',
          color: '#f8fafc',
          fontSize: 11,
          padding: '3px 10px',
          borderRadius: 6,
          pointerEvents: 'none',
        }}
      >
        Drag a box to zoom Â· Esc to cancel
      </div>
    </div>
  );
}

export function Preview3D() {
  const editableRoom = useDesignStore((s) => {
    const id = s.selectedRoomId ?? s.state.rooms[0]?.id;
    return s.state.rooms.find((r) => r.id === id);
  });
  const viewMode = useWorkspaceStore((s) => s.viewMode);
  const capturing = useWorkspaceStore((s) => s.aiViewportCaptureActive);
  const room = useMemo(() => editableRoom && capturing ? productionRoom(editableRoom) : editableRoom, [editableRoom, capturing]);
  const zoomFitRequestId = useWorkspaceStore((s) => s.zoomFitRequestId);
  const presentationFitRequestId = useWorkspaceStore((s) => s.presentationFitRequestId);

  // Fires only on explicit zoom-extents requests; room is read imperatively
  // so design edits don't re-frame the camera after the first Z press.
  useEffect(() => {
    if (zoomFitRequestId === 0) return;
    if (useWorkspaceStore.getState().aiViewportCaptureActive) return;
    let cancelled = false;
    const attempt = (n: number) => {
      if (cancelled) return;
      if (fitPreviewCameraToActiveRoom()) return;
      if (n < 45) requestAnimationFrame(() => attempt(n + 1));
    };
    attempt(0);
    return () => {
      cancelled = true;
    };
  }, [zoomFitRequestId]);

  /** Eye-level interior frame for AI Render viewport capture (rev 18). */
  useEffect(() => {
    if (presentationFitRequestId === 0) return;
    let cancelled = false;
    const attempt = (n: number) => {
      if (cancelled) return;
      if (fitPreviewCameraToActiveRoom(undefined, 'interior')) {
        notifyPresentationFitDone(true);
        return;
      }
      if (n < 120) requestAnimationFrame(() => attempt(n + 1));
      else notifyPresentationFitDone(false);
    };
    attempt(0);
    return () => {
      cancelled = true;
    };
  }, [presentationFitRequestId]);

  useEffect(() => {
    registerPreviewCameraCapture(() => {
      const cam = cameraRefs.camera as THREE.PerspectiveCamera | null;
      if (!cam) return null;
      const tgt = cameraRefs.controls?.target ?? new THREE.Vector3(0, 0, 0);
      const vm = useWorkspaceStore.getState().viewMode;
      return {
        position: [cam.position.x, cam.position.y, cam.position.z] as [number, number, number],
        target: [tgt.x, tgt.y, tgt.z] as [number, number, number],
        fov: cam.fov ?? 45,
        viewMode: vm === 'walkthrough' ? 'walk' : 'perspective',
      };
    });
    return () => {
      registerPreviewCameraCapture(null);

    };
  }, []);
  const daylightHour = useWorkspaceStore((s) => s.daylightHour);
  const lightsOn = useWorkspaceStore((s) => s.lightsOn);
  const qualityFxRaw = useWorkspaceStore((s) => s.qualityFx);
  const bakeView = useWorkspaceStore((s) => s.bakeView);
  // Quest bake-view forces the cheapest quality preset so standalone HMDs
  // don't thermal-throttle. We override here rather than mutating the
  // store value so the user's preferred preset is restored on exit.
  const qualityFx = bakeView ? 'low' : qualityFxRaw;
  const isWalk = viewMode === 'walkthrough';
  const sky = sunForHour(daylightHour);
  // SketchUp-style pale-sky viewport (the only editor layout).
  const bgColor = '#cfe9f8';

  if (!room) {
    return (
      <div className="w-full h-full flex items-center justify-center text-slate-400">
        No room to preview.
      </div>
    );
  }

  return (
    <div
      style={{ position: 'relative', width: '100%', height: '100%' }}
      onContextMenu={(e) => {
        if (shouldPreventMiddleClickDefault(e.nativeEvent)) e.preventDefault();
      }}
      onAuxClick={(e) => {
        if (shouldPreventMiddleClickDefault(e.nativeEvent)) e.preventDefault();
      }}
    >
    <ZoomWindowOverlay3D />
    <PresenceLayer3D />
    <Sketch3DToolbar />
    <Canvas
      camera={{ position: isWalk ? [1.6, 1.7, 1.6] : [4, 4, 4], fov: isWalk ? 75 : 45 }}
      shadows
      dpr={[1, 1.5]}
      style={{ background: bgColor }}
      gl={{
        antialias: true,
        toneMapping: THREE.ACESFilmicToneMapping,
        toneMappingExposure: 1.05,
        outputColorSpace: THREE.SRGBColorSpace,
      }}
      onCreated={({ camera }) => {
        ensureThreeMeshBVH();
        cameraRefs.camera = camera;
      }}
    >
      <XR store={xrStore}>
      <color attach="background" args={[bgColor]} />
      <InitialCameraFit roomId={room?.id} />
      <axesHelper args={[3]} />
      <ambientLight intensity={sky.ambient} color={sky.ambientColor} />
      <directionalLight
        position={sky.sunPos}
        intensity={sky.sunIntensity}
        color={sky.sunColor}
        castShadow
        shadow-mapSize-width={1024}
        shadow-mapSize-height={1024}
      />
      <SunLight />
      {lightsOn && isWalk && <InteriorLights />}
      <Suspense fallback={null}>
        <PreviewEnvironment preset={iblPresetForRoom(room, sky.envPreset)} environmentIntensity={room.ibl?.intensity ?? 1} />
        <Grid
          args={[20, 20]}
          cellSize={0.5}
          cellThickness={0.6}
          sectionSize={2}
          sectionThickness={1}
          fadeDistance={40}
          infiniteGrid
          cellColor="#9db4c4"
          sectionColor="#7191a8"
        />
        <RoomScene room={room} />
        {qualityFx !== 'low' && (
          <ContactShadows
            position={[0, 0.001, 0]}
            opacity={0.4}
            scale={30}
            blur={2.5}
            far={6}
            resolution={qualityFx === 'high' ? 1024 : 512}
          />
        )}
      </Suspense>
      {qualityFx !== 'low' && (
        <EffectComposer enableNormalPass multisampling={qualityFx === 'high' ? 4 : 0}>
          <SSAO
            blendFunction={BlendFunction.MULTIPLY}
            samples={qualityFx === 'high' ? 24 : 12}
            radius={qualityFx === 'high' ? 0.18 : 0.12}
            intensity={qualityFx === 'high' ? 22 : 14}
            luminanceInfluence={0.6}
            worldDistanceThreshold={1}
            worldDistanceFalloff={0.4}
            worldProximityThreshold={0.4}
            worldProximityFalloff={0.2}
          />
          {qualityFx === 'high' ? (
            <Bloom intensity={0.35} luminanceThreshold={0.92} luminanceSmoothing={0.2} mipmapBlur />
          ) : (
            <></>
          )}
          <ToneMapping mode={ToneMappingMode.ACES_FILMIC} />
        </EffectComposer>
      )}
      {isWalk ? (
        <WalkthroughControls />
      ) : (
        <>
          <MiddleOrbitNavSync />
          <OrbitFpsFrameTicker />
          <ViewportSnapshotRegistrar />
          <SketchUpOrbitControls />
          <PresenceCameraPublisher />
        </>
      )}
      {import.meta.env.VITE_QA_INSPECTOR === '1' ? <QaSceneProbe canvasId="main" /> : null}
      </XR>
    </Canvas>
    </div>
  );
}

// Camera bookmarks UI now lives in the SketchUp scene tabs + Scenes tray
// section (the floating CameraBookmarksOverlay was retired with the staged layout).

/**
 * First-person walk-through controls. PointerLock + WASD movement at human
 * eye height (1.7m). Click the canvas to capture the cursor; ESC releases.
 */
function WalkthroughControls() {
  const keys = useRef<Record<string, boolean>>({});
  const move = useRef(new THREE.Vector3());

  useFrame((state, dt) => {
    const speed = (keys.current['shift'] ? 4 : 2) * dt; // m/s
    const forward = new THREE.Vector3();
    const right = new THREE.Vector3();
    state.camera.getWorldDirection(forward);
    forward.y = 0;
    forward.normalize();
    right.crossVectors(forward, state.camera.up).normalize();

    move.current.set(0, 0, 0);
    if (keys.current['w'] || keys.current['arrowup']) move.current.add(forward);
    if (keys.current['s'] || keys.current['arrowdown']) move.current.sub(forward);
    if (keys.current['d'] || keys.current['arrowright']) move.current.add(right);
    if (keys.current['a'] || keys.current['arrowleft']) move.current.sub(right);
    if (move.current.lengthSq() > 0) {
      move.current.normalize().multiplyScalar(speed);
      state.camera.position.add(move.current);
    }
    state.camera.position.y = 1.7; // lock to eye level
  });

  // Wire keyboard once when mounted.
  useMemo(() => {
    const down = (e: KeyboardEvent) => (keys.current[e.key.toLowerCase()] = true);
    const up = (e: KeyboardEvent) => (keys.current[e.key.toLowerCase()] = false);
    window.addEventListener('keydown', down);
    window.addEventListener('keyup', up);
    return () => {
      window.removeEventListener('keydown', down);
      window.removeEventListener('keyup', up);
    };
  }, []);

  return <PointerLockControls />;
}

export function RoomScene({ room, localCoordinates = false }: { room: Space; localCoordinates?: boolean }) {
  const layerViz = useLayerVisibility();
  // Primitives only â€” a fresh `{x,y,rot}` object each snapshot loops React 18 + zustand.
  const buildingX = useDesignStore((s) => {
    const b = s.state.buildings?.find((x) => x.id === s.state.activeBuildingId);
    return b?.origin?.x ?? 0;
  });
  const buildingY = useDesignStore((s) => {
    const b = s.state.buildings?.find((x) => x.id === s.state.activeBuildingId);
    return b?.origin?.y ?? 0;
  });
  const buildingRot = useDesignStore((s) => {
    const b = s.state.buildings?.find((x) => x.id === s.state.activeBuildingId);
    return b?.rotationDeg ?? 0;
  });
  const wallSegments = useMemo(() => buildWallSegments(room), [room]);
  const visibleWallIds = useMemo(
    () =>
      new Set(
        room.walls.filter((w) => !w.hidden && layerViz.visible(w.layerId)).map((w) => w.id)
      ),
    [room.walls, layerViz]
  );
  const visibleDoorIds = useMemo(
    () =>
      new Set(
        (room.doors ?? []).filter((d) => {
          if (d.hidden || !layerViz.visible(d.layerId)) return false;
          const host = room.walls.find((w) => w.id === d.wallId);
          return host && !host.hidden;
        }).map((d) => d.id)
      ),
    [room.doors, room.walls, layerViz]
  );
  const visibleWindowIds = useMemo(
    () =>
      new Set(
        (room.windows ?? []).filter((win) => {
          if (win.hidden || !layerViz.visible(win.layerId)) return false;
          const host = room.walls.find((w) => w.id === win.wallId);
          return host && !host.hidden;
        }).map((w) => w.id)
      ),
    [room.windows, room.walls, layerViz]
  );
  const openingFrames = useMemo(() => buildOpeningFrames(room), [room]);
  const treatmentsByWall = useMemo(() => {
    const m = new Map<string, WallTreatment>();
    for (const t of room.wallTreatments ?? []) {
      if (t.hidden) continue;
      const host = room.walls.find((w) => w.id === t.wallId);
      if (host?.hidden) continue;
      m.set(t.wallId, t);
    }
    return m;
  }, [room.wallTreatments, room.walls]);
  const ceilingHeightMm = falseCeilingHeightMm(room);

  const highlightWallId = useWorkspaceStore((s) => {
    if (s.selection.kind !== 'wall' || !s.selection.id) return null;
    if (s.selection.parentId && s.selection.parentId !== room.id) return null;
    return visibleWallIds.has(s.selection.id) ? s.selection.id : null;
  });
  const wallHighlightMat = useMemo(
    () =>
      new THREE.MeshStandardMaterial({
        color: '#38bdf8',
        emissive: '#0ea5e9',
        emissiveIntensity: 0.35,
        transparent: true,
        opacity: 0.22,
        depthWrite: false,
        toneMapped: false,
      }),
    []
  );
  useEffect(
    () => () => {
      wallHighlightMat.dispose();
    },
    [wallHighlightMat]
  );

  return (
    <group
      position={localCoordinates ? [0, 0, 0] : [buildingX * M, 0, buildingY * M]}
      rotation={[0, localCoordinates ? 0 : (buildingRot * Math.PI) / 180, 0]}
    >
      {wallSegments.filter((seg) => visibleWallIds.has(seg.wallId)).map((seg, i) => {
        const treatment = treatmentsByWall.get(seg.wallId);
        const masked = !!treatment?.shapeMask;
        const wallMat = treatment && !masked ? wallTreatmentMaterial(treatment) : mat('#e2e8f0');
        const wall = room.walls.find((w) => w.id === seg.wallId);
        // Multi-layer wall: split the slice perpendicular to the wall
        // axis into one box per layer (e.g. brick + insulation + drywall).
        // Layers stack from interior (-thick/2) to exterior (+thick/2)
        // and each one paints with its own hatch-driven colour. The
        // section view already does the hatched fill; this produces the
        // matching 3D wall assembly so walkthroughs read like the
        // construction docs.
        if (wall?.layers && wall.layers.length > 0) {
          const totalLayerThick = wall.layers.reduce((s, l) => s + l.thickness, 0);
          // Use the wall's nominal thickness as the bounding extent,
          // letting layers render at their declared sizes inside it.
          let cursor = -totalLayerThick / 2;
          return (
            <group key={`${seg.wallId}-${i}`} position={seg.position} rotation={seg.rotation}>
              {wall.layers.map((layer, li) => {
                const layerColor = HATCH_COLOR_BY_SLUG[layer.hatch ?? ''] ?? '#e2e8f0';
                const layerMat = mat(layerColor, { roughness: 0.85 });
                const offsetZ = (cursor + layer.thickness / 2) * M;
                cursor += layer.thickness;
                return (
                  <mesh
                    key={`${layer.material}-${li}`}
                    position={[0, 0, offsetZ]}
                    material={layerMat}
                    castShadow
                    receiveShadow
                  >
                    <boxGeometry args={[seg.size[0], seg.size[1], layer.thickness * M]} />
                  </mesh>
                );
              })}
            </group>
          );
        }
        // Per-side override: build a 6-material array so the inside (+Z)
        // and outside (-Z) faces can paint with their own colours. We
        // only spend the extra materials when at least one override is
        // set, falling back to the single-material path otherwise.
        const insideOverride = treatment?.inside?.paintColor;
        const outsideOverride = treatment?.outside?.paintColor;
        if (!masked && (insideOverride || outsideOverride)) {
          const baseMat = wallMat;
          const inMat = insideOverride ? mat(insideOverride, { roughness: 0.85 }) : baseMat;
          const outMat = outsideOverride ? mat(outsideOverride, { roughness: 0.85 }) : baseMat;
          // BoxGeometry face order: px, nx, py, ny, pz, nz. Inside â‰ˆ +Z, outside â‰ˆ -Z.
          const materials = [baseMat, baseMat, baseMat, baseMat, inMat, outMat];
          return (
            <mesh
              key={`${seg.wallId}-${i}`}
              position={seg.position}
              rotation={seg.rotation}
              material={materials}
              castShadow
              receiveShadow
            >
              <boxGeometry args={seg.size} />
            </mesh>
          );
        }
        return (
          <mesh
            key={`${seg.wallId}-${i}`}
            position={seg.position}
            rotation={seg.rotation}
            material={wallMat}
            castShadow
            receiveShadow
          >
            <boxGeometry args={seg.size} />
          </mesh>
        );
      })}

      {(room.wallTreatments ?? [])
        .filter((t) => t.shapeMask && !t.hidden)
        .map((t) => {
          const wall = room.walls.find((w) => w.id === t.wallId);
          if (!wall || wall.hidden || !visibleWallIds.has(wall.id)) return null;
          return <WallTreatmentMaskOverlay key={`mask-${t.wallId}`} wall={wall} treatment={t} />;
        })}

      {openingFrames.filter((f) => visibleWallIds.has(f.wallId) && (f.kind === 'door' ? visibleDoorIds.has(f.id) : visibleWindowIds.has(f.id))).map((frame, i) =>
        frame.kind === 'window' ? (
          <mesh
            key={`win-${i}`}
            position={frame.position}
            rotation={frame.rotation}
            material={mat('#bae6fd', { transparent: true, opacity: 0.45 })}
          >
            <boxGeometry args={frame.size} />
          </mesh>
        ) : (
          <mesh
            key={`door-${i}`}
            position={frame.position}
            rotation={frame.rotation}
            material={mat('#7c3a1a')}
            castShadow
          >
            <boxGeometry args={frame.size} />
          </mesh>
        )
      )}

      <OpeningTrimLayer room={room} />
      {(room.columns ?? [])
        .filter((col) => !col.hidden)
        .map((col) => (
        <ColumnMesh key={col.id} col={col} />
      ))}
      {(room.beams ?? [])
        .filter((beam) => !beam.hidden)
        .map((beam) => (
        <BeamMesh key={beam.id} beam={beam} />
      ))}
      {(room.sweepSolids ?? [])
        .filter((sw) => !sw.hidden)
        .map((sw) => (
        <SweepSolidMesh key={sw.id} sweep={sw} roomId={room.id} />
      ))}
      {room.modules
        .filter((m) => !m.hidden && layerViz.visible(m.layerId))
        .map((m) => {
        const style = (room.moduleStyles ?? []).find((ms) => ms.moduleId === m.id);
        const wis = (room.wardrobeInternals ?? []).filter((w) => w.moduleId === m.id);
        return (
          <ModuleMesh key={m.id} roomId={room.id} room={room} mod={m} style={style} wardrobeInternals={wis} />
        );
      })}
      <MassingGizmoLayer room={room} />
      <ParametricDimGizmoLayer room={room} />
      <TransformGizmoLayer room={room} />
      <Sketch3DLayer room={room} />
      <SceneInfer3dLayer room={room} />
      <Sweep3DLayer room={room} />
      {(room.stairs ?? [])
        .filter((s) => !s.hidden)
        .map((s) => (
        <StairMesh key={s.id} stair={s} />
      ))}
      {(room.lights ?? [])
        .filter((l) => !l.hidden && !isCoveLightId(l.id))
        .map((l) => (
        <LightMesh key={l.id} fixture={l} />
      ))}
      {(room.fillers ?? [])
        .filter((f) => !f.hidden)
        .map((f) => (
        <FillerMesh key={f.id} filler={f} />
      ))}
      {(room.worktops ?? [])
        .filter((w) => !w.hidden)
        .map((w) => (
        <WorktopMesh
          key={w.id}
          worktop={{ ...w, topZ: displayWorktopTopZ(w, room.modules, room.moduleStyles) }}
        />
      ))}
      <DecorLayer room={room} />
      {room.floorFinishId && <RoomFloorFinish room={room} />}
      <mesh
        rotation={[-Math.PI / 2, 0, 0]}
        position={[0, 0, 0]}
        material={mat('#1f2937')}
        receiveShadow
      >
        <planeGeometry args={[20, 20]} />
      </mesh>

      {(room.floorTilings ?? [])
        .filter((tiling) => !tiling.hidden)
        .map((tiling) => (
        <FloorTilingMesh key={tiling.id} tiling={tiling} />
      ))}

      <LuxHeatmap room={room} />
      <RoofMesh room={room} />
      <SlabMesh room={room} />

      {room.falseCeiling?.enabled && (
        <FalseCeilingMesh
          ceiling={room.falseCeiling}
          heightMm={ceilingHeightMm}
          walls={room.walls}
        />
      )}

      {highlightWallId &&
        wallSegments
          .filter((seg) => seg.wallId === highlightWallId && visibleWallIds.has(seg.wallId))
          .map((seg, i) => (
            <mesh
              key={`wall-sel-${highlightWallId}-${i}`}
              position={seg.position}
              rotation={seg.rotation}
              material={wallHighlightMat}
              renderOrder={8}
            >
              <boxGeometry args={[seg.size[0] * 1.02, seg.size[1] * 1.02, seg.size[2] * 1.05]} />
            </mesh>
          ))}
    </group>
  );
}

function WallTreatmentMaskOverlay({ wall, treatment }: { wall: Wall; treatment: WallTreatment }) {
  const len = wallLength(wall);
  const box = wallFaceOverlayMm(len, wall.height, treatment.shapeMask);
  if (box.width < 8 || box.height < 8) return null;
  const overlayThick = Math.max(8, wall.thickness * 0.08);
  const seg = buildWallSliceAlong(wall, box.startAlong, box.width, box.bottom, box.height, overlayThick);
  const color = treatment.tilePattern?.color ?? treatment.paintColor ?? '#f59e0b';
  const material = treatment.tilePattern
    ? wallTreatmentMaterial(treatment)
    : mat(color, { roughness: 0.85 });
  const faceOffset = (wall.thickness * M) / 2 + 0.003;
  return (
    <group position={seg.position} rotation={seg.rotation}>
      <mesh position={[0, 0, faceOffset]} material={material} renderOrder={3}>
        <boxGeometry args={[seg.size[0], seg.size[1], 0.008]} />
      </mesh>
    </group>
  );
}

/**
 * Build a material for a treated wall. Paint colour wins as the base; a tile
 * pattern, when present, drives a procedurally-tiled diffuse map (no texture
 * file required so this stays self-contained).
 */
function wallTreatmentMaterial(t: WallTreatment): THREE.MeshStandardMaterial {
  if (t.tilePattern) {
    const key = `wallTile|${t.tilePattern.color}|${t.tilePattern.tileWidth}x${t.tilePattern.tileHeight}|${t.tilePattern.grout}`;
    let m = getCachedMaterial(key);
    if (!m) {
      const tex = makeTilePatternTexture(
        t.tilePattern.color,
        t.tilePattern.tileWidth,
        t.tilePattern.tileHeight,
        t.tilePattern.grout
      );
      m = new THREE.MeshStandardMaterial({
        map: tex,
        roughness: 0.45,
        metalness: 0.02,
      });
      setCachedMaterial(key, m);
    }
    return m;
  }
  return mat(t.paintColor ?? '#e2e8f0', { roughness: 0.85 });
}

/**
 * Tiny procedural canvas texture: filled tile + grout border. We render at
 * one canvas per *unique* pattern so the cache is bounded by distinct tile
 * configurations rather than wall count.
 */
function makeTilePatternTexture(
  color: string,
  tileW: number,
  tileH: number,
  grout: number
): THREE.CanvasTexture {
  const px = 128;
  const aspect = tileH / tileW;
  const cw = px;
  const ch = Math.max(8, Math.round(px * aspect));
  const canvas = document.createElement('canvas');
  canvas.width = cw;
  canvas.height = ch;
  const c = canvas.getContext('2d')!;
  c.fillStyle = '#1f2937'; // grout (dark)
  c.fillRect(0, 0, cw, ch);
  const inset = Math.max(1, Math.round((grout / tileW) * cw));
  c.fillStyle = color;
  c.fillRect(inset, inset, cw - inset * 2, ch - inset * 2);
  const tex = new THREE.CanvasTexture(canvas);
  tex.wrapS = tex.wrapT = THREE.RepeatWrapping;
  // Each tile maps to (tileW + grout) mm; we scale UVs so the texture repeats
  // at that frequency relative to a 1m wall slice.
  const repeat = 1000 / (tileW + grout);
  tex.repeat.set(repeat, repeat * (1 / Math.max(0.001, aspect)));
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

function RoomFloorFinish({ room }: { room: Space }) {
  const library = useMaterials();
  const sample = library.data?.find(m => m.id === room.floorFinishId);
  const name = room.floorFinishName ?? sample?.name ?? room.floorFinishId!;
  const geometry = useMemo(() => {
    const ring = closedRoomBoundary({ walls: room.walls });
    if (!ring) return null;
    const shape = new THREE.Shape(ring.map(([x, y]) => new THREE.Vector2(x * M, -y * M)));
    return new THREE.ShapeGeometry(shape).rotateX(-Math.PI / 2);
  }, [room.walls]);
  useEffect(() => () => geometry?.dispose(), [geometry]);
  return geometry && <mesh name="room-floor-finish" geometry={geometry} position={[0, .0005, 0]} receiveShadow
    material={mat(colorForMaterial(name), { roughness: .7, ...stockSurface(name), pbr: sample?.pbr })} />;
}

function FloorTilingMesh({ tiling }: { tiling: FloorTiling }) {
  const pitchX = tiling.tileWidth + tiling.grout;
  const pitchY = tiling.tileHeight + tiling.grout;
  const courses = tiling.pattern === 'running-bond' ? 2 : 1;
  const geom = useMemo(() => {
    const shape = new THREE.Shape();
    shape.moveTo(tiling.polygon[0]!.x * M, -tiling.polygon[0]!.y * M);
    for (let i = 1; i < tiling.polygon.length; i++) {
      const p = tiling.polygon[i]!;
      shape.lineTo(p.x * M, -p.y * M);
    }
    shape.closePath();
    const g = new THREE.ShapeGeometry(shape);
    const origin = tileJointOrigin(tiling);
    const angle = (tiling.rotation ?? 0) * Math.PI / 180;
    const c = Math.cos(angle), s = Math.sin(angle);
    const positions = g.getAttribute('position');
    const uv = g.getAttribute('uv');
    for (let i = 0; i < positions.count; i++) {
      const dx = positions.getX(i) / M - origin.x;
      const dy = -positions.getY(i) / M - origin.y;
      uv.setXY(i, (dx*c + dy*s) / pitchX, (-dx*s + dy*c) / (pitchY*courses));
    }
    g.rotateX(-Math.PI / 2); // shape is in XY â†’ bring into XZ floor plane
    g.translate(0, 0.001, 0); // 1mm above floor to avoid z-fight
    return g;
  }, [tiling, pitchX, pitchY, courses]);

  const cacheKey = `floorTile|${tiling.color}|${pitchX}x${pitchY}|${tiling.grout}|${courses}`;
  const matRef = useMemo(() => {
    let m = getCachedMaterial(cacheKey);
    if (!m) {
      const canvas = document.createElement('canvas');
      canvas.width = canvas.height = 512;
      const ctx = canvas.getContext('2d')!;
      const rowHeight = canvas.height / courses;
      const gapX = canvas.width * tiling.grout / pitchX;
      const gapY = rowHeight * tiling.grout / pitchY;
      ctx.fillStyle = '#1f2937';
      ctx.fillRect(0, 0, canvas.width, canvas.height);
      ctx.fillStyle = tiling.color;
      for (let row = 0; row < courses; row++) {
        const offset = row * canvas.width / 2;
        for (let col = -1; col <= 0; col++) {
          ctx.fillRect(offset + col*canvas.width + gapX/2, row*rowHeight + gapY/2,
            canvas.width - gapX, rowHeight - gapY);
        }
      }
      const tex = new THREE.CanvasTexture(canvas);
      tex.flipY = false;
      tex.wrapS = tex.wrapT = THREE.RepeatWrapping;
      tex.colorSpace = THREE.SRGBColorSpace;
      m = new THREE.MeshStandardMaterial({ map: tex, roughness: 0.55 });
      setCachedMaterial(cacheKey, m);
    }
    return m;
  }, [cacheKey, tiling.color, tiling.grout, pitchX, pitchY, courses]);
  useEffect(() => {
    pinCachedMaterial(cacheKey);
    return () => unpinCachedMaterial(cacheKey);
  }, [cacheKey]);

  return <mesh name={`floor-tiling:${tiling.id}`} geometry={geom} material={matRef} receiveShadow />;
}

function FalseCeilingMesh({
  ceiling,
  heightMm,
  walls,
}: {
  ceiling: FalseCeiling;
  heightMm: number;
  walls: Wall[];
}) {
  const points = useMemo(() => falseCeilingPolygon({ walls, falseCeiling: ceiling }), [walls, ceiling]);

  const geom = useMemo(() => {
    if (points.length < 3) return null;
    const shape = new THREE.Shape();
    shape.moveTo(points[0]!.x * M, points[0]!.y * M);
    for (let i = 1; i < points.length; i++) shape.lineTo(points[i]!.x * M, points[i]!.y * M);
    shape.closePath();
    const g = new THREE.ShapeGeometry(shape);
    g.rotateX(Math.PI / 2);
    return g;
  }, [points]);

  if (!geom) return null;
  const yM = heightMm * M;

  return (
    <group>
      <mesh
        name="False ceiling"
        geometry={geom}
        position={[0, yM, 0]}
        material={mat(ceiling.color ?? '#f8fafc', { roughness: 0.95 })}
        receiveShadow
      />
      {ceiling.lights && ceiling.lights > 0 && points && (
        <CeilingLights count={ceiling.lights} polygon={points} yM={yM - 0.05} />
      )}
      {ceiling.coveHeightMm && ceiling.coveHeightMm > 0 && points && (
        <CoveStrip
          polygon={points}
          yM={yM}
          heightM={(ceiling.coveHeightMm ?? 0) * M}
          insetM={(ceiling.coveInsetMm ?? 80) * M}
          color={ceiling.coveColor ?? '#fff8e7'}
        />
      )}
    </group>
  );
}

/**
 * Perimeter cove strip â€” a thin emissive band hanging from the false-ceiling
 * edge. Renders one box per polygon edge, inset inboard by `insetM`. The
 * emissive intensity is keyed off the user-picked colour so cool whites stay
 * cool and warm whites bloom warmer under the post-fx pass.
 */
function CoveStrip({
  polygon,
  yM,
  heightM,
  insetM,
  color,
}: {
  polygon: { x: number; y: number }[];
  yM: number;
  heightM: number;
  insetM: number;
  color: string;
}) {
  const segs = useMemo(() => ceilingCoveEdges(polygon, insetM/M), [polygon,insetM]);

  const matRef = useMemo(() => {
    return new THREE.MeshStandardMaterial({
      color,
      emissive: color,
      emissiveIntensity: 1.4,
      roughness: 0.4,
    });
  }, [color]);

  return (
    <group>
      {segs.map((s, i) => (
        <mesh key={i} position={[s.x*M, yM-heightM/2, s.y*M]} rotation={[0,-s.angle,0]} material={matRef}>
          <boxGeometry args={[s.length*M, heightM, 0.02]} />
        </mesh>
      ))}
    </group>
  );
}

function CeilingLights({
  count,
  polygon,
  yM,
}: {
  count: number;
  polygon: { x: number; y: number }[];
  yM: number;
}) {
  const positions = useMemo(() => ceilingDownlights(polygon, count), [polygon,count]);
  return (
    <>
      {positions.map((p, i) => (
        <mesh key={i} position={[p.x*M, yM, p.y*M]} material={mat('#fde68a', { roughness: 0.2, metalness: 0.6 })}>
          <cylinderGeometry args={[0.05, 0.05, 0.02, 16]} />
        </mesh>
      ))}
    </>
  );
}

// ---------------------------------------------------------------------------
// Decor layer (Phase 11 â€” q3). Reads the loose `decor` array on a Space and
// renders simple primitives by `kind`. We don't yet have GLB-resolved props,
// so we use cheap proxy meshes that still convey scale + colour. Anchors are
// resolved against the room AABB: floor-corner = back-left corner walk-out,
// surface-top = top of the deepest module, wall-center = midpoint of the
// longest wall. All untouchable by the editor (instanced for perf).
// ---------------------------------------------------------------------------

interface DecorPlacement {
  id: string;
  label: string;
  kind: 'plant' | 'vase' | 'frame' | 'rug' | 'lamp' | 'book-stack' | 'cushion';
  color?: string;
  width?: number;
  depth?: number;
  height?: number;
  anchor: 'floor-corner' | 'surface-top' | 'wall-center';
}

function DecorLayer({ room }: { room: Space }) {
  // The `decor` field can hold two flavours:
  //   1. legacy procedural placements (`kind: 'plant' | ...`) authored by
  //      the auto-furnish tool â€” rendered via `DecorMesh`.
  //   2. catalog instances (`catalogItemId: ...`) created by the catalog
  //      panel â€” rendered via `CatalogDecorMesh`.
  // We dispatch on the shape so both can coexist in the same room.
  const raw = (room as unknown as { decor?: Array<DecorPlacement | DecorInstance> }).decor;
  const { legacy, catalog } = useMemo(() => {
    const legacy: Array<{ d: DecorPlacement; pose: DecorPose }> = [];
    const catalog: DecorInstance[] = [];
    if (!raw || raw.length === 0) return { legacy, catalog };
    const aabb = roomAabb(room);
    const tallest = tallestModule(room);
    raw.forEach((d, i) => {
      if ((d as DecorInstance).catalogItemId) {
        catalog.push(d as DecorInstance);
      } else if ((d as DecorPlacement).kind) {
        const lp = d as DecorPlacement;
        legacy.push({ d: lp, pose: poseFor(lp, i, aabb, tallest) });
      }
    });
    return { legacy, catalog };
  }, [raw, room]);

  if (legacy.length === 0 && catalog.length === 0) return null;

  return (
    <group>
      {legacy.map(({ d, pose }) => (
        <DecorMesh key={d.id} d={d} pose={pose} />
      ))}
      {catalog.map((d) => (
        <CatalogDecorMesh key={d.id} inst={d} />
      ))}
    </group>
  );
}

/**
 * Renders a catalog-driven `DecorInstance`. We resolve the catalog item
 * (or fall back to the built-in `DECOR_SEED`) to grab default
 * dimensions, then draw a simple typed primitive per `decorKind` so the
 * scene reads correctly even before the team uploads bespoke meshes.
 */
function SupplierFurniture({ inst, url }: { inst: DecorInstance; url: string }) {
  const { scene, parser } = useGLTF(url);
  const { root, size, anchor } = useMemo(() => {
    const root = scene.clone(true);
    root.traverse(node => { if (node instanceof THREE.Mesh) node.castShadow = node.receiveShadow = true; });
    const box = new THREE.Box3().setFromObject(root, true);
    const center = box.getCenter(new THREE.Vector3());
    return { root, size: box.getSize(new THREE.Vector3()), anchor: new THREE.Vector3(-center.x, -box.min.y, -center.z) };
  }, [scene]);
  const model = inst.catalogModel!;
  const valid = Math.min(size.x, size.y, size.z) > 0;
  useEffect(() => {
    if (!valid) return;
    let live = true;
    let detach: (() => void) | undefined;
    type SceneNode = Parameters<Parameters<typeof scene.traverse>[0]>[0];
    const originals: SceneNode[] = [], copies: SceneNode[] = [];
    scene.traverse(node => originals.push(node));
    root.traverse(node => copies.push(node));
    const meshReferences: ReadonlyMap<unknown, { meshes?: number; primitives?: number }> = parser.associations;
    const variants: { name: string }[] = parser.json.extensions?.KHR_materials_variants?.variants ?? [];
    const index = variants.findIndex(v => v.name === inst.supplierVariant);
    void Promise.all(originals.map(async (node, i) => {
      const copy = copies[i];
      if (!(node instanceof THREE.Mesh) || !(copy instanceof THREE.Mesh)) return;
      const ref = meshReferences.get(node);
      const primitive = ref?.meshes !== undefined && ref.primitives !== undefined
        ? parser.json.meshes[ref.meshes].primitives[ref.primitives] : undefined;
      const mapping = primitive?.extensions?.KHR_materials_variants?.mappings.find((m: { variants: number[] }) => m.variants.includes(index));
      const material = mapping ? await parser.getDependency('material', mapping.material) : node.material;
      if (live) { copy.material = material; if (mapping) parser.assignFinalMaterial(copy); }
    })).then(() => {
      if (live && (!inst.supplierVariant || index >= 0)) detach = registerSupplierInstance(inst.id, url + '#' + (inst.supplierVariant ?? ''));
    }).catch(() => { /* The capture readiness check reports an unavailable material. */ });
    return () => { live = false; detach?.(); };
  }, [valid, inst.id, inst.supplierVariant, url, parser, scene, root]);
  if (!valid) return <ProceduralFurniture inst={inst} />;
  const k = M * inst.scale;
  return <group position={[inst.position.x*M, inst.z*M, inst.position.y*M]} rotation={[0, THREE.MathUtils.degToRad(inst.orientation), 0]}>
    <group scale={[model.defaultWidth*k*(inst.sizeFactors?.width ?? 1)/size.x,
      model.defaultHeight*k*(inst.sizeFactors?.height ?? 1)/size.y, model.defaultDepth*k*(inst.sizeFactors?.depth ?? 1)/size.z]}>
      <group position={anchor}><primitive object={root} dispose={null} /></group>
    </group>
  </group>;
}

function CatalogDecorMesh({ inst }: { inst: DecorInstance }) {
  const url = inst.catalogModel?.modelUrl;
  return url ? <SupplierAssetBoundary key={url} fallback={<ProceduralFurniture inst={inst} />}>
    <Suspense fallback={<ProceduralFurniture inst={inst} />}><SupplierFurniture inst={inst} url={url} /></Suspense>
  </SupplierAssetBoundary> : <ProceduralFurniture inst={inst} />;
}

class SupplierAssetBoundary extends Component<{ fallback: React.ReactNode; children: React.ReactNode }, { failed: boolean }> {
  state = { failed: false };
  static getDerivedStateFromError() { return { failed: true }; }
  render() { return this.state.failed ? this.props.fallback : this.props.children; }
}

function ProceduralFurniture({ inst }: { inst: DecorInstance }) {
  const parts = catalogFurnitureParts(inst);
  return <group>{parts.map((part, index) => part.cornerRadiusMm ? (
    <RoundedBox key={index} position={[part.center[0]*M, part.center[1]*M, part.center[2]*M]}
      rotation={[0, part.yaw, 0]} args={[part.size[0]*M, part.size[1]*M, part.size[2]*M]}
      radius={part.cornerRadiusMm*M} smoothness={3} castShadow receiveShadow>
      <meshPhysicalMaterial color={part.color} roughness={part.roughness} sheen={part.sheen ?? 0} sheenColor={part.color} />
    </RoundedBox>
  ) : (
    <mesh key={index} position={[part.center[0]*M, part.center[1]*M, part.center[2]*M]}
      rotation={[0, part.yaw, 0]} scale={[part.size[0]*M, part.size[1]*M, part.size[2]*M]}
      material={mat(part.color, { roughness: part.roughness, metalness: part.metalness })} castShadow receiveShadow>
      {part.shape === 'sphere' ? <sphereGeometry args={[0.5, 24, 16]} /> :
        part.shape === 'cylinder' ? <cylinderGeometry args={[0.5, 0.5, 1, 32]} /> : <boxGeometry />}
    </mesh>
  ))}</group>;

}

interface DecorPose {
  position: [number, number, number];
  rotation?: [number, number, number];
}

function DecorMesh({ d, pose }: { d: DecorPlacement; pose: DecorPose }) {
  const w = (d.width ?? 300) * M;
  const dp = (d.depth ?? 300) * M;
  const h = (d.height ?? 600) * M;
  const color = d.color ?? '#9ca3af';
  switch (d.kind) {
    case 'plant':
      return (
        <group position={pose.position} rotation={pose.rotation}>
          <mesh position={[0, h * 0.1, 0]} material={mat('#3a2a1a', { roughness: 0.95 })} castShadow>
            <cylinderGeometry args={[w * 0.5, w * 0.55, h * 0.2, 16]} />
          </mesh>
          <mesh position={[0, h * 0.55, 0]} material={mat(color, { roughness: 0.6 })} castShadow>
            <sphereGeometry args={[Math.max(w, dp) * 0.55, 12, 12]} />
          </mesh>
        </group>
      );
    case 'vase':
      return (
        <mesh position={pose.position} rotation={pose.rotation} material={mat(color, { roughness: 0.4 })} castShadow>
          <cylinderGeometry args={[w * 0.45, w * 0.5, h, 16]} />
        </mesh>
      );
    case 'lamp':
      return (
        <group position={pose.position} rotation={pose.rotation}>
          <mesh material={mat('#1a1a1a', { metalness: 0.3 })} castShadow>
            <cylinderGeometry args={[w * 0.1, w * 0.18, h * 0.7, 12]} />
          </mesh>
          <mesh position={[0, h * 0.45, 0]} material={mat(color, { roughness: 0.85 })} castShadow>
            <coneGeometry args={[w * 0.5, h * 0.4, 16, 1, true]} />
          </mesh>
        </group>
      );
    case 'frame':
      return (
        <mesh position={pose.position} rotation={pose.rotation} material={mat(color, { roughness: 0.6 })} castShadow>
          <boxGeometry args={[w, h, dp]} />
        </mesh>
      );
    case 'rug':
      return (
        <mesh position={pose.position} rotation={pose.rotation ?? [-Math.PI / 2, 0, 0]} material={mat(color, { roughness: 0.95 })} receiveShadow>
          <planeGeometry args={[w, dp]} />
        </mesh>
      );
    case 'book-stack':
      return (
        <group position={pose.position} rotation={pose.rotation}>
          {[0, 1, 2].map((i) => (
            <mesh
              key={i}
              position={[0, ((i + 0.5) * h) / 3, 0]}
              material={mat(`hsl(${(i * 47) % 360}, 35%, 30%)`, { roughness: 0.9 })}
              castShadow
            >
              <boxGeometry args={[w, h / 3 - 0.005, dp]} />
            </mesh>
          ))}
        </group>
      );
    case 'cushion':
      return (
        <mesh position={pose.position} rotation={pose.rotation} material={mat(color, { roughness: 0.95 })} castShadow>
          <boxGeometry args={[w, h, dp]} />
        </mesh>
      );
    default:
      return null;
  }
}

interface RoomAabb {
  minX: number;
  minZ: number;
  maxX: number;
  maxZ: number;
}

function roomAabb(room: Space): RoomAabb {
  let minX = Infinity;
  let minZ = Infinity;
  let maxX = -Infinity;
  let maxZ = -Infinity;
  for (const w of room.walls) {
    if (w.hidden) continue;
    for (const p of [w.start, w.end] as const) {
      if (p.x < minX) minX = p.x;
      if (p.x > maxX) maxX = p.x;
      if (p.y < minZ) minZ = p.y;
      if (p.y > maxZ) maxZ = p.y;
    }
  }
  if (!isFinite(minX)) {
    minX = 0;
    minZ = 0;
    maxX = 4000;
    maxZ = 4000;
  }
  return { minX, minZ, maxX, maxZ };
}

function tallestModule(room: Space): { x: number; z: number; topY: number; depth: number } | null {
  let best: Module | null = null;
  for (const m of room.modules) {
    if (m.hidden) continue;
    if (!best || m.height > best.height) best = m;
  }
  if (!best) return null;
  return {
    x: (best.x + best.width / 2) * M,
    z: (best.y + best.depth / 2) * M,
    topY: best.height * M,
    depth: best.depth * M,
  };
}

function poseFor(d: DecorPlacement, index: number, aabb: RoomAabb, tallest: ReturnType<typeof tallestModule>): DecorPose {
  const margin = 250; // mm of breathing room from walls
  const cornerSpread = 600; // distribute siblings along the same wall
  const w = aabb.maxX - aabb.minX;
  switch (d.anchor) {
    case 'surface-top': {
      if (tallest) {
        return {
          position: [tallest.x + index * 0.4 - 0.4, tallest.topY + ((d.height ?? 200) * M) / 2, tallest.z],
        };
      }
      // No module to land on â€” fall through by re-invoking with floor-corner.
      return poseFor({ ...d, anchor: 'floor-corner' }, index, aabb, tallest);
    }
    case 'wall-center': {
      // Mount on the back wall (max Z), centred horizontally.
      const cx = ((aabb.minX + aabb.maxX) / 2) * M;
      const cz = (aabb.maxZ - margin) * M;
      const y = 1500 * M; // typical eye-level
      return { position: [cx + index * 0.6 - 0.6, y, cz], rotation: [0, Math.PI, 0] };
    }
    case 'floor-corner':
    default: {
      // Cycle through corners as more decor is added so they don't pile up.
      const corners: Array<[number, number]> = [
        [aabb.minX + margin, aabb.minZ + margin],
        [aabb.maxX - margin, aabb.minZ + margin],
        [aabb.minX + margin, aabb.maxZ - margin],
        [aabb.maxX - margin, aabb.maxZ - margin],
      ];
      const [cx, cz] = corners[index % corners.length]!;
      const y = ((d.height ?? 600) * M) / 2;
      const offset = Math.floor(index / corners.length) * cornerSpread;
      return {
        position: [(cx + (offset * Math.sign(w || 1))) * M, y, cz * M],
      };
    }
  }
}

/**
 * Decorative jamb / sill / header trim around each opening. Each piece is a
 * thin extruded box laid against the opening's edges. We read frame
 * geometry directly from the wall + opening (rather than from
 * `openingFrames`) so the trim sits flush against the wall thickness even
 * when the opening kind didn't store its own frame depth.
 */
function OpeningTrimLayer({ room }: { room: Space }) {
  const parts = useMemo(() => room.walls.flatMap(wall => openingTrim(wall, room.doors ?? [], room.windows ?? [])), [room]);
  return <group>{parts.map(p => (
    <mesh key={p.key} position={[(p.x + p.width/2)*M, p.y*M, (p.z + p.depth/2)*M]}
      rotation={[0, -p.rotation*Math.PI/180, 0]} material={mat(p.color)} castShadow receiveShadow>
      <boxGeometry args={[p.width*M, p.height*M, p.depth*M]} />
    </mesh>
  ))}</group>;
}

function ColumnMesh({ col }: { col: Column }) {
  return (
    <mesh
      position={[(col.x + col.width / 2) * M, (col.height / 2) * M, (col.y + col.depth / 2) * M]}
      material={mat('#94a3b8', { roughness: 0.85, metalness: 0 })}
      castShadow
      receiveShadow
    >
      <boxGeometry args={[col.width * M, col.height * M, col.depth * M]} />
    </mesh>
  );
}

/**
 * A continuous filler / scribe panel between a cabinet run and an
 * adjacent wall. Rendered as a simple box. Material is intentionally
 * subdued so it reads as joinery rather than a featured object.
 */
/**
 * Looks up the floor that owns the given room and returns its slab/roof
 * (if any). Floors come from `state.floors` in `useDesignStore` and the
 * relationship is via `spaceIds`. Returns nullish when the design isn't
 * using the multi-floor model yet.
 */
function useFloorOf(roomId: string): { slab?: Slab; roof?: Roof } | null {
  const slab = useDesignStore((s) => {
    if (s.state.rooms.some((r) => r.id === roomId)) {
      const active =
        s.state.floors?.find((fl) => fl.id === s.state.activeFloorId) ?? s.state.floors?.[0];
      if (active) return active.slab;
    }
    return s.state.floors?.find((fl) => fl.rooms.some((r) => r.id === roomId))?.slab;
  });
  const roof = useDesignStore((s) => {
    if (s.state.rooms.some((r) => r.id === roomId)) {
      const active =
        s.state.floors?.find((fl) => fl.id === s.state.activeFloorId) ?? s.state.floors?.[0];
      if (active) return active.roof;
    }
    return s.state.floors?.find((fl) => fl.rooms.some((r) => r.id === roomId))?.roof;
  });
  if (!slab && !roof) return null;
  return { slab, roof };
}

/**
 * Renders the structural slab beneath a room when the floor declares
 * one. We extrude the room polygon downward by `slab.thickness` so it
 * reads as a real concrete deck in section views.
 */
function SlabMesh({ room }: { room: Space }) {
  const floor = useFloorOf(room.id);
  if (!floor?.slab) return null;
  const slab = floor.slab;
  const aabb = roomAabb(room);
  const w = (aabb.maxX - aabb.minX) * M;
  const d = (aabb.maxZ - aabb.minZ) * M;
  const cx = ((aabb.minX + aabb.maxX) / 2) * M;
  const cz = ((aabb.minZ + aabb.maxZ) / 2) * M;
  const t = slab.thickness * M;
  const color = slab.material === 'wood' ? '#7c5a3a' : slab.material === 'tile' ? '#cbd5e1' : '#94a3b8';
  return (
    <mesh position={[cx, -t / 2, cz]} material={mat(color, { roughness: 0.85 })} receiveShadow>
      <boxGeometry args={[w, t, d]} />
    </mesh>
  );
}

/**
 * Renders the active floor's roof (flat / shed / gable / hip). The
 * geometry comes from `buildRoof()` in the parametric package; each
 * plane is meshed as a `THREE.BufferGeometry` triangle fan so it stays
 * accurate for trapezoidal hip planes.
 */
function RoofMesh({ room }: { room: Space }) {
  const floor = useFloorOf(room.id);
  const roof = floor?.roof;
  const geom = useMemo(() => (roof ? buildRoof(roof) : null), [roof]);
  if (!roof || !geom || geom.planes.length === 0) return null;
  const color = roof.material === 'metal' ? '#475569' : roof.material === 'wood' ? '#7c5a3a' : '#1f2937';
  return (
    <group>
      {geom.planes.map((plane, i) => {
        const verts = plane.vertices;
        const positions = new Float32Array(verts.length * 3);
        verts.forEach((v, j) => {
          // mm -> metres, swap y/z to match Three.js (x,y up,z back).
          positions[j * 3] = v.x * M;
          positions[j * 3 + 1] = v.z * M;
          positions[j * 3 + 2] = v.y * M;
        });
        const indices: number[] = [];
        for (let j = 1; j < verts.length - 1; j++) {
          indices.push(0, j, j + 1);
        }
        const bufferGeom = new THREE.BufferGeometry();
        bufferGeom.setAttribute('position', new THREE.BufferAttribute(positions, 3));
        bufferGeom.setIndex(indices);
        bufferGeom.computeVertexNormals();
        return (
          <mesh key={i} geometry={bufferGeom} material={mat(color, { roughness: 0.85 })} castShadow receiveShadow />
        );
      })}
    </group>
  );
}

/**
 * Floor-plane lux heatmap. We sample the room with `computeLuxGrid()`
 * and project the resulting grid onto a horizontal plane just above the
 * slab using a `CanvasTexture`. The overlay only mounts when
 * `workspace.lights.heatmap` is enabled to keep the runtime cost zero
 * for everyday browsing.
 */
function LuxHeatmap({ room }: { room: Space }) {
  const enabled = useWorkspaceStore((s) => (s as unknown as { lights?: { heatmap?: boolean } }).lights?.heatmap ?? false);
  const grid = useMemo(() => {
    if (!enabled) return null;
    const fixtures = (room.lights ?? []).filter((l) => !l.hidden);
    const wardrobeLeds = wardrobeLedStripsAsLightFixtures(room.modules ?? [], room.wardrobeInternals ?? [], {
      assumeDoorsOpen: true,
    });
    const merged = [...fixtures, ...wardrobeLeds];
    if (merged.length === 0) return null;
    const aabb = roomAabb(room);
    const useCandela = merged.some((f) => f.iesPreset || f.iesUrl);
    return computeLuxGrid(merged, {
      cell: 250,
      bounds: { minX: aabb.minX, minY: aabb.minZ, maxX: aabb.maxX, maxY: aabb.maxZ },
      candelaAt: useCandela ? catalogCandelaRatio : undefined,
    });
  }, [enabled, room]);
  const tex = useMemo(() => {
    if (!grid || typeof document === 'undefined') return null;
    const c = document.createElement('canvas');
    c.width = grid.cols;
    c.height = grid.rows;
    const g = c.getContext('2d');
    if (!g) return null;
    const max = grid.max || 1;
    for (let r = 0; r < grid.rows; r++) {
      for (let cc = 0; cc < grid.cols; cc++) {
        const v = grid.values[r * grid.cols + cc] ?? 0;
        g.fillStyle = luxRampColor(v / max);
        g.fillRect(cc, grid.rows - 1 - r, 1, 1);
      }
    }
    // Contour isolines at IES-style thresholds (50/100/200/300/500 lux).
    // We walk each cell quad and emit a short black segment wherever the
    // threshold crosses an edge â€” a marching-squares lite that's good
    // enough for a quick lighting-design read without pulling in a full
    // contouring lib.
    const isoLevels = [50, 100, 200, 300, 500];
    g.strokeStyle = 'rgba(15,23,42,0.7)';
    g.lineWidth = 0.4;
    const get = (r: number, cc: number) => grid.values[r * grid.cols + cc] ?? 0;
    for (const level of isoLevels) {
      if (level > max) continue;
      g.beginPath();
      for (let r = 0; r < grid.rows - 1; r++) {
        for (let cc = 0; cc < grid.cols - 1; cc++) {
          const tl = get(r, cc);
          const tr = get(r, cc + 1);
          const bl = get(r + 1, cc);
          const br = get(r + 1, cc + 1);
          // Flip Y to match the way the colour map was painted.
          const y = grid.rows - 1 - r;
          const between = (a: number, b: number) => (a < level) !== (b < level);
          const lerp = (a: number, b: number) => (level - a) / (b - a || 1);
          const pts: Array<[number, number]> = [];
          if (between(tl, tr)) pts.push([cc + lerp(tl, tr), y]);
          if (between(tr, br)) pts.push([cc + 1, y - lerp(tr, br)]);
          if (between(bl, br)) pts.push([cc + lerp(bl, br), y - 1]);
          if (between(tl, bl)) pts.push([cc, y - lerp(tl, bl)]);
          if (pts.length >= 2) {
            g.moveTo(pts[0]![0], pts[0]![1]);
            g.lineTo(pts[1]![0], pts[1]![1]);
          }
        }
      }
      g.stroke();
    }
    const t = new THREE.CanvasTexture(c);
    t.magFilter = THREE.LinearFilter;
    t.minFilter = THREE.LinearFilter;
    return t;
  }, [grid]);
  if (!grid || !tex) return null;
  const w = grid.cols * grid.cell * M;
  const d = grid.rows * grid.cell * M;
  const cx = (grid.origin.x + (grid.cols * grid.cell) / 2) * M;
  const cz = (grid.origin.y + (grid.rows * grid.cell) / 2) * M;
  return (
    <mesh position={[cx, 0.005, cz]} rotation={[-Math.PI / 2, 0, 0]}>
      <planeGeometry args={[w, d]} />
      <meshBasicMaterial map={tex} transparent opacity={0.55} depthWrite={false} />
    </mesh>
  );
}

function FillerMesh({ filler }: { filler: Filler }) {
  const yaw = -((filler.orientation ?? 0) * Math.PI) / 180;
  const cx = (filler.position.x + filler.width / 2) * M;
  const cy = (filler.position.y + filler.depth / 2) * M;
  const cz = ((filler.bottom + filler.top) / 2) * M;
  const w = filler.width * M;
  const d = filler.depth * M;
  const h = (filler.top - filler.bottom) * M;
  return (
    <mesh
      position={[cx, cz, cy]}
      rotation={[0, yaw, 0]}
      material={mat('#d6d3d1', { roughness: 0.85, metalness: 0.04 })}
      castShadow
      receiveShadow
    >
      <boxGeometry args={[w, h, d]} />
    </mesh>
  );
}

/**
 * Worktop / countertop slab. We extrude the polygon vertically by
 * `thickness` and seat it at `topZ - thickness` so the polygon sits on
 * the cabinet tops. Edge profile only changes the material treatment
 * (true profile geometry would need a sweep â€” kept as a follow-up).
 */
function WorktopMesh({ worktop }: { worktop: Worktop }) {
  const materials = useMaterials();
  const pbr = materials.data?.find(m => m.name === worktop.material)?.pbr;
  const bevel = Math.min(worktop.thickness * M / 4, worktop.edgeProfile === 'bullnose' ? 0.012 : worktop.edgeProfile === 'eased' ? 0.004 : 0);
  const shape = useMemo(() => {
    const s = new THREE.Shape();
    const poly = worktop.polygon;
    if (poly.length < 3) return null;
    s.moveTo(poly[0]!.x * M, poly[0]!.y * M);
    for (let i = 1; i < poly.length; i++) s.lineTo(poly[i]!.x * M, poly[i]!.y * M);
    s.closePath();
    for (const ring of worktop.cutouts ?? []) {
      if (ring.length < 3) continue;
      const hole = new THREE.Path();
      hole.moveTo(ring[0]!.x * M, ring[0]!.y * M);
      for (let i = ring.length - 1; i >= 1; i--) hole.lineTo(ring[i]!.x * M, ring[i]!.y * M);
      hole.closePath();
      s.holes.push(hole);
    }
    return s;
  }, [worktop.polygon, worktop.cutouts]);
  const geom = useMemo(() => {
    if (!shape) return null;
    const geometry = new THREE.ExtrudeGeometry(shape, {
      depth: worktop.thickness * M - 2 * bevel,
      bevelEnabled: bevel > 0,
      bevelSize: bevel,
      bevelThickness: bevel,
      bevelSegments: worktop.edgeProfile === 'bullnose' ? 6 : 2,
    });
    const angle = THREE.MathUtils.degToRad(worktop.finishRotationDeg ?? 0);
    const cos = Math.cos(angle), sin = Math.sin(angle);
    const scaleU = 1000 / (worktop.finishRepeat?.widthMm ?? 1000);
    const scaleV = 1000 / (worktop.finishRepeat?.heightMm ?? 1000);
    const uv = geometry.getAttribute('uv'), pos = geometry.getAttribute('position');
    for (let i = 0; i < uv.count; i++) {
      const x = pos.getX(i), y = pos.getY(i);
      uv.setXY(i, (x * cos + y * sin) * scaleU, (y * cos - x * sin) * scaleV);
    }
    return geometry;
  }, [shape, worktop.thickness, worktop.edgeProfile, worktop.finishRotationDeg, worktop.finishRepeat, bevel]);
  const colour = colorForMaterial(worktop.material);
  if (!geom) return null;
  return (
    <mesh
      position={[0, worktop.topZ * M - bevel, 0]}
      rotation={[Math.PI / 2, 0, 0]}
      geometry={geom}
      material={mat(pbr?.albedo ? '#ffffff' : colour, {
        roughness: pbr?.roughnessScalar ?? 0.35, metalness: pbr?.metalnessScalar ?? 0.05,
        pbr: worktop.finishRepeat && pbr ? { ...pbr, repeat: 1 } : pbr,
      })}
      castShadow
      receiveShadow
    />
  );
}

/**
 * Daylight rig driven by `state.sun`. Reads the design store's sun
 * settings, computes a sun vector with `sunDirection()`, and mounts a
 * shadow-casting `directionalLight` aimed at the origin. When the sun is
 * below the horizon (or `enabled: false`) we render nothing so the
 * default scene lighting takes over.
 */
function SunLight() {
  const sun = useDesignStore((s) => s.state.sun);
  const dir = useMemo(() => (sun ? sunDirection(sun) : null), [sun]);
  if (!sun || !sun.enabled || !dir || !dir.visible) return null;
  const distance = 30;
  const pos: [number, number, number] = [
    dir.vector.x * distance,
    dir.vector.y * distance,
    dir.vector.z * distance,
  ];
  // Warmer at sunrise/sunset (low altitude), cooler at noon.
  const warmth = Math.max(0, Math.min(1, dir.altitudeDeg / 60));
  const colour = new THREE.Color().lerpColors(
    new THREE.Color('#ffb347'),
    new THREE.Color('#fff8e1'),
    warmth
  );
  const intensity = (1.5 + warmth * 1.5) * (sun.skyIntensity ?? 1);
  return (
    <directionalLight
      position={pos}
      color={colour}
      intensity={intensity}
      castShadow
      shadow-mapSize-width={2048}
      shadow-mapSize-height={2048}
      shadow-camera-near={0.5}
      shadow-camera-far={80}
      shadow-camera-left={-15}
      shadow-camera-right={15}
      shadow-camera-top={15}
      shadow-camera-bottom={-15}
    />
  );
}

function BeamMesh({ beam }: { beam: Beam }) {
  const dx = beam.end.x - beam.start.x;
  const dy = beam.end.y - beam.start.y;
  const len = Math.hypot(dx, dy);
  if (len === 0) return null;
  const cx = (beam.start.x + beam.end.x) / 2;
  const cy = (beam.start.y + beam.end.y) / 2;
  const angle = -Math.atan2(dy, dx);
  return (
    <mesh
      position={[cx * M, (2700 - beam.height / 2) * M, cy * M]}
      rotation={[0, angle, 0]}
      material={mat('#94a3b8', { roughness: 0.85 })}
      castShadow
    >
      <boxGeometry args={[len * M, beam.height * M, beam.width * M]} />
    </mesh>
  );
}

function sweepSolidGeometry(sweep: SweepSolid): THREE.BufferGeometry | null {
  const profile = resolveSweepProfile(
    sweep.profileId,
    sweep.customProfile ?? null,
    sweep.profileSizeMm ?? 40
  );
  const ox = sweep.offsetX ?? 0;
  const oy = sweep.offsetY ?? 0;
  let meshData;
  if (sweep.mode === 'lathe' && sweep.latheCenter) {
    const center = {
      x: sweep.latheCenter.x + ox,
      y: sweep.elevation ?? 0,
      z: sweep.latheCenter.y + oy,
    };
    meshData = latheSolid(profile, center, sweep.latheSegments ?? 32);
  } else {
    const path = sweep.path.map((p, i) => ({
      x: p.x + ox,
      y: sweep.pathElevations?.[i] ?? sweep.elevation ?? 0,
      z: p.y + oy,
    }));
    meshData = sweepProfile(profile, path, {
      closedPath: sweep.closedPath === true,
      capEnds: sweep.closedPath !== true,
    });
  }
  if (meshData.positions.length === 0) return null;
  const g = new THREE.BufferGeometry();
  const pos = meshData.positions.map((v) => v * M);
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  g.setAttribute('normal', new THREE.Float32BufferAttribute(meshData.normals, 3));
  g.setAttribute('uv', new THREE.Float32BufferAttribute(meshData.uvs, 2));
  g.setIndex(meshData.indices);
  if (sweep.rotationDeg) g.rotateY((sweep.rotationDeg * Math.PI) / 180);
  return g;
}

function SweepSolidMesh({ sweep, roomId }: { sweep: SweepSolid; roomId: string }) {
  const room = useDesignStore((s) => s.state.rooms.find((r) => r.id === roomId));
  const resolved = useMemo(
    () => resolveBoundSweep(sweep, { modules: room?.modules ?? [], walls: room?.walls ?? [] }),
    [sweep, room]
  );
  const geometry = useMemo(() => sweepSolidGeometry(resolved), [resolved]);
  const selection = useWorkspaceStore((s) => s.selection);
  const selected =
    selection.kind === 'sweep-solid' && selection.id === sweep.id && selection.parentId === roomId;
  const material = useMemo(() => {
    const base = mat(selected ? '#38bdf8' : '#c4a574', { roughness: 0.75 });
    return selected ? withEmissive(base, 0.15) : base;
  }, [selected]);
  useEffect(() => () => disposeHighlightClones([material]), [material]);
  const pick = useCallback(
    (e: ThreeEvent<MouseEvent>) => {
      e.stopPropagation();
      useDesignStore.getState().selectRoom(roomId);
      useWorkspaceStore.getState().select({ kind: 'sweep-solid', id: sweep.id, parentId: roomId });
    },
    [roomId, sweep.id]
  );
  if (!geometry) return null;
  return (
    <mesh geometry={geometry} material={material} castShadow receiveShadow onClick={pick} />
  );
}

/**
 * Build stair geometry from the parametric helper, then extrude each tread
 * to its riser-relative height. The total run is `steps * riser` tall and
 * the bottom tread sits at `y = riser`.
 */
function StairMesh({ stair }: { stair: Stair }) {
  const g = useMemo(() => computeStair(stair), [stair]);
  const material = mat('#a16207', { roughness: 0.85, metalness: 0.04 });
  return (
    <group>
      {g.treads.map((t, i) => {
        const shape = new THREE.Shape();
        const poly = t.polygon;
        if (poly.length < 3) return null;
        shape.moveTo(poly[0]!.x * M, poly[0]!.y * M);
        for (let k = 1; k < poly.length; k++) shape.lineTo(poly[k]!.x * M, poly[k]!.y * M);
        shape.closePath();
        // Landings extrude downward to the floor below so they read as a
        // structural deck â€” much closer to how an architect draws a
        // mid-flight platform than yet another riser-thick tread.
        const slabHeight = t.isLanding ? Math.max(t.topZ, 200) * M : stair.riserHeight * M;
        const yTop = t.topZ * M;
        const landingMat = mat('#7c5a3a', { roughness: 0.9 });
        return (
          <group key={`${stair.id}-${i}`}>
            <mesh
              position={[0, yTop, 0]}
              rotation={[Math.PI / 2, 0, 0]}
              material={t.isLanding ? landingMat : material}
              castShadow
              receiveShadow
            >
              <extrudeGeometry args={[shape, { depth: slabHeight, bevelEnabled: false }]} />
            </mesh>
            {!t.isLanding && <TreadNosing poly={poly} topZ={t.topZ} />}
          </group>
        );
      })}
      {stair.railing && (
        <StairRailing stair={stair} railPath={g.railPath} />
      )}
      {stair.stringerStyle && stair.stringerStyle !== 'none' && (
        <StairStringers stair={stair} treads={g.treads} />
      )}
    </group>
  );
}

/**
 * Single closed/open/mono stringer beneath the treads. We model the
 * stringer as a sloped beam following the front-outer corner polyline of
 * either side. `closed` and `open` look identical without proper sawtooth
 * geometry; we differentiate by colour/material until we add a notched
 * extrude pass.
 */
function StairStringers({
  stair,
  treads,
}: {
  stair: Stair;
  treads: { polygon: { x: number; y: number }[]; topZ: number }[];
}) {
  if (treads.length < 2) return null;
  const sorted = [...treads].sort((a, b) => a.topZ - b.topZ);
  const beamMat = mat('#1f2937', { roughness: 0.5, metalness: 0.4 });
  const monoMat = mat('#374151', { roughness: 0.45, metalness: 0.6 });
  const buildBeam = (cornerIdx: 0 | 1 | 2 | 3) => {
    const pts: THREE.Vector3[] = [];
    for (const t of sorted) {
      const c = t.polygon[cornerIdx]!;
      // Beam centerline runs ~80mm below the tread top so the visual
      // sits under the nosing chamfer rather than poking through it.
      pts.push(new THREE.Vector3(c.x * M, (t.topZ - 80) * M, c.y * M));
    }
    return new THREE.TubeGeometry(
      new THREE.CatmullRomCurve3(pts),
      Math.max(8, pts.length * 4),
      0.06,
      8,
      false
    );
  };
  if (stair.stringerStyle === 'open') {
    // Sawtooth open stringer â€” extrude a notched profile per side.
    // We approximate the run by treating consecutive tread midpoints as
    // segments along the stringer. For each segment we lay a wedge that
    // captures the rise + run of that step, giving a true zig-zag look.
    const wedgeMat = mat('#3f3a33', { roughness: 0.85 });
    const meshes: React.ReactNode[] = [];
    for (let i = 0; i < sorted.length - 1; i++) {
      const a = sorted[i]!;
      const b = sorted[i + 1]!;
      for (const corner of [0, 1] as const) {
        const ca = a.polygon[corner]!;
        const cb = b.polygon[corner]!;
        const dx = (cb.x - ca.x) * M;
        const dz = (cb.y - ca.y) * M;
        const run = Math.hypot(dx, dz);
        const rise = (b.topZ - a.topZ) * M;
        if (run < 0.001) continue;
        const yaw = Math.atan2(dx, dz);
        const cx = ((ca.x + cb.x) / 2) * M;
        const cz = ((ca.y + cb.y) / 2) * M;
        const cy = ((a.topZ + b.topZ) / 2 - 80) * M;
        meshes.push(
          <mesh
            key={`saw-${corner}-${i}`}
            position={[cx, cy - rise / 2, cz]}
            rotation={[0, yaw, 0]}
            material={wedgeMat}
            castShadow
          >
            <boxGeometry args={[0.05, rise + 0.04, run]} />
          </mesh>
        );
      }
    }
    return <group>{meshes}</group>;
  }
  if (stair.stringerStyle === 'mono') {
    // Single beam down the centre â€” sample the midpoint of each tread.
    const pts: THREE.Vector3[] = [];
    for (const t of sorted) {
      const cx = (t.polygon[0]!.x + t.polygon[2]!.x) / 2;
      const cy = (t.polygon[0]!.y + t.polygon[2]!.y) / 2;
      pts.push(new THREE.Vector3(cx * M, (t.topZ - 100) * M, cy * M));
    }
    const geom = new THREE.TubeGeometry(
      new THREE.CatmullRomCurve3(pts),
      Math.max(8, pts.length * 4),
      0.08,
      8,
      false
    );
    return <mesh geometry={geom} material={monoMat} castShadow />;
  }
  return (
    <group>
      <mesh geometry={buildBeam(0)} material={beamMat} castShadow />
      <mesh geometry={buildBeam(1)} material={beamMat} castShadow />
    </group>
  );
}

/**
 * A small chamfered nose at the front of each tread (~25 mm overhang) to
 * read like a real stair rather than a stack of flat slabs. Modeled as a
 * thin angled box riding on the leading edge of each tread polygon.
 * `poly[0]â†’poly[1]` is the tread's front edge by `computeStair` convention.
 */
function TreadNosing({ poly, topZ }: { poly: { x: number; y: number }[]; topZ: number }) {
  const overhang = 25; // mm
  const thickness = 18; // mm
  const a = poly[0]!;
  const b = poly[1]!;
  const dx = b.x - a.x;
  const dy = b.y - a.y;
  const len = Math.hypot(dx, dy) || 1;
  // Outward normal pointing away from the tread (toward the next-lower step).
  const c = poly[3]!; // back-left corner
  const inward = { x: c.x - a.x, y: c.y - a.y };
  const inLen = Math.hypot(inward.x, inward.y) || 1;
  const outX = -inward.x / inLen;
  const outY = -inward.y / inLen;
  const cx = (a.x + b.x) / 2 + outX * (overhang / 2);
  const cy = (a.y + b.y) / 2 + outY * (overhang / 2);
  const yaw = -Math.atan2(dy / len, dx / len);
  return (
    <mesh
      position={[cx * M, topZ * M - thickness * M * 0.5, cy * M]}
      rotation={[0, yaw, 0]}
      castShadow
    >
      <boxGeometry args={[len * M, thickness * M, overhang * M]} />
      <meshStandardMaterial color="#78350f" roughness={0.7} metalness={0.05} />
    </mesh>
  );
}

/**
 * Posts + sloped top rail along one or both sides of a flight. Driven by
 * `computeStair().railPath` which already resolves the L/U/spiral turn
 * geometry, so this component stays simple and works for every stair kind.
 */
function StairRailing({
  stair,
  railPath,
}: {
  stair: Stair;
  railPath: { left: Array<{ p: { x: number; y: number }; z: number }>; right: Array<{ p: { x: number; y: number }; z: number }> };
}) {
  const r = stair.railing!;
  const sides = r.sides ?? 'both';
  const height = r.height ?? 900;
  const style = r.style ?? 'vertical-bar';
  if (railPath.left.length < 2) return null;
  const buildTop = (path: Array<{ p: { x: number; y: number }; z: number }>) =>
    path.map((q) => new THREE.Vector3(q.p.x * M, (q.z + height) * M, q.p.y * M));
  const buildLow = (path: Array<{ p: { x: number; y: number }; z: number }>) =>
    path.map((q) => new THREE.Vector3(q.p.x * M, q.z * M, q.p.y * M));
  const leftTop = buildTop(railPath.left);
  const rightTop = buildTop(railPath.right);
  const leftLow = buildLow(railPath.left);
  const rightLow = buildLow(railPath.right);
  const showLeft = sides === 'left' || sides === 'both';
  const showRight = sides === 'right' || sides === 'both';
  return (
    <group>
      {showLeft && (
        <RailingRun top={leftTop} bottom={leftLow} style={style} postSpacing={r.postSpacing ?? 900} />
      )}
      {showRight && (
        <RailingRun top={rightTop} bottom={rightLow} style={style} postSpacing={r.postSpacing ?? 900} />
      )}
    </group>
  );
}

function RailingRun({
  top,
  bottom,
  style,
  postSpacing,
}: {
  top: THREE.Vector3[];
  bottom: THREE.Vector3[];
  style: 'vertical-bar' | 'horizontal-cable' | 'glass-panel';
  postSpacing: number;
}) {
  const railGeom = useMemo(() => {
    const curve = new THREE.CatmullRomCurve3(top);
    return new THREE.TubeGeometry(curve, Math.max(8, top.length * 4), 0.022, 8, false);
  }, [top]);
  const railMat = mat('#1f2937', { roughness: 0.45, metalness: 0.6 });
  const postMat = mat('#1f2937', { roughness: 0.45, metalness: 0.6 });
  const glassMat = useMemo(
    () =>
      new THREE.MeshPhysicalMaterial({
        color: '#bae6fd',
        transparent: true,
        opacity: 0.25,
        roughness: 0.05,
        metalness: 0,
        transmission: 0.9,
        thickness: 0.005,
      }),
    []
  );
  // Posts at every tread + interpolated points along the top rail
  const posts = useMemo(() => {
    const out: { from: THREE.Vector3; to: THREE.Vector3 }[] = [];
    for (let i = 0; i < top.length; i++) out.push({ from: bottom[i]!, to: top[i]! });
    return out;
  }, [top, bottom]);
  // Glass / cable infill
  const infill = useMemo(() => {
    if (style === 'glass-panel') return null;
    if (style === 'horizontal-cable') {
      // 3 cables interpolated between bottom and top by 25/50/75%
      return [0.25, 0.5, 0.75].map((t) => {
        const pts = top.map((p, i) => {
          const b = bottom[i]!;
          return new THREE.Vector3(p.x, b.y + (p.y - b.y) * t, p.z);
        });
        return new THREE.TubeGeometry(new THREE.CatmullRomCurve3(pts), Math.max(8, pts.length * 4), 0.005, 6, false);
      });
    }
    return null;
  }, [style, top, bottom]);
  return (
    <group>
      <mesh geometry={railGeom} material={railMat} castShadow />
      {posts.map((p, i) => {
        const dy = p.to.y - p.from.y;
        const cy = (p.from.y + p.to.y) / 2;
        return (
          <mesh
            key={`post-${i}`}
            position={[p.from.x, cy, p.from.z]}
            material={postMat}
            castShadow
          >
            <boxGeometry args={[0.025, dy, 0.025]} />
          </mesh>
        );
      })}
      {style === 'vertical-bar' &&
        // Vertical balusters: subdivide each post-to-post span into ~`postSpacing` mm intervals.
        top.slice(0, -1).map((p, i) => {
          const next = top[i + 1]!;
          const dx = next.x - p.x;
          const dz = next.z - p.z;
          const span = Math.hypot(dx, dz);
          const n = Math.max(1, Math.round(span / (postSpacing * M * 0.25)));
          return (
            <group key={`bar-${i}`}>
              {Array.from({ length: n - 1 }, (_, k) => {
                const t = (k + 1) / n;
                const x = p.x + dx * t;
                const z = p.z + dz * t;
                const yTop = p.y + (next.y - p.y) * t;
                const yBot = bottom[i]!.y + (bottom[i + 1]!.y - bottom[i]!.y) * t;
                const cy = (yTop + yBot) / 2;
                return (
                  <mesh key={k} position={[x, cy, z]} material={postMat}>
                    <boxGeometry args={[0.012, yTop - yBot, 0.012]} />
                  </mesh>
                );
              })}
            </group>
          );
        })}
      {style === 'glass-panel' && (
        <GlassPanels top={top} bottom={bottom} material={glassMat} />
      )}
      {infill?.map((g, i) => (
        <mesh key={`cable-${i}`} geometry={g} material={railMat} />
      ))}
    </group>
  );
}

/**
 * Glass infill panels for stair railings â€” built once per top/bottom span
 * pair as a single non-indexed `BufferGeometry` (two triangles per panel)
 * so we keep allocations minimal even on long flights.
 */
function GlassPanels({
  top,
  bottom,
  material,
}: {
  top: THREE.Vector3[];
  bottom: THREE.Vector3[];
  material: THREE.Material;
}) {
  const geom = useMemo(() => {
    const verts: number[] = [];
    for (let i = 0; i < top.length - 1; i++) {
      const p = top[i]!;
      const next = top[i + 1]!;
      const b1 = bottom[i]!;
      const b2 = bottom[i + 1]!;
      verts.push(
        b1.x, b1.y, b1.z,
        b2.x, b2.y, b2.z,
        next.x, next.y, next.z,
        b1.x, b1.y, b1.z,
        next.x, next.y, next.z,
        p.x, p.y, p.z
      );
    }
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.BufferAttribute(new Float32Array(verts), 3));
    g.computeVertexNormals();
    return g;
  }, [top, bottom]);
  return <mesh geometry={geom} material={material} />;
}

/**
 * Render a `LightFixture` as a real Three.js light + a small emissive proxy
 * mesh so it shows up in the post-processed bloom pass. We map the schema's
 * Kelvin temperature to a colour and the lumen output to intensity.
 */
function LightMesh({ fixture }: { fixture: LightFixture }) {
  if (fixture.on === false) return null;
  const colour = new THREE.Color().setHex(kelvinToRgbHex(fixture.kelvin ?? 3000));
  const intensity = Math.max(0.05, (fixture.lumens ?? 800) / 800);
  const z = (fixture.z ?? 2400) * M;
  const x = fixture.x * M;
  const y = fixture.y * M;
  switch (fixture.kind) {
    case 'spot':
    case 'wall-wash':
    case 'track': {
      const tx = (fixture.target?.x ?? fixture.x) * M;
      const ty = (fixture.target?.y ?? fixture.y) * M;
      const beam = ((fixture.beamDeg ?? 35) * Math.PI) / 180;
      return (
        <group>
          <spotLight
            position={[x, z, y]}
            onUpdate={light => { light.target.position.set(tx, 0, ty); light.target.updateMatrixWorld(true); }}
            color={colour}
            intensity={intensity * 8}
            angle={beam / 2}
            penumbra={0.4}
            distance={20}
            castShadow
          />
          <mesh position={[x, z, y]}>
            <sphereGeometry args={[0.04, 12, 12]} />
            <meshStandardMaterial color={colour} emissive={colour} emissiveIntensity={2} />
          </mesh>
          <DistributionEnvelope
            from={[x, z, y]}
            to={[tx, 0, ty]}
            iesUrl={fixture.iesUrl}
            beamDeg={fixture.beamDeg ?? 35}
            colour={colour}
          />
        </group>
      );
    }
    case 'pendant':
    case 'recessed': {
      return (
        <group>
          <pointLight
            position={[x, z, y]}
            color={colour}
            intensity={intensity * 6}
            distance={15}
            decay={2}
          />
          <mesh position={[x, z, y]}>
            <sphereGeometry args={[0.05, 12, 12]} />
            <meshStandardMaterial color={colour} emissive={colour} emissiveIntensity={3} />
          </mesh>
          {fixture.iesUrl && (
            <DistributionEnvelope
              from={[x, z, y]}
              to={[x, 0, y]}
              iesUrl={fixture.iesUrl}
              beamDeg={120}
              colour={colour}
            />
          )}
        </group>
      );
    }
    case 'strip':
    case 'cove': {
      const len = (fixture.length ?? 1000) * M;
      return (
        <mesh position={[x, z, y]}>
          <boxGeometry args={[len, 0.02, 0.04]} />
          <meshStandardMaterial color={colour} emissive={colour} emissiveIntensity={2.5} />
        </mesh>
      );
    }
    default:
      return null;
  }
}

/**
 * A faint translucent envelope showing where the fixture's photometric
 * distribution actually sends light. If `iesUrl` is set we parse the IES
 * candela table and revolve it as a `LatheGeometry`; otherwise we fall back
 * to a simple cone derived from `beamDeg`. The envelope is scaled to roughly
 * match the throw distance to the aim target so designers can visually
 * confirm spill and aim before kicking off a Blender render.
 */
function DistributionEnvelope({
  from,
  to,
  iesUrl,
  beamDeg,
  colour,
}: {
  from: [number, number, number];
  to: [number, number, number];
  iesUrl?: string;
  beamDeg: number;
  colour: THREE.Color;
}) {
  const profile = useIesProfile(iesUrl);
  const dx = to[0] - from[0];
  const dy = to[1] - from[1];
  const dz = to[2] - from[2];
  const dist = Math.max(0.5, Math.hypot(dx, dy, dz));
  // Orient cone so its +Y (lathe axis) points along the aim vector.
  const dir = useMemo(() => new THREE.Vector3(dx, dy, dz).normalize(), [dx, dy, dz]);
  const quat = useMemo(() => {
    const q = new THREE.Quaternion();
    // Default lathe axis is +Y; we want it to face -dir (because lathe profile
    // grows downward in our coord space below).
    q.setFromUnitVectors(new THREE.Vector3(0, -1, 0), dir);
    return q;
  }, [dir]);
  const geom = useMemo(() => {
    const points: THREE.Vector2[] = [];
    if (profile && profile.length > 1) {
      // profile[i] is normalized candela at angle i degrees from nadir.
      // We sample the full 0-180Â° range so uplighters and wallwashers
      // (which throw past horizontal) render with the correct lobe
      // shape. The lathe profile must be monotonic in `depth` to
      // produce a sensible solid; we enforce that by accepting samples
      // only when the depth is strictly decreasing as angle grows past
      // nadir, then mirror once the lobe turns back upward.
      const max = Math.min(180, profile.length - 1);
      let minDepth = Infinity;
      for (let a = 0; a <= max; a += 2) {
        const r = profile[a]!;
        if (r <= 0.01) continue;
        const theta = (a * Math.PI) / 180;
        const radius = Math.sin(theta) * r * dist * 0.9;
        const depth = Math.cos(theta) * r * dist * 0.9;
        if (depth >= minDepth) continue;
        minDepth = depth;
        points.push(new THREE.Vector2(Math.max(radius, 0.001), depth));
      }
      if (points.length < 2) return null;
      points.unshift(new THREE.Vector2(0, 0));
      points.push(new THREE.Vector2(0, points[points.length - 1]!.y));
    } else {
      const half = (Math.min(170, Math.max(2, beamDeg)) * Math.PI) / 360;
      const r = Math.sin(half) * dist;
      const d = Math.cos(half) * dist;
      points.push(new THREE.Vector2(0, 0));
      points.push(new THREE.Vector2(r, d));
    }
    return new THREE.LatheGeometry(points, 28);
  }, [profile, beamDeg, dist]);
  if (!geom) return null;
  return (
    <mesh position={from} quaternion={quat} geometry={geom}>
      <meshBasicMaterial
        color={colour}
        transparent
        opacity={0.08}
        side={THREE.DoubleSide}
        depthWrite={false}
        blending={THREE.AdditiveBlending}
      />
    </mesh>
  );
}

const _iesCache = new Map<string, number[] | 'pending' | 'failed'>();

/**
 * Loads + parses an IES (LM-63) photometric file and returns a 0..1
 * normalised candela curve sampled at 1Â° increments from nadir (0Â°) to the
 * file's max vertical angle. Supports both `data:` URIs (typical for
 * inline-uploaded profiles) and remote URLs. Cached per-URL so we don't
 * re-parse on every render.
 */
function useIesProfile(iesUrl?: string): number[] | null {
  const [, force] = useState(0);
  useEffect(() => {
    if (!iesUrl) return;
    const cached = _iesCache.get(iesUrl);
    if (cached === 'pending' || Array.isArray(cached) || cached === 'failed') return;
    _iesCache.set(iesUrl, 'pending');
    (async () => {
      try {
        let text: string;
        if (iesUrl.startsWith('data:')) {
          const comma = iesUrl.indexOf(',');
          const meta = iesUrl.slice(0, comma);
          const body = iesUrl.slice(comma + 1);
          text = meta.includes(';base64') ? atob(body) : decodeURIComponent(body);
        } else {
          text = await fetch(iesUrl).then((r) => r.text());
        }
        const samples = parseIes(text);
        _iesCache.set(iesUrl, samples ?? 'failed');
      } catch {
        _iesCache.set(iesUrl, 'failed');
      }
      force((n) => n + 1);
    })();
  }, [iesUrl]);
  if (!iesUrl) return null;
  const cached = _iesCache.get(iesUrl);
  return Array.isArray(cached) ? cached : null;
}

function parseIes(text: string): number[] | null {
  const tiltIdx = text.indexOf('TILT=');
  if (tiltIdx < 0) return null;
  // Skip past the TILT line to the numeric block
  const after = text.slice(text.indexOf('\n', tiltIdx) + 1);
  const tokens = after
    .split(/[\s,]+/)
    .map((t) => Number(t))
    .filter((n) => Number.isFinite(n));
  if (tokens.length < 13) return null;
  const numV = tokens[3]!;
  const numH = tokens[4]!;
  const headerLen = 10;
  const vAngles = tokens.slice(headerLen, headerLen + numV);
  const candStart = headerLen + numV + numH;
  const candelas = tokens.slice(candStart, candStart + numV * numH);
  if (vAngles.length !== numV || candelas.length < numV) return null;
  // Average across horizontal angles for a single representative profile.
  const avg: number[] = new Array(numV).fill(0);
  for (let h = 0; h < numH; h++) {
    for (let v = 0; v < numV; v++) {
      avg[v]! += candelas[h * numV + v]! / numH;
    }
  }
  const max = Math.max(...avg);
  if (max <= 0) return null;
  // Resample to integer degree bins 0..ceil(maxAngle)
  const maxAngle = Math.ceil(vAngles[vAngles.length - 1]!);
  const out: number[] = new Array(maxAngle + 1).fill(0);
  for (let deg = 0; deg <= maxAngle; deg++) {
    // Find surrounding angles
    let lo = 0;
    while (lo + 1 < vAngles.length && vAngles[lo + 1]! < deg) lo++;
    const hi = Math.min(lo + 1, vAngles.length - 1);
    const a = vAngles[lo]!;
    const b = vAngles[hi]!;
    const t = b === a ? 0 : (deg - a) / (b - a);
    out[deg] = ((avg[lo]! * (1 - t) + avg[hi]! * t) / max);
  }
  return out;
}

/**
 * Default `ModuleStyle` picked when no designer style row exists. Reads
 * `mod.type` + `mod.drawers` + `mod.shelves` so a freshly-dropped 3-drawer
 * bank still shows three fascia bands, a 900 mm 2-door base shows two
 * leaves, and an open shelf renders shelf lines instead of a blank face.
 */
function defaultStyleForModule(mod: Module): ModuleStyle {
  const isOpen = mod.type === 'open';
  const leaves = (mod.width ?? 0) > 800 ? 2 : 1;
  return {
    moduleId: mod.id,
    doorStyle: isOpen ? 'open' : 'slab',
    revealMm: 2,
    pull: { kind: 'bar', size: 128, finish: 'satin', position: 'center' },
    leaves: Array.from({ length: leaves }, (_, i) => ({
      hingeSide: i === 0 ? 'left' : 'right',
    })),
  };
}

/**
 * Quick-and-dirty Kelvin â†’ sRGB approximation good enough for indoor lighting
 * presets (1800 K candle through 6500 K daylight). Returns a 0xRRGGBB int.
 */


/** Map a unit box face normal (mesh-local) to a carcass face id (+Z = front). */
function cabinetFaceFromBoxNormal(n: THREE.Vector3): CabinetFaceKey {
  const ax = Math.abs(n.x),
    ay = Math.abs(n.y),
    az = Math.abs(n.z);
  if (ax >= ay && ax >= az) return n.x > 0 ? 'right' : 'left';
  if (ay >= az) return n.y > 0 ? 'top' : 'bottom';
  return n.z > 0 ? 'front' : 'back';
}

function resolveModuleFaceColor(mod: Module, face: CabinetFaceKey, bodyColor: string): string {
  const slug = mod.faceFinish?.[face];
  return slug ? colorForMaterial(slug) : bodyColor;
}

/** BoxGeometry face order: +X right, -X left, +Y top, -Y bottom, +Z front, -Z back. */
const BOX_FACE_ORDER: CabinetFaceKey[] = ['right', 'left', 'top', 'bottom', 'front', 'back'];

function buildCabinetFaceMaterials(
  mod: Module,
  bodyColor: string,
  facePickId: CabinetFaceKey | null,
  faceHover: CabinetFaceKey | null,
  pbrFor?: (name: string | undefined) => import('@lamna/types').PbrMaps | undefined
): THREE.MeshStandardMaterial[] {
  return BOX_FACE_ORDER.map((face) => {
    const slug = mod.faceFinish?.[face];
    const color = resolveModuleFaceColor(mod, face, bodyColor);
    const base = mat(color, {
      roughness: 0.65,
      metalness: 0.05,
      pbr: pbrFor?.(slug ?? mod.material),
    });
    if (facePickId !== face && faceHover !== face) return base;
    return withEmissive(
      base,
      facePickId === face && faceHover === face ? 0.22 : facePickId === face ? 0.16 : 0.1
    );
  });
}

/** Thin edge-band strips on faces that declare banding â€” color follows face finish. */
function EdgeBandStrips({
  mod,
  w,
  bodyH,
  d,
  yOffset,
  bodyColor,
}: {
  mod: Module;
  w: number;
  bodyH: number;
  d: number;
  yOffset: number;
  bodyColor: string;
}) {
  const band = 0.002;
  const zFront = d / 2 + band / 2;
  const specs: { face: CabinetFaceKey; pos: [number, number, number]; size: [number, number, number] }[] = [];
  if (mod.edgeBands?.front) {
    const c = resolveModuleFaceColor(mod, 'front', bodyColor);
    specs.push(
      { face: 'front', pos: [0, yOffset + bodyH / 2 - band / 2, zFront], size: [w, band, band] },
      { face: 'front', pos: [0, yOffset - bodyH / 2 + band / 2, zFront], size: [w, band, band] },
      { face: 'front', pos: [-w / 2 + band / 2, yOffset, zFront], size: [band, bodyH, band] },
      { face: 'front', pos: [w / 2 - band / 2, yOffset, zFront], size: [band, bodyH, band] }
    );
    return (
      <>
        {specs.map((s, i) => (
          <mesh key={i} position={s.pos} material={mat(c, { roughness: 0.45, metalness: 0.08 })} castShadow>
            <boxGeometry args={s.size} />
          </mesh>
        ))}
      </>
    );
  }
  return null;
}

/** Visible door / drawer fascia opening on local front (+Z), aligned with {@link DoorStyleOverlay}. */
function shutterOpeningBounds(
  mod: Module,
  style: ModuleStyle,
  w: number,
  bodyH: number,
  toeH: number
): { minX: number; maxX: number; minY: number; maxY: number } {
  const reveal = (style.revealMm ?? 2) * M;
  const drawers = mod.drawers ?? 0;
  const shelves = mod.shelves ?? 0;
  const hasDoor = drawers === 0 || shelves > 0;
  let centerY = toeH / 2;
  let doorH = bodyH;
  if (hasDoor && drawers > 0 && shelves > 0) {
    doorH = bodyH * 0.65;
    centerY = toeH / 2 - bodyH * 0.175;
  } else if (!hasDoor) {
    doorH = bodyH;
    centerY = toeH / 2;
  }
  const minX = -w / 2 + reveal;
  const maxX = w / 2 - reveal;
  const minY = centerY - doorH / 2 + reveal;
  const maxY = centerY + doorH / 2 - reveal;
  return { minX, maxX, minY, maxY };
}

/**
 * Renders wardrobe internal kit (mirror, glass, pull-outs) in **module local
 * space** â€” parent group must apply the same `position` / `rotation` as
 * {@link ModuleMesh}.
 */
function WardrobeInsertsInModule({
  inserts,
  w,
  bodyH,
  d,
  toeH,
  mod,
  moduleStyle,
  roomId,
  highlightInternalId,
}: {
  inserts: WardrobeInternal[];
  w: number;
  bodyH: number;
  d: number;
  toeH: number;
  mod: Module;
  moduleStyle: ModuleStyle;
  roomId: string;
  highlightInternalId: string | null;
}) {
  const updateWardrobeInternal = useDesignStore((s) => s.updateWardrobeInternal);
  const dragRef = useRef<{
    id: string;
    u0: number;
    v0: number;
    cx: number;
    cy: number;
  } | null>(null);

  const startUvDrag = useCallback(
    (wi: WardrobeInternal, e: { stopPropagation: () => void; nativeEvent: PointerEvent }) => {
      if (highlightInternalId !== wi.id) return;
      e.stopPropagation();
      dragRef.current = {
        id: wi.id,
        u0: wi.u ?? 0,
        v0: wi.v ?? 0,
        cx: e.nativeEvent.clientX,
        cy: e.nativeEvent.clientY,
      };
      const onMove = (ev: PointerEvent) => {
        const drag = dragRef.current;
        if (!drag || drag.id !== wi.id) return;
        const du = (ev.clientX - drag.cx) * 1.5;
        const dv = -(ev.clientY - drag.cy) * 1.5;
        updateWardrobeInternal(roomId, wi.id, {
          u: snapWardrobeOffsetMm(Math.max(0, drag.u0 + du)),
          v: snapWardrobeOffsetMm(Math.max(0, drag.v0 + dv)),
        });
      };
      const onUp = () => {
        dragRef.current = null;
        window.removeEventListener('pointermove', onMove);
        window.removeEventListener('pointerup', onUp);
      };
      window.addEventListener('pointermove', onMove);
      window.addEventListener('pointerup', onUp);
    },
    [highlightInternalId, roomId, updateWardrobeInternal]
  );

  if (!inserts.length) return null;
  const y0 = toeH / 2 - bodyH / 2;
  const thin = 0.006;
  const shutterOpen = shutterOpeningBounds(mod, moduleStyle, w, bodyH, toeH);

  return (
    <group>
      {inserts.map((wi) => {
        const iw = wi.width * M;
        const ih = wi.height * M;
        const { minX, maxX, minY, maxY } = shutterOpen;

        const pick = (e: { stopPropagation: () => void }) => {
          e.stopPropagation();
          const ws = useWorkspaceStore.getState();
          if (ws.activeTool === 'tile' && ws.paintMaterialName) {
            applyMaterialToInsert(roomId, wi.id, ws.paintMaterialName);
          }
          useDesignStore.getState().selectRoom(roomId);
          useDesignStore.getState().selectModule(wi.moduleId);
          useWorkspaceStore.getState().select({
            kind: 'wardrobe-internal',
            id: wi.id,
            parentId: roomId,
          });
        };
        const pickDrag = (e: { stopPropagation: () => void; nativeEvent: PointerEvent }) => {
          pick(e);
          startUvDrag(wi, e);
        };

        const tintHex = wi.tint?.replace('#', '') ?? '446688';
        const tintNum = parseInt(tintHex, 16);
        const tintCol = Number.isFinite(tintNum) ? `#${tintHex}` : '#446688';

        const baseMaterial = (() => {
          switch (wi.kind) {
            case 'mirror':
            case 'sliding-mirror':
              return mat('#dbeafe', { metalness: 0.92, roughness: 0.08 });
            case 'tinted-glass':
              return mat(tintCol, { metalness: 0.05, roughness: 0.15, transparent: true, opacity: 0.55 });
            case 'glass-shutter':
              return mat('#bae6fd', { metalness: 0.02, roughness: 0.08, transparent: true, opacity: 0.35 });
            case 'ventilation-grill':
              return mat('#374151', { metalness: 0.2, roughness: 0.9 });
            case 'jewelry-tray':
              return mat('#ca8a04', { metalness: 0.35, roughness: 0.45 });
            case 'pull-out-tie':
            case 'pull-out-trouser':
            case 'pull-out-tray':
              return mat('#9ca3af', { metalness: 0.15, roughness: 0.65 });
            case 'shelf':
              return mat('#e7e5e4', { roughness: 0.78 });
            case 'drawer':
              return mat(wi.insertMaterial ? colorForMaterial(wi.insertMaterial) : '#d6d3d1', { roughness: 0.7 });
            case 'divisional-shutter':
              return mat(wi.insertMaterial ? colorForMaterial(wi.insertMaterial) : '#a8a29e', { roughness: 0.55 });
            case 'hanger-rod':
            case 'clothing-rail':
              return mat('#9ca3af', { metalness: 0.55, roughness: 0.35 });
            case 'led-strip': {
              const k = wi.ledKelvin ?? 4000;
              const hexInt = kelvinToRgbHex(k);
              const r = (hexInt >> 16) & 255;
              const g = (hexInt >> 8) & 255;
              const b = hexInt & 255;
              const hexStr = `#${((1 << 24) + (r << 16) + (g << 8) + b).toString(16).slice(1)}`;
              const m = mat(hexStr, { roughness: 0.35, metalness: 0.05 }).clone();
              m.emissive = new THREE.Color(hexStr);
              m.emissiveIntensity = 1.2;
              m.toneMapped = false;
              return m;
            }
            default:
              return mat('#94a3b8', { roughness: 0.7 });
          }
        })();

        const selected = highlightInternalId === wi.id;
        const material = selected
          ? (() => {
              const m = baseMaterial.clone();
              m.emissive = new THREE.Color('#0ea5e9');
              m.emissiveIntensity = 0.35;
              return m;
            })()
          : baseMaterial;

        if ((wi.kind === 'hanger-rod' || wi.kind === 'clothing-rail') && wi.anchor === 'shutter') {
          const span = Math.min(iw, (maxX - minX) * 0.92);
          const rodR = ((wi.rodDiameterMm ?? (wi.kind === 'hanger-rod' ? 25 : 20)) / 2) * M;
          const cx = (minX + maxX) / 2 + wi.u * M;
          const cy = minY + ((wi.rodHeightFromBottomMm ?? bodyH * 0.55) + wi.v) * M;
          const cz = d / 2 + rodR + 0.003;
          return (
            <mesh
              key={wi.id}
              position={[cx, cy, cz]}
              rotation={[0, 0, Math.PI / 2]}
              material={material}
              castShadow
              receiveShadow
              onClick={pick}
              onPointerDown={pickDrag}
            >
              <cylinderGeometry args={[rodR, rodR, span, 20]} />
            </mesh>
          );
        }

        const board = wardrobeBoard(mod, wi, moduleStyle);
        if (board) {
          return <mesh key={wi.id} position={[board.origin[0]*M, board.origin[1]*M, board.origin[2]*M]}
            material={mat(colorForMaterial(board.material), { roughness: 0.65 })} castShadow receiveShadow
            onClick={pick} onPointerDown={pickDrag}>
            <boxGeometry args={[board.boxSize[0]*M, board.boxSize[1]*M, board.boxSize[2]*M]} />
          </mesh>;
        }

        if (wi.kind === 'led-strip' && wi.anchor === 'shutter') {
          const stripH = 4 * M;
          const span = Math.max(0.05, maxX - minX - 10 * M);
          const cy = maxY - stripH / 2 - 2 * M;
          const cx = (minX + maxX) / 2;
          const cz = d / 2 - 0.02;
          return (
            <mesh
              key={wi.id}
              position={[cx, cy, cz]}
              material={material}
              castShadow={false}
              receiveShadow
              onClick={pick}
              onPointerDown={pickDrag}
            >
              <boxGeometry args={[span, stripH, 0.008]} />
            </mesh>
          );
        }

        const pos: [number, number, number] = (() => {
          switch (wi.anchor) {
            case 'shutter': {
              let cx = minX + wi.u * M + iw / 2;
              let cy = minY + wi.v * M + ih / 2;
              cx = Math.min(maxX - iw / 2, Math.max(minX + iw / 2, cx));
              cy = Math.min(maxY - ih / 2, Math.max(minY + ih / 2, cy));
              return [cx, cy, d / 2 + thin / 2 + 0.002];
            }
            case 'back':
              return [-w / 2 + wi.u * M + iw / 2, y0 + wi.v * M + ih / 2, -d / 2 - thin / 2 - 0.002];
            case 'left':
              return [-w / 2 - thin / 2 - 0.002, y0 + wi.u * M + ih / 2, -d / 2 + wi.v * M + iw / 2];
            case 'right':
              return [w / 2 + thin / 2 + 0.002, y0 + wi.u * M + ih / 2, -d / 2 + wi.v * M + iw / 2];
            case 'top':
              return [-w / 2 + wi.u * M + iw / 2, y0 + bodyH + thin / 2 + 0.002, -d / 2 + wi.v * M + ih / 2];
            case 'bottom':
              return [-w / 2 + wi.u * M + iw / 2, y0 - thin / 2 - 0.002, -d / 2 + wi.v * M + ih / 2];
            default:
              return [-w / 2 + wi.u * M + iw / 2, y0 + wi.v * M + ih / 2, d / 2 + thin / 2 + 0.002];
          }
        })();

        const args: [number, number, number] = (() => {
          switch (wi.anchor) {
            case 'left':
            case 'right':
              return [thin, ih, iw];
            case 'top':
            case 'bottom':
              return [iw, thin, ih];
            default:
              return [iw, ih, thin];
          }
        })();

        return (
          <mesh
            key={wi.id}
            position={pos}
            material={material}
            castShadow
            receiveShadow
            onClick={pick}
            onPointerDown={(e) => e.stopPropagation()}
          >
            <boxGeometry args={args} />
          </mesh>
        );
      })}
    </group>
  );
}

function ShutterFaceOverlays({ solid, hostMaterial, pbrFor }: {
  solid: Parameters<typeof shutterFaceSurfaces>[0];
  hostMaterial: string;
  pbrFor: (name: string) => import('@lamna/types').PbrMaps | undefined;
}) {
  const surfaces = useMemo(() => shutterFaceSurfaces(solid, hostMaterial).map(face => {
    const mesh = importMeshToBufferGeometry(face.geometry);
    mesh.setAttribute('uv', new THREE.Float32BufferAttribute(face.geometry.uv, 2));
    return { ...face, mesh };
  }), [solid, hostMaterial]);
  useEffect(() => () => surfaces.forEach(face => face.mesh.dispose()), [surfaces]);
  return <>{surfaces.map(face => (
    <mesh key={face.id} geometry={face.mesh} receiveShadow material={mat(colorForMaterial(face.material),
      { roughness: 0.55, metalness: 0.04, ...stockSurface(face.material), pbr: pbrFor(face.material) })} />
  ))}</>;
}
function StackExtras({ mod, pbrFor,
  stack,
  w,
  d,
  showCounter,
  fascia = false,
  plinth = true,
  lLegMm,
}: {
  mod: Module;
  pbrFor: (name: string | undefined) => import('@lamna/types').PbrMaps | undefined;
  stack: CabinetStack;
  w: number;
  d: number;
  showCounter: boolean;
  /** Solid-box preview only. Panel meshes already include wardrobe fascias. */
  fascia?: boolean;
  /** Panel meshes already include the plinth boards. */
  plinth?: boolean;
  /** When set, the counter is two legs of an L instead of one rectangle. Millimetres. */
  lLegMm?: number;
}) {
  const skirt = mod.skirtingSpec?.material;
  const skirtMat = useMemo(() => mat(skirt ? colorForMaterial(skirt) : '#1f2937', { roughness: 0.85, ...stockSurface(skirt ?? ''), pbr: pbrFor(skirt) }), [skirt, pbrFor]);
  const top = mod.countertopSpec?.material;
  const topMat = useMemo(() => mat(top ? colorForMaterial(top) : '#d6d3d1', { roughness: 0.35, ...stockSurface(top ?? ''), pbr: pbrFor(top) }), [top, pbrFor]);
  if (stack.rule === 'as-entered' || stack.rule === 'on-tile') return null;
  const carcassH = stack.carcassMm * M;
  const skirtH = stack.skirtingMm * M;
  const counterH = stack.countertopMm * M;
  const recess = stack.skirtingRecessMm * M;
  if (stack.rule === 'includes-skirting') {
    if (!fascia || skirtH <= 0) return null;
    const y = -carcassH / 2 + skirtH / 2;
    const side = 0.018;
    const fasciaT = 0.018;
    const fw = Math.max(0.02, w - side * 2);
    return (
      <>
        <mesh position={[0, y, d / 2 - fasciaT / 2]} material={skirtMat} castShadow receiveShadow>
          <boxGeometry args={[fw, skirtH, fasciaT]} />
        </mesh>
        <mesh position={[0, y, -d / 2 + fasciaT / 2]} material={skirtMat} castShadow receiveShadow>
          <boxGeometry args={[fw, skirtH, fasciaT]} />
        </mesh>
      </>
    );
  }
  return (
    <>
      {plinth && skirtH > 0 ? (
        <mesh
          position={[0, -carcassH / 2 - skirtH / 2, -recess / 2]}
          material={skirtMat}
          castShadow
          receiveShadow
        >
          <boxGeometry args={[w, skirtH, Math.max(0.02, d - recess)]} />
        </mesh>
      ) : null}
      {showCounter && counterH > 0 && lLegMm == null ? (
        <mesh position={[0, carcassH / 2 + counterH / 2, 0]} material={topMat} castShadow receiveShadow>
          <boxGeometry args={[w, counterH, d]} />
        </mesh>
      ) : null}
      {showCounter && counterH > 0 && lLegMm != null ? (
        <>
          <mesh
            position={[0, carcassH / 2 + counterH / 2, -d / 2 + (lLegMm * M) / 2]}
            material={topMat}
            castShadow
            receiveShadow
          >
            <boxGeometry args={[w, counterH, lLegMm * M]} />
          </mesh>
          <mesh
            position={[-w / 2 + (lLegMm * M) / 2, carcassH / 2 + counterH / 2, (lLegMm * M) / 2]}
            material={topMat}
            castShadow
            receiveShadow
          >
            <boxGeometry args={[lLegMm * M, counterH, Math.max(0.02, d - lLegMm * M)]} />
          </mesh>
        </>
      ) : null}
    </>
  );
}

function TambourFront({ w, h, d }: { w: number; h: number; d: number }) {
  const slatMat = useMemo(() => mat('#e7e5e4', { roughness: 0.55 }), []);
  const slats = 8;
  const band = h / slats;
  return (
    <group>
      {Array.from({ length: slats }, (_, i) => (
        <mesh
          key={i}
          position={[0, -h / 2 + band * (i + 0.5), d / 2 + 0.006]}
          material={slatMat}
          castShadow
        >
          <boxGeometry args={[w * 0.94, band * 0.7, 0.01]} />
        </mesh>
      ))}
    </group>
  );
}

function SensysHinge({ position, sku, right }: { right: boolean; position: [number, number, number]; sku: string }) {
  const { scene } = useGLTF('/hardware/hettich-' + sku + '/hinge.glb');
  const instance = useMemo(() => scene.clone(true), [scene]);
  return <primitive object={instance} position={position} rotation={[0, 0, right ? Math.PI : 0]} dispose={null} />;
}

function SensysPlateModel({ plate }: { plate: ReturnType<typeof sensysPlatePreviews>[number] }) {
  const { scene } = useGLTF(`/hardware/hettich-${plate.sku}/plate.glb`);
  const instance = useMemo(() => scene.clone(true), [scene]);
  return <primitive object={instance} dispose={null}
    position={[plate.position[0] * M, plate.position[1] * M, plate.position[2] * M]}
    scale={[plate.right ? -1 : 1, 1, 1]} />;
}

function RunnerModel({rail}: {rail: ReturnType<typeof moduleRunnerPlacements>[number]}) {
  const {scene} = useGLTF(rail.asset);
  const instance = useMemo(() => scene.clone(true), [scene]);
  return <primitive object={instance} dispose={null} position={[rail.x*M,rail.y*M,rail.z*M]} scale={[rail.mirror?-1:1,1,1]} />;
}

function TandemLockModel({rail}: {rail: ReturnType<typeof moduleRunnerPlacements>[number]}) {
  const hand = rail.mirror || rail.asset.endsWith('/right.glb') ? 'right' : 'left';
  const {scene} = useGLTF('/hardware/blum-t51-1700/' + hand + '.glb');
  const instance = useMemo(() => scene.clone(true), [scene]);
  return <primitive object={instance} dispose={null} position={[rail.x*M,rail.y*M,rail.z*M]} />;
}

function ModuleMesh({
  roomId,
  room,
  mod,
  style,
  wardrobeInternals = [],
}: {
  roomId: string;
  room: Space;
  mod: Module;
  style?: ModuleStyle;
  wardrobeInternals?: WardrobeInternal[];
}) {
  const catalog = useCatalog();
  const exploded = useWorkspaceStore((s) => s.explodedFactor);
  const hiddenPanels = useWorkspaceStore(s => s.hiddenModulePanels);
  const interiorPreview = useWorkspaceStore(s => s.interiorPreview?.moduleId === mod.id && s.interiorPreview?.roomId === roomId);
  const slidingPreview = useWorkspaceStore(s => s.slidingPreview?.moduleId === mod.id &&
    s.slidingPreview.roomId === roomId ? s.slidingPreview : null);
  // Prefer the explicit catalogItemId stamped at placement time. Fall back to
  // a dimension/type heuristic so legacy designs (placed before catalogItemId
  // was a field) still resolve their GLBs.
  const isMassing = mod.type === 'massing';
  const catalogMatch = useMemo(() => {
    if (isMassing) return undefined;
    const items = catalog.data ?? [];
    if (mod.catalogItemId) {
      const byId = items.find((c) => c.id === mod.catalogItemId);
      if (byId) return byId;
    }
    return items.find(
      (c) =>
        c.type === mod.type &&
        c.defaultWidth === mod.width &&
        c.defaultHeight === mod.height &&
        c.defaultDepth === mod.depth
    );
  }, [catalog.data, mod.catalogItemId, mod.type, mod.width, mod.height, mod.depth, isMassing]);

  const stack = useMemo(
    () => resolveCabinetStack(mod, style, catalogMatch?.category),
    [mod, style, catalogMatch?.category]
  );
  const stacked = stack.rule !== 'as-entered';
  const rolling = /kroll/.test(mod.catalogItemId ?? '') || catalogMatch?.subCategory === 'Rolling shutter';
  const lExt = lCornerExtents(mod);
  const center = modulePlanCenter(mod);
  const showCounter =
    stack.countertopMm > 0 &&
    !(room.worktops ?? []).some(
      (wt) =>
        !wt.hidden && (wt.sourceModuleIds?.includes(mod.id) || pointInPolygon(center, wt.polygon))
    );

  const w = (lExt?.spanX ?? mod.width) * M;
  const h = mod.height * M;
  const d = (lExt?.spanY ?? mod.depth) * M;
  const isWall = mod.type === 'wall';
  const baseY = moduleCarcassCenterYMm(mod, style, catalogMatch?.category) * M;
  const pos: [number, number, number] = [center.x * M, baseY, center.y * M];
  const rot: [number, number, number] = isMassing
    ? [
        THREE.MathUtils.degToRad(mod.massingPitchDeg ?? 0),
        -((mod.orientation ?? 0) * Math.PI) / 180,
        THREE.MathUtils.degToRad(mod.massingRollDeg ?? 0),
      ]
    : [0, -((mod.orientation ?? 0) * Math.PI) / 180, 0];

  const color = colorForMaterial(mod.material || 'mdf-18');
  const orgMats = useMaterials();
  const pbrFor = useCallback(
    (name: string | undefined) =>
      name ? orgMats.data?.find((m) => m.name === name)?.pbr : undefined,
    [orgMats.data]
  );
  const bodyPbr = pbrFor(mod.material);
  const toe = !isWall && !stacked ? style?.toeKick : undefined;
  const toeEnabled = Boolean(toe && toe.enabled !== false);
  const toeH = toeEnabled ? (toe?.height ?? 100) * M : 0;
  const toeD = toeEnabled ? (toe?.depth ?? 60) * M : 0;
  const bodyH = stacked ? stack.carcassMm * M : h - toeH;
  // Style for door overlay + shutter insert bounds (matches procedural face).
  const effectiveStyle: ModuleStyle = style ?? defaultStyleForModule(mod);
  const highlightPick = useWorkspaceStore((s) =>
    s.selection.kind === 'wardrobe-internal' ? s.selection : null
  );
  const highlightInternalId =
    highlightPick &&
    highlightPick.parentId === roomId &&
    wardrobeInternals.some((w) => w.id === highlightPick.id)
      ? highlightPick.id
      : null;

  const selectedModuleId = useDesignStore((s) => s.selectedModuleId);
  const selection = useWorkspaceStore((s) => s.selection);
  const modulePartHover = useWorkspaceStore((s) => s.modulePartHover);

  const facePickId = useMemo((): CabinetFaceKey | null => {
    if (selectedModuleId !== mod.id) return null;
    if (selection.kind !== 'module-face' || selection.parentId !== roomId) return null;
    return isCabinetFaceKey(selection.id) ? selection.id : null;
  }, [selectedModuleId, mod.id, selection.kind, selection.id, selection.parentId, roomId]);

  const faceHover = useMemo((): CabinetFaceKey | null => {
    const h = modulePartHover;
    if (!h || h.moduleId !== mod.id || h.roomId !== roomId || h.part !== 'face') return null;
    return h.face;
  }, [modulePartHover, mod.id, roomId]);

  const wardrobeKit = (
    <WardrobeInsertsInModule
      inserts={wardrobeInternals}
      w={w}
      bodyH={bodyH}
      d={d}
      toeH={toeH}
      mod={mod}
      moduleStyle={effectiveStyle}
      roomId={roomId}
      highlightInternalId={highlightInternalId}
    />
  );

  /** Fallback when we cannot resolve a carcass face (e.g. GLB shell). */
  const selectThisModuleIn3d = useCallback(
    (e: ThreeEvent<MouseEvent>) => {
      e.stopPropagation();
      useDesignStore.getState().selectRoom(roomId);
      useDesignStore.getState().selectModule(mod.id);
      useWorkspaceStore.getState().select({ kind: 'module', id: mod.id, parentId: roomId });
    },
    [roomId, mod.id]
  );

  const onCarcassBoxClick = useCallback(
    (e: ThreeEvent<MouseEvent>) => {
      e.stopPropagation();
      const n = e.face?.normal;
      if (!n) return;
      const face = cabinetFaceFromBoxNormal(n);
      const ws = useWorkspaceStore.getState();
      if (ws.activeTool === 'tile' && ws.paintMaterialName) {
        applyMaterialToModuleFace(roomId, mod.id, face, ws.paintMaterialName);
      }
      useDesignStore.getState().selectRoom(roomId);
      useDesignStore.getState().selectModule(mod.id);
      useWorkspaceStore.getState().select({ kind: 'module-face', id: face, parentId: roomId });
    },
    [roomId, mod.id]
  );

  const pickExplodedFace =
    (face: CabinetFaceKey) =>
    (e: ThreeEvent<MouseEvent>) => {
      e.stopPropagation();
      useDesignStore.getState().selectRoom(roomId);
      useDesignStore.getState().selectModule(mod.id);
      useWorkspaceStore.getState().select({ kind: 'module-face', id: face, parentId: roomId });
    };

  const onToeClick = useCallback(
    (e: ThreeEvent<MouseEvent>) => {
      e.stopPropagation();
      useDesignStore.getState().selectRoom(roomId);
      useDesignStore.getState().selectModule(mod.id);
      useWorkspaceStore.getState().select({ kind: 'module-face', id: 'bottom', parentId: roomId });
    },
    [roomId, mod.id]
  );

  const bodyMaterial = useMemo(() => {
    const base = mat(color, { roughness: 0.65, metalness: 0.05, pbr: bodyPbr });
    if (!(facePickId || faceHover)) return base;
    const match = Boolean(facePickId && faceHover && facePickId === faceHover);
    return withEmissive(base, match ? 0.22 : facePickId ? 0.16 : 0.1);
  }, [color, bodyPbr, facePickId, faceHover]);

  const carcassFaceMaterials = useMemo(
    () => buildCabinetFaceMaterials(mod, color, facePickId, faceHover, pbrFor),
    [mod, color, facePickId, faceHover, pbrFor]
  );

  const usePerFaceMaterials = !mod.importMeshGeometry;

  const toeMaterial = useMemo(() => {
    const base = mat('#1f2937', { roughness: 0.85 });
    if (facePickId !== 'bottom' && faceHover !== 'bottom') return base;
    return withEmissive(base, facePickId === 'bottom' && faceHover === 'bottom' ? 0.2 : 0.12);
  }, [facePickId, faceHover]);

  const explodedMats = useMemo(() => {
    const faces: CabinetFaceKey[] = ['left', 'right', 'top', 'bottom', 'back'];
    return faces.map((face) => {
      const fc = resolveModuleFaceColor(mod, face, color);
      const base = mat(fc, { roughness: 0.65, metalness: 0.05 });
      if (facePickId !== face && faceHover !== face) return base;
      return withEmissive(base, facePickId === face ? 0.24 : 0.12);
    });
  }, [mod, color, facePickId, faceHover]);

  useEffect(
    () => () => disposeHighlightClones([bodyMaterial, toeMaterial, ...carcassFaceMaterials, ...explodedMats]),
    [bodyMaterial, toeMaterial, carcassFaceMaterials, explodedMats]
  );

  const activeTool = useWorkspaceStore((s) => s.activeTool);
  const pushPullEnabled =
    activeTool === 'massing' &&
    selectedModuleId === mod.id &&
    (selection.kind === 'module' || selection.kind === 'module-face') &&
    selection.parentId === roomId;

  const bodyMesh = useMemo(() => mod.importMeshGeometry ?? (isMassing ? customBodyMesh(mod) : undefined), [mod, isMassing]);
  const carcassGeometry = useMemo(() => {
    if (bodyMesh) {
      let g = importMeshToBufferGeometry(bodyMesh);
      if (mod.importMeshSmoothAngleDeg != null) {
        g = recomputeSmoothNormals(g, mod.importMeshSmoothAngleDeg);
      }
      return g;
    }
    return new THREE.BoxGeometry(w, bodyH, d);
  }, [bodyMesh, mod.importMeshSmoothAngleDeg, w, bodyH, d]);

  const getCarcassBaseGeometry = useCallback(() => {
    if (bodyMesh) {
      return importMeshToBufferGeometry(bodyMesh);
    }
    return new THREE.BoxGeometry(w, bodyH, d);
  }, [bodyMesh, w, bodyH, d]);

  const viewportMode = catalogModuleViewport({
    moduleType: mod.type,
    exploded,
    modelUrl: catalogMatch?.modelUrl,
    displayOnlyModel: catalogMatch?.displayOnlyModel && !interiorPreview,
    hasImportMesh: Boolean(mod.importMeshGeometry),
  });

  const compiledSolids = useMemo(() => {
    if (viewportMode !== 'panelsOf') return null;
    const solids = panelsOf(mod, DEFAULT_PANEL_KEYWORDS, {
      style,
      category: catalogMatch?.category,
    });
    if (!solids.length) return null;
    const span = Math.max(mod.width, mod.height, mod.depth);
    const layout = slidingPreview && slidingWardrobeLayout(mod, style?.revealMm);
    return solids.map(s => {
      const solid = explodePanelSolid(s, exploded, span * 0.35);
      if (!layout || !slidingPreview || solid.frontKey !== slidingPreview.frontKey) return solid;
      const { min, max } = slidingLeafTravel(layout, Number(solid.frontKey.slice(8)) - 1);
      const x = solid.origin[0] + Math.max(min, Math.min(max, slidingPreview.offsetMm));
      return { ...solid, origin: [x, solid.origin[1], solid.origin[2]] as [number, number, number] };
    });
  }, [mod, exploded, viewportMode, style, catalogMatch?.category, slidingPreview]);

  const catalogPushPull = catalogFacePushPullEnabled({
    viewportMode,
    massingTool: pushPullEnabled,
    exploded,
  });

  const mergedCatalogGeometry = useMemo(() => {
    if (!compiledSolids || !catalogPushPull) return null;
    if (mod.importMeshGeometry) {
      return importMeshToBufferGeometry(mod.importMeshGeometry);
    }
    const specs = panelSolidsToMergedBoxSpecs(compiledSolids, M);
    const geos = specs.map((s) => {
      const g = new THREE.BoxGeometry(s.sizeM[0], s.sizeM[1], s.sizeM[2]);
      g.translate(s.originM[0], s.originM[1], s.originM[2]);
      return g;
    });
    const merged = mergeGeometries(geos, false) ?? new THREE.BoxGeometry(0.01, 0.01, 0.01);
    for (const g of geos) g.dispose();
    return merged;
  }, [compiledSolids, catalogPushPull, mod.importMeshGeometry]);

  if (compiledSolids) {
    if (catalogPushPull && mergedCatalogGeometry && !interiorPreview &&
        !compiledSolids.some(s => hiddenPanels[mod.id + ':' + s.id])) {
      return (
        <group position={pos} rotation={rot}>
          <MeshPushPullBody
            geometry={mergedCatalogGeometry}
            material={mat(color, { roughness: 0.65, metalness: 0.05 })}
            position={[0, 0, 0]}
            roomId={roomId}
            mod={mod}
            pushPullEnabled
            pushPullRequireShift={!mod.importMeshGeometry}
            getBaseGeometry={() =>
              mod.importMeshGeometry
                ? importMeshToBufferGeometry(mod.importMeshGeometry)
                : mergedCatalogGeometry.clone()
            }
            onClick={selectThisModuleIn3d}
          />
          {compiledSolids.map((s) => (
            <group key={s.id} position={[s.origin[0] * M, s.origin[1] * M, s.origin[2] * M]}>
              <ShutterFaceOverlays solid={s} hostMaterial={s.material} pbrFor={pbrFor} />
            </group>
          ))}
          <StackExtras mod={mod} pbrFor={pbrFor} stack={stack} w={w} d={d} showCounter={showCounter} plinth={false} lLegMm={lExt?.leg} />
          {rolling ? <TambourFront w={w} h={bodyH} d={d} /> : null}
          {wardrobeKit}
        </group>
      );
    }
    const hinges = moduleFittingPlacements(mod.catalogAccessoryRefs, compiledSolids);
    return (
      <group position={pos} rotation={rot}>
        <Suspense fallback={null}>
          {moduleRunnerPlacements(mod.catalogAccessoryRefs,compiledSolids).map((rail,i)=>
            <group key={rail.asset+i}>
              <RunnerModel rail={rail} />
              {rail.asset.startsWith('/hardware/blum-560H') && <TandemLockModel rail={rail} />}
            </group>)}
          {hinges.map((hinge, i) => <SensysHinge key={i} right={hinge.right} sku={hinge.sku} position={[hinge.x * M, hinge.y * M, hinge.z * M]} />)}
          {sensysPlatePreviews(mod.catalogAccessoryRefs, compiledSolids, hinges).map((plate, i) =>
            <SensysPlateModel key={`plate-${i}`} plate={plate} />)}
        </Suspense>
        {compiledSolids.filter(s => !hiddenPanels[mod.id + ':' + s.id] && (!interiorPreview || !s.frontKey)).map((s) => (
          <group
            key={s.id}
            position={[s.origin[0] * M, s.origin[1] * M, s.origin[2] * M]}
            onClick={e => {
              e.stopPropagation();
              const ws = useWorkspaceStore.getState();
              if (ws.activeTool === 'tile' && ws.paintMaterialName) {
                applyMaterialToPanel(roomId, mod.id, s.id, ws.paintMaterialName);
              }
              useDesignStore.getState().selectRoom(roomId);
              useDesignStore.getState().selectModule(mod.id);
              ws.select(s.frontKey ? { kind: 'module-door-leaf', parentId: roomId, id: s.frontKey } :
                { kind: 'module-panel', parentId: roomId, id: s.id });
            }}
          >
            <mesh
              material={mat(colorForMaterial(s.material), { roughness: 0.65, metalness: 0.05, ...stockSurface(s.material), pbr: pbrFor(s.material) })}
              castShadow
              receiveShadow
              userData={{ lamnaModuleId: mod.id, lamnaRoomId: roomId }}
            >
              <boxGeometry args={[s.boxSize[0] * M, s.boxSize[1] * M, s.boxSize[2] * M]} />
              {selectedModuleId === mod.id && selection.parentId === roomId &&
                ((selection.kind === 'module-door-leaf' && selection.id === s.frontKey) ||
                  (selection.kind === 'module-panel' && selection.id === s.id)) && <Edges color="#0284c7" />}
            </mesh>
            {s.shutterFace ? <ShutterFaceOverlays solid={s} hostMaterial={s.material} pbrFor={pbrFor} /> : null}
          </group>
        ))}
        <StackExtras mod={mod} pbrFor={pbrFor} stack={stack} w={w} d={d} showCounter={showCounter} plinth={false} lLegMm={lExt?.leg} />
        {rolling && !interiorPreview ? <TambourFront w={w} h={bodyH} d={d} /> : null}
        {wardrobeKit}
      </group>
    );
  }

  if (isMassing) {
    return (
      <group position={pos} rotation={rot} onClick={selectThisModuleIn3d}>
        <mesh castShadow receiveShadow material={mat(color, { roughness: 0.55, metalness: 0.05 })}>
          <primitive object={carcassGeometry} attach="geometry" />
        </mesh>
      </group>
    );
  }

  // M6: GLB only when catalog marks displayOnlyModel. Default is panelsOf.
  if (viewportMode === 'glb' && catalogMatch?.modelUrl) {
    return (
      <group onClick={selectThisModuleIn3d}>
        <GltfCatalogModule
          url={catalogMatch.modelUrl}
          position={pos}
          rotation={rot}
          roomId={roomId}
          mod={mod}
          material={mat(color, { roughness: 0.65, metalness: 0.05 })}
        />
        <group position={pos} rotation={rot}>
          <StackExtras mod={mod} pbrFor={pbrFor} stack={stack} w={w} d={d} showCounter={showCounter} />
          {wardrobeKit}
        </group>
      </group>
    );
  }

  // Exploded view: render the cabinet as 5 separate side panels translated
  // outward by `exploded` Ã— ~0.4 m. Skip door overlay in exploded mode so
  // shop technicians can see the carcass clearly.
  if (exploded > 0 && bodyH > 0) {
    const t = (mod.thick || 18) * M;
    const off = exploded * 0.4;
    const cy = toeH / 2;
    return (
      <group position={pos} rotation={rot}>
        <mesh
          position={[-w / 2 - off, cy, 0]}
          material={explodedMats[0]!}
          castShadow
          receiveShadow
          onClick={pickExplodedFace('left')}
        >
          <boxGeometry args={[t, bodyH, d]} />
        </mesh>
        <mesh
          position={[w / 2 + off, cy, 0]}
          material={explodedMats[1]!}
          castShadow
          receiveShadow
          onClick={pickExplodedFace('right')}
        >
          <boxGeometry args={[t, bodyH, d]} />
        </mesh>
        <mesh
          position={[0, cy + bodyH / 2 + off, 0]}
          material={explodedMats[2]!}
          castShadow
          receiveShadow
          onClick={pickExplodedFace('top')}
        >
          <boxGeometry args={[w - 2 * t, t, d]} />
        </mesh>
        <mesh
          position={[0, cy - bodyH / 2 - off, 0]}
          material={explodedMats[3]!}
          castShadow
          receiveShadow
          onClick={pickExplodedFace('bottom')}
        >
          <boxGeometry args={[w - 2 * t, t, d]} />
        </mesh>
        <mesh
          position={[
            0,
            cy,
            -d / 2 - off + ((mod.backOffsetMm ?? 12) + (mod.backThickMm ?? 8) / 2) * M,
          ]}
          material={explodedMats[4]!}
          castShadow
          receiveShadow
          onClick={pickExplodedFace('back')}
        >
          <boxGeometry args={[Math.max(0.02, w - 2 * t), Math.max(0.02, bodyH - 2 * t), (mod.backThickMm ?? 8) * M]} />
        </mesh>
        <StackExtras mod={mod} pbrFor={pbrFor} stack={stack} w={w} d={d} showCounter={showCounter} fascia />
        {wardrobeKit}
      </group>
    );
  }

  return (
    <group position={pos} rotation={rot}>
      <MeshPushPullBody
        geometry={carcassGeometry}
        material={usePerFaceMaterials ? carcassFaceMaterials : bodyMaterial}
        position={[0, toeH / 2, 0]}
        roomId={roomId}
        mod={mod}
        pushPullEnabled={pushPullEnabled}
        pushPullRequireShift={!mod.importMeshGeometry}
        getBaseGeometry={getCarcassBaseGeometry}
        onClick={onCarcassBoxClick}
      />
      <JaaliCutoutMeshes mod={mod} room={room} w={w} h={h} d={d} toeH={toeH} />
      {!mod.importMeshGeometry && mod.edgeBands?.front ? (
        <EdgeBandStrips mod={mod} w={w} bodyH={bodyH} d={d} yOffset={toeH / 2} bodyColor={color} />
      ) : null}
      {toeEnabled && bodyH > 0 && (
        <mesh
          position={[0, -bodyH / 2 + toeH / 2, -toeD / 2]}
          material={toeMaterial}
          castShadow
          receiveShadow
          onClick={onToeClick}
        >
          <boxGeometry args={[w, toeH, d - toeD]} />
        </mesh>
      )}
      <group position={[0, toeH / 2, 0]}>
        {(mod.drawers ?? 0) > 0 && (mod.shelves ?? 0) > 0 ? (
          // Mixed: top band drawers, bottom doors.
          <DrawerStackOverlay
            w={w}
            h={bodyH * 0.35}
            d={d}
            yOffset={bodyH * 0.325}
            drawers={mod.drawers ?? 1}
            bodyColor={color}
          />
        ) : (mod.drawers ?? 0) > 0 ? (
          <DrawerStackOverlay
            w={w}
            h={bodyH}
            d={d}
            yOffset={0}
            drawers={mod.drawers ?? 1}
            bodyColor={color}
          />
        ) : null}
        {!rolling && ((mod.drawers ?? 0) === 0 || (mod.shelves ?? 0) > 0) ? (
          <group position={[0, (mod.drawers ?? 0) > 0 ? -bodyH * 0.175 : 0, 0]}>
            <DoorStyleOverlay
              roomId={roomId}
              moduleId={mod.id}
              w={w}
              h={(mod.drawers ?? 0) > 0 ? bodyH * 0.65 : bodyH}
              d={d}
              style={effectiveStyle}
              bodyColor={color}
            />
          </group>
        ) : null}
      </group>
      {rolling ? <TambourFront w={w} h={bodyH} d={d} /> : null}
      <StackExtras mod={mod} pbrFor={pbrFor} stack={stack} w={w} d={d} showCounter={showCounter} fascia />
      {wardrobeKit}
    </group>
  );
}

/**
 * Vertical stack of N drawer fascias on the local front (+Z) face of the body. Each band
 * gets a centred horizontal bar pull (drawer = horizontal handle) and a
 * 2 mm reveal between bands. Used by `ModuleMesh` whenever the underlying
 * `Module.drawers` is > 0 so the cabinet reads as drawers, not a slab.
 */
function DrawerStackOverlay({
  w,
  h,
  d,
  yOffset,
  drawers,
  bodyColor,
}: {
  w: number;
  h: number;
  d: number;
  yOffset: number;
  drawers: number;
  bodyColor: string;
}) {
  const reveal = 0.002;
  const front = d / 2 + 0.001;
  const bandH = (h - reveal * (drawers + 1)) / drawers;
  return (
    <group position={[0, yOffset, front]}>
      {Array.from({ length: drawers }, (_, i) => {
        // i=0 is the bottom band. Convert to local Y (centre of band).
        const yc = -h / 2 + reveal + bandH / 2 + i * (bandH + reveal);
        return (
          <group key={i} position={[0, yc, 0]}>
            <mesh material={mat(bodyColor, { roughness: 0.55, metalness: 0.04 })} castShadow>
              <boxGeometry args={[w - reveal * 2, bandH, 0.003]} />
            </mesh>
            {/* Horizontal bar pull centred near the top. */}
            <mesh position={[0, bandH / 2 - 0.05, 0.005]} material={mat('#1f2937', { roughness: 0.3, metalness: 0.6 })}>
              <boxGeometry args={[Math.min(0.18, w * 0.55), 0.012, 0.012]} />
            </mesh>
          </group>
        );
      })}
    </group>
  );
}

/**
 * Procedural door front for cabinet-like modules. Painted on the local front (+Z) face of
 * the body so it reads as a real door from the walkthrough camera. Uses
 * `style.revealMm` to inset the door panel and to draw a narrow gap around
 * each leaf. Two leaves above 800mm wide, single below.
 */
function DoorStyleOverlay({
  w,
  h,
  d,
  style,
  bodyColor,
  roomId,
  moduleId,
}: {
  w: number;
  h: number;
  d: number;
  style: ModuleStyle;
  bodyColor: string;
  roomId: string;
  moduleId: string;
}) {
  const selectedModuleId = useDesignStore((s) => s.selectedModuleId);
  const selection = useWorkspaceStore((s) => s.selection);
  const partHover = useWorkspaceStore((s) => s.modulePartHover);

  const pickedLeaf = useMemo(() => {
    if (selectedModuleId !== moduleId) return null;
    if (selection.kind !== 'module-door-leaf' || selection.parentId !== roomId) return null;
    const n = parseInt(selection.id, 10);
    return Number.isFinite(n) ? n : null;
  }, [selectedModuleId, moduleId, selection.kind, selection.id, selection.parentId, roomId]);

  const hoverLeaf = useMemo(() => {
    if (!partHover || partHover.moduleId !== moduleId || partHover.roomId !== roomId) return null;
    if (partHover.part !== 'doorLeaf') return null;
    return partHover.leafIndex;
  }, [partHover, moduleId, roomId]);

  const leafMats = useMemo(() => {
    const count = style.leaves?.length ?? (w > 0.8 ? 2 : 1);
    const panelColor = style.doorStyle === 'glass' ? '#bfdbfe' : bodyColor;
    const panelOpts: MatOpts =
      style.doorStyle === 'glass'
        ? { transparent: true, opacity: 0.55, roughness: 0.15, metalness: 0.05 }
        : { roughness: 0.55, metalness: 0.04 };
    return Array.from({ length: count }, (_, i) => {
      const base = mat(panelColor, panelOpts);
      if (pickedLeaf !== i && hoverLeaf !== i) return base;
      return withEmissive(base, pickedLeaf === i ? 0.26 : 0.12);
    });
  }, [w, style.leaves, style.doorStyle, bodyColor, pickedLeaf, hoverLeaf]);
  useEffect(() => () => disposeHighlightClones(leafMats), [leafMats]);

  const pickLeaf = useCallback(
    (leafIndex: number) => (e: ThreeEvent<MouseEvent>) => {
      e.stopPropagation();
      useDesignStore.getState().selectRoom(roomId);
      useDesignStore.getState().selectModule(moduleId);
      useWorkspaceStore.getState().select({
        kind: 'module-door-leaf',
        id: String(leafIndex),
        parentId: roomId,
      });
    },
    [roomId, moduleId]
  );

  const pickFrontFace = useCallback(
    (e: ThreeEvent<MouseEvent>) => {
      e.stopPropagation();
      useDesignStore.getState().selectRoom(roomId);
      useDesignStore.getState().selectModule(moduleId);
      useWorkspaceStore.getState().select({ kind: 'module-face', id: 'front', parentId: roomId });
    },
    [roomId, moduleId]
  );

  const reveal = (style.revealMm ?? 2) * M;
  const front = d / 2 + 0.001; // 1mm proud so we don't z-fight the body
  const leaves = style.leaves?.length ?? (w > 0.8 ? 2 : 1);
  const leafW = (w - reveal * (leaves + 1)) / leaves;
  const leafH = h - reveal * 2;
  const handleColor = '#1f2937';
  const isOpen = style.doorStyle === 'open';
  if (isOpen) {
    // Open shelving: draw a darker rectangle to suggest a recess + a single
    // mid-height shelf line.
    return (
      <group position={[0, 0, front]} onClick={pickFrontFace}>
        <mesh>
          <planeGeometry args={[w - reveal * 2, leafH]} />
          <meshStandardMaterial color="#0f172a" roughness={0.9} />
        </mesh>
        <mesh position={[0, 0, 0.001]}>
          <planeGeometry args={[w - reveal * 2, 0.005]} />
          <meshStandardMaterial color="#1f2937" />
        </mesh>
      </group>
    );
  }
  const panelColor = style.doorStyle === 'glass' ? '#bfdbfe' : bodyColor;
  const panelOpts: MatOpts =
    style.doorStyle === 'glass'
      ? { transparent: true, opacity: 0.55, roughness: 0.15, metalness: 0.05 }
      : { roughness: 0.55, metalness: 0.04 };
  return (
    <group position={[0, 0, front]}>
      {Array.from({ length: leaves }, (_, i) => {
        const x = -w / 2 + reveal + leafW / 2 + i * (leafW + reveal);
        const leaf = style.leaves?.[i];
        const isDrawer = leaf?.isDrawer === true;
        // Drawers can opt into a different front style (e.g. shaker doors
        // with slab drawer fronts).
        const effectiveDoorStyle = isDrawer && style.drawerFrontStyle ? style.drawerFrontStyle : style.doorStyle;
        const auto = i === 0 ? 'left' : i === leaves - 1 ? 'right' : 'left';
        const hingeSide = leaf?.hingeSide && leaf.hingeSide !== 'auto' ? leaf.hingeSide : auto;
        const panelMat = leafMats[i] ?? mat(panelColor, panelOpts);
        return (
          <group key={i} position={[x, 0, 0]} onClick={pickLeaf(i)}>
            {/* Leaf face */}
            <mesh material={panelMat} castShadow>
              <boxGeometry args={[leafW, leafH, 0.003]} />
            </mesh>
            {effectiveDoorStyle === 'shaker' && !isDrawer && (
              <mesh position={[0, 0, 0.0021]}>
                <ringGeometry
                  args={[
                    Math.min(leafW, leafH) * 0.4,
                    Math.min(leafW, leafH) * 0.42,
                    32,
                  ]}
                />
                <meshStandardMaterial color="#e2e8f0" />
              </mesh>
            )}
            {effectiveDoorStyle === 'raised' && !isDrawer && (
              <mesh position={[0, 0, 0.0035]}>
                <boxGeometry args={[leafW * 0.78, leafH * 0.86, 0.003]} />
                <meshStandardMaterial color={panelColor} roughness={0.4} />
              </mesh>
            )}
            <PullMesh
              leafW={leafW}
              leafH={leafH}
              hingeSide={hingeSide}
              isDrawer={isDrawer}
              pull={leaf?.pull ?? style.pull}
              fallbackZ={Math.min(leafH / 2 - 0.05, 1.0 - h / 2)}
              color={handleColor}
            />
          </group>
        );
      })}
    </group>
  );
}

/**
 * Renders the cabinet hardware (bar pull, knob, edge pull, integrated
 * tab) on the front of a leaf. Position is derived from `pull.placement`
 * combined with the leaf's hinge side / drawer flag so a drawer always
 * gets a centred horizontal bar while a door gets one on the swing edge.
 */
function PullMesh({
  leafW,
  leafH,
  hingeSide,
  isDrawer,
  pull,
  fallbackZ,
  color,
}: {
  leafW: number;
  leafH: number;
  hingeSide: 'left' | 'right' | 'top' | 'bottom';
  isDrawer: boolean;
  pull?: import('@lamna/types').ModuleStyle['pull'];
  fallbackZ: number;
  color: string;
}) {
  const kind = pull?.kind ?? 'bar';
  if (kind === 'none') return null;
  const finish = pull?.finish ?? 'satin';
  const finishMat: MatOpts =
    finish === 'matte'
      ? { roughness: 0.7, metalness: 0.1 }
      : finish === 'polished'
      ? { roughness: 0.15, metalness: 0.85 }
      : finish === 'black'
      ? { roughness: 0.45, metalness: 0.4 }
      : finish === 'brass'
      ? { roughness: 0.3, metalness: 0.85 }
      : { roughness: 0.3, metalness: 0.6 };
  const finishColor =
    finish === 'black'
      ? '#0b0b0d'
      : finish === 'brass'
      ? '#c5a572'
      : finish === 'polished'
      ? '#e2e8f0'
      : color;
  const lengthM = Math.min(((pull?.size ?? 128) / 1000), Math.min(leafW, leafH) - 0.04);
  const width = 0.012;
  const proud = 0.012;
  const position = pull?.position ?? (isDrawer ? 'top' : 'side');
  const margin = 0.06;
  const yForPosition =
    position === 'top'
      ? leafH / 2 - margin
      : position === 'bottom'
        ? -leafH / 2 + margin
        : position === 'side'
          ? fallbackZ
          : 0;
  // Drawer: centred horizontal bar near the top.
  if (isDrawer) {
    if (kind === 'knob') {
      return (
        <mesh position={[0, yForPosition, 0.006]} material={mat(finishColor, finishMat)}>
          <sphereGeometry args={[0.014, 16, 16]} />
        </mesh>
      );
    }
    if (kind === 'finger' || kind === 'recessed') {
      return (
        <mesh position={[0, leafH / 2 - 0.005, 0.005]} material={mat(finishColor, finishMat)}>
          <boxGeometry args={[lengthM, 0.014, 0.008]} />
        </mesh>
      );
    }
    return (
      <mesh position={[0, yForPosition, 0.004]} material={mat(finishColor, finishMat)}>
        <boxGeometry args={[lengthM, width, proud]} />
      </mesh>
    );
  }
  // Door: pull on the swing edge (opposite hinge), 1m above floor or fallbackZ.
  const edgeX = hingeSide === 'left' ? leafW / 2 - 0.025 : -leafW / 2 + 0.025;
  if (kind === 'knob') {
    return (
      <mesh position={[edgeX, yForPosition, 0.006]} material={mat(finishColor, finishMat)}>
        <sphereGeometry args={[0.014, 16, 16]} />
      </mesh>
    );
  }
  if (kind === 'finger' || kind === 'recessed') {
    return (
      <mesh
        position={[hingeSide === 'left' ? leafW / 2 - 0.005 : -leafW / 2 + 0.005, 0, 0.005]}
        material={mat(finishColor, finishMat)}
      >
        <boxGeometry args={[0.014, lengthM, 0.008]} />
      </mesh>
    );
  }
  // Bar: vertical on the swing edge.
  return (
    <mesh position={[edgeX, yForPosition, 0.004]} material={mat(finishColor, finishMat)}>
      <boxGeometry args={[width, lengthM, proud]} />
    </mesh>
  );
}

interface WallSegment {
  wallId: string;
  position: [number, number, number];
  rotation: [number, number, number];
  size: [number, number, number];
}
interface OpeningFrame {
  kind: 'door' | 'window';
  /** Source door/window id â€” used for layer-visibility filtering. */
  id: string;
  /** Host wall id â€” opening is hidden when its wall is. */
  wallId: string;
  position: [number, number, number];
  rotation: [number, number, number];
  size: [number, number, number];
}

function buildWallSegments(room: Space): WallSegment[] {
  return room.walls.flatMap(wall => wallSolids(wall, room.doors ?? [], room.windows ?? []).map(s => {
    const yaw = s.angleDeg * Math.PI / 180;
    return {
      wallId: s.wallId,
      position: [(s.x + Math.cos(yaw) * s.length / 2) * M, (s.bottom + s.height / 2) * M,
        (s.z + Math.sin(yaw) * s.length / 2) * M] as [number, number, number],
      rotation: [0, -yaw, 0] as [number, number, number],
      size: [s.length * M, s.height * M, s.thickness * M] as [number, number, number],
    };
  }));
}

/**
 * One wall slice between distances `startMm` and `startMm+widthMm` along the
 * wall (chord for straight walls, arc length for arc walls). The box length
 * follows the chord between the two endpoints so curved walls read as a
 * faceted strip in 3D.
 */
function buildWallSliceAlong(
  wall: Wall,
  startMm: number,
  widthMm: number,
  baseYMm: number,
  heightMm: number,
  thickMm: number
): WallSegment {
  const midDist = startMm + widthMm / 2;
  const pMid = wallPointAtDistance(wall, midDist);
  const p0 = wallPointAtDistance(wall, startMm);
  const p1 = wallPointAtDistance(wall, startMm + widthMm);
  const chord = Math.hypot(p1.x - p0.x, p1.y - p0.y);
  const boxWidth = Math.max(chord, 1);
  const angle = -pMid.tangent;
  return {
    wallId: wall.id,
    position: [pMid.x * M, (baseYMm + heightMm / 2) * M, pMid.y * M],
    rotation: [0, angle, 0],
    size: [boxWidth * M, heightMm * M, thickMm * M],
  };
}

function buildOpeningFrames(room: Space): OpeningFrame[] {
  const frames: OpeningFrame[] = [];
  for (const door of room.doors ?? []) {
    if (door.hidden) continue;
    const wall = room.walls.find((w) => w.id === door.wallId);
    if (!wall || wall.hidden) continue;
    frames.push({ ...buildOpeningFrame('door', wall, door, door.position, door.width, 0, door.height), id: door.id, wallId: wall.id });
  }
  for (const win of room.windows ?? []) {
    if (win.hidden) continue;
    const wall = room.walls.find((w) => w.id === win.wallId);
    if (!wall || wall.hidden) continue;
    frames.push({ ...buildOpeningFrame('window', wall, win, win.position, win.width, win.sillHeight ?? 900, win.height), id: win.id, wallId: wall.id });
  }
  return frames;
}

function buildOpeningFrame(
  kind: 'door' | 'window',
  wall: Wall,
  _opening: Door | WindowOpening,
  startMm: number,
  widthMm: number,
  baseYMm: number,
  heightMm: number
): Omit<OpeningFrame, 'id' | 'wallId'> {
  const midDist = startMm + widthMm / 2;
  const pt = wallPointAtDistance(wall, midDist);
  const angle = -pt.tangent;
  const thick = kind === 'door' ? Math.max(40, wall.thickness * 0.4) : Math.max(20, wall.thickness * 0.2);
  return {
    kind,
    position: [pt.x * M, (baseYMm + heightMm / 2) * M, pt.y * M],
    rotation: [0, angle, 0],
    size: [widthMm * M, heightMm * M, thick * M],
  };
}

/**
 * Renders the 3D push/pull gizmo on the currently-selected module of the
 * given room â€” but only while the workspace's `massing` tool is active.
 * Lives as a sibling to the `ModuleMesh` list so face handles render on
 * top of the cabinet skin.
 */
function MassingGizmoLayer({ room }: { room: Space }) {
  const tool = useWorkspaceStore((s) => s.activeTool);
  const selectedModuleId = useDesignStore((s) => s.selectedModuleId);
  const selectedRoomId = useDesignStore((s) => s.selectedRoomId);
  if (tool !== 'massing') return null;
  if (!selectedModuleId || selectedRoomId !== room.id) return null;
  const mod = room.modules.find((m) => m.id === selectedModuleId);
  if (!mod) return null;
  // Once CSG mesh edits exist, parametric gizmo pads no longer match the shell â€”
  // face-drag push/pull on the mesh body takes over (massing tool, key B).
  if (mod.importMeshGeometry) return null;
  return <MassingGizmo roomId={room.id} mod={mod} />;
}

/**
 * KW-snapped W/H/D grips on selected parametric cabinets (SketchUp Live Components parity).
 */
function ParametricDimGizmoLayer({ room }: { room: Space }) {
  const tool = useWorkspaceStore((s) => s.activeTool);
  const selectedModuleId = useDesignStore((s) => s.selectedModuleId);
  const selectedRoomId = useDesignStore((s) => s.selectedRoomId);
  const interior = useWorkspaceStore(s => s.interiorPreview);
  if (interior?.roomId === room.id && interior.moduleId === selectedModuleId) return null;
  if (tool !== 'select' && tool !== 'move' && tool !== 'scale') return null;
  if (!selectedModuleId || selectedRoomId !== room.id) return null;
  const mod = room.modules.find((m) => m.id === selectedModuleId);
  if (!mod || mod.hidden) return null;
  if (mod.type === 'massing' || mod.importMeshGeometry) return null;
  return <ParametricDimGizmo roomId={room.id} mod={mod} />;
}

/**
 * Y-rotate / XZ-translate gizmo on the selected module (rotate + move tools
 * in 3D). Undo tracking pauses during drag so one zundo step records on
 * release; move commits route through `placeModule` for collision + snap.
 */
function ModuleTransformGizmo({
  roomId,
  mod,
  room,
  mode,
}: {
  roomId: string;
  mod: Module;
  room: Space;
  mode: 'rotate' | 'translate';
}) {
  // Callback-ref state (not useRef) so TransformControls re-renders and
  // attaches once the proxy mesh actually exists.
  const [mesh, setMesh] = useState<THREE.Mesh | null>(null);
  const updateModule = useDesignStore((s) => s.updateModule);
  const setGizmoDragging = useWorkspaceStore((s) => s.setGizmoDragging);
  const axisLock = useWorkspaceStore((s) => s.infer3dAxisLock);
  const w = mod.width * M;
  const h = mod.height * M;
  const d = mod.depth * M;
  const baseY = moduleCarcassCenterYMm(mod) * M;
  const center = modulePlanCenter(mod);
  const pos: [number, number, number] = [center.x * M, baseY, center.y * M];

  // Resume temporal tracking if the component unmounts mid-drag (tool
  // switch / selection change), otherwise undo history stays paused.
  useEffect(() => {
    return () => {
      temporalStore.getState().resume();
      useWorkspaceStore.getState().setGizmoDragging(false);
    };
  }, []);

  const readRotationDeg = () => {
    if (!mesh) return mod.orientation ?? 0;
    const deg = Math.round(-THREE.MathUtils.radToDeg(mesh.rotation.y));
    return ((deg % 360) + 360) % 360;
  };

  const readPositionMm = () => {
    if (!mesh) return { x: mod.x, y: mod.y };
    return {
      x: mod.x + mesh.position.x / M - center.x,
      y: mod.y + mesh.position.z / M - center.y,
    };
  };

  const applyLive = () => {
    if (mode === 'rotate') {
      updateModule(roomId, mod.id, { orientation: readRotationDeg() });
    } else {
      const p = readPositionMm();
      updateModule(roomId, mod.id, { x: Math.round(p.x), y: Math.round(p.y) });
    }
  };

  const commit = () => {
    temporalStore.getState().resume();
    if (mode === 'rotate') {
      updateModule(roomId, mod.id, { orientation: readRotationDeg() });
    } else {
      const p = readPositionMm();
      const placed = placeModule({
        desired: { x: p.x, y: p.y },
        width: mod.width,
        depth: mod.depth,
        orientation: mod.orientation,
        room,
        ignoreId: mod.id,
      });
      updateModule(roomId, mod.id, {
        x: placed.x,
        y: placed.y,
        ...placementWarningsField(placed),
      });
    }
    setGizmoDragging(false);
  };

  const showX = mode === 'translate' && axisLock !== 'z' && axisLock !== 'y';
  const showY = mode === 'rotate' || (mode === 'translate' && axisLock !== 'x' && axisLock !== 'z');
  const showZ = mode === 'translate' && axisLock !== 'x' && axisLock !== 'y';

  return (
    <>
      <mesh ref={setMesh} position={pos} rotation={[0, -((mod.orientation ?? 0) * Math.PI) / 180, 0]}>
        <boxGeometry args={[Math.max(w, 0.05), Math.max(h, 0.05), Math.max(d, 0.05)]} />
        <meshBasicMaterial visible={false} />
      </mesh>
      {mesh ? (
        <TransformControls
          // drei's prop type expects Object3D from its own three types â€”
          // Mesh is an Object3D; the cast bridges duplicate type identities.
          object={mesh as unknown as THREE.Object3D}
          mode={mode}
          showX={showX}
          showY={showY}
          showZ={showZ}
          onMouseDown={() => {
            // Pause undo tracking â€” live drag updates must not create one
            // zundo step per frame. A single step records on release.
            temporalStore.getState().pause();
            setGizmoDragging(true);
          }}
          onMouseUp={commit}
          onObjectChange={applyLive}
        />
      ) : null}
    </>
  );
}

function TransformGizmoLayer({ room }: { room: Space }) {
  const tool = useWorkspaceStore((s) => s.activeTool);
  const selectedModuleId = useDesignStore((s) => s.selectedModuleId);
  const selectedRoomId = useDesignStore((s) => s.selectedRoomId);
  const selection = useWorkspaceStore((s) => s.selection);

  // Scale stays parametric â€” explain instead of distorting carcass geometry.
  useEffect(() => {
    if (tool === 'scale' && selectedModuleId && selectedRoomId === room.id) {
      toast.message('Catalog modules are parametric â€” edit W/H/D in Entity Info (Inspector).', {
        id: 'scale-parametric-hint',
      });
    }
  }, [tool, selectedModuleId, selectedRoomId, room.id]);

  if (tool !== 'rotate' && tool !== 'move') return null;

  if (
    selection.kind === 'sweep-solid' &&
    selection.parentId === room.id &&
    selection.id
  ) {
    const sw = room.sweepSolids?.find((s) => s.id === selection.id);
    if (sw) {
      return (
        <SweepTransformGizmo roomId={room.id} sweep={sw} mode={tool === 'rotate' ? 'rotate' : 'translate'} />
      );
    }
  }

  if (!selectedModuleId || selectedRoomId !== room.id) return null;
  const mod = room.modules.find((m) => m.id === selectedModuleId);
  if (!mod) return null;
  return (
    <ModuleTransformGizmo
      roomId={room.id}
      mod={mod}
      room={room}
      mode={tool === 'rotate' ? 'rotate' : 'translate'}
    />
  );
}

function SweepTransformGizmo({
  roomId,
  sweep,
  mode,
}: {
  roomId: string;
  sweep: SweepSolid;
  mode: 'rotate' | 'translate';
}) {
  const [mesh, setMesh] = useState<THREE.Mesh | null>(null);
  const updateSweepSolid = useDesignStore((s) => s.updateSweepSolid);
  const setGizmoDragging = useWorkspaceStore((s) => s.setGizmoDragging);
  const axisLock = useWorkspaceStore((s) => s.infer3dAxisLock);
  const dragStart = useRef({ ox: 0, oy: 0, mx: 0, mz: 0 });
  const cx = (sweep.path[0]?.x ?? 0) + (sweep.offsetX ?? 0);
  const cz = (sweep.path[0]?.y ?? 0) + (sweep.offsetY ?? 0);
  const cy = (sweep.elevation ?? 0) * M;
  const pos: [number, number, number] = [cx * M, cy + 0.3, cz * M];

  useEffect(() => {
    return () => {
      temporalStore.getState().resume();
      useWorkspaceStore.getState().setGizmoDragging(false);
    };
  }, []);

  const applyLive = () => {
    if (!mesh) return;
    if (mode === 'rotate') {
      const deg = Math.round(THREE.MathUtils.radToDeg(mesh.rotation.y));
      updateSweepSolid(roomId, sweep.id, { rotationDeg: ((deg % 360) + 360) % 360 });
      return;
    }
    const dx = mesh.position.x / M - dragStart.current.mx;
    const dz = mesh.position.z / M - dragStart.current.mz;
    updateSweepSolid(roomId, sweep.id, {
      offsetX: dragStart.current.ox + dx,
      offsetY: dragStart.current.oy + dz,
    });
  };

  const commit = () => {
    temporalStore.getState().resume();
    applyLive();
    setGizmoDragging(false);
  };

  const showX = mode === 'translate' && axisLock !== 'z' && axisLock !== 'y';
  const showY = mode === 'rotate' || (mode === 'translate' && axisLock !== 'x' && axisLock !== 'z');
  const showZ = mode === 'translate' && axisLock !== 'x' && axisLock !== 'y';

  return (
    <>
      <mesh ref={setMesh} position={pos} rotation={[0, ((sweep.rotationDeg ?? 0) * Math.PI) / 180, 0]}>
        <boxGeometry args={[0.2, 0.2, 0.2]} />
        <meshBasicMaterial visible={false} />
      </mesh>
      {mesh ? (
        <TransformControls
          object={mesh as unknown as THREE.Object3D}
          mode={mode}
          showX={showX}
          showY={showY}
          showZ={showZ}
          onMouseDown={() => {
            dragStart.current = {
              ox: sweep.offsetX ?? 0,
              oy: sweep.offsetY ?? 0,
              mx: cx,
              mz: cz,
            };
            temporalStore.getState().pause();
            setGizmoDragging(true);
          }}
          onMouseUp={commit}
          onObjectChange={applyLive}
        />
      ) : null}
    </>
  );
}
