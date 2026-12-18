import { designApi } from '../../lib/api';
import { getCataloguePhotoRevision, insetFramedSwatch, parseSwatchSpanMm, readSwatchPhoto,
  subscribeToCataloguePhotoChanges } from '../../lib/swatchPhoto';
import { groupWorktopEdgeMaterial, worktopGeometry } from '../../lib/worktopGeometry';
import { roomStructureBoxes, ROOM_STRUCTURE_COLOR, walnutVeneerFinish } from '@lamna/parametric';
import { longGrainOakFrontRoughness, longGrainOakFrontScan, oakFrontMapping, oakFrontMetreUvs, oakFrontRoughness, oakFrontScan, type OakFrontMapping } from '../../lib/oakFrontAppearance';
import { smokedWalnutVeneerScan, walnutVeneerMapping, walnutVeneerMetreUvs, walnutVeneerScan } from '../../lib/walnutVeneerAppearance';
import { readIesPhotometry, typeCIntensitySampler, type IesPhotometry } from '../../lib/iesPhotometry';
import { useQuery } from '@tanstack/react-query';
import type { GLTF } from 'three/examples/jsm/loaders/GLTFLoader.js';
import { HDRLoader } from 'three/addons/loaders/HDRLoader.js';
import { RoundedBoxGeometry as PanelRoundoverGeometry } from 'three/addons/geometries/RoundedBoxGeometry.js';
import { RectAreaLightUniformsLib } from 'three/addons/lights/RectAreaLightUniformsLib.js';
import { useOptionalDesignId } from '../workspace/dock/DesignContext';
import { useAuthStore } from '../../stores/auth.store';
import type React from 'react';
import { architecturalHeadOutput, architecturalLightGeometry, architecturalLightTarget, cabinetFrontEdgeRadius, cabinetPresetRecess, cabinetPullLength, cabinetPullParts, fixtureBeamDegrees, moduleFittingPlacements, moduleRunnerPlacements, rectangularLightFrame, sensysPlatePreviews, spotBeamOptics, symmetricFixtureBeam, wallWashSetbackMm, type CabinetPullPart, type ShutterRouterBit } from '@lamna/parametric';
import { CABINET_GLASS_FILM_IOR, cabinetGlassParts, DEFAULT_CABINET_GLASS_ROUGHNESS, isCabinetGlassShelf, reededGlassMesh } from '@lamna/parametric';
import { RoomTapeMeasure } from './RoomTapeMeasure';
import { PreviewEnvironment, type PreviewLightReadiness } from './PreviewEnvironment';
import { ViewportMirrorBudget, ViewportMirrorPane } from './ViewportMirror';
import { Component, Fragment, Suspense, useCallback, useEffect, useMemo, useRef, useState, useSyncExternalStore } from 'react';
import { Canvas, invalidate, useFrame, useThree, type ThreeEvent } from '@react-three/fiber';
import {
  useGLTF,
  OrbitControls,
  RoundedBox,
  RoundedBoxGeometry,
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
import { useDesignStore } from '../../stores/design.store';
import { placeModule, placementWarningsField } from '../../lib/modulePlacement';
import { ensureThreeMeshBVH } from '../../lib/threeBvh';
import { pickCentreSurface, registerBeamImpact, registerSurfaceTarget, spotBeamImpact } from '../../lib/previewSurfaceTarget';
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
  registerStillFramingCapture,
  registerPresentationCameraApply,
  applyPresentationCameraNow,
  notifyPresentationFitDone,
  trackViewportMaterialTexture,
  type StillPreviewBackdrop,
} from '../../lib/previewViewportSnapshot';
import { STILL_PREVIEW_SIZE, stillFramingCamera } from '../../lib/viewportBlenderCamera';
import {
  applyFitPerspectiveCamera,
  applyFurnishedRoomCamera,
  applyInteriorPresentationCamera,
  applyWalkthroughCamera,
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
import { routedShutterGeometry } from '../../lib/routedShutterGeometry';
import { addCatalogueMetreUvs, estimatedCatalogueSpan, setCatalogueMetreTransform, setCatalogueMirrorSampling } from '../../lib/cataloguePanelPreview';
import { oakFloorMaterial } from '../../lib/oakFloorMaterial';
import { ceramicFloorMaterial } from '../../lib/ceramicFloorMaterial';
import { curtainViewportOpacity, curtainViewportSheet, curtainWeaveUv } from '../../lib/curtainViewport';
import { addFurnitureBrushTangents, addHorizontalFurnitureBrushTangents, furnitureBrush } from '../../lib/furnitureBrush';
import { applyCurtainWeave } from '../../lib/curtainWeaveShader';
import { metreBumpNormal } from '../../lib/metreBumpShader';
import weaveTone from '../../../../server/scripts/surfaces/weave-tone.png?url';
import weaveRoughness from '../../../../server/scripts/surfaces/weave-roughness.png?url';
import ceramicTone from '../../../../server/scripts/surfaces/ceramic-tone.png?url';
import ceramicRoughness from '../../../../server/scripts/surfaces/ceramic-roughness.png?url';
import travertineHeight from '../../../../server/scripts/surfaces/travertine-recovered-height.png?url';
import { snapWardrobeOffsetMm } from '../../lib/wardrobeUvSnap';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import { MeshPushPullBody } from './MeshPushPullBody';
import { importMeshToBufferGeometry } from '../../lib/meshPushPull';
import { QaSceneProbe } from '../../qa/QaSceneProbe';
import { recomputeSmoothNormals } from '../../lib/meshEdit';
import { applyMaterialToInsert, applyMaterialToModule, applyMaterialToModuleFace, applyMaterialToPanel } from '../../lib/facePaint';
import { Sketch3DLayer, Sketch3DToolbar } from './Sketch3DLayer';
import { SceneInfer3dLayer } from './SceneInfer3dLayer';
import { Sweep3DLayer } from './Sweep3DLayer';
import { useLayerVisibility } from '../../hooks/useLayerVisibility';
import { useCatalog } from '../../hooks/useCatalog';
import { useDesignMaterials, useMaterials } from '../../hooks/useMaterials';
import { isCoveLightId } from '../../lib/falseCeilingOps';
import type {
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
  wallJointChords,
  isLegacyFullRoomBoardLayout,
  visibleFloorTileRegions,
  type FloorTileRegion,
  openingArchMasonry,
  openingTrim,
  type WindowProfileGeometry,
  roomSkirting,
  roomServicePointPlates,
  fillerDisplayBox,
  scribedFillerDisplayMesh,
  openingInfill,
  doorPresentationParts,
  supportsClearWardrobeShelf,
  wardrobeBoard,
  wardrobeRail,
  wardrobeRailFinish,
  wardrobeLedStrip,
  modulePlanCenter,
  colorForMaterialName as colorForMaterial,
  floorFinishFallbackColor,
  floorFinishRoughness,
  floorTileRoughnessBand,
  stockSurface,
  cabinetPanelSurface,
  edgeBandStockSurface,
  cabinetRoughnessMapRange,
  worktopRenderRoughness,
  worktopMarbleTexture,
  worktopDefaultRepeatMm,
  wallPaintRoughness,
  wallPlasterVariationPercent,
  shutterFaceSurfaces,
  laminateSampleUv,
  panelPhotoAnchor,
  buildRoof,
  catalogCandelaRatio,
  computeLuxGrid,
  computeStair,
  stairMonoStringerDropMm,
  stairTreadFront,
  panelInnerFace,
  panelEdgeBandSurface,
  panelFinishKey,
  type PanelSolid,
  bedLinenMesh, curtainLinenMesh,
  drapedLinenMesh,
  type FurniturePart,
  type BedLinen,
  catalogFurnitureParts,
  furnitureModelUrl,
  isFloorDrapeThrowModel,
  isLowerFoldDuvetModel,
  supplierUpholstery,
  supplierThrowUpholstery,
  supplierTabletopVarnish,
  supportsCeramicGlaze,
  CERAMIC_GLAZE,
  furnitureModelFit,
  supplierLampOptics,
  luxRampColor,
  renderSweepMesh,
  sweepFinishAppearance,
  sunDirection,
  wallSolidChords,
  wallFinishSlices,
  type WallFinishSlice,
  wardrobeLedStripsAsLightFixtures,
  explodePanelSolid,
  slidingLeafTravel,
  slidingWardrobeLayout,
  customBodyMesh,
  customBodyCornerUvMetres,
  customBodySmoothAngle,
  customBodyStockVeneer,
  customBodyVeneerUvMetres,
  supportsMassingFinishRepeat,
  linkedMassingWorktop,
  orientedCustomBodyMesh,
  projectMassingWorktopFinish,
  lCornerExtents,
  panelsOf,
  cabinetPresentationPanels,
  resolveCabinetStack,
  productionRoom,
  moduleCarcassCenterYMm,
  displayWorktopTopZ,
  pointInPolygon,
  worktopReplacesAutomaticTop,
  automaticWorktopForDisplay,
  DEFAULT_PANEL_KEYWORDS,
  type CabinetStack,
  tileJointOrigin,
  patternedFloorTiles,
  falseCeilingHeightMm, ceilingCoveEdges, resolveCeilingDownlights, COVE_LIGHT_ID_PREFIX, hasManagedCeilingCove,
  canUseConcealedCove, CONCEALED_COVE_GEOMETRY,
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

function trackPanelPhotoCrop(geometries: THREE.BufferGeometry[], solid: PanelSolid, outer?: THREE.Texture,
  inner?: THREE.Texture, innerFace?: number, tapeFaces?: readonly number[]) {
  if (!geometries.length || (!outer && !inner)) return;
  let active = true;
  const span = (tex?: THREE.Texture) => tex?.image instanceof HTMLCanvasElement
    ? photoSpans.get(tex.image) ?? estimatedCatalogueSpan(tex.image.width, tex.image.height) : undefined;
  const apply = () => {
    if (!active) return;
    const crop = { sizeMm: solid.boxSize, anchor: panelPhotoAnchor(solid.id), innerFace, outer: span(outer), inner: span(inner), tapeFaces };
    for (const geometry of geometries) addCatalogueMetreUvs(geometry, crop);
    invalidate();
  };
  const pending = [...new Set([outer, inner])].flatMap(t => t && !t.image ? swatchLoads.get(t) ?? [] : []);
  if (pending.length) trackViewportMaterialTexture(Promise.all(pending).then(apply));
  else apply();
  return () => { active = false; };
}

function MappedPanelBox({ solid, sample, bands, preset, edgeRadius }: { solid: PanelSolid; sample?: import('@lamna/types').PanelSample;
  bands?: import('@lamna/types').ProjectSettings['bands']; preset?: ShutterRouterBit; edgeRadius?: number }) {
  const taped = useMemo(() => {
    const edge = panelEdgeBandSurface(solid);
    return edge && bands?.some(b => b.code === edge.code) ? edge.faces : [];
  }, [solid, bands]);
  const geometry = useMemo(() => {
    const [w,h,d] = solid.boxSize;
    const inner = panelInnerFace(solid.role, solid.boxSize);
    const routed = (solid.shutterFace || preset) && routedShutterGeometry(solid, sample, taped, preset, edgeRadius);
    const catalogue = solid.panelMaterials?.outer?.id || solid.panelMaterials?.inner?.id;
    const withPhotoUvs = (g: THREE.BufferGeometry) => catalogue || taped.length
      ? addCatalogueMetreUvs(g, { sizeMm: solid.boxSize, anchor: panelPhotoAnchor(solid.id), tapeFaces: taped }) : g;
    if (routed) return withPhotoUvs(routed);
    const g = edgeRadius === undefined ? new THREE.BoxGeometry(w*M, h*M, d*M)
      : new PanelRoundoverGeometry(w*M, h*M, d*M, 3, edgeRadius*M);
    const uv = g.getAttribute('uv');
    for (let face = 0; face < 6; face++) {
      const mapping = face === inner ? sample?.inner : sample?.outer;
      if (!mapping || taped.includes(face)) continue;
      const width = face < 2 ? d : w;
      const height = face === 2 || face === 3 ? d : h;
      const start = edgeRadius === undefined ? face*4 : g.groups[face]!.start;
      const count = edgeRadius === undefined ? 4 : g.groups[face]!.count;
      for (let i = start; i < start+count; i++) {
        uv.setXY(i, ...laminateSampleUv((uv.getX(i)-.5)*width, (uv.getY(i)-.5)*height, mapping));
      }
    }
    return withPhotoUvs(g);
  }, [solid, sample, taped, preset, edgeRadius]);
  useEffect(() => {
    const outerId = solid.panelMaterials?.outer?.id ?? (solid.localMaterialId ? undefined : solid.panelMaterials?.inner?.id);
    if (!outerId) return;
    const innerFace = panelInnerFace(solid.role, solid.boxSize);
    const outer = sample?.outer ? undefined : catalogueSwatch(outerId);
    const inner = innerFace === undefined || sample?.inner ? undefined : catalogueSwatch(solid.panelMaterials?.inner?.id ?? outerId);
    return trackPanelPhotoCrop([geometry], solid, outer, inner, innerFace, taped);
  }, [geometry, solid, sample, taped]);
  useEffect(() => () => geometry.dispose(), [geometry]);
  return <primitive object={geometry} attach="geometry" />;
}

type CabinetSurfaceMaps = Pick<import('@lamna/types').Material, 'cabinetRoughness' | 'cabinetNormal' | 'cabinetMetalness'>;

function panelSurfaceMaterials(s: PanelSolid, pbrFor: (name: string, localId?: string) => import('@lamna/types').PbrMaps | undefined,
  sheen?: NonNullable<import('@lamna/types').Module['panelSheen']>[string],
  bands?: import('@lamna/types').ProjectSettings['bands'], sample?: import('@lamna/types').PanelSample,
  cabinetMaps?: CabinetSurfaceMaps, hasPreset = false, verticalOakGrain = false, backPanelInnerTint?: string) {
  const finish = (name: string, laminateMasterId?: number, surface?: import('@lamna/types').PanelSheen,
    custom?: import('@lamna/types').LaminateSample, maps?: CabinetSurfaceMaps, localId?: string, baseColorFilter?: string) => {
    const pbr = laminateMasterId ? undefined : pbrFor(name, localId);
    const oak = oakFrontMapping(s.role, name, laminateMasterId, pbr, !!custom, verticalOakGrain);
    const walnutTone = !hasPreset && !laminateMasterId && !pbr?.albedo ? walnutVeneerFinish(name) : undefined;
    const walnut = walnutTone ? walnutVeneerMapping(s.boxSize, !!custom) : undefined;
    const front = s.role === 'shutter' || s.role === 'drawer-front';
    const appearance = cabinetPanelSurface(name, surface, laminateMasterId, front && !localId && !pbr);
    const roughnessRange = !laminateMasterId && maps?.cabinetRoughness && surface && appearance
      ? cabinetRoughnessMapRange(appearance.roughness) : undefined;
    return mat(colorForMaterial(name, laminateMasterId), {
      roughness: oak ? .45 : .65, metalness: oak ? 0 : .05,
      ...appearance, pbr, laminateMasterId, oakFront: oak, walnutVeneer: walnut, smokedWalnut: walnutTone === 'smoked',
      baseColorFilter,
      catalogueMetres: !!laminateMasterId && !custom,
      catalogueMirror: custom?.wrap === 'mirror',
      ...(!laminateMasterId && maps),
      cabinetRoughnessRange: roughnessRange,
      centerMappedRoughness: roughnessRange !== undefined,
    });
  };
  const outerId = s.panelMaterials?.outer?.id ?? (s.localMaterialId ? undefined : s.panelMaterials?.inner?.id);
  const outerMaps = s.localMaterialId || s.role === 'shutter' || s.role === 'drawer-front' ? cabinetMaps : undefined;
  const outer = finish(s.material, outerId, sheen?.outer, sample?.outer,
    outerMaps, s.localMaterialId);
  const inner = s.panelMaterials?.inner;
  const index = panelInnerFace(s.role, s.boxSize);
  const edge = panelEdgeBandSurface(s);
  const band = edge && bands?.find(item => item.code === edge.code);
  const hasLocalMaps = !!(outerMaps?.cabinetNormal || outerMaps?.cabinetRoughness || outerMaps?.cabinetMetalness);
  const tint = panelFinishKey(s) === 'back' ? backPanelInnerTint : undefined;
  const showInner = index !== undefined && (sheen?.inner || (inner && (inner.id !== outerId || sheen?.outer))
    || (outerId && (!!sample?.inner !== !!sample?.outer ||
      (sample?.inner?.wrap === 'mirror') !== (sample?.outer?.wrap === 'mirror')))
    || (!outerId && hasLocalMaps && !!sample?.inner !== !!sample?.outer));
  const cutCore = s.shutterFace?.grooves.length && s.panelMaterials?.outer && s.panelMaterials.core;
  if (!showInner && !tint && !band && !cutCore) return outer;
  const faces = Array<THREE.MeshStandardMaterial>(s.shutterFace || hasPreset ? 7 : 6).fill(outer);
  if (cutCore) faces[6] = mat(colorForMaterial(cutCore), { roughness: .85, metalness: 0 });
  if (index !== undefined) {
    if (showInner) faces[index] = finish(inner?.name ?? s.material, inner?.id ?? outerId,
      sheen?.inner ?? (!inner ? sheen?.outer : undefined), sample?.inner, !inner ? outerMaps : undefined,
      !inner ? s.localMaterialId : undefined, tint);
    else if (tint) faces[index] = finish(s.material, outerId, sheen?.outer, sample?.outer, outerMaps, s.localMaterialId, tint);
  }
  if (edge && band) {
    const material = mat(colorForMaterial(band.laminate.name, band.laminate.id), { laminateMasterId: band.laminate.id, catalogueMetres: true, roughness: .48,
      ...edgeBandStockSurface(band.laminate.name, band.laminate.id, sheen?.edge) });
    for (const face of edge.faces) faces[face] = material;
  }
  return faces;
}

interface MatOpts extends CabinetSurfaceMaps {
  baseColorFilter?: string;
  coatFollowsBaseNormal?: true;
  cabinetNormalStrength?: number;
  cabinetRoughnessRange?: [number, number];
  centerMappedRoughness?: boolean;
  catalogueMetres?: boolean;
  catalogueMirror?: boolean;
  mirrorFloorPhoto?: boolean;
  oakFront?: OakFrontMapping;
  walnutVeneer?: number | 'sample';
  smokedWalnut?: boolean;
  surfaceRelief?: 'hpl-suede';
  laminateMasterId?: number;
  transparent?: boolean;
  opacity?: number;
  roughness?: number;
  metalness?: number;
  clearcoat?: number;
  coatRoughness?: number;
  textureUrl?: string;
  concretePanelJoints?: boolean;
  /**
   * Full PBR map set (albedo/normal/roughness/metalness/ao/displacement +
   * tile repeat). Wins over `textureUrl` when present. Matches
   * `PbrMaps` in `@lamna/types`.
   */
  pbr?: import('@lamna/types').PbrMaps;
}

const TEX_LOADER = new THREE.TextureLoader();
const swatchLoads = new WeakMap<THREE.Texture, Promise<boolean>>();
const photoSpans = new WeakMap<HTMLCanvasElement, readonly [number, number]>();
const framedCataloguePhotos = new WeakSet<HTMLCanvasElement>();

function catalogueSwatchKey(id: number) {
  return `laminate/${useAuthStore.getState().user?.orgId}/${id}/${getCataloguePhotoRevision()}`;
}

function catalogueSwatch(id: number) {
  return getOrCreateTexture(catalogueSwatchKey(id), () => {
    const texture = new THREE.Texture();
    texture.wrapS = texture.wrapT = THREE.RepeatWrapping;
    texture.colorSpace = THREE.SRGBColorSpace;
    texture.anisotropy = 4;
    const load = designApi.get<Blob>(`/lamnaplus/laminate-catalogue/${id}/swatch?rendition=render`, {
      responseType: 'blob', timeout: 8000,
    }).then(async response => {
      const { canvas: image, framed } = await readSwatchPhoto(response.data);
      if (framed) framedCataloguePhotos.add(image);
      const span = parseSwatchSpanMm(response.headers['x-lamna-photo-span-mm']);
      if (span) photoSpans.set(image, [span[0] / 1000, span[1] / 1000]);
      texture.image = image;
      texture.needsUpdate = true;
      return true;
    }).catch(() => false);
    swatchLoads.set(texture, load);
    trackViewportMaterialTexture(load);
    return texture;
  });
}

function mirroredCatalogueSwatch(masterId: number, original: THREE.Texture, trimRim = false) {
  return getOrCreateTexture(catalogueSwatchKey(masterId) + (trimRim ? '|floor-mirror' : '|sample-mirror'), () => {
    const texture = original.clone();
    setCatalogueMirrorSampling(texture);
    const trim = () => {
      const image = original.image;
      if (trimRim && image instanceof HTMLCanvasElement && framedCataloguePhotos.has(image)) {
        texture.source = new THREE.Source(insetFramedSwatch(image));
        texture.needsUpdate = true;
      }
    };
    const pending = swatchLoads.get(original);
    if (pending && !original.image) {
      const load = pending.then(loaded => {
        if (loaded) trim();
        return loaded;
      });
      swatchLoads.set(texture, load);
      if (trimRim) trackViewportMaterialTexture(load);
    } else trim();
    return texture;
  });
}

const mirroredPhotoNormals = THREE.ShaderChunk.normal_fragment_maps.replace('mapN.xy *= normalScale;',
  'mapN.xy *= normalScale * (1.0 - 2.0 * mod(floor(vNormalMapUv), 2.0));');

const roughnessMeans = new WeakMap<THREE.Texture, { value: number }>();

function updateRoughnessMean(texture: THREE.Texture) {
  const mean = roughnessMeans.get(texture);
  const image: unknown = texture.image;
  if (!mean || !(image instanceof HTMLImageElement)) return;
  const canvas = document.createElement('canvas');
  canvas.width = Math.min(image.naturalWidth, 256);
  canvas.height = Math.min(image.naturalHeight, 256);
  const context = canvas.getContext('2d', { willReadFrequently: true });
  if (!context || !canvas.width || !canvas.height) return;
  try {
    context.drawImage(image, 0, 0, canvas.width, canvas.height);
    const rgba = context.getImageData(0, 0, canvas.width, canvas.height).data;
    let sum = 0;
    for (let index = 1; index < rgba.length; index += 4) sum += rgba[index]!;
    mean.value = sum / (255 * canvas.width * canvas.height);
  } catch {
    // A remote image that forbids readback retains the midpoint mapping.
  }
}

function applyCenteredRoughnessMap(shader: THREE.WebGLProgramParametersWithUniforms, map: THREE.Texture, target: number,
  maxSpan = 2 * Math.min(target, 1 - target)) {
  let mean = roughnessMeans.get(map);
  if (!mean) {
    mean = { value: .5 };
    roughnessMeans.set(map, mean);
    updateRoughnessMean(map);
  }
  shader.uniforms.roughnessMapMean = mean;
  const nominal = target.toFixed(6);
  shader.fragmentShader = 'uniform float roughnessMapMean;\n' + shader.fragmentShader.replace(
    '#include <roughnessmap_fragment>',
    `float roughnessFactor = ${nominal};
    float roughnessMapSpan = min(${maxSpan.toFixed(6)},
      min(${nominal} / max(roughnessMapMean, .000001),
      (1.0 - ${nominal}) / max(1.0 - roughnessMapMean, .000001)));
    roughnessFactor += roughnessMapSpan * (texture2D(roughnessMap, vRoughnessMapUv).g - roughnessMapMean);`,
  );
}

/** Lazy texture loader. Pixels stream in async. Color maps are sRGB. The cache is capped. */
function loadTex(url: string, sRGB: boolean, repeat: number, track = false, mirror = false): THREE.Texture {
  const k = `${url}|${sRGB ? 's' : 'l'}|${repeat}${mirror ? '|mirror' : ''}`;
  return getOrCreateTexture(k, () => {
    let ready: (() => void) | undefined;
    if (track) trackViewportMaterialTexture(new Promise<void>(resolve => { ready = resolve; }));
    const t = TEX_LOADER.load(url, () => {
      ready?.();
      updateRoughnessMean(t);
      if (track || roughnessMeans.has(t)) invalidate();
    }, undefined, ready);
    if (sRGB) t.colorSpace = THREE.SRGBColorSpace;
    t.wrapS = t.wrapT = mirror ? THREE.MirroredRepeatWrapping : THREE.RepeatWrapping;
    t.repeat.set(repeat, repeat);
    return t;
  });
}

const doorVeneerPhoto = new URL('../../../../server/scripts/surfaces/teak-veneer-diff.jpg', import.meta.url).href;

function VeneeredDoorPart({ part }: { part: ReturnType<typeof doorPresentationParts>[number] }) {
  const { width, height, depth, color } = part;
  const geometry = useMemo(() => {
    const box = new THREE.BoxGeometry(width * M, height * M, depth * M);
    const { position, normal, uv } = box.attributes;
    for (let i = 0; i < position.count; i++) {
      const x = position.getX(i), y = position.getY(i), z = position.getZ(i);
      const nx = normal.getX(i), ny = normal.getY(i), nz = normal.getZ(i);
      // Match the native veneer mapping in physical metres and follow each part's long axis.
      const [u, v, length, span] = Math.abs(ny) > .5 ? [x, -z * ny, width, depth]
        : Math.abs(nz) > .5 ? [x * nz, y, width, height] : [-z * nx, y, depth, height];
      uv.setXY(i, .5 + (span > length ? v : u), .5 + (span > length ? -u : v));
    }
    return box;
  }, [width, height, depth]);
  useEffect(() => () => geometry.dispose(), [geometry]);
  const key = 'door-wood-veneer|' + color;
  let material = getCachedMaterial(key);
  if (!material) {
    material = new THREE.MeshStandardMaterial({ color, roughness: .44, map: loadTex(doorVeneerPhoto, true, 1, true) });
    material.customProgramCacheKey = () => 'door-wood-veneer';
    material.onBeforeCompile = shader => {
      shader.fragmentShader = shader.fragmentShader.replace('#include <map_fragment>',
        THREE.ShaderChunk.map_fragment.replace('diffuseColor *= sampledDiffuseColor;',
          'diffuseColor.rgb = min(vec3(1.0), diffuseColor.rgb * (dot(sampledDiffuseColor.rgb, vec3(0.2126, 0.7152, 0.0722)) / 0.263));'));
    };
    setCachedMaterial(key, material);
  }
  useEffect(() => {
    pinCachedMaterial(key);
    return () => unpinCachedMaterial(key);
  }, [key]);
  return <mesh name="Door wood veneer" geometry={geometry} material={material}
    position={[(part.x + width / 2) * M, part.y * M, (part.z + depth / 2) * M]}
    rotation={[0, -part.rotation * Math.PI / 180, 0]} castShadow receiveShadow />;
}

function mat(color: string, opts?: MatOpts): THREE.MeshStandardMaterial {
  const catalogueKey = opts?.laminateMasterId ? catalogueSwatchKey(opts.laminateMasterId) : '';
  const oak = catalogueKey ? undefined : opts?.oakFront;
  const walnut = catalogueKey ? undefined : opts?.walnutVeneer;
  const stockScan = !!oak || walnut !== undefined;
  const trimCatalogueFloorRim = Boolean(catalogueKey && opts?.mirrorFloorPhoto);
  // A catalogue ID owns the finish even when its swatch cannot be loaded.
  const walnutScan = opts?.smokedWalnut ? smokedWalnutVeneerScan : walnutVeneerScan;
  const longOak = oak?.startsWith('long-');
  const pbr = catalogueKey ? undefined : oak ? (longOak ? longGrainOakFrontScan : oakFrontScan) : walnut !== undefined ? walnutScan : opts?.pbr;
  const mirror = Boolean(opts?.mirrorFloorPhoto && pbr?.albedo);
  const key = [
    catalogueKey,
    opts?.catalogueMetres ?? false,
    opts?.catalogueMirror ?? false,
    trimCatalogueFloorRim,
    mirror,
    opts?.cabinetRoughness ?? '',
    opts?.cabinetRoughnessRange?.join(',') ?? '',
    opts?.centerMappedRoughness ?? false,
    opts?.cabinetNormal ?? '',
    opts?.cabinetMetalness ?? '',
    opts?.cabinetNormalStrength ?? 1,
    opts?.coatFollowsBaseNormal ?? false,
    oak ?? '',
    walnut ?? '',
    opts?.surfaceRelief ?? '',
    color,
    opts?.baseColorFilter ?? '',
    opts?.transparent ?? false,
    opts?.opacity ?? 1,
    opts?.roughness ?? 0.7,
    opts?.metalness ?? 0.05,
    opts?.clearcoat ?? 0,
    opts?.coatRoughness ?? '',
    opts?.textureUrl ?? '',
    opts?.concretePanelJoints ?? false,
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
    // A colour photograph already contains its albedo; only a specified tint should multiply it.
    const baseColor = pbr?.tint ?? (pbr?.albedo ? '#ffffff' : color);
    const filter = opts?.baseColorFilter ? new THREE.Color(opts.baseColorFilter) : undefined;
    const filteredBaseColor = filter ? new THREE.Color(baseColor).multiply(filter) : baseColor;
    const nominalRoughness = opts?.roughness ?? pbr?.roughnessScalar ?? 0.7;
    const appearance = {
      color: filteredBaseColor,
      roughness: opts?.cabinetRoughness ? 1 : nominalRoughness,
      metalness: opts?.cabinetMetalness ? 1 : (opts?.metalness ?? pbr?.metalnessScalar ?? 0.05),
      transparent: opts?.transparent ?? false,
      opacity: opts?.opacity ?? 1,
    };
    m = opts?.clearcoat ? new THREE.MeshPhysicalMaterial({
      ...appearance, clearcoat: opts.clearcoat, clearcoatRoughness: opts.coatRoughness ?? nominalRoughness * .7,
    }) : new THREE.MeshStandardMaterial(appearance);
    const repeat = pbr?.repeat ?? 1;
    if (catalogueKey) {
      const material = m;
      const original = catalogueSwatch(opts!.laminateMasterId!);
      // Share the decoded photo, not its UV channel or wrapping mode.
      const swatch = opts?.catalogueMetres ? getOrCreateTexture(catalogueKey+'|metres', () => {
        const texture = original.clone();
        const configure = () => {
          const image = original.image;
          if (!(image instanceof HTMLCanvasElement)) return false;
          setCatalogueMetreTransform(texture, image.width, image.height, photoSpans.get(image));
          return true;
        };
        if (original.image) configure();
        else {
          const load = swatchLoads.get(original)!.then(loaded => loaded && configure());
          swatchLoads.set(texture, load);
          trackViewportMaterialTexture(load);
        }
        return texture;
      }) : opts?.catalogueMirror ? mirroredCatalogueSwatch(opts.laminateMasterId!, original, trimCatalogueFloorRim) : original;
      const applySwatch = () => {
        material.map = swatch;
        material.color.set(filter ?? '#ffffff');
        material.needsUpdate = true;
      };
      if (swatch.image) applySwatch();
      else void swatchLoads.get(swatch)?.then(loaded => {
        if (!loaded || getCachedMaterial(key) !== material) return;
        applySwatch();
        invalidate();
      });
    } else if (pbr?.albedo) {
      const t = loadTex(pbr.albedo, true, repeat, stockScan || mirror, mirror);
      m.map = t;
    } else if (opts?.textureUrl) {
      const t = loadTex(opts.textureUrl, true, repeat);
      m.map = t;
    }
    if (opts?.cabinetNormal) {
      m.normalMap = loadTex(opts.cabinetNormal, false, 1, true, mirror);
      m.normalScale.setScalar(opts.cabinetNormalStrength ?? 1);
    } else if (pbr?.normal) {
      const t = loadTex(pbr.normal, false, repeat, stockScan || mirror, mirror);
      m.normalMap = t;
    }
    if (opts?.cabinetRoughness) {
      m.roughnessMap = loadTex(opts.cabinetRoughness, false, 1, true, mirror);
    } else if (pbr?.roughness) {
      const t = loadTex(pbr.roughness, false, repeat, stockScan || mirror, mirror);
      m.roughnessMap = t;
    }
    if (opts?.cabinetMetalness) {
      m.metalnessMap = loadTex(opts.cabinetMetalness, false, 1, true, mirror);
    } else if (pbr?.metalness) {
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
    if (mirror && m.normalMap) {
      m.customProgramCacheKey = () => 'floor-photo-mirrored-normal';
      m.onBeforeCompile = shader => {
        // Mirroring reverses one tangent axis in each odd tile.
        shader.fragmentShader = shader.fragmentShader.replace('#include <normal_fragment_maps>', mirroredPhotoNormals);
      };
    } else if (oak) {
      m.customProgramCacheKey = () => `oak-front-${oak}-${!!opts?.cabinetRoughness}`;
      m.onBeforeCompile = shader => {
        if (oak !== 'sample' && oak !== 'long-sample') shader.vertexShader = shader.vertexShader.replace('#include <uv_vertex>', oakFrontMetreUvs(oak));
        if (!opts?.cabinetRoughness) shader.fragmentShader = shader.fragmentShader.replace('#include <roughnessmap_fragment>', longOak ? longGrainOakFrontRoughness : oakFrontRoughness);
      };
    } else if (walnut !== undefined) {
      m.customProgramCacheKey = () => `walnut-veneer-${walnut}-${!!opts?.cabinetRoughness}`;
      m.onBeforeCompile = shader => {
        if (walnut !== 'sample') shader.vertexShader = shader.vertexShader.replace('#include <uv_vertex>', walnutVeneerMetreUvs(walnut));
        if (!opts?.cabinetRoughness) {
          shader.fragmentShader = shader.fragmentShader.replace('#include <roughnessmap_fragment>',
            'float roughnessFactor = clamp(roughness + texture2D(roughnessMap, vRoughnessMapUv).g - 147.0 / 255.0, 0.0, 1.0);');
        }
      };
    } else if (opts?.surfaceRelief === 'hpl-suede' && ((!pbr?.roughness && !opts?.cabinetRoughness) || (!pbr?.normal && !pbr?.displacement && !opts?.cabinetNormal))) {
      // The press plate has its own 32 mm repeat, independent of the printed decor.
      const plate = getOrCreateTexture('hpl-suede-press', () => {
        let ready!: () => void;
        trackViewportMaterialTexture(new Promise<void>(resolve => { ready = resolve; }));
        const texture = TEX_LOADER.load('/tile-surfaces/hpl-suede.png', () => { ready(); invalidate(); }, undefined, ready);
        texture.wrapS = texture.wrapT = THREE.RepeatWrapping;
        texture.anisotropy = 4;
        return texture;
      });
      const bump = !pbr?.normal && !pbr?.displacement && !opts?.cabinetNormal;
      const rough = !pbr?.roughness && !opts?.cabinetRoughness;
      if (bump) { m.bumpMap = plate; m.bumpScale = .00005; }
      if (rough) m.roughnessMap = plate;
      m.customProgramCacheKey = () => `hpl-suede-${bump}-${rough}-metres`;
      m.onBeforeCompile = shader => {
        shader.vertexShader = shader.vertexShader.replace('#include <uv_vertex>', `
          #include <uv_vertex>
          vec3 pressPosition = position * vec3(length(modelMatrix[0].xyz), length(modelMatrix[1].xyz), length(modelMatrix[2].xyz)) / .032;
          vec3 faceAxis = abs(normal);
          vec2 pressUv = faceAxis.x > max(faceAxis.y, faceAxis.z) ? pressPosition.zy :
            faceAxis.y > faceAxis.z ? pressPosition.xz : pressPosition.xy;
          ${bump ? 'vBumpMapUv = pressUv;' : ''}
          ${rough ? 'vRoughnessMapUv = pressUv;' : ''}
        `);
        if (rough) shader.fragmentShader = shader.fragmentShader.replace('#include <roughnessmap_fragment>',
          'float roughnessFactor = roughness + .24 * (texture2D(roughnessMap, vRoughnessMapUv).g - .5);');
        if (bump) shader.fragmentShader = shader.fragmentShader.replace('#include <normal_fragment_maps>', metreBumpNormal);
      };
    }
    if (m.roughnessMap && opts?.cabinetRoughnessRange) {
      const roughnessMap = m.roughnessMap;
      const [low, high] = opts.cabinetRoughnessRange.map(v => v.toFixed(6));
      const compile = m.onBeforeCompile;
      const program = m.customProgramCacheKey();
      m.onBeforeCompile = function(shader, renderer) {
        compile.call(this, shader, renderer);
        if (opts.centerMappedRoughness) {
          applyCenteredRoughnessMap(shader, roughnessMap, nominalRoughness);
          return;
        }
        shader.fragmentShader = shader.fragmentShader.replace('#include <roughnessmap_fragment>',
          `float roughnessFactor = mix(${low}, ${high}, texture2D(roughnessMap, vRoughnessMapUv).g);`);
      };
      m.customProgramCacheKey = () => `${program}|cabinet-sheen:${low}:${high}:${Boolean(opts.centerMappedRoughness)}`;
    }
    if (opts?.concretePanelJoints) {
      m.onBeforeCompile = shader => {
        shader.fragmentShader = shader.fragmentShader.replace('#include <map_fragment>', `
          #include <map_fragment>
          vec2 pitch = vec2(1.2, 0.6);
          vec2 plan = vMapUv * 4.0;
          vec2 offset = abs(fract(plan / pitch + 0.5) - 0.5) * pitch;
          float edge = min(offset.x, offset.y);
          float feather = max(fwidth(edge), 0.001);
          diffuseColor.rgb *= mix(0.73, 1.0, smoothstep(0.002 - feather, 0.006 + feather, edge));
        `);
      };
      m.customProgramCacheKey = () => 'concrete-panel-joints';
    }
    const stockCoat = stockScan && opts?.coatRoughness === undefined;
    if ((stockCoat || opts?.coatFollowsBaseNormal) && m instanceof THREE.MeshPhysicalMaterial && m.clearcoat > 0) {
      const compile = m.onBeforeCompile;
      const program = m.customProgramCacheKey();
      m.onBeforeCompile = function(shader, renderer) {
        compile.call(this, shader, renderer);
        shader.fragmentShader = shader.fragmentShader.replace('#include <clearcoat_normal_fragment_begin>',
          '#include <clearcoat_normal_fragment_begin>\n#ifdef USE_CLEARCOAT\n clearcoatNormal = normal;\n#endif');
        if (stockCoat) shader.fragmentShader = shader.fragmentShader.replace('#include <lights_physical_fragment>',
          THREE.ShaderChunk.lights_physical_fragment.replace('material.clearcoatRoughness = clearcoatRoughness;',
            'material.clearcoatRoughness = roughnessFactor * 0.7;'));
      };
      m.customProgramCacheKey = () => `${program}|veneer-clearcoat:${Boolean(stockCoat)}`;
    }
    m.needsUpdate = true;
    setCachedMaterial(key, m);
  }
  return m;
}

/** Highlight without mutating the shared `mat()` cache (R-06). */
function withEmissive(base: THREE.MeshStandardMaterial, intensity: number): THREE.MeshStandardMaterial {
  const m = base.clone();
  m.onBeforeCompile = base.onBeforeCompile;
  m.customProgramCacheKey = base.customProgramCacheKey;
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

const previewBackdrops = new Map<StillPreviewBackdrop['hdri'], Promise<THREE.DataTexture>>();

function loadPreviewBackdrop(name: StillPreviewBackdrop['hdri']) {
  const cached = previewBackdrops.get(name);
  if (cached) return cached;
  const pending = new HDRLoader().loadAsync(`${import.meta.env.BASE_URL}lighting/${name}`).then(texture => {
    texture.mapping = THREE.EquirectangularReflectionMapping;
    return texture;
  }).catch(() => {
    previewBackdrops.delete(name);
    throw new Error('The exterior backdrop could not load. Try Preview still framing again.');
  });
  previewBackdrops.set(name, pending);
  return pending;
}

/** Shift latitude without moving the room lights or changing the cached HDR panorama. */
function shiftPreviewBackdrop(texture: THREE.DataTexture, degrees: number) {
  const { data, width, height } = texture.image;
  const rows = Math.round(-degrees * height / 180);
  if (!rows || !data) return texture;
  const pixels = data.slice() as typeof data;
  const stride = data.length / height;
  for (let y = 0; y < height; y += 1) {
    const start = THREE.MathUtils.clamp(y + rows, 0, height - 1) * stride;
    pixels.set(data.subarray(start, start + stride), y * stride);
  }
  const shifted = texture.clone();
  shifted.source = new THREE.Source({ data: pixels, width, height });
  shifted.needsUpdate = true;
  return shifted;
}

/** Registers snapshots of the WebGL canvas for framing, comparison and Preview. */
function ViewportSnapshotRegistrar({ environment }: { environment: PreviewLightReadiness }) {
  const { gl, scene, camera, invalidate } = useThree();
  useEffect(() => {
    let active = true;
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
    const renderFrame = (captureCamera: THREE.Camera, mime: 'image/png' | 'image/jpeg',
      dimensions?: readonly [number, number], pixelRatio = gl.getPixelRatio(),
      backdrop?: { texture: THREE.DataTexture; exposure: number; rotationDeg: number }) => {
      const size = gl.getSize(new THREE.Vector2());
      const previousPixelRatio = gl.getPixelRatio();
      const viewport = gl.getViewport(new THREE.Vector4());
      const scissor = gl.getScissor(new THREE.Vector4());
      const scissorTest = gl.getScissorTest();
      const toneMapping = gl.toneMapping;
      const exposure = gl.toneMappingExposure;
      const renderTarget = gl.getRenderTarget();
      const background = scene.background;
      const backgroundIntensity = scene.backgroundIntensity;
      const backgroundBlurriness = scene.backgroundBlurriness;
      const backgroundRotation = scene.backgroundRotation.clone();
      const guides = ['Workspace floor grid', 'Workspace origin axes', 'Workspace contact shadow preview'].flatMap(name => {
        const object = scene.getObjectByName(name);
        return object ? [{ object, visible: object.visible }] : [];
      });
      scene.traverseVisible(object => {
        if (object.userData.lamnaBeamGuide || (backdrop && object.userData.lamnaClearWindowPane)) {
          guides.push({ object, visible: object.visible });
        }
      });
      const { state, selectedRoomId } = useDesignStore.getState();
      const selected = state.rooms.find(room => room.id === selectedRoomId) ?? state.rooms[0];
      const room = selected && productionRoom(selected);
      const walls = room?.walls.filter(wall => !wall.hidden) ?? [];
      const outline = closedRoomBoundary({ walls })?.map(([x, y]) => ({ x, y }));
      const roomHeight = Math.max(0, ...walls.map(wall => wall.height)) || 2700;
      const eye = captureCamera.getWorldPosition(new THREE.Vector3());
      // The editor leaves the top open. Close it for a capture taken inside the room.
      let ceiling: THREE.Mesh<THREE.ShapeGeometry, THREE.MeshStandardMaterial> | undefined;
      if (outline && eye.y > 0 && eye.y < roomHeight * M && pointInPolygon({ x: eye.x / M, y: eye.z / M }, outline)) {
        const shape = new THREE.Shape(outline.map(point => new THREE.Vector2(point.x * M, point.y * M)));
        const geometry = new THREE.ShapeGeometry(shape).rotateX(Math.PI / 2);
        ceiling = new THREE.Mesh(geometry, new THREE.MeshStandardMaterial({ color: '#f8f6f2', roughness: .85 }));
        ceiling.position.y = roomHeight * M + (room?.falseCeiling?.enabled ? .001 : 0);
      }
      try {
        gl.setRenderTarget(null);
        if (pixelRatio !== previousPixelRatio) gl.setPixelRatio(pixelRatio);
        if (dimensions) gl.setSize(...dimensions, false);
        gl.setScissorTest(false);
        // This direct render bypasses the editor's postprocessing composer.
        gl.toneMapping = THREE.ACESFilmicToneMapping;
        gl.toneMappingExposure = .82;
        if (backdrop) {
          scene.background = backdrop.texture;
          scene.backgroundIntensity = 2 ** backdrop.exposure;
          scene.backgroundBlurriness = 0;
          scene.backgroundRotation.set(0, THREE.MathUtils.degToRad(backdrop.rotationDeg), 0);
        }
        for (const guide of guides) guide.object.visible = false;
        if (ceiling) scene.add(ceiling);
        gl.render(scene, captureCamera);
        return gl.domElement.toDataURL(mime, .9);
      } catch {
        return null;
      } finally {
        if (ceiling) {
          scene.remove(ceiling);
          ceiling.geometry.dispose();
          ceiling.material.dispose();
        }
        if (pixelRatio !== previousPixelRatio) gl.setPixelRatio(previousPixelRatio);
        if (dimensions) gl.setSize(size.x, size.y, false);
        gl.setRenderTarget(renderTarget);
        gl.setViewport(viewport);
        gl.setScissor(scissor);
        gl.setScissorTest(scissorTest);
        gl.toneMapping = toneMapping;
        gl.toneMappingExposure = exposure;
        scene.background = background;
        scene.backgroundIntensity = backgroundIntensity;
        scene.backgroundBlurriness = backgroundBlurriness;
        scene.backgroundRotation.copy(backgroundRotation);
        for (const guide of guides) guide.object.visible = guide.visible;
        invalidate();
      }
    };
    registerHiResViewportSnapshotCapture(() => {
      if (cameraRefs.camera !== camera || gl.getContext().isContextLost() || !applyPresentationCameraNow()) return null;
      return renderFrame(camera, 'image/png', undefined, Math.min(2.5, Math.max(gl.getPixelRatio() * 1.5, 2)));
    });
    registerPresentationCameraApply(() => fitPreviewCameraToActiveRoom(undefined, 'interior'));
    registerStillFramingCapture(async (still, format, backdrop) => {
      const image = backdrop && { texture: await loadPreviewBackdrop(backdrop.hdri), exposure: backdrop.exposure, rotationDeg: backdrop.rotationDeg };
      // Direct lights are available while the HDR is streaming. That fallback is not the selected lighting.
      const deadline = performance.now() + 10_000;
      while (active && environment.status === 'loading') {
        if (performance.now() >= deadline) throw new Error('Preview lighting is still loading. Try the capture again.');
        await new Promise(resolve => setTimeout(resolve, 32));
      }
      if (!active || cameraRefs.camera !== camera || gl.getContext().isContextLost()) return null;
      if (environment.status === 'failed') throw new Error('The preview lighting could not load. Check the connection and reload the design.');
      const framingCamera = stillFramingCamera(still, format);
      framingCamera.layers.mask = camera.layers.mask;
      if (!image || !backdrop?.elevationDeg) {
        return renderFrame(framingCamera, 'image/jpeg', STILL_PREVIEW_SIZE[format], undefined, image);
      }
      const texture = shiftPreviewBackdrop(image.texture, backdrop.elevationDeg);
      try {
        return renderFrame(framingCamera, 'image/jpeg', STILL_PREVIEW_SIZE[format], undefined, { ...image, texture });
      } finally {
        if (texture !== image.texture) texture.dispose();
      }
    });
    return () => {
      active = false;
      registerViewportSnapshotCapture(null, 'jpeg');
      registerViewportSnapshotCapture(null, 'png');
      registerHiResViewportSnapshotCapture(null);
      registerPresentationCameraApply(null);
      registerStillFramingCapture(null);
    };
  }, [gl, scene, camera, invalidate, environment]);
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
    const furnished = room?.modules.some(m => !m.hidden) || (room?.decor?.length ?? 0) > 0;
    return `${room?.id ?? ''}:${furnished ? 'furnished' : 'empty'}:${room?.walls.length ?? 0}`;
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
    if (viewMode === 'walkthrough') {
      const { state, selectedRoomId } = useDesignStore.getState();
      const room = state.rooms.find(candidate => candidate.id === (roomId ?? selectedRoomId)) ?? state.rooms[0];
      const camera = cameraRefs.camera as THREE.PerspectiveCamera | null;
      if (!room || !camera) return;
      applyWalkthroughCamera(room, camera);
      framesLeft.current = 0;
      return;
    }
    const fitted = fitPreviewCameraToActiveRoom(roomId, 'interior');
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
  const dragZoom = useWorkspaceStore(s => s.zoomDragActive);
  const lastY = useRef<number | null>(null);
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
        if (e.button !== 0) return;
        if (dragZoom) {
          lastY.current = e.clientY;
          e.currentTarget.setPointerCapture(e.pointerId);
          return;
        }
        const box = ref.current?.getBoundingClientRect();
        if (!box) return;
        const x = e.clientX - box.left;
        const y = e.clientY - box.top;
        setRect({ x0: x, y0: y, x1: x, y1: y });
        (e.target as HTMLElement).setPointerCapture(e.pointerId);
      }}
      onPointerMove={(e) => {
        if (dragZoom) {
          if (lastY.current === null) return;
          const cam = cameraRefs.camera;
          const controls = cameraRefs.controls;
          if (cam && controls?.target) {
            const offset = cam.position.clone().sub(controls.target);
            const distance = offset.length();
            const nextDistance = THREE.MathUtils.clamp(distance * Math.exp((e.clientY - lastY.current) / 140), 0.1, 1000);
            if (distance > 0) cam.position.copy(controls.target).add(offset.multiplyScalar(nextDistance / distance));
            controls.update?.();
          }
          lastY.current = e.clientY;
          return;
        }
        if (!rect) return;
        const box = ref.current?.getBoundingClientRect();
        if (!box) return;
        setRect({ ...rect, x1: e.clientX - box.left, y1: e.clientY - box.top });
      }}
      onPointerUp={() => {
        lastY.current = null;
        if (!dragZoom && rect) finish(rect);
      }}
      onPointerCancel={() => {
        lastY.current = null;
        setRect(null);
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
        {dragZoom ? 'Drag up or down to zoom · Esc to exit' : 'Drag a box to zoom · Esc to cancel'}
      </div>
    </div>
  );
}

export function Preview3D() {
  const photoRevision = useSyncExternalStore(subscribeToCataloguePhotoChanges, getCataloguePhotoRevision);
  const editableRoom = useDesignStore((s) => {
    const id = s.selectedRoomId ?? s.state.rooms[0]?.id;
    return s.state.rooms.find((r) => r.id === id);
  });
  const viewMode = useWorkspaceStore((s) => s.viewMode);
  const capturing = useWorkspaceStore((s) => s.aiViewportCaptureActive);
  const room = useMemo(() => editableRoom && capturing ? productionRoom(editableRoom) : editableRoom, [editableRoom, capturing]);
  const zoomFitRequestId = useWorkspaceStore((s) => s.zoomFitRequestId);
  const tapeRoom = useRef<THREE.Group>(null);
  const measuring = useWorkspaceStore(s => s.activeTool === 'measure');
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
      const vm = useWorkspaceStore.getState().viewMode;
      const tgt = vm === 'walkthrough'
        ? cam.getWorldDirection(new THREE.Vector3()).add(cam.position)
        : cameraRefs.controls?.target ?? new THREE.Vector3(0, 0, 0);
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
  const envPreset = room ? iblPresetForRoom(room, sky.envPreset) : sky.envPreset;
  const environment = useMemo<PreviewLightReadiness>(() => ({ status: 'loading' }), [envPreset]);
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
      <axesHelper name="Workspace origin axes" args={[3]} />
      <ambientLight intensity={sky.ambient} color={sky.ambientColor} />
      <directionalLight
        position={sky.sunPos}
        intensity={sky.sunIntensity}
        color={sky.sunColor}
        castShadow
        shadow-normalBias={0.003}
        shadow-bias={-0.00002}
        shadow-mapSize-width={1024}
        shadow-mapSize-height={1024}
      />
      <SunLight />
      {lightsOn && isWalk && <InteriorLights />}
      <Suspense fallback={null}>
        <PreviewEnvironment preset={envPreset} readiness={environment} environmentIntensity={room.ibl?.intensity ?? 1} />
        <Grid
          name="Workspace floor grid"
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
        <group ref={tapeRoom}><RoomScene key={photoRevision} room={room} /></group>
        <LightingAimSurface space={room} room={tapeRoom} />
        {measuring && !isWalk && <RoomTapeMeasure key={room.id} room={tapeRoom} />}
        {qualityFx !== 'low' && (
          <ContactShadows
            name="Workspace contact shadow preview"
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
      <ViewportSnapshotRegistrar key={room.id} environment={environment} />
      {isWalk ? (
        <WalkthroughControls />
      ) : (
        <>
          <MiddleOrbitNavSync />
          <OrbitFpsFrameTicker />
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

function LightingAimSurface({ space, room }: { space: Space; room: { current: THREE.Group | null } }) {
  const camera = useThree(s => s.camera);
  const lid = useMemo(() => {
    const outline = closedRoomBoundary(space)?.map(([x, y]) => ({ x, y }));
    const height = Math.max(0, ...space.walls.filter(wall => !wall.hidden).map(wall => wall.height)) || 2700;
    return outline && { height: height * M, outline };
  }, [space.walls]);
  useEffect(() => registerSurfaceTarget((id, frame, includeNormal) => {
    if (id === space.id && room.current && camera instanceof THREE.PerspectiveCamera) {
      if (frame) frame.camera.layers.mask = camera.layers.mask;
      return pickCentreSurface(frame?.camera ?? camera, room.current, frame?.ndc, frame?.clearGlass,
        frame?.highlightDistanceMm, includeNormal ?? frame?.includeNormal, lid, frame?.highlightRadiusMm);
    }
  }), [camera, space.id, room, lid]);
  useEffect(() => registerBeamImpact((id, fixtureId) => id === space.id && room.current
    ? spotBeamImpact(room.current, fixtureId) : undefined), [space.id, room]);
  return null;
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
  const structures = useMemo(() => {
    const top = Math.max(0, ...wallSegments.map(seg => (seg.position[1] + seg.size[1] / 2) / M));
    return roomStructureBoxes(room, top || 2700);
  }, [room, wallSegments]);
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
      if (t.hidden || t.shapeMask) continue;
      const host = room.walls.find((w) => w.id === t.wallId);
      if (host?.hidden) continue;
      m.set(t.wallId, t);
    }
    return m;
  }, [room.wallTreatments, room.walls]);
  const wallFinishes = useMemo(() => {
    const treatments = room.wallTreatments?.filter(t => !t.hidden) ?? [];
    if (!treatments.length) return [];
    const boundary = closedRoomBoundary({ walls: room.walls })?.map(([x, y]) => ({ x, y }));
    return room.walls.flatMap(wall => {
      const finishes = treatments.filter(t => t.wallId === wall.id);
      if (!finishes.length) return [];
      const thickness = wall.layers?.length ? wall.layers.reduce((sum, layer) => sum + layer.thickness, 0) : wall.thickness;
      return wallSolidChords(wall, room.doors ?? [], room.windows ?? []).flatMap((part, partIndex) =>
        wallFinishSlices(part, wall, finishes, boundary).map((face, index) => ({
          key: wall.id + ':' + partIndex + ':' + index, chord: part.chord, face, thickness,
        })));
    });
  }, [room.walls, room.doors, room.windows, room.wallTreatments]);
  const ceilingHeightMm = falseCeilingHeightMm(room);
  const ceilingOutline = useMemo(() => falseCeilingPolygon({ walls: room.walls, falseCeiling: room.falseCeiling }),
    [room.walls, room.falseCeiling]);
  const ceilingDownlights = useMemo(() => resolveCeilingDownlights({
    walls: room.walls, lights: room.lights, falseCeiling: room.falseCeiling,
    modules: room.modules, moduleStyles: room.moduleStyles,
  }), [room.walls, room.lights, room.falseCeiling, room.modules, room.moduleStyles]);
  const fittedLamps = useMemo(() => new Set(ceilingDownlights.positions.map(p => p.fixtureId)), [ceilingDownlights]);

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
      {wallSegments.filter(seg => visibleWallIds.has(seg.wallId) &&
        (!seg.jointWithWallId || visibleWallIds.has(seg.jointWithWallId))).map((seg, i) => {
        const treatment = treatmentsByWall.get(seg.wallId);
        const wallMat = wallPaintMaterial(treatment?.paintColor ?? '#e2e8f0', treatment?.paintSheen, wallPlasterVariationPercent(treatment));
        const wall = room.walls.find((w) => w.id === seg.wallId);
        // Multi-layer wall: split the slice perpendicular to the wall
        // axis into one box per layer (e.g. brick + insulation + drywall).
        // Layers stack from interior (-thick/2) to exterior (+thick/2)
        // and each one paints with its own hatch-driven colour. The
        // section view already does the hatched fill; this produces the
        // matching 3D wall assembly so walkthroughs read like the
        // construction docs.
        if (!seg.jointWithWallId && wall?.layers && wall.layers.length > 0) {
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

      {wallFinishes.filter(({ chord }) => visibleWallIds.has(chord.wallId)).map(({ key, chord, face, thickness }) =>
        <WallFinishSurface key={key} chord={chord} face={face} thickness={thickness} />)}

      {openingFrames.filter((f) => visibleWallIds.has(f.wallId) && (f.kind === 'door' ? visibleDoorIds.has(f.id) : visibleWindowIds.has(f.id))).map((frame, i) =>
        frame.kind === 'window' ? (
          <mesh
            key={`win-${i}`}
            position={frame.position}
            rotation={frame.rotation}
            userData={{ lamnaClearWindowPane: frame.glazing !== 'frosted' }}
            material={frame.glazing === 'frosted'
              ? mat('#e7edeb', { transparent: true, opacity: .96, roughness: .56 })
              : mat(frame.glazing === 'bronze-tinted' ? '#c8a57d' : '#bae6fd', {
                transparent: true, opacity: frame.glazing === 'anti-reflective' ? .12 : frame.glazing === 'low-reflection' ? .24 : .45,
              })}
          >
            {frame.geometry ? <OpeningProfileGeometry profile={frame.geometry} /> : <boxGeometry args={frame.size} />}
          </mesh>
        ) : frame.doorParts?.map(part => part.materialName === 'stained-teak-veneer'
          ? <VeneeredDoorPart key={part.key} part={part} /> : (
          <mesh key={part.key}
            position={[(part.x + part.width / 2) * M, part.y * M, (part.z + part.depth / 2) * M]}
            rotation={[0, -part.rotation * Math.PI / 180, 0]}
            material={mat(part.color, { roughness: part.roughness, metalness: part.metallic })}
            castShadow receiveShadow>
            {part.cornerRadiusMm ? <RoundedBoxGeometry args={[part.width * M, part.height * M, part.depth * M]}
              radius={part.cornerRadiusMm * M} smoothness={2} />
              : <boxGeometry args={[part.width * M, part.height * M, part.depth * M]} />}
          </mesh>
        ))
      )}

      <OpeningTrimLayer room={room} visibleWallIds={visibleWallIds} visibleWindowIds={visibleWindowIds} />
      {structures.map(box => (
        <mesh key={box.kind + ':' + box.id} name={'structure:' + box.id}
          position={[box.x * M, box.y * M, box.z * M]} rotation={[0, -box.rotation * Math.PI / 180, 0]}
          material={mat(box.paintColor ?? ROOM_STRUCTURE_COLOR, { roughness: .85, metalness: 0 })} castShadow receiveShadow>
          <boxGeometry args={[box.width * M, box.height * M, box.depth * M]} />
        </mesh>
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
        const covered = (m.worktopCutout || m.countertopSpec?.edgeProfile) &&
          (room.worktops ?? []).some(top => worktopReplacesAutomaticTop(top, m));
        const automatic = covered ? undefined : automaticWorktopForDisplay(m, style);
        return (
          <Fragment key={m.id}>
            <ModuleMesh roomId={room.id} room={room} mod={m} style={style} wardrobeInternals={wis} suppressCounter={!!automatic} />
            {automatic && <WorktopMesh roomId={room.id} worktop={automatic} ownerModuleId={m.id} />}
          </Fragment>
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
        <LightMesh key={l.id} fixture={l} fittedLens={fittedLamps.has(l.id)} />
      ))}
      {ceilingDownlights.generated.map(l => <LightMesh key={l.id} fixture={l} />)}
      {(room.fillers ?? [])
        .filter((f) => !f.hidden)
        .map((f) => (
        <FillerMesh key={f.id} filler={f} walls={room.walls} doors={room.doors} windows={room.windows} />
      ))}
      {(room.worktops ?? [])
        .filter((w) => !w.hidden)
        .map((w) => (
        <WorktopMesh
          key={w.id}
          roomId={room.id}
          worktop={{ ...w, topZ: displayWorktopTopZ(w, room.modules, room.moduleStyles) }}
        />
      ))}
      <DecorLayer room={room} />
      <mesh
        rotation={[-Math.PI / 2, 0, 0]}
        position={[0, 0, 0]}
        material={mat('#1f2937')}
        receiveShadow
      >
        <planeGeometry args={[20, 20]} />
      </mesh>

      <RoomFloorSurfaces room={room} />

      <LuxHeatmap room={room} />
      <RoofMesh room={room} />
      <SlabMesh room={room} />

      {room.falseCeiling?.enabled && (
        <FalseCeilingMesh
          ceiling={room.falseCeiling}
          lights={room.lights}
          concealed={Boolean(room.falseCeiling.coveHeightMm && room.falseCeiling.coveProfile === 'concealed-upward' &&
            hasManagedCeilingCove(room) && canUseConcealedCove(room))}
          heightMm={ceilingHeightMm}
          points={ceilingOutline}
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

function WallFinishSurface({ chord, face, thickness }: {
  chord: ReturnType<typeof wallSolidChords>[number]['chord'];
  face: WallFinishSlice;
  thickness: number;
}) {
  const tile = face.tilePattern;
  const laminate = face.laminate;
  const geometry = useMemo(() => {
    const angle = chord.angleDeg * Math.PI / 180;
    const dx = Math.cos(angle), dz = Math.sin(angle);
    const offset = face.side * (thickness / 2 + .25 + face.layer * .1);
    const x = chord.x - dz * offset, z = chord.z + dx * offset;
    const from = face.from * chord.length, to = face.to * chord.length;
    const corners = [[from, face.bottom], [to, face.bottom], [to, face.top], [from, face.top]] as const;
    const mesh = new THREE.BufferGeometry();
    mesh.setAttribute('position', new THREE.Float32BufferAttribute(corners.flatMap(([along, y]) =>
      [(x + dx * along) * M, y * M, (z + dz * along) * M]), 3));
    mesh.setIndex(face.side === 1 ? [0, 1, 2, 0, 2, 3] : [0, 2, 1, 0, 3, 2]);
    if (tile || laminate) {
      const pitchX = laminate?.sampleWidthMm ?? tile!.tileWidth + tile!.grout;
      const pitchY = laminate?.sampleHeightMm ?? tile!.tileHeight + tile!.grout;
      const u0 = face.u / pitchX, u1 = (face.u + face.width) / pitchX;
      const v0 = face.v / pitchY, v1 = (face.v + face.top - face.bottom) / pitchY;
      mesh.setAttribute('uv', new THREE.Float32BufferAttribute([u0,v0,u1,v0,u1,v1,u0,v1], 2));
    }
    mesh.computeVertexNormals();
    return mesh;
  }, [chord, face, thickness, tile, laminate]);
  useEffect(() => () => geometry.dispose(), [geometry]);

  const tiled = useRectangularCeramicMaterial(tile);
  const color = face.paintColor ?? '#e2e8f0';
  const material = laminate ? mat(color, {
    ...stockSurface(laminate.name, laminate.sheen, laminate.id), laminateMasterId: laminate.id,
  }) : tiled ?? wallPaintMaterial(color, face.paintSheen, face.plasterVariationPercent);

  return <mesh name={laminate ? 'Wall laminate finish' : tile ? 'Wall ceramic finish' : 'Wall paint finish'}
    geometry={geometry} material={material} receiveShadow />;
}

function limewashPaintMaterial(color: string, variationPercent: number) {
  const roughness = wallPaintRoughness('limewash');
  if (variationPercent === 0) return mat(color, { roughness });
  const key = ['limewash', color, variationPercent].join('|');
  const cached = getCachedMaterial(key);
  if (cached) return cached;

  const material = new THREE.MeshStandardMaterial({ color, roughness });
  material.customProgramCacheKey = () => 'limewash';
  material.onBeforeCompile = shader => {
    shader.uniforms.limewashVariation = { value: variationPercent / 100 };
    shader.vertexShader = 'varying vec3 limewashPoint;\n' + shader.vertexShader;
    shader.vertexShader = shader.vertexShader.replace('#include <begin_vertex>', `
      #include <begin_vertex>
      vec3 wallPoint = (modelMatrix * vec4(position, 1.0)).xyz;
      limewashPoint = vec3(wallPoint.x, -wallPoint.z, wallPoint.y) * vec3(3.5, 3.5, 2.4);
    `);
    shader.fragmentShader = `
      uniform float limewashVariation;
      varying vec3 limewashPoint;

      float limewashHash(vec3 cell) {
        return fract(sin(dot(cell, vec3(127.1, 311.7, 74.7))) * 43758.5453);
      }

      float limewashNoise(vec3 point) {
        vec3 cell = floor(point);
        vec3 blend = smoothstep(vec3(0.0), vec3(1.0), fract(point));
        vec4 low = vec4(limewashHash(cell), limewashHash(cell + vec3(1, 0, 0)),
                        limewashHash(cell + vec3(0, 1, 0)), limewashHash(cell + vec3(1, 1, 0)));
        cell.z += 1.0;
        vec4 high = vec4(limewashHash(cell), limewashHash(cell + vec3(1, 0, 0)),
                         limewashHash(cell + vec3(0, 1, 0)), limewashHash(cell + vec3(1, 1, 0)));
        vec4 samples = mix(low, high, blend.z);
        return mix(mix(samples.x, samples.y, blend.x), mix(samples.z, samples.w, blend.x), blend.y);
      }
    ` + shader.fragmentShader;
    shader.fragmentShader = shader.fragmentShader.replace('#include <color_fragment>', `
      #include <color_fragment>
      float pigment = (limewashNoise(limewashPoint) * 4.0
        + limewashNoise(limewashPoint * 2.0) * 2.0 + limewashNoise(limewashPoint * 4.0)) / 7.0;
      diffuseColor.rgb *= 1.0 + limewashVariation * (0.4 * pigment - 0.22);
    `);
  };
  setCachedMaterial(key, material);
  return material;
}
function wallPaintMaterial(color: string, sheen: Parameters<typeof wallPaintRoughness>[0], plasterVariationPercent = 100) {
  if (sheen === 'limewash') return limewashPaintMaterial(color, plasterVariationPercent);
  const clay = sheen === 'trowelled-clay';
  if (!clay && sheen !== 'fine-plaster') return mat(color, { roughness: wallPaintRoughness(sheen) });
  const key = [sheen, color, plasterVariationPercent].join('|');
  const cached = getCachedMaterial(key);
  if (cached) return cached;
  const material = new THREE.MeshStandardMaterial({
    color, roughness: 1,
    map: loadTex(clay ? new URL('../../../../server/scripts/surfaces/clay-plaster-color.jpg', import.meta.url).href
      : new URL('../../../../server/scripts/surfaces/plaster-albedo.jpg', import.meta.url).href, true, 1),
    roughnessMap: loadTex(clay ? new URL('../../../../server/scripts/surfaces/clay-plaster-roughness.png', import.meta.url).href
      : new URL('../../../../server/scripts/surfaces/paint-rough.png', import.meta.url).href, false, 1),
    bumpMap: loadTex(clay ? new URL('../../../../server/scripts/surfaces/clay-plaster-height.png', import.meta.url).href
      : new URL('../../../../server/scripts/surfaces/paint-displacement.png', import.meta.url).href, false, 1),
    bumpScale: clay ? .0013 * plasterVariationPercent / 100 : .000273,
  });
  material.customProgramCacheKey = () => clay ? 'trowelled-clay' : 'fine-plaster';
  material.onBeforeCompile = shader => {
    shader.uniforms.plasterVariation = { value: (clay ? .7 : .55) * plasterVariationPercent / 100 };
    shader.fragmentShader = 'uniform float plasterVariation;\n' + shader.fragmentShader;
    shader.vertexShader = shader.vertexShader.replace('#include <uv_vertex>', `
      #include <uv_vertex>
      vec3 plasterPoint = (modelMatrix * vec4(position, 1.0)).xyz;
      vec3 plasterNormal = abs(mat3(modelMatrix) * normal);
      vec2 plasterUv = plasterNormal.y > max(plasterNormal.x, plasterNormal.z)
        ? vec2(plasterPoint.x, -plasterPoint.z)
        : vec2(plasterNormal.x > plasterNormal.z ? -plasterPoint.z : plasterPoint.x, plasterPoint.y);
      vMapUv = plasterUv * ${clay ? '0.5' : '1.0'};
      vRoughnessMapUv = vMapUv;
      vBumpMapUv = vMapUv;
    `);
    shader.fragmentShader = shader.fragmentShader.replace('#include <map_fragment>',
      THREE.ShaderChunk.map_fragment.replace('diffuseColor *= sampledDiffuseColor;',
        `diffuseColor.rgb = min(vec3(1.0), diffuseColor.rgb * mix(1.0, dot(sampledDiffuseColor.rgb, vec3(0.2126, 0.7152, 0.0722)) / ${clay ? '0.298635' : '0.248'}, plasterVariation));`));
    if (!clay) {
      shader.fragmentShader = shader.fragmentShader.replace('#include <roughnessmap_fragment>',
        'float roughnessFactor = mix(0.51, 0.86, texture2D(roughnessMap, vRoughnessMapUv).g);');
    }
  };
  setCachedMaterial(key, material);
  return material;
}

function RoomFloorSurfaces({ room }: { room: Space }) {
  const library = useMaterials();
  const projectMaterials = useDesignMaterials(useOptionalDesignId());
  const sample = library.data?.find(m => m.id === room.floorFinishId);
  const projectSample = projectMaterials.data?.find(m => m.id === room.floorFinishId && m.source === 'lamnaplus');
  const masterId = projectSample?.laminateMasterId;
  const name = projectSample?.finishName ?? sample?.name ?? room.floorFinishName ?? room.floorFinishId ?? '';
  const fallbackColor = floorFinishFallbackColor(name, room.floorFinishId?.startsWith('lp-'));
  const sheenRoughness = room.floorFinishSheen ? floorFinishRoughness(room.floorFinishSheen) : undefined;
  const roughness = sample?.cabinetRoughness ?? sample?.pbr?.roughness;
  const normal = sample?.cabinetNormal ?? sample?.pbr?.normal;
  const hasFloorMaps = Boolean(roughness || normal);
  const floorWidthMm = room.floorFinishRepeat?.widthMm ?? 1000;
  const floorHeightMm = room.floorFinishRepeat?.heightMm ?? 1000;
  const floorPbr = hasFloorMaps ? { ...sample?.pbr, roughness, normal } : sample?.pbr;
  const swatch = masterId ? catalogueSwatch(masterId) : undefined;
  const [loadedSwatch, setLoadedSwatch] = useState<THREE.Texture>();
  useEffect(() => {
    let current = true;
    if (swatch?.image) setLoadedSwatch(swatch);
    else if (swatch) void swatchLoads.get(swatch)?.then(loaded => {
      if (current && loaded) setLoadedSwatch(swatch);
    });
    return () => { current = false; };
  }, [swatch]);
  const stockAppearance = stockSurface(name, undefined, masterId);
  const roomFinish = room.floorFinishId ? {
    color: fallbackColor, pbr: floorPbr, mirrored: room.floorFinishMirror, clearcoat: stockAppearance?.clearcoat,
    cataloguePhoto: swatch && swatch === loadedSwatch
      ? room.floorFinishMirror ? mirroredCatalogueSwatch(masterId!, swatch, true) : swatch
      : undefined,
  } : undefined;
  const boundary = useMemo(() => room.floorFinishId && closedRoomBoundary({ walls: room.walls }),
    [room.floorFinishId, room.walls]);
  const geometry = useMemo(() => {
    if (!boundary) return null;
    const shape = new THREE.Shape(boundary.map(([x, y]) => new THREE.Vector2(x * M, -y * M)));
    const floor = new THREE.ShapeGeometry(shape).rotateX(-Math.PI / 2);
    if (hasFloorMaps || masterId || floorWidthMm !== 1000 || floorHeightMm !== 1000) {
      const uv = floor.getAttribute('uv');
      const positions = floor.getAttribute('position');
      for (let i = 0; i < uv.count; i++) {
        uv.setXY(i, positions.getX(i) / (floorWidthMm * M), positions.getZ(i) / (floorHeightMm * M));
      }
    }
    return floor;
  }, [boundary, floorWidthMm, floorHeightMm, hasFloorMaps, masterId]);
  const floorTilings = useMemo(() => {
    const outline = boundary && !sample?.pbr?.albedo && !masterId && /^natural[- ]oak$/i.test(name.trim()) ?
      boundary.map(([x,y]) => ({ x,y })) : undefined;
    return visibleFloorTileRegions((room.floorTilings ?? []).filter(tiling => !tiling.hidden && tiling.polygon.length >= 3)
      .map(tiling => outline && isLegacyFullRoomBoardLayout(tiling, outline)
        ? { ...tiling, surfaceMaterial: 'natural-oak' as const } : tiling));
  }, [boundary, masterId, name, room.floorTilings, sample?.pbr?.albedo]);
  useEffect(() => () => geometry?.dispose(), [geometry]);
  return <>
    {geometry && <mesh name="room-floor-finish" geometry={geometry} position={[0, .0005, 0]} receiveShadow
      material={mat(fallbackColor, { roughness: .7, ...stockAppearance,
        ...(roughness && { roughness: 1 }),
        ...(sheenRoughness !== undefined && {
          roughness: sheenRoughness,
          cabinetRoughnessRange: cabinetRoughnessMapRange(sheenRoughness),
          centerMappedRoughness: true,
        }),
        pbr: floorPbr, mirrorFloorPhoto: room.floorFinishMirror,
        laminateMasterId: masterId, catalogueMirror: room.floorFinishMirror })} />}
    {floorTilings.map((tiling, index) => <FloorTilingMesh key={`${tiling.id}:${index}`} tiling={tiling}
      roomFinish={tiling.surfaceMaterial === 'room-finish' ? roomFinish : undefined} />)}
  </>;
}

type FloorTilingProps = { tiling: FloorTileRegion;
  roomFinish?: { color: string; pbr?: import('@lamna/types').PbrMaps; cataloguePhoto?: THREE.Texture; mirrored?: boolean; clearcoat?: number } };

function FloorTilingMesh({ tiling, roomFinish }: FloorTilingProps) {
  return tiling.pattern && tiling.pattern !== 'grid' && tiling.pattern !== 'running-bond'
    ? <PatternedFloorTilingMesh tiling={tiling} roomFinish={roomFinish} />
    : <RectangularFloorTilingMesh tiling={tiling} roomFinish={roomFinish} />;
}

function floorTileShape(tiling: FloorTileRegion) {
  const planLoop = (ring: FloorTiling['polygon']) => ring.map(p => new THREE.Vector2(p.x * M, -p.y * M));
  const shape = new THREE.Shape(planLoop(tiling.polygon));
  shape.holes = (tiling.cutouts ?? []).map(ring => new THREE.Path(planLoop(ring)));
  return shape;
}

function PatternedFloorTilingMesh({ tiling, roomFinish }: FloorTilingProps) {
  const { grout, tiles } = useMemo(() => {
    const grout = new THREE.ShapeGeometry(floorTileShape(tiling)).rotateX(-Math.PI / 2);
    const layout = patternedFloorTiles(tiling, tileJointOrigin(tiling), true);
    if (!layout.indices.length) return { grout, tiles: null };
    const faceGeometry = new THREE.BufferGeometry();
    const vertices: number[] = [];
    for (let i = 0; i < layout.positions.length; i += 2)
      vertices.push(layout.positions[i]! * M, .0014 - (layout.depthsMm?.[i / 2] ?? 0) * M, layout.positions[i + 1]! * M);
    faceGeometry.setAttribute('position', new THREE.Float32BufferAttribute(vertices, 3));
    faceGeometry.setAttribute('uv', new THREE.Float32BufferAttribute(layout.uv, 2));
    faceGeometry.setIndex(layout.indices);
    faceGeometry.computeVertexNormals();
    return { grout, tiles: faceGeometry };
  }, [tiling]);
  useEffect(() => () => { grout.dispose(); tiles?.dispose(); }, [grout, tiles]);
  const surface = useRectangularCeramicMaterial({ ...tiling, grout: 0 }, 1, roomFinish);
  return <group name={`floor-tiling:${tiling.id}`}>
    <mesh geometry={grout} position={[0, .001, 0]} receiveShadow
      material={mat(tiles ? tiling.groutColor ?? '#898681' : tiling.color, { roughness: .8 })} />
    {tiles && <mesh name="Patterned tile faces" geometry={tiles} receiveShadow material={surface} />}
  </group>;
}

function RectangularFloorTilingMesh({ tiling, roomFinish }: FloorTilingProps) {
  const pitchX = tiling.tileWidth + tiling.grout;
  const pitchY = tiling.tileHeight + tiling.grout;
  const courses = tiling.pattern === 'running-bond' ? 2 : 1;
  const geom = useMemo(() => {
    const g = new THREE.ShapeGeometry(floorTileShape(tiling));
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

  const material = useRectangularCeramicMaterial(tiling, courses, roomFinish);
  useEffect(() => () => geom.dispose(), [geom]);

  return <mesh name={`floor-tiling:${tiling.id}`} geometry={geom} material={material} receiveShadow />;
}

function useRectangularCeramicMaterial(
  tile?: Pick<FloorTiling, 'tileWidth' | 'tileHeight' | 'grout' | 'groutColor' | 'color' | 'finish' | 'surfaceMaterial' | 'stoneRepeatMm' | 'woodGrain' | 'woodRepeatMm' | 'roomFinishRepeat' | 'roomFinishTint' | 'roomFinishReliefPercent' | 'surfaceRoughness' | 'woodCoatRoughness'>,
  courses = 1,
  roomFinish?: FloorTilingProps['roomFinish'],
) {
  const photo = roomFinish?.pbr?.albedo;
  const cataloguePhoto = roomFinish?.cataloguePhoto;
  const roomRoughness = roomFinish?.pbr?.roughness;
  const roomNormal = roomFinish?.pbr?.normal;
  const roomColor = roomFinish?.color;
  const roomCoat = roomFinish?.clearcoat ?? 0;
  const roomTint = roomColor ? tile?.roomFinishTint : undefined;
  const relief = roomColor ? (tile?.roomFinishReliefPercent ?? 100) / 100 : 1;
  const mirror = Boolean(roomFinish?.mirrored && (photo || cataloguePhoto));
  const repeatX = tile?.roomFinishRepeat?.widthMm ?? 1000;
  const repeatY = tile?.roomFinishRepeat?.heightMm ?? 1000;
  const color = roomColor ?? tile?.color;
  const gap = tile?.grout ?? 0;
  const pitchX = (tile?.tileWidth ?? 1) + gap;
  const pitchY = (tile?.tileHeight ?? 1) + gap;
  const groutColor = tile?.groutColor ?? '#898681';
  const roughness = floorFinishRoughness(tile?.finish ?? 'satin');
  const roughnessCenter = tile?.surfaceRoughness;
  const stone = worktopMarbleTexture(tile?.surfaceMaterial ?? '');
  const travertine = stone === 'travertine-beige' && !roomColor;
  const concrete = tile?.surfaceMaterial === 'concrete-paver';
  const oak = tile?.surfaceMaterial === 'natural-oak';
  const coatRoughness = oak && !roomColor && tile?.finish !== 'matte' ? tile?.woodCoatRoughness : undefined;
  const plainOak = oak && tile?.woodGrain === 'plain';
  const repeat = oak ? tile?.woodRepeatMm ?? 1800
    : tile?.stoneRepeatMm ?? (concrete ? 4000 : worktopDefaultRepeatMm(stone));
  const roomKey = roomColor ? JSON.stringify([photo, cataloguePhoto?.uuid, roomRoughness, roomNormal, repeatX, repeatY, mirror, roomCoat, roomTint, relief]) : '';
  const cacheKey = color && `ceramicTile|${color}|${pitchX}x${pitchY}|${gap}|${courses}|${groutColor}|${roughness}|${roughnessCenter ?? ''}|${stone ?? (concrete ? 'concrete' : oak ? 'oak' : '')}|${repeat}|${roomKey}|${plainOak}|${coatRoughness ?? ''}`;
  const matRef = useMemo(() => {
    if (!cacheKey || !color) return undefined;
    const roughnessBand = floorTileRoughnessBand(roughness, roughnessCenter);
    let m = getCachedMaterial(cacheKey);
    if (!m && oak) {
      const texturePrefix = plainOak ? '/tile-surfaces/oak-front-' : '/tile-surfaces/oak-';
      m = oakFloorMaterial({ color, groutColor, pitchX, pitchY, gap, courses, repeat, roughness, roughnessBand, coatRoughness, sealed: !roomColor,
        plainGrain: plainOak, texture: suffix => loadTex(texturePrefix + suffix + '.jpg', suffix === 'color', 1) });
      setCachedMaterial(cacheKey, m);
    }
    if (!m && (stone || concrete || roomColor)) {
      const texture = (suffix: string) => loadTex('/tile-surfaces/' + stone + '-' + suffix + '.jpg', suffix === 'color', 1);
      const concreteTexture = () => loadTex('/tile-surfaces/ceiling-cast-concrete.png', true, 1);
      const options: THREE.MeshStandardMaterialParameters = {
        color: roomTint ? new THREE.Color(photo || cataloguePhoto ? '#ffffff' : color).multiply(new THREE.Color(roomTint))
          : photo || cataloguePhoto ? '#ffffff' : color,
        map: cataloguePhoto ?? (photo ? loadTex(photo, true, 1, true, mirror) : stone ? texture('color') : concrete ? concreteTexture() : null),
        roughnessMap: roomRoughness ? loadTex(roomRoughness, false, 1, true, mirror)
          : stone ? texture('roughness') : loadTex(ceramicRoughness, false, 1, true),
        ...(roomNormal ? { normalMap: loadTex(roomNormal, false, 1, true, mirror), normalScale: new THREE.Vector2(relief, relief) } : {
          bumpMap: travertine ? loadTex(travertineHeight, false, 1, true)
            : stone ? texture('height') : concrete ? concreteTexture() : loadTex(ceramicTone, false, 1, true),
          bumpScale: relief * (travertine ? .000133 * (roughness < .2 ? .4 : 1)
            : concrete ? .00035 : roughness < .2 ? .000028 : .00007),
        }),
      };
      m = roomCoat > 0 ? new THREE.MeshPhysicalMaterial({
        ...options,
        clearcoat: roomCoat,
        clearcoatRoughness: (roughnessBand[0] + roughnessBand[1] / 2) * .7,
      }) : new THREE.MeshStandardMaterial(options);
      const centeredTileRoughness = (roomColor && roomRoughness) || stone ? roughnessCenter : undefined;
      const tileRoughnessMap = m.roughnessMap;
      const sheenKey = centeredTileRoughness === undefined ? '' : `-${centeredTileRoughness}-${roughnessBand[1]}`;
      m.customProgramCacheKey = () => roomColor ? `tile-room-finish-${mirror && !!roomNormal}-${roomCoat > 0}${sheenKey}`
        : concrete ? 'tile-concrete-finish' : `tile-stone-finish${sheenKey}${travertine ? '-travertine' : ''}`;
      m.onBeforeCompile = shader => {
        shader.uniforms.stoneScale = { value: roomColor ? new THREE.Vector2(1000 / repeatX, 1000 / repeatY)
          : concrete ? new THREE.Vector2(1000 / repeat, 1000 / repeat)
          : new THREE.Vector2(pitchX / repeat, pitchY * courses / repeat) };
        shader.uniforms.tilePitch = { value: new THREE.Vector2(pitchX, pitchY) };
        shader.uniforms.tileCourses = { value: courses };
        shader.uniforms.tileGap = { value: gap };
        shader.uniforms.jointColor = { value: new THREE.Color(groutColor) };
        shader.uniforms.stoneRoughness = { value: new THREE.Vector2(...roughnessBand) };
        const tileRoughness = centeredTileRoughness === undefined
          ? 'stoneRoughness.x + stoneRoughness.y * roughnessFactor' : 'roughnessFactor';
        shader.vertexShader = 'uniform vec2 stoneScale; varying vec2 vTilePitchUv;\n' + shader.vertexShader.replace('#include <uv_vertex>', `
          #include <uv_vertex>
          vTilePitchUv = uv;
          vec2 finishUv = ${roomColor || concrete ? 'position.xz' : 'uv'} * stoneScale;
          #ifdef USE_MAP
            vMapUv = finishUv;
          #endif
          #ifdef USE_BUMPMAP
            vBumpMapUv = finishUv;
          #endif
          #ifdef USE_NORMALMAP
            vNormalMapUv = finishUv;
          #endif
          vRoughnessMapUv = finishUv;
        `);
        shader.fragmentShader = 'varying vec2 vTilePitchUv; uniform vec2 tilePitch, stoneRoughness; uniform float tileCourses, tileGap; uniform vec3 jointColor;\n' + shader.fragmentShader
          .replace('#include <map_fragment>', `
            #include <map_fragment>
            vec2 cell = vTilePitchUv * vec2(1.0, tileCourses);
            if (tileCourses > 1.0) cell.x += mod(floor(cell.y), 2.0) * 0.5;
            vec2 edges = (0.5 - abs(fract(cell) - 0.5)) * tilePitch;
            float distanceToJoint = min(edges.x, edges.y);
            float footprint = max(fwidth(distanceToJoint), 0.25);
            float stoneFace = tileGap <= 0.0 ? 1.0 : smoothstep(tileGap*0.5-footprint, tileGap*0.5+footprint, distanceToJoint);
            diffuseColor.rgb = mix(jointColor, diffuseColor.rgb, stoneFace);
          `).replace('#include <roughnessmap_fragment>', `
            #include <roughnessmap_fragment>
            roughnessFactor = mix(0.8, ${tileRoughness}, stoneFace);
          `);
        if (centeredTileRoughness !== undefined && tileRoughnessMap) {
          applyCenteredRoughnessMap(shader, tileRoughnessMap, centeredTileRoughness, roughnessBand[1]);
        }
        if (roomCoat > 0) {
          shader.fragmentShader = shader.fragmentShader.replace('#include <lights_physical_fragment>',
            '#include <lights_physical_fragment>\nmaterial.clearcoat *= stoneFace;');
        }
        if (travertine) {
          shader.fragmentShader = shader.fragmentShader.replace('#include <normal_fragment_maps>',
            THREE.ShaderChunk.normal_fragment_maps.replace('dHdxy_fwd()', 'dHdxy_fwd() * stoneFace'));
        }
        if (mirror && roomNormal)
          shader.fragmentShader = shader.fragmentShader.replace('#include <normal_fragment_maps>', mirroredPhotoNormals);
      };
      setCachedMaterial(cacheKey, m);
    }
    if (!m) {
      m = ceramicFloorMaterial({ color, groutColor, pitchX, pitchY, gap, courses, roughness, roughnessBand,
        tone: loadTex(ceramicTone, false, 1, true), roughnessMap: loadTex(ceramicRoughness, false, 1, true) });
      setCachedMaterial(cacheKey, m);
    }
    return m;
  }, [cacheKey, color, gap, pitchX, pitchY, courses, groutColor, roughness, roughnessCenter, stone, concrete, oak, plainOak, repeat,
    cataloguePhoto, photo, roomColor, roomRoughness, roomNormal, repeatX, repeatY, mirror, roomCoat, roomTint, relief, travertine]);
  useEffect(() => {
    if (!cacheKey) return;
    pinCachedMaterial(cacheKey);
    return () => unpinCachedMaterial(cacheKey);
  }, [cacheKey]);
  return matRef;
}

function FalseCeilingMesh({
  ceiling,
  heightMm,
  points,
  lights,
  concealed,
}: {
  ceiling: FalseCeiling;
  heightMm: number;
  points: ReturnType<typeof falseCeilingPolygon>;
  lights: Space['lights'];
  concealed: boolean;
}) {
  const concretePanelJoints = ceiling.finish === 'panel-formed-concrete';
  const concrete = concretePanelJoints || ceiling.finish === 'cast-concrete';
  const geom = useMemo(() => {
    if (points.length < 3) return null;
    const shape = new THREE.Shape();
    shape.moveTo(points[0]!.x * M, points[0]!.y * M);
    for (let i = 1; i < points.length; i++) shape.lineTo(points[i]!.x * M, points[i]!.y * M);
    shape.closePath();
    const depth = concealed ? CONCEALED_COVE_GEOMETRY.trayThicknessMm * M : 0;
    const g = depth ? new THREE.ExtrudeGeometry(shape, { depth, bevelEnabled: false }) : new THREE.ShapeGeometry(shape);
    if (concrete) {
      // Match the native render's four-metre tile in plan coordinates.
      const position = g.getAttribute('position');
      const uv = g.getAttribute('uv');
      for (let i = 0; i < position.count; i++) uv.setXY(i, position.getX(i) / 4, position.getY(i) / 4);
    }
    g.rotateX(Math.PI / 2);
    if (depth) g.translate(0, depth, 0);
    return g;
  }, [points, concealed, concrete]);
  useEffect(() => () => geom?.dispose(), [geom]);

  if (!geom) return null;
  const yM = heightMm * M;

  return (
    <group>
      <mesh
        name="False ceiling"
        geometry={geom}
        position={[0, yM, 0]}
        material={mat(ceiling.color ?? '#f8fafc', concrete
          ? { roughness: 0.9, metalness: 0, textureUrl: '/tile-surfaces/ceiling-concrete-continuous.png', concretePanelJoints }
          : { roughness: 0.95 })}
        receiveShadow
      />
      {ceiling.coveHeightMm && ceiling.coveHeightMm > 0 && points && (
        <CoveStrip
          polygon={points}
          yM={yM}
          heightM={(ceiling.coveHeightMm ?? 0) * M}
          insetM={(ceiling.coveInsetMm ?? 80) * M}
          color={ceiling.coveColor ?? '#fff8e7'}
          lights={lights}
          managed={hasManagedCeilingCove({ falseCeiling: ceiling, lights })}
          concealed={concealed}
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
  lights,
  managed,
  concealed,
}: {
  polygon: { x: number; y: number }[];
  yM: number;
  heightM: number;
  insetM: number;
  color: string;
  lights: Space['lights'];
  managed: boolean;
  concealed: boolean;
}) {
  const segs = useMemo(() => ceilingCoveEdges(polygon, insetM/M), [polygon,insetM]);

  const fixtures = useMemo(() => new Map(lights?.map(light => [light.id, light])), [lights]);
  const lit = useMemo(() => new THREE.MeshStandardMaterial({
    color, emissive: color, emissiveIntensity: 1.4, roughness: 0.4,
  }), [color]);
  const unlit = useMemo(() => new THREE.MeshStandardMaterial({
    color, emissiveIntensity: 0, roughness: 0.4,
  }), [color]);
  useEffect(() => () => { lit.dispose(); unlit.dispose(); }, [lit, unlit]);
  if (concealed) initAreaLightUniforms();

  return (
    <group>
      {segs.map((s, i) => {
        const fixtureId = COVE_LIGHT_ID_PREFIX + i;
        const fixture = fixtures.get(fixtureId);
        const on = !managed || Boolean(fixture?.kind === 'cove' && !fixture.hidden &&
          fixture.on !== false && (fixture.lumens ?? 420) > 0);
        const stock = fixture && fixture.iesPreset === 'cove-strip' && !fixture.iesUrl && !fixture.target && !fixture.style &&
          Math.abs(fixture.x - s.x) <= 1 && Math.abs(fixture.y - s.y) <= 1 &&
          Math.abs(fixture.z - yM / M) <= 1 && Math.abs((fixture.length ?? 0) - s.length) <= 1;
        if (concealed && (!fixture || stock)) {
          if (!on) return null;
          const tint = new THREE.Color().setHex(kelvinToRgbHex(fixture?.kelvin ?? 2700)).multiply(new THREE.Color(color));
          const center = yM + CONCEALED_COVE_GEOMETRY.emitterOffsetMm * M;
          const width = s.length * M;
          return <group key={i} position={[s.x*M, center, s.y*M]} rotation={[0, -s.angle, 0]}>
            <rectAreaLight name={fixtureId + '-upward'} rotation={[Math.PI / 2, 0, 0]} width={width} height={.02}
              color={tint} intensity={luminousPreviewIntensity(tint, (fixture?.lumens ?? 420) / (Math.PI * width * .02))} />
          </group>;
        }
        return <mesh key={i} name={fixtureId + '-strip'} position={[s.x*M, yM-heightM/2, s.y*M]}
          rotation={[0,-s.angle,0]} material={on ? lit : unlit}>
          <boxGeometry args={[s.length*M, heightM, 0.02]} />
        </mesh>;
      })}
    </group>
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
      <ViewportMirrorBudget>
        {catalog.map((d) => <CatalogDecorMesh key={d.id} inst={d} decor={catalog} />)}
      </ViewportMirrorBudget>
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
  const model = useGLTF(url);
  return <SupplierFurnitureMesh inst={inst} url={url} model={model} />;
}

function PersonalFurniture({ inst, url }: { inst: DecorInstance; url: string }) {
  const designId = useOptionalDesignId();
  const userId = useAuthStore(s => s.user?.id);
  const {data: model} = useQuery({
    queryKey:['personal-furniture-mesh', userId, designId, url],
    queryFn: async ({signal}) => {
      const response = await designApi.get<ArrayBuffer>(url.slice('/api/v1'.length), {
        params:{designId}, signal, responseType:'arraybuffer',
      });
      const { GLTFLoader } = await import('three/examples/jsm/loaders/GLTFLoader.js');
      return new GLTFLoader().parseAsync(response.data, '');
    },
    staleTime: Infinity, structuralSharing:false,
  });
  return model ? <SupplierFurnitureMesh inst={inst} url={url} model={model} /> : <ProceduralFurniture inst={inst} />;
}

type FurnitureMeshData = Pick<GLTF, 'scene'> & {
  parser: Pick<GLTF['parser'], 'json' | 'associations' | 'getDependency' | 'assignFinalMaterial'>;
};

function SupplierFurnitureMesh({ inst, url, model }: { inst: DecorInstance; url: string; model: FurnitureMeshData }) {
  const { scene, parser } = model;
  const useReferenceBounds = isFloorDrapeThrowModel(inst.catalogItemId, url) || isLowerFoldDuvetModel(inst.catalogItemId, url);
  const { root, size, anchor } = useMemo(() => {
    const root = scene.clone(true);
    root.traverse(node => { if (node instanceof THREE.Mesh) node.castShadow = node.receiveShadow = true; });
    const box = new THREE.Box3().setFromObject(root, true);
    if (useReferenceBounds) {
      // Fit the bed frame as authored, even when the hem extends past the foot.
      const { min, max }: { min?: unknown; max?: unknown } =
        parser.json.asset?.extras?.lamnaReferenceBounds ?? {};
      const valid = (value: unknown): value is [number, number, number] =>
        Array.isArray(value) && value.length === 3 && value.every(Number.isFinite);
      if (valid(min) && valid(max) && min.every((value, axis) => value < max[axis])) {
        const reference = new THREE.Box3(new THREE.Vector3(...min), new THREE.Vector3(...max));
        if (box.clone().expandByScalar(.0001).containsBox(reference)) box.copy(reference);
      }
    }
    const center = box.getCenter(new THREE.Vector3());
    return { root, size: box.getSize(new THREE.Vector3()), anchor: new THREE.Vector3(-center.x, -box.min.y, -center.z) };
  }, [scene, parser, useReferenceBounds]);
  const fit = furnitureModelFit(inst)!;
  const light = supplierLampOptics(inst);
  const bulbMaterial = light?.material;
  const bulbColor = light?.color;
  const bulbLumens = light?.lumens ?? 0;
  const upholsteries = useMemo(() => [supplierUpholstery(inst), supplierThrowUpholstery(inst)], [inst]);
  const glaze = inst.ceramicGlaze === 'gloss' && supportsCeramicGlaze(inst);
  const tabletopVarnish = useMemo(() => supplierTabletopVarnish(inst), [inst]);
  const valid = Math.min(size.x, size.y, size.z) > 0;
  useEffect(() => {
    if (!valid) return;
    let live = true;
    let detach: (() => void) | undefined;
    const materialCopies = new Map<THREE.Material, THREE.Material>();
    const textureCopies: THREE.Texture[] = [];
    const instanceMaterial = (material: THREE.Material) => {
      if (!(material instanceof THREE.MeshStandardMaterial)) return material;
      const upholstery = upholsteries.find(finish => finish && material.name.startsWith(finish.materialPrefix));
      const isBulb = material.name === bulbMaterial && bulbLumens;
      const varnish = tabletopVarnish?.materials.includes(material.name) ? tabletopVarnish : undefined;
      const coat = glaze ? CERAMIC_GLAZE : varnish;
      const fiberSheen = upholstery && 'fiberSheen' in upholstery ? upholstery.fiberSheen : undefined;
      if (!upholstery && !isBulb && !coat) return material;
      let instance = materialCopies.get(material);
      if (!instance) {
        const copy = (coat || fiberSheen) && !(material instanceof THREE.MeshPhysicalMaterial)
          ? new THREE.MeshPhysicalMaterial() : material.clone();
        if (copy instanceof THREE.MeshPhysicalMaterial) {
          if (!(material instanceof THREE.MeshPhysicalMaterial)) {
            THREE.MeshStandardMaterial.prototype.copy.call(copy, material);
            copy.defines = { STANDARD: '', PHYSICAL: '' };
          }
          if (coat) {
            copy.clearcoat = coat.weight;
            copy.clearcoatRoughness = coat.roughness;
          }
          if (fiberSheen) {
            copy.sheen = 1;
            copy.sheenColor.setRGB(...fiberSheen.color);
            copy.sheenRoughness = fiberSheen.roughness;
          }
        }
        if (upholstery?.color) {
          copy.color.set(upholstery.color);
          if (!('keepBaseColorTexture' in upholstery && upholstery.keepBaseColorTexture)) copy.map = null;
          if (copy instanceof THREE.MeshPhysicalMaterial && 'sheenTintWhiteShare' in upholstery
            && upholstery.sheenTintWhiteShare != null) {
            copy.sheenColor.copy(copy.color).lerp(new THREE.Color(0xffffff), upholstery.sheenTintWhiteShare);
          }
        }
        if (upholstery && 'profile' in upholstery && upholstery.profile) {
          const profile = upholstery.profile;
          copy.roughness = profile.roughness;
          copy.roughnessMap = null;
          copy.normalScale.set(profile.normalScale, Math.sign(copy.normalScale.y) * profile.normalScale);
          if (copy instanceof THREE.MeshPhysicalMaterial) {
            copy.specularIntensity = 1;
            copy.specularColor.setRGB(1, 1, 1);
            copy.sheen = profile.sheen > 0 ? 1 : 0;
            copy.sheenColor.setRGB(profile.sheen, profile.sheen, profile.sheen);
            copy.sheenRoughness = profile.sheenRoughness;
          }
        }
        if (upholstery && 'sheenScale' in upholstery && upholstery.sheenScale !== undefined && copy instanceof THREE.MeshPhysicalMaterial) {
          copy.sheenColor.multiplyScalar(upholstery.sheenScale);
        }
        if (upholstery && 'textureRepeatScale' in upholstery && upholstery.textureRepeatScale !== undefined) {
          const resizedTextures = new Map<THREE.Texture, THREE.Texture>();
          for (const slot of ['map', 'normalMap', 'roughnessMap', 'metalnessMap'] as const) {
            const original = copy[slot];
            if (!original) continue;
            let texture = resizedTextures.get(original);
            if (!texture) {
              texture = original.clone();
              texture.repeat.multiplyScalar(upholstery.textureRepeatScale);
              texture.needsUpdate = true;
              resizedTextures.set(original, texture);
              textureCopies.push(texture);
            }
            copy[slot] = texture;
          }
        }
        if (isBulb) {
          copy.emissive.set(bulbColor!);
          copy.emissiveIntensity = Math.min(5, bulbLumens / 100);
        }
        materialCopies.set(material, copy);
        instance = copy;
      }
      return instance;
    };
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
      if (live) {
        copy.material = material;
        if (mapping) parser.assignFinalMaterial(copy);
        copy.material = Array.isArray(copy.material) ? copy.material.map(instanceMaterial) : instanceMaterial(copy.material);
      }
    })).then(() => {
      if (live && (!inst.supplierVariant || index >= 0)) detach = registerSupplierInstance(inst.id, url + '#' + (inst.supplierVariant ?? ''));
    }).catch(() => { /* The capture readiness check reports an unavailable material. */ });
    return () => {
      live = false;
      detach?.();
      materialCopies.forEach(copy => copy.dispose());
      textureCopies.forEach(texture => texture.dispose());
    };
  }, [valid, inst.id, inst.supplierVariant, url, parser, scene, root, bulbMaterial, bulbColor, bulbLumens, upholsteries, glaze, tabletopVarnish]);
  if (!valid) return <ProceduralFurniture inst={inst} />;
  return <>
    <group position={[inst.position.x*M, fit.bottom*M, inst.position.y*M]} rotation={[0, THREE.MathUtils.degToRad(inst.orientation), 0]}>
      <group scale={[fit.width*M/size.x, fit.height*M/size.y, fit.depth*M/size.z]}>
        <group position={anchor}><primitive object={root} dispose={null} /></group>
      </group>
    </group>
    {!!light?.lumens && light.centers.map(([x, y, z], index) => (
      <pointLight key={index} position={[x*M, y*M, z*M]} color={light.color}
        intensity={previewPointIntensity(new THREE.Color(light.color), light.lumens)} decay={2} />
    ))}
  </>;
}

function CatalogDecorMesh({ inst, decor }: { inst: DecorInstance; decor: DecorInstance[] }) {
  const url = furnitureModelUrl(inst);
  return url ? <SupplierAssetBoundary key={url} fallback={<ProceduralFurniture inst={inst} />}>
    <Suspense fallback={<ProceduralFurniture inst={inst} />}>{url.startsWith('/api/v1/catalog/personal-models/')
      ? <PersonalFurniture inst={inst} url={url} /> : <SupplierFurniture inst={inst} url={url} />}</Suspense>
  </SupplierAssetBoundary> : <ProceduralFurniture inst={inst} decor={decor} />;
}

class SupplierAssetBoundary extends Component<{ fallback: React.ReactNode; children: React.ReactNode }, { failed: boolean }> {
  state = { failed: false };
  static getDerivedStateFromError() { return { failed: true }; }
  render() { return this.state.failed ? this.props.fallback : this.props.children; }
}

const linenGeometries = new Map<string, THREE.BufferGeometry>();

function clothGeometry(mesh: ReturnType<typeof bedLinenMesh>) {
  const geo = new THREE.BufferGeometry();
  const uv = new Float32Array(mesh.positions.length / 3 * 2);
  for (let i = 0; i < uv.length/2; i++) {
    uv[i*2] = (i % mesh.columns) / (mesh.columns-1);
    uv[i*2+1] = (Math.floor(i/mesh.columns) % mesh.rows) / (mesh.rows-1);
  }
  geo.setAttribute('position', new THREE.Float32BufferAttribute(mesh.positions, 3));
  geo.setAttribute('uv', new THREE.BufferAttribute(uv, 2));
  geo.setIndex(mesh.indices);
  geo.computeVertexNormals();
  return geo;
}

function linenGeometry(kind: BedLinen, panel?: FurniturePart['curtainPanel']) {
  const key = kind === 'curtain' ? kind + '-' + (panel ?? 'left') : kind;
  let geo = linenGeometries.get(key);
  if (!geo) {
    const mesh = bedLinenMesh(kind, panel);
    geo = clothGeometry(kind === 'curtain' ? curtainViewportSheet(mesh) : mesh);
    linenGeometries.set(key, geo);
  }
  return geo;
}

function DrapedGeometry({ part, decor }: { part: FurniturePart; decor: DecorInstance[] }) {
  const fitted = useMemo(() => {
    const mesh = drapedLinenMesh(part, decor);
    if (!mesh) return undefined;
    return clothGeometry(mesh);
  }, [part, decor]);
  useEffect(() => () => fitted?.dispose(), [fitted]);
  return <primitive object={fitted ?? linenGeometry(part.linen!)} attach="geometry" dispose={null} />;
}

function ThrowMaterial({ part }: { part: FurniturePart }) {
  const depth = part.size[2];
  const texture = useMemo(() => {
    const base = new THREE.Color(part.color);
    const yarn = base.clone().lerp(new THREE.Color('#e4d6b9'), .58);
    const mark = Math.min(.018, 9/Math.max(1,depth));
    const pixels = new Uint8Array(1024*4);
    for (let i = 0; i < 1024; i++) {
      const v = Math.min(i+.5, 1024-i-.5)/(1024*mark);
      const rgb = (v >= 3 && v < 3.5 || v >= 4.2 && v < 5.7 ? yarn : base).getHex();
      pixels.set([rgb >> 16, (rgb >> 8) & 255, rgb & 255, 255], i*4);
    }
    const map = new THREE.DataTexture(pixels, 1, 1024);
    map.colorSpace = THREE.SRGBColorSpace;
    map.magFilter = THREE.LinearFilter;
    map.minFilter = THREE.LinearMipmapLinearFilter;
    map.generateMipmaps = true;
    map.needsUpdate = true;
    return map;
  }, [part.color, depth]);
  useEffect(() => () => texture.dispose(), [texture]);
  return <meshPhysicalMaterial map={texture} roughness={part.roughness} sheen={.28} sheenColor={part.color} />;
}

function luminousPreviewIntensity(color: THREE.Color, nominal: number) {
  return nominal / Math.max(.05, .2126 * color.r + .7152 * color.g + .0722 * color.b);
}

/** Match omnidirectional sources to the editor's daylight and exposure scale. */
function previewPointIntensity(color: THREE.Color, lumens: number) {
  return luminousPreviewIntensity(color, lumens * 6 / 800);
}

function FurnitureWelting({ part }: { part: FurniturePart }) {
  const paths = useMemo(() => part.welting?.paths.map(path => {
    const points = path.map(([x, y, z]) => new THREE.Vector3(x * M, y * M, z * M));
    const curve = new THREE.CurvePath<THREE.Vector3>();
    points.forEach((point, index) => curve.add(new THREE.LineCurve3(point, points[(index + 1) % points.length]!)));
    return curve;
  }) ?? [], [part.welting]);
  if (!part.welting) return null;
  return (
    <group position={[part.center[0] * M, part.center[1] * M, part.center[2] * M]} rotation={[0, part.yaw, 0]}>
      {paths.map((path, index) => (
        <mesh key={index}>
          <tubeGeometry args={[path, 320, part.welting!.radiusMm * M, 5, true]} />
          <meshStandardMaterial color="#cbc9c3" roughness={.89} />
        </mesh>
      ))}
    </group>
  );
}

function FurnitureSurfaceGeometry({ mesh, brushed }: { mesh: NonNullable<FurniturePart['mesh']>; brushed: boolean }) {
  const geometry = useMemo(() => {
    const result = new THREE.BufferGeometry();
    result.setAttribute('position', new THREE.Float32BufferAttribute(mesh.positions, 3));
    result.setIndex(mesh.indices);
    if (mesh.normals) result.setAttribute('normal', new THREE.Float32BufferAttribute(mesh.normals, 3));
    else result.computeVertexNormals();
    if (brushed) addFurnitureBrushTangents(result);
    return result;
  }, [mesh, brushed]);
  useEffect(() => () => geometry.dispose(), [geometry]);
  return <primitive attach="geometry" object={geometry} />;
}

const scannedWoolSurface = { url: new URL('../../../../server/scripts/surfaces/wool-rug-color.png', import.meta.url).href, repeat: 1.7 };
const mappedRugSurfaces = {
  'rug-chevron-weave': { url: new URL('../../../../server/scripts/surfaces/chevron-weave.png', import.meta.url).href, repeat: .112 },
  'rug-scanned-wool': scannedWoolSurface,
  'rug-diamond-wool': scannedWoolSurface,
};
type MappedRugFinish = keyof typeof mappedRugSurfaces;

function isMappedRug(finish: FurniturePart['finish']): finish is MappedRugFinish {
  return finish !== undefined && Object.hasOwn(mappedRugSurfaces, finish);
}

function mappedRugMaterial(part: FurniturePart, finish: MappedRugFinish, scaled: boolean) {
  const surface = mappedRugSurfaces[finish];
  const width = scaled ? part.size[0] * M : 1;
  const depth = scaled ? part.size[2] * M : 1;
  const repeatMetres = surface.repeat * (part.rugTextureScalePercent ?? 100) / 100;
  const key = [finish, part.color, part.roughness, width, depth, repeatMetres].join('|');
  const cached = getCachedMaterial(key);
  if (cached) return cached;
  const scanned = finish !== 'rug-chevron-weave';
  const weave = loadTex(surface.url, scanned, 1);
  const relief = scanned
    ? loadTex(new URL('../../../../server/scripts/surfaces/wool-rug-height.png', import.meta.url).href, false, 1)
    : weave;
  const roughnessMap = scanned
    ? loadTex(new URL('../../../../server/scripts/surfaces/wool-rug-roughness.png', import.meta.url).href, false, 1)
    : null;
  const material = new THREE.MeshPhysicalMaterial({
    color: part.color, roughness: scanned ? 1 : part.roughness, map: weave, roughnessMap,
    bumpMap: relief, bumpScale: scanned ? .00072 : .000293,
    sheen: part.sheen, sheenColor: new THREE.Color(part.color), sheenRoughness: .82,
  });
  material.customProgramCacheKey = () => [finish, width, depth, repeatMetres].join('|');
  material.onBeforeCompile = shader => {
    shader.vertexShader = shader.vertexShader.replace('#include <uv_vertex>', `
      #include <uv_vertex>
      vMapUv = vec2(position.x * ${width.toFixed(6)}, -position.z * ${depth.toFixed(6)}) / ${repeatMetres.toFixed(6)};
      vBumpMapUv = vMapUv;
      #ifdef USE_ROUGHNESSMAP
        vRoughnessMapUv = vMapUv;
      #endif
    `);
    const diamondDye = finish === 'rug-diamond-wool' ? `
      // Keep the diamond repeat in metres, independently of fibre map scale.
      vec2 rugPosition = vMapUv * ${repeatMetres.toFixed(6)};
      vec2 diagonal = vec2(rugPosition.x + rugPosition.y, rugPosition.x - rugPosition.y) / 0.72;
      vec2 phase = fract(diagonal);
      vec2 distanceToLine = min(phase, 1.0 - phase);
      diffuseColor.rgb *= mix(0.68, 1.025, smoothstep(0.012, 0.028, min(distanceToLine.x, distanceToLine.y)));
    ` : '';
    const pileColor = scanned
      ? 'diffuseColor.rgb *= dot(texture2D(map, vMapUv).rgb, vec3(0.2126, 0.7152, 0.0722)) / 0.4396;'
      : 'diffuseColor.rgb *= mix(0.58, 1.04, texture2D(map, vMapUv).r);';
    shader.fragmentShader = shader.fragmentShader.replace('#include <map_fragment>', pileColor + diamondDye);
  };
  setCachedMaterial(key, material);
  return material;
}

function furnitureTabletopStone(part: FurniturePart) {
  return part.finish === 'White Marble' ? 'marble-white' : part.finish === 'Beige Travertine' ? 'travertine-beige' : undefined;
}

function FurniturePartMaterial({ part, sheen = 0 }: { part: FurniturePart; sheen?: number }) {
  const stone = furnitureTabletopStone(part);
  if (stone) return <primitive object={marbleWorktopMaterial(stone, part.roughness, {}, '#ffffff', 100, stone === 'marble-white' ? 1 : 1.2)} attach="material" />;
  if (part.finish === 'oven-door-glass') {
    return <meshPhysicalMaterial transmission={1} ior={1.5} roughness={part.roughness}
      thickness={part.size[2] * M} attenuationColor={part.color} attenuationDistance={0.005} />;
  }
  return <meshPhysicalMaterial color={part.color} roughness={part.roughness} metalness={part.metalness ?? 0}
    clearcoat={part.finish === 'appliance-enamel' ? .35 : part.clearcoat ?? 0}
    clearcoatRoughness={part.coatRoughness ?? .18}
    sheen={sheen} sheenColor={part.color}
    {...(part.finish === 'brushed-steel' ? furnitureBrush : {})} />;
}

function FurnitureMeshPart({ part }: { part: FurniturePart }) {
  return <mesh position={[part.center[0]*M, part.center[1]*M, part.center[2]*M]}
    rotation={[0, part.yaw, 0]} scale={[part.size[0]*M, part.size[1]*M, part.size[2]*M]}
    castShadow receiveShadow>
    <FurnitureSurfaceGeometry mesh={part.mesh!} brushed={part.finish === 'brushed-steel'} />
    <FurniturePartMaterial part={part} />
  </mesh>;
}

function FurnitureRoundedPart({ part }: { part: FurniturePart }) {
  return <mesh position={[part.center[0]*M, part.center[1]*M, part.center[2]*M]}
    rotation={[0, part.yaw, 0]} castShadow receiveShadow>
    <RoundedBoxGeometry ref={part.finish === 'brushed-steel' ? addFurnitureBrushTangents : undefined}
      args={[part.size[0]*M, part.size[1]*M, part.size[2]*M]} radius={part.cornerRadiusMm!*M} smoothness={3} />
    {isMappedRug(part.finish) ? <primitive object={mappedRugMaterial(part, part.finish, false)} attach="material" />
      : <FurniturePartMaterial part={part} sheen={part.sheen} />}
  </mesh>;
}

function FurniturePrimitivePart({ part }: { part: FurniturePart }) {
  const brushed = part.finish === 'brushed-steel';
  const ovenGlass = part.finish === 'oven-door-glass';
  const stone = furnitureTabletopStone(part);
  const brushTangents = brushed ? addFurnitureBrushTangents : undefined;
  return <mesh position={[part.center[0]*M, part.center[1]*M, part.center[2]*M]}
    rotation={[0, part.yaw, 0]} scale={[part.size[0]*M, part.size[1]*M, part.size[2]*M]}
    material={isMappedRug(part.finish) ? mappedRugMaterial(part, part.finish, true)
      : part.emission || brushed || ovenGlass || stone ? undefined : mat(part.color, {
        roughness: part.roughness, metalness: part.metalness, clearcoat: part.clearcoat, coatRoughness: part.coatRoughness,
      })}
    castShadow={part.finish !== 'pendant-inner-lamp' && !ovenGlass} receiveShadow>
    {part.emission ? <meshStandardMaterial color={part.color} roughness={part.roughness} emissive={part.color} emissiveIntensity={part.emission} /> :
      brushed || ovenGlass || stone ? <FurniturePartMaterial part={part} /> : null}
    {part.profile ? <latheGeometry ref={brushTangents} args={[part.profile.map(([r, y]) => new THREE.Vector2(r, y)), 48]} /> :
      part.shape === 'sphere' ? <sphereGeometry ref={brushTangents} args={[0.5, 24, 16]} /> :
      part.shape === 'cylinder' ? <cylinderGeometry ref={brushTangents} args={[0.5, 0.5, 1, 32]} /> : <boxGeometry ref={brushTangents} />}
  </mesh>;
}

function CurtainViewportMaterial({ part }: { part: FurniturePart }) {
  const opacity = curtainViewportOpacity(part.curtainFabric, part.curtainYarnWidthPercent);
  const tone = useMemo(() => loadTex(weaveTone, false, 1, true), []);
  const roughness = useMemo(() => loadTex(weaveRoughness, false, 1, true), []);
  return <meshPhysicalMaterial color={part.color} roughness={part.roughness} sheen={.28}
    sheenColor={part.color} side={THREE.DoubleSide} transparent={opacity < 1} opacity={opacity}
    depthWrite={opacity === 1} forceSinglePass map={tone} bumpMap={tone} bumpScale={.00025 * .42}
    roughnessMap={roughness} onBeforeCompile={applyCurtainWeave} />;
}

function CurtainViewportGeometry({ part }: { part: FurniturePart }) {
  const { curtainPanel, curtainGather, curtainFold, curtainClosedWidth } = part;
  const [width, height, depth] = part.size;
  const geometry = useMemo(() => {
    const sheet = curtainViewportSheet(curtainLinenMesh({ size: [width, height, depth],
      curtainPanel, curtainGather, curtainFold, curtainClosedWidth }));
    const mesh = clothGeometry(sheet);
    mesh.setAttribute('uv', new THREE.BufferAttribute(curtainWeaveUv(sheet, [width, height, depth]), 2));
    return mesh;
  }, [curtainPanel, curtainGather, curtainFold, curtainClosedWidth, width, height, depth]);
  useEffect(() => () => geometry.dispose(), [geometry]);
  return <primitive object={geometry} attach="geometry" />;
}

function FurnitureAreaEmitter({ part, lumens }: { part: FurniturePart; lumens: number }) {
  initAreaLightUniforms();
  const [x, y, z] = part.center;
  const [width, thickness, depth] = part.size;
  const color = new THREE.Color(part.color);
  const intensity = luminousPreviewIntensity(color, lumens / (85 * width * depth * M * M));
  return <group position={[x*M, (y - thickness/2)*M - .001, z*M]} rotation={[0, part.yaw, 0]}>
    <rectAreaLight rotation={[-Math.PI / 2, 0, 0]} width={width*M} height={depth*M} color={color} intensity={intensity} />
  </group>;
}

function ProceduralFurniture({ inst, decor }: { inst: DecorInstance; decor?: DecorInstance[] }) {
  // The viewport uses the same flat mirror plane for both optical constructions.
  const parts = useMemo(() => catalogFurnitureParts(inst.mirrorConstruction
    ? { ...inst, mirrorConstruction: undefined } : inst), [inst]);
  return <group>{parts.map((part, index) => part.lightBulb && (part.lightBulb.downwardArea ?
    <FurnitureAreaEmitter key={'bulb-' + index} part={part} lumens={part.lightBulb.lumens} /> :
    <pointLight key={'bulb-' + index} position={[part.center[0]*M, part.center[1]*M, part.center[2]*M]}
      color={part.color} intensity={previewPointIntensity(new THREE.Color(part.color), part.lightBulb.lumens)} decay={2} />
  ))}{parts.map((part, index) => part.welting && <FurnitureWelting key={'welting-' + index} part={part} />)}{parts.map((part, index) => part.linen ? (
    <mesh key={index} position={[part.center[0]*M, part.center[1]*M, part.center[2]*M]}
      rotation={[0, part.yaw, 0]} scale={[part.size[0]*M, part.size[1]*M, part.size[2]*M]}
      castShadow receiveShadow>
      {part.linen === 'curtain' ? <CurtainViewportGeometry part={part} />
        : decor && (part.linen === 'throw' || part.linen === 'quilt' || part.linen === 'cushion')
        ? <DrapedGeometry part={part} decor={decor} />
        : <primitive object={linenGeometry(part.linen, part.curtainPanel)} attach="geometry" dispose={null} />}
      {part.linen === 'throw' ? <ThrowMaterial part={part} /> : part.linen === 'curtain' ? <CurtainViewportMaterial part={part} /> :
        <meshPhysicalMaterial color={part.color} roughness={part.roughness} sheen={0.28} sheenColor={part.color} />}
    </mesh>
  ) : part.mesh ? (
    part.planarMirror
      ? <ViewportMirrorPane key={index} id={inst.id} part={part}><FurnitureMeshPart part={part} /></ViewportMirrorPane>
      : <FurnitureMeshPart key={index} part={part} />
  ) : part.cornerRadiusMm ? (
    <FurnitureRoundedPart key={index} part={part} />
  ) : part.finish === 'pendant-clear-globe' || part.finish === 'pendant-etched-globe' ? (
    <mesh key={index} position={[part.center[0]*M, part.center[1]*M, part.center[2]*M]}
      scale={[part.size[0]*M, part.size[1]*M, part.size[2]*M]} receiveShadow>
      <meshPhysicalMaterial color="#e5edf1"
        roughness={part.highHazeGlobe ? .388 : part.finish === 'pendant-etched-globe' ? .24 : .08}
        opacity={part.highHazeGlobe ? .7 : part.finish === 'pendant-etched-globe' ? .48 : .22} transparent depthWrite={false} />
      <sphereGeometry args={[0.5, 24, 16]} />
    </mesh>
  ) : (
    <FurniturePrimitivePart key={index} part={part} />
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
function OpeningProfileGeometry({ profile }: { profile: WindowProfileGeometry }) {
  const geometry = useMemo(() => {
    const indexed = importMeshToBufferGeometry(profile);
    const result = indexed.toNonIndexed();
    indexed.dispose();
    if (profile.cornerNormals) {
      result.setAttribute('normal', new THREE.Float32BufferAttribute(profile.cornerNormals, 3));
    } else {
      result.computeVertexNormals();
    }
    return result;
  }, [profile]);
  useEffect(() => () => geometry.dispose(), [geometry]);
  return <primitive object={geometry} attach="geometry" />;
}

function OpeningTrimLayer({ room, visibleWallIds, visibleWindowIds }: {
  room: Space;
  visibleWallIds: ReadonlySet<string>;
  visibleWindowIds: ReadonlySet<string>;
}) {
  const parts = useMemo<ReturnType<typeof openingTrim>>(() => [...roomSkirting(room), ...roomServicePointPlates(room), ...room.walls.flatMap(wall =>
    openingTrim(wall, room.doors ?? [], room.windows ?? [], room.windowFrameColor, room.windowFrameSheen))], [room]);
  const masonry = useMemo(() => room.walls.filter(wall => visibleWallIds.has(wall.id)).flatMap(wall => {
    const paint = room.wallTreatments?.find(treatment => treatment.wallId === wall.id && !treatment.hidden && !treatment.shapeMask);
    return (room.windows ?? []).filter(win => win.wallId === wall.id && visibleWindowIds.has(win.id)).flatMap(win =>
      openingArchMasonry(wall, win).map(part => ({ ...part, paint })));
  }), [room, visibleWallIds, visibleWindowIds]);
  return <group>
    {parts.map(p => (
      <mesh key={p.key} name={p.key} position={[(p.x + p.width/2)*M, p.y*M, (p.z + p.depth/2)*M]}
        rotation={[0, -p.rotation*Math.PI/180, 0]}
        material={mat(p.color, 'roughness' in p && typeof p.roughness === 'number' ? { roughness: p.roughness } : undefined)} castShadow receiveShadow>
        {p.geometry ? <OpeningProfileGeometry profile={p.geometry} /> :
          <boxGeometry args={[p.width*M, p.height*M, p.depth*M]} />}
      </mesh>
    ))}
    {masonry.map(p => <mesh key={p.key} name={p.key}
      position={[(p.x + p.width/2)*M, p.y*M, (p.z + p.depth/2)*M]} rotation={[0, -p.rotation*Math.PI/180, 0]}
      material={wallPaintMaterial(p.paint?.paintColor ?? '#e2e8f0', p.paint?.paintSheen, p.paint?.plasterVariationPercent)} castShadow receiveShadow>
      <OpeningProfileGeometry profile={p.geometry} />
    </mesh>)}
  </group>;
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
    const fixtures = [...(room.lights ?? []), ...resolveCeilingDownlights(room).generated].filter(l => !l.hidden);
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

function FillerMesh({ filler, walls, doors, windows }: {
  filler: Filler;
  walls: Wall[];
  doors: Door[] | undefined;
  windows: WindowOpening[] | undefined;
}) {
  const { data: materials } = useMaterials();
  const pbr = materials?.find(material => material.name === filler.material)?.pbr;
  const box = fillerDisplayBox(filler);
  const geometry = useMemo(() => {
    const body = scribedFillerDisplayMesh(filler, walls, doors, windows);
    if (!body) return undefined;
    const mesh = importMeshToBufferGeometry(body);
    if (body.uv) mesh.setAttribute('uv', new THREE.Float32BufferAttribute(body.uv, 2));
    return mesh;
  }, [filler, walls, doors, windows]);
  useEffect(() => () => geometry?.dispose(), [geometry]);
  if (box.height <= 0) return null;
  return (
    <mesh
      name={`filler:${filler.id}`}
      position={[box.x * M, box.y * M, box.z * M]}
      rotation={[0, geometry ? 0 : -box.rotation * Math.PI / 180, 0]}
      material={mat(pbr?.albedo ? '#ffffff' : colorForMaterial(filler.material), {
        roughness: .85, metalness: 0, ...stockSurface(filler.material), pbr,
      })}
      castShadow
      receiveShadow
    >
      {geometry
        ? <primitive object={geometry} attach="geometry" />
        : <boxGeometry args={[box.width * M, box.height * M, box.depth * M]} />}
    </mesh>
  );
}

/**
 * Worktop / countertop slab. We extrude the polygon vertically by
 * `thickness` and seat it at `topZ - thickness` so the polygon sits on
 * the cabinet tops. Edge profile only changes the material treatment
 * (true profile geometry would need a sweep â€” kept as a follow-up).
 */
const marbleScanMeanRoughness = {
  'marble-white': .116,
  'marble-grey': .066,
  'marble-black': .366,
  'travertine-beige': .026,
};

function marbleWorktopMaterial(stone: keyof typeof marbleScanMeanRoughness, roughness: number, mapped: Pick<MatOpts, 'cabinetRoughness' | 'cabinetNormal' | 'cabinetRoughnessRange' | 'centerMappedRoughness'>, tint = '#ffffff', reliefPercent = 100, tabletopRepeat?: number) {
  const { cabinetRoughness, cabinetNormal, cabinetRoughnessRange, centerMappedRoughness } = mapped;
  const key = ['worktop', stone, roughness, cabinetRoughness, cabinetNormal, cabinetRoughnessRange?.join(','), centerMappedRoughness, tint, reliefPercent, tabletopRepeat].join('|');
  const cached = getCachedMaterial(key);
  if (cached) return cached;
  const texture = (channel: string) => loadTex(`/tile-surfaces/${stone}-${channel}.jpg`, channel === 'color', 1);
  const travertine = stone === 'travertine-beige';
  const material = new THREE.MeshStandardMaterial({
    map: texture('color'), roughness: cabinetRoughness ? 1 : roughness,
    roughnessMap: cabinetRoughness ? loadTex(cabinetRoughness, false, 1) : texture('roughness'),
    ...(cabinetNormal ? {
      normalMap: loadTex(cabinetNormal, false, 1),
      normalScale: new THREE.Vector2().setScalar(reliefPercent / 100),
    } : {
      bumpMap: travertine ? loadTex(travertineHeight, false, 1, true) : texture('height'),
      bumpScale: (travertine ? .000133 : .000072) * reliefPercent / 100,
    }),
  });
  if (tabletopRepeat) material.name = 'Stone tabletop: ' + stone;
  material.onBeforeCompile = shader => {
    if (tabletopRepeat) {
      shader.vertexShader = shader.vertexShader.replace('#include <uv_vertex>', `
        #include <uv_vertex>
        vec3 slabWorld = (modelMatrix * vec4(position, 1.0)).xyz;
        // Model axes include the fitted table dimensions. Divide out their
        // squared lengths before transforming the normal to world space.
        mat3 slabAxes = mat3(modelMatrix);
        vec3 slabScaleSquared = vec3(dot(slabAxes[0], slabAxes[0]),
          dot(slabAxes[1], slabAxes[1]), dot(slabAxes[2], slabAxes[2]));
        vec3 slabNormal = normalize(slabAxes * (normal / slabScaleSquared));
        float returnDepth = (0.5 - position.y) * sqrt(slabScaleSquared.y);
        vec3 slabSample = slabWorld + slabNormal * returnDepth;
        vec2 slabUv = vec2(1.0, 0.0) + vec2(slabSample.z, slabSample.x) / ${tabletopRepeat.toFixed(3)};
        vMapUv = slabUv;
        vRoughnessMapUv = slabUv;
        vBumpMapUv = slabUv;
      `);
    }
    if (!cabinetRoughness) {
      // Match apply_marble_maps in the native renderer. Centre the scan
      // around the selected slab sheen so the viewport reflects that choice.
      const mean = marbleScanMeanRoughness[stone];
      shader.fragmentShader = shader.fragmentShader.replace('#include <roughnessmap_fragment>',
        `float roughnessFactor = roughness + 0.65 * min(roughness, 1.0 - roughness)
          * (texture2D(roughnessMap, vRoughnessMapUv).g - ${mean.toFixed(3)});`);
    } else if (centerMappedRoughness && material.roughnessMap) {
      applyCenteredRoughnessMap(shader, material.roughnessMap, roughness);
    } else if (cabinetRoughnessRange) {
      const [low, high] = cabinetRoughnessRange.map(value => value.toFixed(6));
      shader.fragmentShader = shader.fragmentShader.replace('#include <roughnessmap_fragment>',
        `float roughnessFactor = mix(${low}, ${high}, texture2D(roughnessMap, vRoughnessMapUv).g);`);
    }
    shader.uniforms.stoneTint = { value: new THREE.Color(tint) };
    const blackBase = stone === 'marble-black' ? 'diffuseColor.rgb = mix(blackStoneBase, diffuseColor.rgb, 0.56);' : '';
    if (blackBase) shader.uniforms.blackStoneBase = { value: new THREE.Color('#1b1b1c') };
    shader.fragmentShader = 'uniform vec3 stoneTint;\n' + (blackBase ? 'uniform vec3 blackStoneBase;\n' : '') +
      shader.fragmentShader.replace('#include <map_fragment>', `#include <map_fragment>\n${blackBase}\n diffuseColor.rgb *= stoneTint;`);
  };
  material.customProgramCacheKey = () => [stone, Boolean(cabinetRoughness), cabinetRoughnessRange?.join(','), centerMappedRoughness, tabletopRepeat].join('|');
  setCachedMaterial(key, material);
  return material;
}

function WorktopMesh({ worktop, roomId, ownerModuleId }: { worktop: Worktop; roomId: string; ownerModuleId?: string }) {
  const materials = useMaterials();
  const selected = materials.data?.find(m => worktop.materialId ? m.id === worktop.materialId : m.name === worktop.material);
  const pbr = selected?.pbr;
  const materialName = selected?.name ?? worktop.material;
  const stone = !pbr?.albedo && worktopMarbleTexture(materialName);
  const stock = ownerModuleId ? stockSurface(materialName) : undefined;
  const roughness = worktopRenderRoughness(materialName, worktop.renderRoughness ?? stock?.roughness ?? pbr?.roughnessScalar);
  const mappedRoughness = worktop.materialId ? selected?.cabinetRoughness : undefined;
  const mappedNormal = worktop.materialId ? selected?.cabinetNormal : undefined;
  const edgeRoughness = worktop.renderEdgeRoughness;
  const hasEdgeFinish = edgeRoughness !== undefined;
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
    const thickness = worktop.thickness * M;
    const geometry = worktopGeometry(shape, thickness, worktop.edgeProfile);
    if (hasEdgeFinish) groupWorktopEdgeMaterial(geometry, thickness);
    const angle = THREE.MathUtils.degToRad(worktop.finishRotationDeg ?? 0);
    const cos = Math.cos(angle), sin = Math.sin(angle);
    const defaultRepeat = worktopDefaultRepeatMm(stone || undefined);
    const scaleU = 1000 / (worktop.finishRepeat?.widthMm ?? defaultRepeat);
    const scaleV = 1000 / (worktop.finishRepeat?.heightMm ?? defaultRepeat);
    const uv = geometry.getAttribute('uv'), pos = geometry.getAttribute('position'), normal = geometry.getAttribute('normal');
    const slabPlan = geometry.getAttribute('slabPlanUV');
    for (let i = 0; i < uv.count; i++) {
      const depth = pos.getZ(i);
      const x = slabPlan ? slabPlan.getX(i) : pos.getX(i) + depth * normal.getX(i);
      const y = slabPlan ? slabPlan.getY(i) : pos.getY(i) + depth * normal.getY(i);
      // Stock stone uses Blender world XY, while supplier photos use plan XY.
      uv.setXY(i, (x * cos + y * sin) * scaleU, (y * cos - x * sin) * scaleV * (stone ? -1 : 1));
    }
    return geometry;
  }, [shape, worktop.thickness, worktop.edgeProfile, worktop.finishRotationDeg, worktop.finishRepeat, stone, hasEdgeFinish]);
  useEffect(() => () => geom?.dispose(), [geom]);
  const colour = worktop.renderBaseColor ?? colorForMaterial(materialName);
  if (!geom) return null;
  const surfaceMaps = pbr && {
    ...pbr,
    repeat: worktop.finishRepeat ? 1 : pbr.repeat,
    tint: pbr.albedo ? worktop.renderBaseColor ?? pbr.tint : pbr.tint,
  };
  const finishMaterial = (value: number, remapRoughness: boolean) => {
    const mapped = {
      cabinetRoughness: mappedRoughness,
      cabinetNormal: mappedNormal,
      cabinetRoughnessRange: mappedRoughness && remapRoughness ? cabinetRoughnessMapRange(value) : undefined,
      centerMappedRoughness: Boolean(mappedRoughness && remapRoughness),
    };
    return stone ? marbleWorktopMaterial(stone, value, mapped, worktop.renderBaseColor, worktop.stoneReliefPercent)
      : mat(pbr?.albedo ? '#ffffff' : colour, {
        roughness: value, metalness: stock?.metalness ?? pbr?.metalnessScalar ?? 0, clearcoat: stock?.clearcoat,
        ...mapped,
        cabinetNormalStrength: mappedNormal ? (worktop.stoneReliefPercent ?? 100) / 100 : undefined,
        pbr: surfaceMaps,
      });
  };
  const surface = finishMaterial(roughness, worktop.renderRoughness !== undefined);
  return (
    <mesh
      position={[0, worktop.topZ * M, 0]}
      onClick={event => {
        const ws = useWorkspaceStore.getState();
        if (ws.activeTool !== 'select' || event.delta > 3) return;
        event.stopPropagation();
        const design = useDesignStore.getState();
        if (design.selectedRoomId !== roomId) design.selectRoom(roomId);
        design.selectModule(ownerModuleId ?? null);
        ws.select(ownerModuleId ? { kind: 'module', id: ownerModuleId, parentId: roomId } : { kind: 'worktop', id: worktop.id, parentId: roomId });
      }}
      rotation={[Math.PI / 2, 0, 0]}
      geometry={geom}
      material={edgeRoughness === undefined ? surface : [surface, finishMaterial(edgeRoughness, true)]}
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
      shadow-normalBias={0.004}
      shadow-bias={-0.00002}
      shadow-camera-far={80}
      shadow-camera-left={-15}
      shadow-camera-right={15}
      shadow-camera-top={15}
      shadow-camera-bottom={-15}
    />
  );
}

function sweepSolidGeometry(meshData: NonNullable<ReturnType<typeof renderSweepMesh>>): THREE.BufferGeometry {
  const g = new THREE.BufferGeometry();
  const pos = meshData.positions.map((v) => v * M);
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  g.setAttribute('normal', new THREE.Float32BufferAttribute(meshData.normals, 3));
  g.setAttribute('uv', new THREE.Float32BufferAttribute(meshData.uvs, 2));
  g.setIndex(meshData.indices);
  return g;
}

function SweepSolidMesh({ sweep, roomId }: { sweep: SweepSolid; roomId: string }) {
  const room = useDesignStore((s) => s.state.rooms.find((r) => r.id === roomId));
  const geometry = useMemo(() => {
    const mesh = renderSweepMesh(sweep, {
      modules: room?.modules ?? [], walls: room?.walls ?? [], moduleStyles: room?.moduleStyles,
    });
    return mesh && sweepSolidGeometry(mesh);
  }, [sweep, room?.modules, room?.walls, room?.moduleStyles]);
  useEffect(() => () => geometry?.dispose(), [geometry]);
  const selection = useWorkspaceStore((s) => s.selection);
  const selected =
    selection.kind === 'sweep-solid' && selection.id === sweep.id && selection.parentId === roomId;
  const material = useMemo(() => {
    const { color, roughness, metalness } = sweepFinishAppearance(sweep.materialId);
    const base = selected ? mat('#38bdf8', { roughness: .75 }) : mat(color, { roughness, metalness });
    return selected ? withEmissive(base, 0.15) : base;
  }, [selected, sweep.materialId]);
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
    <mesh name={`sweep:${sweep.id}`} geometry={geometry} material={material} castShadow receiveShadow onClick={pick} />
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
            {!t.isLanding && <TreadNosing front={stairTreadFront(stair, t)} topZ={t.topZ} />}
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
      pts.push(new THREE.Vector3(cx * M, (t.topZ - stairMonoStringerDropMm(stair.riserHeight)) * M, cy * M));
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
 * The shared geometry identifies the edge crossed from the lower step.
 */
function TreadNosing({ front, topZ }: { front: ReturnType<typeof stairTreadFront>; topZ: number }) {
  const overhang = 25; // mm
  const thickness = 18; // mm
  const [a, b, c] = front;
  const dx = b.x - a.x;
  const dy = b.y - a.y;
  const len = Math.hypot(dx, dy) || 1;
  // Outward normal pointing away from the tread (toward the next-lower step).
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
function LightMesh({ fixture, fittedLens = false }: { fixture: LightFixture; fittedLens?: boolean }) {
  if (fixture.rectangularEmitter) return <RectangularAreaLightMesh fixture={fixture} emitter={fixture.rectangularEmitter} />;
  const housing = architecturalLightGeometry(fixture);
  if (housing) return <ArchitecturalLightMesh fixture={fixture} housing={housing} />;
  const colour = new THREE.Color().setHex(kelvinToRgbHex(fixture.kelvin ?? 3000));
  const lumens = fixture.on === false ? 0 : Math.max(0, fixture.lumens ?? 800);
  const intensity = luminousPreviewIntensity(colour, lumens / 800);
  const mount = (fixture.z ?? 2400) * M;
  const z = mount - (fittedLens ? .020 : 0);
  const x = fixture.x * M;
  const y = fixture.y * M;
  const radius = (fixture.emitterDiameterMm || 100) / 2000;
  const lens = fittedLens && <mesh name="Recessed aperture" position={[x, mount - .004, y]}>
    <cylinderGeometry args={[radius, radius, .004, 32]} />
    <meshStandardMaterial color={lumens ? colour : '#d2d0c9'} emissive={colour}
      emissiveIntensity={lumens / 400} roughness={.4} />
  </mesh>;
  if (!lumens) return lens || null;
  const beamDegrees = fixtureBeamDegrees(fixture);
  switch (beamDegrees !== undefined ? 'spot' : fixture.kind) {
    case 'spot':
    case 'wall-wash':
    case 'track': {
      const wash = fixture.kind === 'wall-wash' ? fixture.wallWash : undefined;
      if (wash && (wallWashSetbackMm(fixture) ?? 0) < 50) return null;
      const target = wash ?? fixture.target;
      const tx = (target?.x ?? fixture.x) * M;
      const ty = (target?.y ?? fixture.y) * M;
      const tz = (target?.z ?? 0) * M;
      const previewBeam = wash ? Math.max(1, 360 / Math.PI * Math.atan2(
        Math.hypot(wash.widthMm, wash.heightMm) * M / 2, Math.hypot(tx - x, ty - y, tz - z),
      )) : beamDegrees ?? 35;
      const beam = spotBeamOptics(previewBeam, 25);
      const symmetric = wash ? undefined : symmetricFixtureBeam(fixture);
      return (
        <group>
          <spotLight
            position={[x, z, y]}
            userData={{ lamnaSpotFixtureId: fixture.id }}
            onUpdate={light => { light.target.position.set(tx, tz, ty); light.target.updateMatrixWorld(true); }}
            color={colour}
            intensity={intensity * 8 * spotBeamOptics(35, 25).solidAngle / (symmetric?.solidAngle ?? beam.solidAngle)}
            angle={symmetric?.previewAngle ?? beam.halfAngle}
            penumbra={symmetric ? 1 : 1 - Math.acos(beam.innerCos) / beam.halfAngle}
            distance={20}
            castShadow
          />
          {lens || <mesh position={[x, z, y]}>
            <sphereGeometry args={[fixture.emitterDiameterMm ? fixture.emitterDiameterMm / 2000 : .04, 12, 12]} />
            <meshStandardMaterial color={colour} emissive={colour} emissiveIntensity={2} />
          </mesh>}
          <DistributionEnvelope
            from={[x, z, y]}
            to={[tx, tz, ty]}
            iesUrl={wash ? undefined : fixture.iesUrl}
            iesRotationDeg={fixture.iesRotationDeg}
            beamDeg={beamDegrees ?? 35}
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
            intensity={previewPointIntensity(colour, fixture.lumens ?? 800)}
            distance={15}
            decay={2}
          />
          {lens || <mesh position={[x, z, y]}>
            <sphereGeometry args={[fixture.emitterDiameterMm ? fixture.emitterDiameterMm / 2000 : .05, 12, 12]} />
            <meshStandardMaterial color={colour} emissive={colour} emissiveIntensity={3} />
          </mesh>}
          {fixture.iesUrl && (
            <DistributionEnvelope
              from={[x, z, y]}
              to={[x, 0, y]}
              iesUrl={fixture.iesUrl}
              iesRotationDeg={fixture.iesRotationDeg}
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

let areaLightUniformsReady = false;

function initAreaLightUniforms() {
  if (areaLightUniformsReady) return;
  RectAreaLightUniformsLib.init();
  areaLightUniformsReady = true;
}

function RectangularAreaLightMesh({ fixture, emitter }: { fixture: LightFixture; emitter: NonNullable<LightFixture['rectangularEmitter']> }) {
  const capturing = useWorkspaceStore(state => state.aiViewportCaptureActive);
  initAreaLightUniforms();
  const frame = rectangularLightFrame(emitter);
  const vector = ([x, y, z]: readonly [number, number, number]) => new THREE.Vector3(x, z, y);
  const basis = new THREE.Matrix4().makeBasis(vector(frame.widthAxis), vector(frame.heightAxis), vector(frame.normal).negate());
  const rotation = new THREE.Quaternion().setFromRotationMatrix(basis);
  const width = emitter.widthMm * M, height = emitter.heightMm * M;
  const on = fixture.on !== false;
  const color = new THREE.Color().setHex(kelvinToRgbHex(fixture.kelvin ?? 3500));
  const intensity = luminousPreviewIntensity(color, (fixture.lumens ?? 1200) / (85 * width * height));
  const outline = useMemo(() => new Float32Array([
    -width / 2, -height / 2, 0, width / 2, -height / 2, 0,
    width / 2, height / 2, 0, -width / 2, height / 2, 0,
  ]), [width, height]);
  return <group position={[fixture.x * M, fixture.z * M, fixture.y * M]} quaternion={rotation}>
    <mesh name="Rectangular area light aperture" rotation={[0, Math.PI, 0]}>
      <planeGeometry args={[width, height]} />
      <meshBasicMaterial color={on ? color : '#8d9397'} transparent opacity={on ? .42 : .22} depthWrite={false} />
    </mesh>
    {!capturing && <>
      <lineLoop name="Rectangular area light outline">
        <bufferGeometry><bufferAttribute attach="attributes-position" args={[outline, 3]} /></bufferGeometry>
        <lineBasicMaterial color={on ? '#a36a32' : '#737c83'} toneMapped={false} />
      </lineLoop>
      <arrowHelper args={[new THREE.Vector3(0, 0, -1), new THREE.Vector3(), .22, on ? 0xa36a32 : 0x737c83, .07, .045]} />
    </>}
    {on && <rectAreaLight name="Rectangular area light" width={width} height={height} color={color} intensity={intensity} />}
  </group>;
}

function ArchitecturalAreaEmitter({ fixture, housing, color }: {
  fixture: LightFixture;
  housing: NonNullable<ReturnType<typeof architecturalLightGeometry>>;
  color: THREE.Color;
}) {
  initAreaLightUniforms();
  const face = housing.profileFace;
  const center: [number, number, number] = face
    ? [face.center.x * M, face.center.z * M, face.center.y * M]
    : [0, -housing.height * M, 0];
  const rotation: [number, number, number] = housing.tiltedCasing ? [housing.tiltedCasing.tilt - Math.PI / 2, 0, 0]
    : face?.normal.z === 0 ? [0, Math.PI, 0]
    : [face?.normal.z === 1 ? Math.PI / 2 : -Math.PI / 2, 0, 0];
  const width = housing.width * M * .96;
  const breadth = (face?.breadth ?? housing.depth) * M * .82;
  const on = fixture.on !== false;
  // Preserve the editor's existing axial brightness while distributing it over the real aperture.
  const intensity = luminousPreviewIntensity(color, (fixture.lumens ?? 800) / (85 * width * breadth));
  return <group position={center} rotation={[0, -housing.angle, 0]}>
    <group rotation={rotation}>
      <mesh position={[0, 0, -.001]}>
        <boxGeometry args={[width, breadth, .002]} />
        <meshStandardMaterial color={on ? color : '#d2d0c9'} emissive={color} emissiveIntensity={on ? 2 : 0} />
      </mesh>
      {on && <rectAreaLight name="Architectural area emitter" position={[0, 0, -.005]}
        width={width} height={breadth} color={color} intensity={intensity} />}
    </group>
  </group>;
}

function ArchitecturalLightMesh({ fixture, housing }: {
  fixture: LightFixture;
  housing: NonNullable<ReturnType<typeof architecturalLightGeometry>>;
}) {
  const width = housing.width * M, depth = housing.depth * M, height = housing.height * M;
  const track = fixture.style === 'magnetic-track';
  const round = fixture.style === 'cob-downlight' || fixture.style === 'mini-spot';
  const miniMount = depth / 2;
  const swivelMini = fixture.style === 'mini-spot' && !!fixture.target &&
    (fixture.target.z ?? 0) * M < fixture.z * M - miniMount &&
    Math.hypot(fixture.target.x - fixture.x, fixture.target.y - fixture.y) > 1;
  const mountHeight = swivelMini ? miniMount : height;
  const on = fixture.on !== false;
  const color = new THREE.Color().setHex(kelvinToRgbHex(fixture.kelvin ?? 3000));
  const casing = track || fixture.style === 'mini-spot' ? '#232329' : '#e8e8e5';
  const beam = spotBeamOptics(fixture.beamDeg ?? 36, fixture.beamEdgeSoftness ?? 36);
  const penumbra = 1 - Math.acos(beam.innerCos) / beam.halfAngle;
  const beamIntensityScale = spotBeamOptics(36, 36).solidAngle / beam.solidAngle;
  const optic = housing.optic;
  const bezelProfile = useMemo(() => {
    if (!optic) return [];
    const lens = optic.lensRadiusMm * M, rim = optic.rimRadiusMm * M, recess = optic.recessMm * M;
    return [[lens, 0], [rim - .0007, 0], [rim, -.0008], [rim, -recess + .0008],
      [rim - .0007, -recess], [lens + .0007, -recess], [lens, 0]].map(([x, y]) => new THREE.Vector2(x, y));
  }, [optic]);
  return (
    <group position={[fixture.x * M, fixture.z * M, fixture.y * M]}>
      <mesh position={[0, housing.tiltedCasing ? housing.tiltedCasing.centerZ * M : -mountHeight / 2, 0]}
        rotation={[housing.tiltedCasing?.tilt ?? 0, -housing.angle, 0, 'YXZ']}>
        {round ? <cylinderGeometry args={[depth / 2, depth / 2, mountHeight, 32]} />
          : <boxGeometry args={[width, height, depth]} />}
        <meshStandardMaterial color={casing} roughness={0.42} />
      </mesh>
      {housing.area ? <ArchitecturalAreaEmitter fixture={fixture} housing={housing} color={color} /> : housing.points.map((point, index) => {
        const x = point.x * M, z = point.y * M;
        const output = on ? architecturalHeadOutput(fixture, index) : 0;
        const aim = architecturalLightTarget(fixture, index);
        const target = new THREE.Vector3((aim?.x ?? fixture.x + point.x) * M, (aim?.z ?? 0) * M,
          (aim?.y ?? fixture.y + point.y) * M);
        const pivotHeight = track ? -height - 0.023 : -mountHeight;
        const swivel = new THREE.Quaternion();
        if ((track || swivelMini) && aim) {
          const direction = target.clone().sub(new THREE.Vector3(fixture.x * M + x, fixture.z * M + pivotHeight, fixture.y * M + z));
          if (direction.lengthSq() > 1e-12) {
            swivel.setFromUnitVectors(new THREE.Vector3(0, -1, 0), direction.normalize());
          }
        }
        const face = track ? -0.023 : mountHeight - height;
        const lensRadius = optic ? optic.lensRadiusMm * M : track ? .017 : depth * .33;
        return (
          <Fragment key={index}>
          <group position={[x, pivotHeight, z]} quaternion={swivel}>
            {track && <mesh>
              <cylinderGeometry args={[0.024, 0.024, 0.046, 24]} />
              <meshStandardMaterial color={casing} roughness={0.42} />
            </mesh>}
            {swivelMini && <mesh name="Mini spot head" position={[0, face / 2, 0]}>
              <cylinderGeometry args={[depth / 2, depth / 2, -face, 32]} />
              <meshStandardMaterial color={casing} roughness={0.42} />
            </mesh>}
            {optic && <mesh position={[0, face, 0]}>
              <latheGeometry args={[bezelProfile, 40]} />
              <meshStandardMaterial color="#26272a" roughness={.38} metalness={.32} />
            </mesh>}
            <mesh position={[0, face - 0.001, 0]} rotation={[0, -housing.angle, 0]}>
              <cylinderGeometry args={[lensRadius, lensRadius, 0.002, 24]} />
              <meshStandardMaterial color={output > 0 ? color : '#d2d0c9'} emissive={color} emissiveIntensity={2 * output} />
            </mesh>
            {output > 0 && <spotLight position={[0, face - 0.005, 0]} color={color}
              userData={{ lamnaSpotFixtureId: fixture.id }}
              intensity={luminousPreviewIntensity(color, (fixture.lumens ?? 800) * output * beamIntensityScale / housing.points.length / 85)}
              angle={beam.halfAngle} penumbra={penumbra} decay={2}
              onUpdate={light => {
                light.target.position.copy(target);
                light.target.updateMatrixWorld(true);
              }} />}
          </group>
          {output > 0 && fixture.iesUrl && <DistributionEnvelope
            from={new THREE.Vector3(0, face - .005, 0).applyQuaternion(swivel).add(new THREE.Vector3(x, pivotHeight, z)).toArray()}
            to={[target.x - fixture.x * M, target.y - fixture.z * M, target.z - fixture.y * M]}
            iesUrl={fixture.iesUrl} iesRotationDeg={fixture.iesRotationDeg}
            beamDeg={fixture.beamDeg ?? 36} colour={color}
          />}
          </Fragment>
        );
      })}
    </group>
  );
}

/** Relative optical reach from the uploaded Type C candela table. */
function DistributionEnvelope({ from, to, iesUrl, iesRotationDeg = 0, beamDeg, colour }: {
  from: [number, number, number];
  to: [number, number, number];
  iesUrl?: string;
  iesRotationDeg?: number;
  beamDeg: number;
  colour: THREE.Color;
}) {
  const profile = useIesProfile(iesUrl);
  const capturing = useWorkspaceStore(state => state.aiViewportCaptureActive);
  const dx = to[0] - from[0], dy = to[1] - from[1], dz = to[2] - from[2];
  const dist = Math.max(0.5, Math.hypot(dx, dy, dz));
  const quat = useMemo(() => {
    const backward = new THREE.Vector3(-dx, -dy, -dz);
    if (backward.lengthSq() < 1e-12) backward.set(0, 1, 0);
    backward.normalize();
    // Match Blender's light frame, with local -Z pointing along the aim.
    const up = new THREE.Vector3(0, 1, 0).addScaledVector(backward, -backward.y);
    if (up.lengthSq() < 1e-12) up.set(0, 0, backward.y > 0 ? -1 : 1);
    up.normalize();
    const right = new THREE.Vector3().crossVectors(up, backward);
    const basis = new THREE.Matrix4().makeBasis(right, up, backward);
    const orientation = new THREE.Quaternion().setFromRotationMatrix(basis);
    if (profile?.type === 1 && iesRotationDeg) {
      orientation.multiply(new THREE.Quaternion().setFromAxisAngle(
        new THREE.Vector3(0, 0, -1), THREE.MathUtils.degToRad(iesRotationDeg)));
    }
    return orientation;
  }, [dx, dy, dz, iesRotationDeg, profile]);
  const geometry = useMemo(() => {
    const intensity = profile && typeCIntensitySampler(profile);
    if (!intensity) {
      const half = spotBeamOptics(beamDeg, 0).halfAngle;
      const length = Math.cos(half) * dist;
      return new THREE.ConeGeometry(Math.sin(half) * dist, length, 28, 1, true)
        .translate(0, -length / 2, 0).rotateX(Math.PI / 2);
    }
    const surface = new THREE.SphereGeometry(1, 72, 48).rotateX(Math.PI / 2);
    const positions = surface.getAttribute('position');
    for (let i = 0; i < positions.count; i++) {
      const x = positions.getX(i), y = positions.getY(i), z = positions.getZ(i);
      const vertical = THREE.MathUtils.radToDeg(Math.acos(THREE.MathUtils.clamp(-z, -1, 1)));
      const horizontal = THREE.MathUtils.radToDeg(Math.atan2(x, y)) + 180;
      // At the same illuminance the reach varies with the square root of candela.
      const reach = Math.sqrt(intensity(vertical, horizontal)) * dist;
      positions.setXYZ(i, x * reach, y * reach, z * reach);
    }
    surface.computeBoundingSphere();
    return surface;
  }, [profile, beamDeg, dist]);
  useEffect(() => () => geometry.dispose(), [geometry]);
  if (capturing) return null;

  return (
    <mesh position={from} quaternion={quat} geometry={geometry} raycast={() => {}} userData={{ lamnaBeamGuide: true }}
      name={profile?.type === 1 ? 'IES beam guide' : 'Beam angle guide'}>
      <meshBasicMaterial color={colour} transparent opacity={0.08}
        side={THREE.DoubleSide} depthWrite={false} blending={THREE.AdditiveBlending} />
    </mesh>
  );
}

const iesProfiles = new Map<string, Promise<IesPhotometry | null>>();

function useIesProfile(iesUrl?: string): IesPhotometry | null {
  const [loaded, setLoaded] = useState<{ url: string; profile: IesPhotometry | null }>();
  useEffect(() => {
    if (!iesUrl) return;
    let current = true;
    let request = iesProfiles.get(iesUrl);
    if (!request) {
      request = (async () => {
        if (iesUrl.startsWith('data:')) {
          const comma = iesUrl.indexOf(',');
          const meta = iesUrl.slice(0, comma);
          const body = iesUrl.slice(comma + 1);
          return readIesPhotometry(meta.includes(';base64') ? atob(body) : decodeURIComponent(body));
        }
        const response = await fetch(iesUrl);
        return response.ok ? readIesPhotometry(await response.text()) : null;
      })().catch(() => null);
      iesProfiles.set(iesUrl, request);
    }
    void request.then(profile => { if (current) setLoaded({ url: iesUrl, profile }); });
    return () => { current = false; };
  }, [iesUrl]);
  return loaded?.url === iesUrl ? loaded?.profile ?? null : null;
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
  pbrFor?: (name: string | undefined, localId?: string) => import('@lamna/types').PbrMaps | undefined
): THREE.MeshStandardMaterial[] {
  return BOX_FACE_ORDER.map((face) => {
    const slug = mod.faceFinish?.[face];
    const color = resolveModuleFaceColor(mod, face, bodyColor);
    const base = mat(color, {
      roughness: (mod.type === 'massing' ? mod.massingRoughness : undefined) ?? 0.65,
      metalness: 0.05,
      pbr: pbrFor?.(slug ?? mod.material, slug ? mod.faceLocalMaterialIds?.[face] : mod.localMaterialId),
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
            case 'clothing-rail': {
              const { color, metalness, roughness } = wardrobeRailFinish(wi.railFinish);
              return mat(color, { metalness, roughness });
            }
            case 'led-strip':
              return mat('#e8e8e5', { roughness: .42 });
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

        const rail = wardrobeRail(mod, wi, moduleStyle);
        if (rail) {
          const [cx, cy, cz] = rail.origin;
          const rodR = rail.diameter / 2 * M;
          return (
            <mesh
              key={wi.id}
              position={[cx * M, cy * M, cz * M]}
              rotation={[0, 0, Math.PI / 2]}
              material={material}
              castShadow
              receiveShadow
              onClick={pick}
              onPointerDown={pickDrag}
            >
              <cylinderGeometry args={[rodR, rodR, rail.length * M, 32]} />
            </mesh>
          );
        }

        const board = wardrobeBoard(mod, wi, moduleStyle);
        const clearGlass = wi.clearGlassShelf && supportsClearWardrobeShelf(wi.kind);
        if (board) {
          return <mesh key={wi.id} position={[board.origin[0]*M, board.origin[1]*M, board.origin[2]*M]}
            material={clearGlass ? undefined : mat(colorForMaterial(board.material), { roughness: 0.65 })}
            castShadow={!clearGlass} receiveShadow={!clearGlass}
            onClick={pick} onPointerDown={pickDrag}>
            <boxGeometry args={[board.boxSize[0]*M, board.boxSize[1]*M, board.boxSize[2]*M]} />
            {clearGlass && <meshPhysicalMaterial transmission={1} ior={1.5}
              roughness={DEFAULT_CABINET_GLASS_ROUGHNESS} thickness={board.boxSize[1] * M} />}
          </mesh>;
        }

        if (wi.kind === 'led-strip') {
          const strip = wardrobeLedStrip(mod, wi, moduleStyle);
          if (!strip) return null;
          const { width, height, depth, angle, tiltedCasing } = strip.housing;
          const fixture: LightFixture = { id: wi.id, kind: 'strip', x: strip.x, y: strip.z, z: strip.y,
            lumens: strip.lumens, kelvin: strip.kelvin };
          const color = new THREE.Color().setHex(kelvinToRgbHex(strip.kelvin));
          return (
            <group key={wi.id} position={[strip.x * M, strip.y * M, strip.z * M]}>
              <mesh position={[0, (tiltedCasing?.centerZ ?? -height / 2) * M, 0]}
                rotation={[tiltedCasing?.tilt ?? 0, -angle, 0, 'YXZ']}
                material={material} receiveShadow onClick={pick} onPointerDown={pickDrag}>
                <boxGeometry args={[width * M, height * M, depth * M]} />
              </mesh>
              <ArchitecturalAreaEmitter fixture={fixture} housing={strip.housing} color={color} />
            </group>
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

function ShutterFaceOverlays({ solid, hostMaterial, pbrFor, sheen, sample, laminateMasterId, cabinetMapsFor, verticalOakGrain }: {
  verticalOakGrain?: boolean;
  solid: PanelSolid;
  hostMaterial: string;
  pbrFor: (name: string, localId?: string) => import('@lamna/types').PbrMaps | undefined;
  sheen?: import('@lamna/types').PanelSheen;
  sample?: import('@lamna/types').PanelSample['outer'];
  laminateMasterId?: number;
  cabinetMapsFor?: (name: string, localId?: string) => CabinetSurfaceMaps | undefined;
}) {
  const surfaces = useMemo(() => shutterFaceSurfaces(solid, hostMaterial, sample).map(face => {
    const mesh = importMeshToBufferGeometry(face.geometry);
    mesh.setAttribute('uv', new THREE.Float32BufferAttribute(face.geometry.uv, 2));
    if (laminateMasterId && !sample && face.material === hostMaterial) addCatalogueMetreUvs(mesh);
    return { ...face, mesh };
  }), [solid, hostMaterial, sample, laminateMasterId]);
  useEffect(() => {
    if (!laminateMasterId || sample) return;
    return trackPanelPhotoCrop(surfaces.filter(face => face.material === hostMaterial).map(face => face.mesh),
      solid, catalogueSwatch(laminateMasterId));
  }, [surfaces, solid, hostMaterial, laminateMasterId, sample]);
  useEffect(() => () => surfaces.forEach(face => face.mesh.dispose()), [surfaces]);
  return <>{surfaces.map(face => {
    const same = face.material === hostMaterial;
    const id = same ? laminateMasterId : undefined;
    const localId = same ? solid.localMaterialId : undefined;
    const pbr = id ? undefined : pbrFor(face.material, localId);
    const oak = oakFrontMapping(solid.role, face.material, id, pbr, same && !!sample, verticalOakGrain);
    const walnutTone = !id && !pbr?.albedo ? walnutVeneerFinish(face.material) : undefined;
    const walnut = walnutTone ? walnutVeneerMapping(solid.boxSize, same && !!sample) : undefined;
    const appearance = cabinetPanelSurface(face.material, same ? sheen : undefined, id, !localId && !pbr);
    const maps = id ? undefined : cabinetMapsFor?.(face.material, localId);
    const roughnessRange = same && sheen && appearance && maps?.cabinetRoughness
      ? cabinetRoughnessMapRange(appearance.roughness) : undefined;
    return <mesh key={face.id} geometry={face.mesh} receiveShadow material={mat(colorForMaterial(face.material, id), {
      roughness: oak ? .45 : .55, metalness: oak ? 0 : .04,
      ...appearance, ...maps,
      cabinetRoughnessRange: roughnessRange,
      centerMappedRoughness: roughnessRange !== undefined,
      catalogueMetres: !!id && !sample, catalogueMirror: same && sample?.wrap === 'mirror', laminateMasterId: id, pbr,
      oakFront: oak, walnutVeneer: walnut, smokedWalnut: walnutTone === 'smoked',
    })} />;
  })}</>;
}
function CabinetGlassPreview({ solid, parts, moduleId, roomId }: {
  solid: PanelSolid; parts: NonNullable<ReturnType<typeof cabinetGlassParts>>; moduleId: string; roomId: string;
}) {
  const selected = useDesignStore(s => s.selectedModuleId) === moduleId;
  const selection = useWorkspaceStore(s => s.selection);
  const leafPicked = selected && selection.parentId === roomId &&
    ((selection.kind === 'module-door-leaf' && selection.id === solid.frontKey) ||
      (selection.kind === 'module-panel' && selection.id === solid.id));
  const scale = ([x, y, z]: [number, number, number]): [number, number, number] => [x * M, y * M, z * M];
  const userData = { lamnaModuleId: moduleId, lamnaRoomId: roomId };
  const [width, height, depth] = parts.glass.size;
  const { reeded, reedDepthMm } = parts;
  const attenuationColor = parts.tint?.transmissionColor ?? '#ffffff';
  const roughness = parts.roughness ?? DEFAULT_CABINET_GLASS_ROUGHNESS;
  const filmIor = parts.coating && CABINET_GLASS_FILM_IOR[parts.coating];
  const filmThickness = filmIor ? 550 / (4 * filmIor) : 0;
  // Three's screen-space refraction produces bright bands on the steep
  // reed normals. Keep the existing reed preview until it can trace both faces.
  const glazing = useMemo(() => reeded ? undefined : new THREE.MeshPhysicalMaterial({
    transmission: 1,
    // Match cabinet_glazing's glass IOR and its reference tint at 5 mm.
    ior: 1.5,
    roughness,
    thickness: depth * M,
    attenuationColor: new THREE.Color(attenuationColor),
    attenuationDistance: .005,
    ...(filmIor && {
      iridescence: 1,
      iridescenceIOR: filmIor,
      iridescenceThicknessRange: [filmThickness, filmThickness] as [number, number],
    }),
  }), [attenuationColor, depth, filmIor, filmThickness, reeded, roughness]);
  useEffect(() => () => glazing?.dispose(), [glazing]);
  const geometry = useMemo(() => {
    if (!reeded) return undefined;
    const body = reededGlassMesh([width, height, depth], reedDepthMm);
    const mesh = new THREE.BufferGeometry();
    mesh.setAttribute('position', new THREE.Float32BufferAttribute(body.positions, 3));
    mesh.setAttribute('normal', new THREE.Float32BufferAttribute(body.cornerNormals!, 3));
    return mesh;
  }, [reeded, reedDepthMm, width, height, depth]);
  useEffect(() => () => geometry?.dispose(), [geometry]);
  return <>
    <mesh name="Cabinet glazing" userData={userData} geometry={geometry}
      material={glazing ?? mat(parts.tint?.previewColor ?? '#e5edf1', { transparent: true,
        opacity: parts.tint?.opacity ?? .26, roughness: parts.roughness ?? .12, metalness: .05 })}>
      {!geometry && <boxGeometry args={scale(parts.glass.size)} />}
      {leafPicked && <Edges color="#0284c7" />}
    </mesh>
    {parts.frame.map((part, index) => <RoundedBox key={index} name="Cabinet glazing frame"
      args={scale(part.size)} position={scale(part.offset)} radius={parts.frameFinish.radiusMm * M}
      smoothness={2} userData={userData} castShadow receiveShadow
      material={mat(parts.frameFinish.color, parts.frameFinish)} />)}
  </>;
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
  const topMat = useMemo(() => mat(top ? colorForMaterial(top) : '#d6d3d1', { roughness: worktopRenderRoughness(top ?? ''), ...stockSurface(top ?? ''), pbr: pbrFor(top) }), [top, pbrFor]);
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
  suppressCounter,
  wardrobeInternals = [],
}: {
  roomId: string;
  room: Space;
  mod: Module;
  style?: ModuleStyle;
  suppressCounter?: boolean;
  wardrobeInternals?: WardrobeInternal[];
}) {
  const catalog = useCatalog();
  const exploded = useWorkspaceStore((s) => s.explodedFactor);
  const hiddenPanels = useWorkspaceStore(s => s.hiddenModulePanels);
  const edgeBandSettings = useDesignStore(s => s.projectSettings?.bands);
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
  const showCounter = !suppressCounter && stack.countertopMm > 0 &&
    !(room.worktops ?? []).some(top => worktopReplacesAutomaticTop(top, mod));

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
  const localMaterialFor = useCallback((name: string | undefined, id?: string) => {
    if (id) return orgMats.data?.find(material => material.id === id);
    const matches = name ? orgMats.data?.filter(material => material.name === name) : undefined;
    return matches?.length === 1 ? matches[0] : undefined;
  }, [orgMats.data]);
  const cabinetMapsFor = useCallback((name: string, id?: string): CabinetSurfaceMaps | undefined => {
    const material = localMaterialFor(name, id);
    return material && { cabinetRoughness: material.cabinetRoughness, cabinetNormal: material.cabinetNormal,
      cabinetMetalness: material.cabinetMetalness };
  }, [localMaterialFor]);
  const pbrFor = useCallback((name: string | undefined, id?: string) => localMaterialFor(name, id)?.pbr, [localMaterialFor]);
  const bodyPbr = pbrFor(mod.material, mod.localMaterialId);
  const linkedMassingMaterial = supportsMassingFinishRepeat(mod)
    ? localMaterialFor(mod.material, mod.localMaterialId) : undefined;
  const massingSample = linkedMassingMaterial ? mod.massingFinishRepeat : undefined;
  const finishWorktop = linkedMassingWorktop(mod, room.worktops);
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
      const ws = useWorkspaceStore.getState();
      if (isMassing || mod.importMeshGeometry) {
        if (ws.activeTool === 'tile' && ws.paintMaterialName) {
          applyMaterialToModule(roomId, mod.id, ws.paintMaterialName, undefined, ws.paintLaminateMasterId, ws.paintLocalMaterialId);
        }
        selectThisModuleIn3d(e);
        return;
      }
      e.stopPropagation();
      const n = e.face?.normal;
      if (!n) return;
      const face = cabinetFaceFromBoxNormal(n);
      if (ws.activeTool === 'tile' && ws.paintMaterialName) {
        applyMaterialToModuleFace(roomId, mod.id, face, ws.paintMaterialName, ws.paintLaminateMasterId, ws.paintLocalMaterialId);
      }
      useDesignStore.getState().selectRoom(roomId);
      useDesignStore.getState().selectModule(mod.id);
      useWorkspaceStore.getState().select({ kind: 'module-face', id: face, parentId: roomId });
    },
    [roomId, mod.id, isMassing, mod.importMeshGeometry, selectThisModuleIn3d]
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

  const customFinish = isMassing || mod.importMeshGeometry ? mod.outerLaminate : undefined;
  const stockVeneer = customBodyStockVeneer(mod);
  const bodySmoothAngle = customBodySmoothAngle(mod);
  const massingRoughness = isMassing ? mod.massingRoughness : undefined;
  const bodyMaterial = useMemo(() => {
    const appearance = customFinish && stockSurface(customFinish.name, undefined, customFinish.id);
    const pbr = bodyPbr && massingRoughness !== undefined ? { ...bodyPbr, roughness: undefined } : bodyPbr;
    const base = customFinish ? mat(colorForMaterial(customFinish.name, customFinish.id), {
      laminateMasterId: customFinish.id, catalogueMetres: true, metalness: appearance?.metalness,
      roughness: massingRoughness ?? appearance?.roughness, clearcoat: appearance?.clearcoat, coatRoughness: appearance?.coatRoughness, surfaceRelief: appearance?.surfaceRelief,
    }) : stockVeneer === 'oak' ? mat(color, { oakFront: 'sample', roughness: massingRoughness ?? .45, metalness: 0 })
      : stockVeneer === 'walnut' ? mat(color, { walnutVeneer: 'sample', roughness: massingRoughness ?? stockSurface('Walnut Veneer')?.roughness, metalness: 0 })
      : linkedMassingMaterial ? mat(color, {
        roughness: massingRoughness ?? .45,
        metalness: bodyPbr?.metalnessScalar ?? 0,
        pbr: pbr && {
          ...pbr, repeat: 1,
          tint: pbr.albedo ? mod.massingFinishTint ?? pbr.tint : pbr.tint,
        },
        cabinetRoughness: massingRoughness === undefined ? linkedMassingMaterial.cabinetRoughness : undefined,
        cabinetNormal: linkedMassingMaterial.cabinetNormal,
        cabinetMetalness: linkedMassingMaterial.cabinetMetalness,
      }) : mat(color, { roughness: massingRoughness ?? 0.65, metalness: 0.05, pbr });
    if (!(facePickId || faceHover)) return base;
    const match = Boolean(facePickId && faceHover && facePickId === faceHover);
    return withEmissive(base, match ? 0.22 : facePickId ? 0.16 : 0.1);
  }, [color, bodyPbr, customFinish, stockVeneer, linkedMassingMaterial, massingRoughness, mod.massingFinishTint, facePickId, faceHover]);

  const carcassFaceMaterials = useMemo(
    () => buildCabinetFaceMaterials(mod, color, facePickId, faceHover, pbrFor),
    [mod, color, facePickId, faceHover, pbrFor]
  );

  const usePerFaceMaterials = !mod.importMeshGeometry && !customFinish;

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

  const bodyMesh = useMemo(() => customBodyMesh(mod), [mod]);
  const carcassGeometry = useMemo(() => {
    if (bodyMesh) {
      let g = importMeshToBufferGeometry(bodyMesh);
      if (bodyMesh.cornerNormals) {
        if (g.index) {
          const unrolled = g.toNonIndexed();
          g.dispose();
          g = unrolled;
        }
        g.setAttribute('normal', new THREE.Float32BufferAttribute(bodyMesh.cornerNormals, 3));
      } else if (bodySmoothAngle != null) {
        const smooth = recomputeSmoothNormals(g, bodySmoothAngle);
        g.dispose();
        g = smooth;
      }
      const projectLocalMaterial = mod.localMaterialId && !bodyMesh.uv &&
        (bodyPbr?.albedo || linkedMassingMaterial?.cabinetRoughness || linkedMassingMaterial?.cabinetNormal || linkedMassingMaterial?.cabinetMetalness);
      if (customFinish || stockVeneer || projectLocalMaterial) {
        if (g.index) {
          const unrolled = g.toNonIndexed();
          g.dispose();
          g = unrolled;
        }
        const metres = stockVeneer ? customBodyVeneerUvMetres(mod, bodyMesh)
          : bodyMesh.cornerUvMetres ?? customBodyCornerUvMetres(bodyMesh);
        if (stockVeneer) {
          const coordinates = new Float32Array(metres.length);
          for (let i = 0; i < metres.length; i += 2) {
            const u = metres[i]!, v = metres[i + 1]!;
            coordinates[i] = stockVeneer === 'oak' ? v : u / 1.8;
            coordinates[i + 1] = stockVeneer === 'oak' ? -u : v / 1.8;
          }
          g.setAttribute('uv', new THREE.BufferAttribute(coordinates, 2));
        } else {
          const width = (massingSample?.widthMm ?? 1000) / 1000;
          const height = (massingSample?.heightMm ?? 1000) / 1000;
          const orientedBody = finishWorktop && orientedCustomBodyMesh(mod);
          const coordinates = orientedBody
            ? projectMassingWorktopFinish(orientedBody, [center.x, baseY / M, center.y], finishWorktop)
            : metres.map((value, index) => .5 + value / (index % 2 ? height : width));
          g.setAttribute(customFinish ? 'uv1' : 'uv', new THREE.Float32BufferAttribute(coordinates, 2));
        }
      }
      return g;
    }
    return new THREE.BoxGeometry(w, bodyH, d);
  }, [bodyMesh, bodyPbr?.albedo, customFinish, stockVeneer, bodySmoothAngle, linkedMassingMaterial,
    massingSample, finishWorktop, center.x, center.y, baseY, mod, w, bodyH, d]);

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
    const compiled = panelsOf(mod, DEFAULT_PANEL_KEYWORDS, {
      style,
      category: catalogMatch?.category,
    });
    if (!compiled.length) return null;
    const solids = cabinetPresentationPanels(compiled, style?.doorStyle);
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
  const compiledPulls = useMemo(() => compiledSolids && cabinetPullParts(compiledSolids, style), [compiledSolids, style]);
  const presetRecesses = useMemo(() => new Map(compiledSolids?.map(panel =>
    [panel.id, cabinetPresetRecess(panel, style?.doorStyle)] as const)), [compiledSolids, style?.doorStyle]);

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
    const geos = specs.map((s, i) => {
      const panel = compiledSolids[i]!;
      const g = (panel.shutterFace && routedShutterGeometry(panel)) ?? new THREE.BoxGeometry(...s.sizeM);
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
              <ShutterFaceOverlays solid={s} hostMaterial={s.material} pbrFor={pbrFor} sheen={mod.panelSheen?.[panelFinishKey(s)]?.outer}
                verticalOakGrain={style?.oakGrainDirection === 'vertical'} />
              <CabinetPullMeshes parts={compiledPulls?.get(s.id)} />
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
        {compiledSolids.filter(s => !hiddenPanels[mod.id + ':' + s.id] && (!interiorPreview || !s.frontKey)).map((s) => {
          const glass = cabinetGlassParts(s, style);
          const glassShelf = mod.clearGlassShelves && isCabinetGlassShelf(s);
          const preset = presetRecesses.get(s.id);
          const edgeRadius = cabinetFrontEdgeRadius(s, mod.frontEdgeRadiusMm);
          return (
          <group
            key={s.id}
            position={[s.origin[0] * M, s.origin[1] * M, s.origin[2] * M]}
            onClick={e => {
              e.stopPropagation();
              const ws = useWorkspaceStore.getState();
              if (ws.activeTool === 'tile' && ws.paintMaterialName) {
                applyMaterialToPanel(roomId, mod.id, s.id, ws.paintMaterialName, undefined, ws.paintLaminateMasterId, ws.paintLocalMaterialId);
              }
              useDesignStore.getState().selectRoom(roomId);
              useDesignStore.getState().selectModule(mod.id);
              ws.select(s.frontKey ? { kind: 'module-door-leaf', parentId: roomId, id: s.frontKey } :
                { kind: 'module-panel', parentId: roomId, id: s.id });
            }}
          >
            {glassShelf ? <mesh name="Clear glass shelf" userData={{ lamnaModuleId: mod.id, lamnaRoomId: roomId }}>
              <boxGeometry args={[s.boxSize[0] * M, s.boxSize[1] * M, s.boxSize[2] * M]} />
              <meshPhysicalMaterial transmission={1} ior={1.5}
                roughness={DEFAULT_CABINET_GLASS_ROUGHNESS} thickness={s.boxSize[1] * M} />
              {selectedModuleId === mod.id && selection.parentId === roomId &&
                selection.kind === 'module-panel' && selection.id === s.id && <Edges color="#0284c7" />}
            </mesh> : glass ? <CabinetGlassPreview parts={glass} solid={s} moduleId={mod.id} roomId={roomId} /> : <mesh
              material={panelSurfaceMaterials(s, pbrFor, mod.panelSheen?.[panelFinishKey(s)], edgeBandSettings,
                mod.panelSamples?.[panelFinishKey(s)], cabinetMapsFor(s.material, s.localMaterialId), !!preset,
                style?.oakGrainDirection === 'vertical', mod.backPanelInnerTint)}
              castShadow
              receiveShadow
              userData={{ lamnaModuleId: mod.id, lamnaRoomId: roomId }}
            >
              {(edgeRadius !== undefined || preset || s.shutterFace || mod.panelSamples?.[panelFinishKey(s)] || s.panelMaterials?.outer?.id || s.panelMaterials?.inner?.id || s.panelMaterials?.edgeBandCode) ?
                <MappedPanelBox solid={s} sample={mod.panelSamples?.[panelFinishKey(s)]} bands={edgeBandSettings} preset={preset} edgeRadius={edgeRadius} /> :
                <boxGeometry args={[s.boxSize[0] * M, s.boxSize[1] * M, s.boxSize[2] * M]} />}
              {selectedModuleId === mod.id && selection.parentId === roomId &&
                ((selection.kind === 'module-door-leaf' && selection.id === s.frontKey) ||
                  (selection.kind === 'module-panel' && selection.id === s.id)) && <Edges color="#0284c7" />}
            </mesh>}
            {s.shutterFace ? <ShutterFaceOverlays solid={s} hostMaterial={s.material} pbrFor={pbrFor} sheen={mod.panelSheen?.[panelFinishKey(s)]?.outer}
              sample={mod.panelSamples?.[panelFinishKey(s)]?.outer} laminateMasterId={s.panelMaterials?.outer?.id ?? (s.localMaterialId ? undefined : s.panelMaterials?.inner?.id)}
              cabinetMapsFor={cabinetMapsFor} verticalOakGrain={style?.oakGrainDirection === 'vertical'} /> : null}
            <CabinetPullMeshes parts={compiledPulls?.get(s.id)} />
          </group>
        ); })}
        <StackExtras mod={mod} pbrFor={pbrFor} stack={stack} w={w} d={d} showCounter={showCounter} plinth={false} lLegMm={lExt?.leg} />
        {rolling && !interiorPreview ? <TambourFront w={w} h={bodyH} d={d} /> : null}
        {wardrobeKit}
      </group>
    );
  }

  if (isMassing) {
    return (
      <group position={pos} rotation={rot} onClick={onCarcassBoxClick}>
        <mesh castShadow receiveShadow
          material={customFinish || stockVeneer || linkedMassingMaterial || massingRoughness !== undefined
            ? bodyMaterial : mat(color, { roughness: 0.55, metalness: 0.05 })}
          userData={{ lamnaModuleId: mod.id, lamnaRoomId: roomId }}>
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

function CabinetPullMeshes({ parts }: { parts?: CabinetPullPart[] }) {
  return parts?.map(({ size, offset, radius, color, roughness, metalness, horizontalBrush }, index) => {
    const args: [number, number, number] = [size[0] * M, size[1] * M, size[2] * M];
    const position: [number, number, number] = [offset[0] * M, offset[1] * M, offset[2] * M];
    return horizontalBrush ? (
      <mesh key={index} position={position} castShadow receiveShadow>
        <RoundedBoxGeometry ref={addHorizontalFurnitureBrushTangents} args={args} radius={radius * M} smoothness={2} />
        <meshPhysicalMaterial color={color} roughness={roughness} metalness={metalness} {...furnitureBrush} />
      </mesh>
    ) : <RoundedBox key={index} args={args} position={position} radius={radius * M} smoothness={2}
      material={mat(color, { roughness, metalness })} castShadow receiveShadow />;
  });
}

/** Handles for cabinet previews that use the legacy leaf overlay. */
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
  const lengthM = cabinetPullLength(leafW * 1000, leafH * 1000, isDrawer, kind, pull?.size ?? 128) / 1000;
  if (lengthM <= 0) return null;
  const width = 0.012;
  const proud = 0.012;
  const position = pull?.position ?? (isDrawer ? 'top' : 'side');
  const margin = !isDrawer && kind === 'bar' ? Math.max(0.06, lengthM / 2 + 0.005) : 0.06;
  const yForPosition =
    position === 'top'
      ? leafH / 2 - margin
      : position === 'bottom'
        ? -leafH / 2 + margin
        : position === 'side'
          ? Math.max(margin - leafH / 2, Math.min(fallbackZ, leafH / 2 - margin))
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
  jointWithWallId?: string;
  position: [number, number, number];
  rotation: [number, number, number];
  size: [number, number, number];
}
interface OpeningFrame {
  kind: 'door' | 'window';
  glazing?: WindowOpening['glazing'];
  doorParts?: ReturnType<typeof doorPresentationParts>;
  geometry?: WindowProfileGeometry;
  /** Source door/window id â€” used for layer-visibility filtering. */
  id: string;
  /** Host wall id â€” opening is hidden when its wall is. */
  wallId: string;
  position: [number, number, number];
  rotation: [number, number, number];
  size: [number, number, number];
}

function buildWallSegments(room: Space): WallSegment[] {
  const doors = room.doors ?? [], windows = room.windows ?? [];
  const joints = closedRoomBoundary(room) ? wallJointChords(room.walls, doors, windows) : [];
  const solids = room.walls.flatMap(wall => wallSolids(wall, doors, windows));
  return [...solids, ...joints].map(s => {
    const yaw = s.angleDeg * Math.PI / 180;
    return {
      wallId: s.wallId,
      ...('jointWithWallId' in s && { jointWithWallId: s.jointWithWallId as string }),
      position: [(s.x + Math.cos(yaw) * s.length / 2) * M, (s.bottom + s.height / 2) * M,
        (s.z + Math.sin(yaw) * s.length / 2) * M] as [number, number, number],
      rotation: [0, -yaw, 0] as [number, number, number],
      size: [s.length * M, s.height * M, s.thickness * M] as [number, number, number],
    };
  });
}

function buildOpeningFrames(room: Space): OpeningFrame[] {
  const frames: OpeningFrame[] = [];
  for (const door of room.doors ?? []) {
    if (door.hidden) continue;
    const wall = room.walls.find((w) => w.id === door.wallId);
    if (!wall || wall.hidden) continue;
    frames.push({ ...buildOpeningFrame('door', wall, door), id: door.id, wallId: wall.id,
      doorParts: doorPresentationParts(wall, door) });
  }
  for (const win of room.windows ?? []) {
    if (win.hidden) continue;
    const wall = room.walls.find((w) => w.id === win.wallId);
    if (!wall || wall.hidden) continue;
    frames.push({ ...buildOpeningFrame('window', wall, win), id: win.id, wallId: wall.id, glazing: win.glazing });
  }
  return frames;
}

function buildOpeningFrame(
  kind: 'door' | 'window',
  wall: Wall,
  opening: Door | WindowOpening,
): Omit<OpeningFrame, 'id' | 'wallId'> {
  const panel = openingInfill(wall, opening, kind);
  return {
    kind,
    position: [(panel.x + panel.width / 2) * M, panel.y * M, (panel.z + panel.depth / 2) * M],
    rotation: [0, -panel.rotation * Math.PI / 180, 0],
    size: [panel.width * M, panel.height * M, panel.depth * M],
    geometry: panel.previewGeometry,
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
 * in 3D). The proxy previews the transform and only writes on release.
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
  const dragging = useWorkspaceStore(s => s.gizmoDragging);
  const setGizmoDragging = useWorkspaceStore((s) => s.setGizmoDragging);
  const axisLock = useWorkspaceStore((s) => s.infer3dAxisLock);
  const w = mod.width * M;
  const h = mod.height * M;
  const d = mod.depth * M;
  const baseY = moduleCarcassCenterYMm(mod) * M;
  const center = modulePlanCenter(mod);
  const pos: [number, number, number] = [center.x * M, baseY, center.y * M];

  useEffect(() => {
    return () => {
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

  const commit = () => {
    if (!mesh) return;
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
        <meshBasicMaterial visible={dragging} wireframe color="#0891b2" />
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
            setGizmoDragging(true);
          }}
          onMouseUp={commit}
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
            setGizmoDragging(true);
          }}
          onMouseUp={commit}
        />
      ) : null}
    </>
  );
}
