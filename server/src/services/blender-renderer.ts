/**
 * Blender headless renderer.
 *
 * Resolves the DesignVersion frozen on the render job, projects it down to a
 * tiny scene-graph JSON understood by `scripts/blender-render.py`, then spawns
 * `blender --background --python …` to produce a PNG (or 4K equirectangular
 * for `panorama_360`). The output is written under `UPLOAD_DIR/renders/` and
 * the RenderJob row is updated to `done` with the public URL.
 *
 * If `BLENDER_PATH` is not configured, callers should fall back to the
 * placeholder in-memory queue.
 */
import fs from 'node:fs/promises';
import { randomUUID } from 'node:crypto';
import { readShotBlendReceipt, shotBlendPath, type ShotBlendReceipt } from './render-shot-blend.js';
import { ArchitecturalLightStyleSchema, BeamSchema, CatalogAccessoryRefSchema, ColumnSchema, DecorInstanceSchema, FillerSchema, FinishSampleSizeSchema, SpaceSchema, StairSchema, SweepSolidSchema, TileFinishSchema, type DecorInstance } from '@lamna/types';
import { architecturalLightGeometry, isDirectionalLinearProfile, computeStair, moduleFittingPlacements, moduleRunnerPlacements, ogeeWorktopMesh, panelsOf, stairMonoStringerDropMm, stairTreadFront, wallLength } from '@lamna/parametric';
import { linkedMassingWorktop, projectMassingWorktopFinish, supportsBackSilveredMirror, supportsMassingFinishRepeat } from '@lamna/parametric';
import { bedLinenMesh, curtainLinenMesh, drapedLinenMesh, builtInFurnitureModelUrl, furnitureModelUrl, furnitureModelFit, catalogFurnitureParts, furnitureLampSettings, supportsPendantPhotometry, supplierLampOptics, supplierUpholstery, supplierThrowUpholstery, supportsCeramicGlaze, supportsPorcelainBody, CERAMIC_GLAZE, supplierTabletopVarnish, furnitureSubject, type FurniturePart } from '@lamna/parametric';
import path from 'node:path';
import { spawn } from 'node:child_process';
import { createInterface } from 'node:readline';
import { fileURLToPath } from 'node:url';

import type { CabinetGlassCoating, LightFixture, RenderLightingInput, Space, Wall, WallTreatment, WindowOpening, Worktop } from '@lamna/types';
import { automaticWorktopForDisplay, moduleCarcassCenterYMm, modulePlanCenter, worktopReplacesAutomaticTop, openingArchMasonry, openingInfill, openingTrim, displayWorktopTopZ, stockSurface, edgeBandStockSurface, colorForMaterialName, wallSolidChords, wallFinishSlices, wallPaintRoughness, wallPlasterVariationPercent, type WallFinishSlice, blenderSunFromDesignState, looseRecordToModule, moduleToBlenderBoxes, roomServicePointPlates } from '@lamna/parametric';
import { wardrobeLedStrip } from '@lamna/parametric';
import { prisma } from '../db.js';
import { env } from '../config/env.js';
import { loadPinnedDesignState, requireDesignVersionId } from './pinned-design-version.js';
import { ConnectedFloorFinishesSchema, FloorLaminateAppearanceSchema, renderSwatchPath, verifyPinnedCataloguePhotos,
  type FloorLaminateAppearance } from './render-catalogue-swatches.js';
import { CataloguePhotoSpanSnapshotSchema, cataloguePhotoSpanMm } from './catalogue-photo-span.js';
import { floorTileCoverageMesh, isLegacyFullRoomBoardLayout, renderSweepMesh, roomStructureBoxes, sweepFinishAppearance, visibleFloorTileRegions, wallJointChords, type SweepMeshData } from '@lamna/parametric';
import { buildReleaseManifest } from './release-manifest.js';
import { logger } from '../logger.js';
import { renderTimeoutMs, type BlenderStillKind } from './render-kinds.js';
import { findMaterialAlbedoUrl, fsPathFromUploadUrl } from '../lib/materialAlbedo.js';
import { findCabinetSurfaceMap } from '../lib/cabinetSurfaceMap.js';
import { DOWNWARD_GLOBE_IES, supportsPendantGlobeFinish } from '@lamna/parametric';
import { CabinetMapSnapshotSchema, LaminateMapCoverageSchema, LaminateMapRecoveredIdsSchema, LaminateMapSnapshotSchema, WorktopMapSnapshotSchema, cabinetMaterialMapKey, verifyPinnedCabinetMaps,
  type CabinetMapIdentityVersion, type CabinetMapSnapshot, type LaminateMapCoverage, type LaminateMapSnapshot, type WorktopMapSnapshot } from './render-cabinet-maps.js';
import { LIGHT_DEFAULTS, productionSelection, tileJointOrigin, patternedFloorTiles, closedRoomBoundary, roomSkirting, kelvinToRgbHex, falseCeilingHeightMm, falseCeilingPolygon, ceilingCoveEdges, resolveCeilingDownlights, COVE_LIGHT_ID_PREFIX, hasManagedCeilingCove, canUseConcealedCove, CONCEALED_COVE_GEOMETRY, floorFinishFallbackColor, floorFinishRoughness, cabinetRoughnessMapRange } from '@lamna/parametric';
import { doorPresentationParts, rectangularLightFrame, wallWashIes } from '@lamna/parametric';
import { collectFloorRollouts, resolveRenderPassage, type RenderPassage } from '@lamna/parametric';
import { RenderLightingSchema, type DesignState } from '@lamna/types';
import { fillerDisplayBox, scribedFillerDisplayMesh } from '@lamna/parametric';
import { isFloorDrapeThrowModel, isTurnedDuvetModel, litChandelierModelUrl, relaxedBedModelUrl, roundedSofaModelUrl } from '@lamna/parametric';
import { cameraForScene, type BlenderSubjectRoom } from './blender-camera.js';
import type { BlenderCamera } from '@lamna/parametric';
import { personalModelFile, personalModelPrefix } from '../lib/personal-model.js';
import { renderableFurnitureGlb } from '../lib/compressed-furniture-glb.js';
import { nativeRenderProgressFromLine, nativeRenderProgressReporter, type NativeRenderProgress } from './render-progress.js';

const __dirname = path.dirname(fileURLToPath(import.meta.url));

const blenderAllocationFailure = /\b(?:EXR_ERR_OUT_OF_MEMORY|out of (?:GPU and shared host )?memory|not enough memory|std::bad_alloc)\b|\b[CM]alloc returns null\b/i;

export type RenderEngine = 'eevee' | 'cycles-cpu' | 'cycles-gpu';
export type CyclesDevice = 'cpu' | 'gpu' | 'unknown';

interface BlenderModule {
  key?: string;
  shutterRoutes?: import('@lamna/parametric').ShutterRouterBit[];
  photoAnchor?: [number, number];
  oakStockUvOrigin?: [number, number];
  walnutStockUvOrigin?: [number, number];
  verticalOakGrain?: true;
  routedCore?: { name: string; color: string };
  sample?: import('@lamna/types').PanelSample;
  cabinetFront?: true;
  cabinetGlass?: true;
  cabinetGlassThicknessMm?: number;
  wardrobeRail?: true;
  cabinetGlassTint?: string;
  cabinetGlassRoughness?: number;
  cabinetGlassCoating?: CabinetGlassCoating;
  automaticCountertop?: true;
  kind?: 'door' | 'window';
  glazing?: WindowOpening['glazing'];
  laminateMasterId?: number;
  innerFace?: { index: number; id?: number; localMaterialId?: string; name: string; color: string; albedo?: string; roughness?: number; metalness?: number; clearcoat?: number; coatRoughness?: number; coatFollowsBaseNormal?: true; surfaceRelief?: 'hpl-suede'; cabinetRoughness?: string; cabinetNormal?: string; cabinetMetalness?: string; cabinetRoughnessRange?: [number, number] };
  backPanelFilter?: { index: number; tint: string };
  localMaterialId?: string;
  edgeBand?: { code: string; faces: number[]; roughness?: number; clearcoat?: number; surfaceRelief?: 'hpl-suede'; finish?: { color: string; albedo?: string } };
  geometry?: import('@lamna/parametric').RenderBodyMesh;
  archWallPaintSheen?: WallTreatment['paintSheen'];
  plasterVariationPercent?: number;
  openingProfile?: true;
  x: number;
  z: number;
  width: number;
  height: number;
  depth: number;
  rotation?: number;
  color?: string;
  metallic?: number;
  roughness?: number;
  clearcoat?: number;
  coatRoughness?: number;
  coatFollowsBaseNormal?: true;
  surfaceRelief?: 'hpl-suede';
  pressFrameYaw?: number;
  cornerRadiusMm?: number;
  horizontalBrush?: true;
  /** Design `Module.material` name — used to stamp org albedo maps. */
  materialName?: string;
  surfaceTint?: string;
  overrideMappedRoughness?: true;
  /** Absolute filesystem path to a JPEG/PNG albedo (K5). */
  albedo?: string;
  cabinetRoughness?: string;
  cabinetRoughnessRange?: [number, number];
  cabinetNormal?: string;
  cabinetMetalness?: string;
  /** Vertical centre in mm. Omit → sit on floor (`height/2`). */
  y?: number;
}

interface BlenderWall {
  wallId?: string;
  jointWithWallId?: string;
  bottom?: number;
  height?: number;
  color?: string;
  x: number;
  z: number;
  length: number;
  angleDeg: number;
  thickness: number;
  paintRoughness?: number;
  paintSheen?: WallTreatment['paintSheen'];
  plasterVariationPercent?: number;
  finishes?: BlenderWallFinish[];
}

type BlenderWallFinish = WallFinishSlice & {
  uEnd?: number;
  paintRoughness?: number;
  laminateAlbedo?: string;
  laminateRoughness?: number;
  laminateRoughnessRange?: [number, number];
  centerMappedLaminateRoughness?: true;
  laminateClearcoat?: number;
  laminateRoughnessMap?: string;
  laminateNormalMap?: string;
};

interface BlenderLight {
  id?: string;
  x: number;
  z: number;
  y: number;
  power: number;
  size: number;
  color?: string;
  kelvin?: number;
  kind?: string;
  rotationDeg?: number;
  beamDeg?: number;
  emitterDiameterMm?: number;
  /** Phase 11 (q6) — IES profile preset key (see {@link IES_PRESETS}). */
  ies?: string;
  iesText?: string;
  iesRotationDeg?: LightFixture['iesRotationDeg'];
  /** Optional aim direction; defaults to straight down. */
  aim?: { x: number; y: number; z: number };
  housing?: NonNullable<ReturnType<typeof architecturalLightGeometry>> & { style: string };
  on?: boolean;
  target?: LightFixture['target'];
  headTargets?: LightFixture['headTargets'];
  headOutputPercent?: LightFixture['headOutputPercent'];
  beamEdgeSoftness?: LightFixture['beamEdgeSoftness'];
  profileOptic?: LightFixture['profileOptic'];
  normalizeBeamFlux?: boolean;
  normalizeLuminousOutput?: boolean;
  rectangularEmitter?: ReturnType<typeof rectangularLightFrame> & { widthMm: number; heightMm: number; spreadDeg?: number };
}

/**
 * Phase 11 (q6) — Reflection probe placeholders. Each room gets at least one
 * cubic probe at the centre at eye level; the Blender script uses these to
 * spawn EEVEE Reflection Cubemaps, dramatically improving glossy material
 * fidelity without requiring per-frame ray tracing.
 */
interface BlenderReflectionProbe {
  x: number;
  y: number;
  z: number;
  /** Half-extent in mm; defines the world influence volume. */
  size: number;
  intensity: number;
}

interface BlenderRoom {
  renderPassage?: RenderPassage;
  connectedFixtureLighting?: Pick<BlenderLighting, 'fixtureOutputPercent' | 'fixtureOutputOverrides'>;
  hasAuthoredFixtures?: true;
  cataloguePhotoSpansMm?: Record<string, readonly [number, number]>;
  id?: string;
  minX?: number;
  minZ?: number;
  width: number;
  depth: number;
  height: number;
  walls: BlenderWall[];
  modules: BlenderModule[];
  stairs?: ReturnType<typeof exportStairs>;
  structures?: ReturnType<typeof roomStructureBoxes>;
  sweeps?: Array<SweepMeshData & { id: string } & ReturnType<typeof sweepFinishAppearance>>;
  fittings?: Array<{sku: string; right: boolean; runnerAsset?: string; mirror?: boolean; x: number; y: number; z: number; yaw: number}>;
  furniture?: { id: string; parts: FurniturePart[]; iesText?: string; lampKelvin?: number; lampOptics?: ReturnType<typeof supplierLampOptics>; supplier?: {
    catalogId: string; url: string; variant?: string; file?: string; size: number[]; center: number[]; yaw: number;
    upholstery?: ReturnType<typeof supplierUpholstery>;
    throwUpholstery?: ReturnType<typeof supplierThrowUpholstery>;
    mirrorConstruction?: DecorInstance['mirrorConstruction'];
    ceramicGlaze?: typeof CERAMIC_GLAZE;
    porcelainBody?: true;
    tabletopVarnish?: ReturnType<typeof supplierTabletopVarnish>;
  } }[];
  subjects?: BlenderSubjectRoom['subjects'];
  trim?: BlenderModule[];
  ceiling?: {
    polygon: ReturnType<typeof falseCeilingPolygon>; height: number; color: string;
    finish?: NonNullable<Space['falseCeiling']>['finish'];
    fixtures: ReturnType<typeof resolveCeilingDownlights>['positions'];
    cove: Array<ReturnType<typeof ceilingCoveEdges>[number] & { fixtureId?: string }>;
    coveHeight: number; coveColor: string;
    concealedCove?: typeof CONCEALED_COVE_GEOMETRY;
  };
  ceilingPaintColor?: Space['ceilingPaintColor'];
  floorOutline?: Array<{x: number; y: number}>;
  floorFinish?: { polygon: Array<{x: number; y: number}>; materialId: string; materialName: string; color: string;
    repeat?: Space['floorFinishRepeat']; mirrored?: boolean; albedo?: string; roughnessMap?: string; normalMap?: string;
    roughness?: number; roughnessRange?: [number, number]; clearcoat?: number };
  floorTilings?: (NonNullable<Space['floorTilings']>[number] & {
    legacyFullRoomBoardLayout?: true;
    coverageMesh?: ReturnType<typeof floorTileCoverageMesh>;
    faces?: Pick<ReturnType<typeof patternedFloorTiles>, 'positions' | 'uv' | 'indices' | 'depthsMm'>;
  })[];
  worktops?: Array<Pick<NonNullable<Space['worktops']>[number], 'id' | 'polygon' | 'cutouts' | 'topZ' | 'thickness' | 'material' | 'materialId' | 'edgeProfile' | 'finishRotationDeg' | 'finishRepeat' | 'renderRoughness' | 'renderEdgeRoughness' | 'renderBaseColor' | 'stoneReliefPercent' | 'renderSubsurfaceMm'> & { color: string; materialName?: string; albedo?: string; roughnessMap?: string; normalMap?: string; metallic?: number; clearcoat?: number; profileMesh?: ReturnType<typeof ogeeWorktopMesh> }>;
  lights: BlenderLight[];
  /** Phase 11 (q6) — reflection probes for EEVEE/Cycles glossy fidelity. */
  reflectionProbes?: BlenderReflectionProbe[];
}

function exportStairs(raw: unknown) {
  if (!Array.isArray(raw)) return [];
  return raw.flatMap(item => {
    const parsed = StairSchema.safeParse(item);
    if (!parsed.success || parsed.data.hidden) return [];
    const stair = parsed.data;
    const { treads, railPath } = computeStair(stair);
    return [{ id: stair.id, riserHeight: stair.riserHeight, railing: stair.railing, stringerStyle: stair.stringerStyle,
      ...(stair.stringerStyle === 'mono' && { monoStringerDropMm: stairMonoStringerDropMm(stair.riserHeight) }),
      railPath, treads: treads.map(t => ({ ...t, front: t.isLanding ? undefined : stairTreadFront(stair, t) })) }];
  });
}

/**
 * Phase 11 (q6) — IES profile presets. The Blender script maps these names
 * to bundled .ies files in `scripts/ies/`. Authors don't need to memorise
 * file names; downstream we can ship more without touching the API.
 *
 * NB: even when the .ies file is missing, the renderer falls back to a plain
 * spot light with the preset's beam angle so renders never abort because of
 * a missing profile.
 */
export const IES_PRESETS = {
  none: { file: null as string | null, beamDeg: 110, label: 'No IES (omni)' },
  'recessed-narrow': { file: 'recessed-narrow.ies', beamDeg: 24, label: 'Recessed downlight (narrow)' },
  'recessed-wide': { file: 'recessed-wide.ies', beamDeg: 60, label: 'Recessed downlight (wide)' },
  'wall-wash': { file: 'wall-wash.ies', beamDeg: 90, label: 'Wall-wash' },
  'spot-track': { file: 'spot-track.ies', beamDeg: 18, label: 'Track spot' },
  'cove-strip': { file: 'cove-strip.ies', beamDeg: 140, label: 'Cove strip' },
  pendant: { file: 'pendant.ies', beamDeg: 70, label: 'Pendant' },
} as const satisfies Record<string, { file: string | null; beamDeg: number; label: string }>;

export type IesPresetKey = keyof typeof IES_PRESETS;
export const IES_PRESET_KEYS = Object.keys(IES_PRESETS) as IesPresetKey[];

export interface BlenderLighting {
  hdri?: string;
  backdropHdri?: RenderLightingInput['backdropHdri'];
  highDetailBackdrop?: RenderLightingInput['highDetailBackdrop'];
  backdropExposure?: number;
  backdropReflectionExposure?: number;
  independentBackdropExposure?: boolean;
  protectBackdropHighlights?: boolean;
  backdropReflections?: boolean;
  backdropColorPercent?: number;
  backdropHighlightMode?: 'exposure' | 'rolloff';
  backdropRotationDeg?: number;
  backdropElevationDeg?: number;
  environmentRotationDeg?: number;
  skyColorPercent?: number;
  removeSkySun?: boolean;
  highlightGlow?: number;
  cyclesDetail?: boolean;
  refractedShadows?: boolean;
  cyclesProof?: boolean;
  interiorProfile?: 'photographic-v1';
  physicalWindowLight?: boolean;
  autoCutawayDaylight?: true;
  autoExposure?: boolean;
  nightHighlightRolloff?: boolean;
  daylightHighlightRolloff?: boolean;
  daylightHighlightRolloffPercent?: number;
  daylightWideShoulder?: boolean;
  hdriStrength?: number;
  presentationFill?: boolean;
  presentationFillPercent?: number;
  softbox?: RenderLightingInput['softbox'];
  exposure?: number;
  whiteBalanceKelvin?: number;
  whiteBalanceTint?: number;
  fixtureWarmthPercent?: number;
  meterWhiteBalance?: boolean;
  whiteBalanceCorrectionPercent?: number;
  tone?: RenderLightingInput['tone'];
  eeveeIndirect?: boolean;
  fixtureOutputPercent?: number;
  balanceDaylight?: boolean;
  balanceDaylightPreserveSky?: boolean;
  daylightFixtureSharePercent?: number;
  sunDiameterDeg?: number;
  projectSunOutputPercent?: number;
  fixtureOutputOverrides?: Record<string, number>;
  connectedFixtureOutputOverrides?: Record<string, number>;
  timeOfDay?: 'dawn' | 'noon' | 'dusk' | 'night';
  sun?: {
    azimuthDeg: number;
    elevationDeg: number;
    strength: number;
    color?: string;
  };
}

export interface BlenderScene {
  frostedSkyVersion?: 1;
  rooms: BlenderRoom[];
  connectedPassage?: true;
  lighting?: BlenderLighting;
  camera?: BlenderCamera;
}

function embeddedIesText(uri: unknown): string | undefined {
  if (typeof uri !== 'string' || uri.length > 300000) return;
  const inline = /^data:[^,]*;base64,([a-z0-9+/=]+)$/i.exec(uri);
  if (!inline) return;
  const text = Buffer.from(inline[1]!, 'base64').toString('utf8');
  if (/^IES(?:NA)?[:A-Z0-9-]*/i.test(text.trimStart()) && /^TILT=NONE\s*$/im.test(text)) return text;
}

export function projectStateToScene(
  stateJson: string,
  camera?: BlenderScene['camera'],
  photographicFronts = false,
  useSavedFronts = true,
  legacySkirtingFinish = false,
  ceilingGridVersion: 0 | 1 | 2 = 2,
  useModuleMaterialIds = true,
): BlenderScene {
  let parsed: unknown;
  try {
    parsed = JSON.parse(stateJson);
  } catch {
    return { rooms: [] };
  }
  const rooms: BlenderRoom[] = [];
  const data = parsed as { rooms?: unknown[]; floors?: Array<{rooms?: unknown[]}>; buildings?: Array<{floors?: Array<{rooms?: unknown[]}>}> } | null;
  const stateRooms = [...(Array.isArray(data?.rooms) ? data.rooms : []), ...(Array.isArray(data?.floors) ? data.floors.flatMap(f => Array.isArray(f?.rooms) ? f.rooms : []) : [])];
  for (const building of data?.buildings ?? []) for (const floor of building.floors ?? []) stateRooms.push(...(floor.rooms ?? []));
  const visited = new Set<string>();
  const passageFloors = stateRooms.some(r => (r as Space | undefined)?.doors?.some?.(door => door.renderPassage))
    ? collectFloorRollouts(parsed as DesignState)
    : [];
  let sweepVertices = 0;
  for (const r of stateRooms as Array<Record<string, unknown>>) {
    if (!r || typeof r !== 'object' || (typeof r.id === 'string' && visited.has(r.id))) continue;
    if (typeof r.id === 'string') visited.add(r.id);
    const trim: BlenderModule[] = [];
    const windowFrameColor = SpaceSchema.shape.windowFrameColor.safeParse(r.windowFrameColor);
    const windowFrameSheen = SpaceSchema.shape.windowFrameSheen.safeParse(r.windowFrameSheen);
    const wallTreatments = Array.isArray(r.wallTreatments)
      ? (r.wallTreatments as WallTreatment[]).filter(treatment => !treatment.hidden) : [];
    const wallSource = Array.isArray(r.walls) ? r.walls as Wall[] : [];
    const finishBoundary = wallTreatments.length && wallSource.every(w => w.start && w.end)
      ? closedRoomBoundary({ walls: wallSource })?.map(([x, y]) => ({ x, y })) : undefined;
    const walls = Array.isArray(r.walls)
      ? (r.walls as Array<Record<string, unknown>>).flatMap((w): BlenderWall[] => {
          if (w.hidden) return [];
          const sx = Number((w.start as { x?: number } | undefined)?.x ?? w.x ?? 0);
          const sz = Number((w.start as { y?: number } | undefined)?.y ?? w.z ?? 0);
          const end = w.end as { x?: number; y?: number } | undefined;
          // Design-schema walls carry start/end points, not length/angle —
          // derive both so chained/diagonal walls render where they were drawn.
          const hasEnd = end && typeof end.x === 'number' && typeof end.y === 'number';
          const length = hasEnd
            ? Math.hypot(Number(end.x) - sx, Number(end.y) - sz)
            : Number(w.length ?? 1000);
          const angleDeg = hasEnd
            ? (Math.atan2(Number(end.y) - sz, Number(end.x) - sx) * 180) / Math.PI
            : Number(w.angleDeg ?? 0);
          const angle = angleDeg * Math.PI / 180;
          const wall: Wall = { ...w, id: String(w.id ?? ''), start: { x: sx, y: sz },
            end: hasEnd ? { x: Number(end.x), y: Number(end.y) } : { x: sx + length * Math.cos(angle), y: sz + length * Math.sin(angle) },
            height: Number(w.height ?? r.height ?? 2700), thickness: Number(w.thickness ?? 120) };
          const treatments = wallTreatments.filter(t => t.wallId === wall.id);
          const treatment = treatments.find(t => !t.shapeMask);
          const doors = Array.isArray(r.doors) ? r.doors : [], windows = Array.isArray(r.windows) ? r.windows : [];
          trim.push(...openingTrim(wall, doors, windows, windowFrameColor.success ? windowFrameColor.data : undefined,
            windowFrameSheen.success ? windowFrameSheen.data : undefined));
          if (!wall.hidden) {
            for (const door of doors) if (!door.hidden && door.wallId === wall.id) trim.push(...doorPresentationParts(wall, door));
            for (const win of windows) if (!win.hidden && win.wallId === wall.id) {
              const span = wallLength(wall);
              const available = Math.max(0, Math.min(span, win.position + win.width) - Math.max(0, win.position));
              if (available < win.width - 0.01) {
                logger.warn({ wallId: wall.id, windowId: win.id, requestedMm: win.width, availableMm: available },
                  'Render window clipped to host wall; position is the opening start offset');
              }
              trim.push(...openingArchMasonry(wall, win).map(part => ({
                ...part,
                color: treatment?.paintColor ?? '#e9e3d8',
                roughness: treatment?.paintSheen ? wallPaintRoughness(treatment.paintSheen) : .85,
                materialName: 'interior-paint',
                archWallPaintSheen: treatment?.paintSheen,
                ...plasterVariation(treatment),
              })));
              const { previewGeometry: _previewGeometry, ...pane } = openingInfill(wall, win, 'window');
              trim.push(pane);
            }
          }
          const solids = wallSolidChords(wall, doors, windows);
          if (!treatments.length) return solids.map(({ chord }) => chord);
          return solids.map(part => {
            const finishes = wallFinishSlices(part, wall, treatments, finishBoundary).map(face => face.paintSheen
              ? { ...face, paintRoughness: wallPaintRoughness(face.paintSheen) } : face);
            return { ...part.chord, color: treatment?.paintColor,
              ...plasterVariation(treatment),
              ...(treatment?.paintSheen && { paintSheen: treatment.paintSheen, paintRoughness: wallPaintRoughness(treatment.paintSheen) }),
              ...(finishes.length && { finishes }) };
          });

        })
      : [];
    const moduleStyles = Array.isArray(r.moduleStyles)
      ? (r.moduleStyles as Array<{ moduleId?: string; toeKick?: { enabled?: boolean; height?: number; depth?: number } }>)
      : [];
    const selection = productionSelection(Array.isArray(r.modules) ? r.modules : []);
    const authoredWorktops = Array.isArray(r.worktops) ? r.worktops as NonNullable<Space['worktops']> : [];
    const worktops = authoredWorktops.filter(t => selection.includesWorktop(t) && !t.hidden && t.polygon?.length >= 3);
    const automaticWorktops: Worktop[] = [];
    const subjects: NonNullable<BlenderSubjectRoom['subjects']> = [];
    const fittings: NonNullable<BlenderRoom['fittings']> = [];
    const integratedLights: LightFixture[] = [];
    const modules = Array.isArray(r.modules)
      ? (r.modules as Array<Record<string, unknown>>).flatMap((m) => {
          if (m.hidden || m.excludedFromProduction) return [];
          const planY = Number(m.y ?? m.z ?? 0);
          const mod = looseRecordToModule({ ...m, y: planY, localMaterialId: useModuleMaterialIds ? m.localMaterialId : undefined });
          const style = moduleStyles.find((s) => s.moduleId === mod.id);
          const center = modulePlanCenter(mod);
          if (Array.isArray(m.catalogAccessoryRefs)) {
            const refs = CatalogAccessoryRefSchema.array().max(50).safeParse(m.catalogAccessoryRefs);
            if (refs.success) {
              // Size the drawer boards and place their fittings from the same selection.
              mod.catalogAccessoryRefs = refs.data;
              const yaw = mod.orientation ?? 0;
              const rad = yaw * Math.PI / 180;
              const solids = panelsOf(mod, undefined, {style});
              for (const rail of moduleRunnerPlacements(refs.data, solids)) {
                fittings.push({sku:rail.sku, right:false, runnerAsset:rail.asset, mirror:rail.mirror,yaw,
                  x:center.x+rail.x*Math.cos(rad)-rail.z*Math.sin(rad),
                  z:center.y+rail.x*Math.sin(rad)+rail.z*Math.cos(rad), y:moduleCarcassCenterYMm(mod, style)+rail.y});
              }
              for (const h of moduleFittingPlacements(refs.data, solids)) {
                fittings.push({sku: h.sku, right: h.right, yaw, x: center.x + h.x * Math.cos(rad) - h.z * Math.sin(rad),
                  z: center.y + h.x * Math.sin(rad) + h.z * Math.cos(rad), y: moduleCarcassCenterYMm(mod, style) + h.y});
              }
            }
          }
          const top = moduleCarcassCenterYMm(mod, style) + mod.height / 2;
          if (mod.type !== 'massing') subjects.push({ cabinet: true, x: center.x, z: center.y, width: mod.width, depth: mod.depth,
            yaw: ((mod.orientation ?? 0) % 360 + 360) % 360, top, bottom: Math.min(mod.mountBottomMm ?? 0, top - mod.height) });
          const covered = worktops.some(top => worktopReplacesAutomaticTop(top, mod));
          const automatic = covered ? undefined : automaticWorktopForDisplay(mod, style);
          if (automatic) automaticWorktops.push(automatic);
          const inserts = Array.isArray(r.wardrobeInternals) ? r.wardrobeInternals.filter(insert => insert.moduleId === mod.id) : [];
          for (const insert of inserts) {
            const strip = wardrobeLedStrip(mod, insert, style);
            if (!strip) continue;
            const yaw = mod.orientation ?? 0;
            const angle = yaw * Math.PI / 180;
            integratedLights.push({
              id: insert.id, kind: 'strip', style: 'shelf-strip',
              x: center.x + strip.x * Math.cos(angle) - strip.z * Math.sin(angle),
              y: center.y + strip.x * Math.sin(angle) + strip.z * Math.cos(angle),
              z: moduleCarcassCenterYMm(mod, style) + strip.y,
              rotationDeg: yaw + strip.rotationDeg, length: strip.length,
              kelvin: strip.kelvin, lumens: strip.lumens, profileDirection: strip.profileDirection,
              ...(insert.ledOptic && { profileOptic: insert.ledOptic }),
            });
          }
          const compiled = moduleToBlenderBoxes(mod, style, !covered && !automatic, inserts, photographicFronts, useSavedFronts, legacySkirtingFinish);
          const finishWorktop = linkedMassingWorktop(mod, authoredWorktops);
          const color = typeof m.color === 'string' ? m.color : undefined;
          return compiled.map((b) => {
            const out: BlenderModule = {
              ...(b.cabinetFront && { cabinetFront: true }),
              ...(b.cabinetGlass && { cabinetGlass: true }),
              ...(b.cabinetGlassThicknessMm !== undefined && { cabinetGlassThicknessMm: b.cabinetGlassThicknessMm }),
              ...(b.wardrobeRail && { wardrobeRail: true }),
              ...(b.cabinetGlassTint && { cabinetGlassTint: b.cabinetGlassTint }),
              ...(b.cabinetGlassRoughness !== undefined && { cabinetGlassRoughness: b.cabinetGlassRoughness }),
              ...(b.cabinetGlassCoating && { cabinetGlassCoating: b.cabinetGlassCoating }),
              ...(b.automaticCountertop && { automaticCountertop: true }),
              ...(b.cabinetRoughnessRange && { cabinetRoughnessRange: b.cabinetRoughnessRange }),
              ...(b.shutterRoutes && { shutterRoutes: b.shutterRoutes }),
              ...(b.routedCore && { routedCore: { name: b.routedCore, color: colorForMaterialName(b.routedCore) } }),
              ...(b.sample && { sample: b.sample }),
              ...(b.photoAnchor && { photoAnchor: b.photoAnchor }),
              ...(b.oakStockUvOrigin && { oakStockUvOrigin: b.oakStockUvOrigin }),
              ...(b.walnutStockUvOrigin && { walnutStockUvOrigin: b.walnutStockUvOrigin }),
              ...(b.verticalOakGrain && { verticalOakGrain: true }),
              ...(b.geometry && { geometry: finishWorktop ? {
                ...b.geometry,
                worktopFinishUv: projectMassingWorktopFinish(b.geometry, [
                  b.x + b.width / 2, b.y ?? b.height / 2, b.z + b.depth / 2,
                ], finishWorktop),
              } : b.geometry }),
              x: b.x,
              z: b.z,
              width: b.width,
              height: b.height,
              depth: b.depth,
              rotation: b.rotation ?? Number(m.orientation ?? m.rotation ?? 0),
              materialName: b.materialName ?? (typeof m.material === 'string' ? m.material : undefined),
              laminateMasterId: b.laminateMasterId,
              ...(b.localMaterialId && { localMaterialId: b.localMaterialId }),
              ...(b.edgeBand && { edgeBand: b.edgeBand }),
              ...(b.innerFace && { innerFace: { ...b.innerFace, color: colorForMaterialName(b.innerFace.name, b.innerFace.id) } }),
              ...(b.backPanelFilter && { backPanelFilter: b.backPanelFilter }),
            };
            out.color = b.color ?? (color && /^#[0-9a-f]{6}$/i.test(color) ? color : colorForMaterialName(out.materialName ?? 'White Laminate', b.laminateMasterId));
            const surface = stockSurface(out.materialName ?? '');
            out.metallic = b.metallic ?? surface?.metalness;
            if (mod.massingFinishTint && supportsMassingFinishRepeat(mod)) {
              out.surfaceTint = mod.massingFinishTint;
            }
            const massingRoughness = mod.type === 'massing' ? mod.massingRoughness : undefined;
            out.roughness = massingRoughness ?? b.roughness ?? surface?.roughness;
            if (massingRoughness !== undefined && (b.localMaterialId || b.laminateMasterId !== undefined)) {
              out.overrideMappedRoughness = true;
            }
            out.clearcoat = b.clearcoat ?? surface?.clearcoat;
            if (b.coatRoughness !== undefined) out.coatRoughness = b.coatRoughness;
            if (b.coatFollowsBaseNormal) out.coatFollowsBaseNormal = true;
            if (b.surfaceRelief) out.surfaceRelief = b.surfaceRelief;
            if (b.geometry && b.surfaceRelief === 'hpl-suede' && mod.orientation) out.pressFrameYaw = mod.orientation;
            if (b.cornerRadiusMm !== undefined) out.cornerRadiusMm = b.cornerRadiusMm;
            if (b.horizontalBrush) out.horizontalBrush = true;
            if (out.innerFace && out.innerFace.name === out.materialName) out.innerFace.color = out.color;
            if (typeof b.y === 'number') out.y = b.y;
            return out;
          });
        })
      : [];
    if (Array.isArray(r.fillers)) {
      for (const filler of r.fillers) {
        const parsed = FillerSchema.safeParse(filler);
        if (!parsed.success || parsed.data.hidden || parsed.data.top <= parsed.data.bottom) continue;
        const f = parsed.data;
        const box = fillerDisplayBox(f);
        const geometry = scribedFillerDisplayMesh(f, wallSource,
          Array.isArray(r.doors) ? r.doors : [], Array.isArray(r.windows) ? r.windows : []);
        const stock = stockSurface(f.material);
        modules.push({
          key: 'filler:' + f.id,
          ...box,
          // Other module records store the unrotated minimum around this centre.
          x: box.x - box.width / 2,
          z: box.z - box.depth / 2,
          ...(geometry && { geometry }),
          color: colorForMaterialName(f.material),
          materialName: f.material,
          roughness: stock?.roughness ?? .85,
          metallic: stock?.metalness ?? 0,
          clearcoat: stock?.clearcoat,
        });
      }
    }
    const authoredLights = Array.isArray(r.lights) ? r.lights as LightFixture[] : [];
    const ceilingRoom = { walls: wallSource, falseCeiling: r.falseCeiling as Space['falseCeiling'], lights: authoredLights };
    const ceilingDownlights = resolveCeilingDownlights({
      ...ceilingRoom,
      ...(ceilingGridVersion !== 0 && Array.isArray(r.modules) && {
        modules: (r.modules as Array<Record<string, unknown>>).map(m =>
          looseRecordToModule({ ...m, y: Number(m.y ?? m.z ?? 0) })),
        moduleStyles: Array.isArray(r.moduleStyles) ? r.moduleStyles as Space['moduleStyles'] : undefined,
      }),
    }, ceilingGridVersion === 2);
    const lights = ([...authoredLights, ...ceilingDownlights.generated, ...integratedLights] as Array<Record<string, unknown>>)
      .filter(l => !l.hidden && (l.on !== false || l.style || l.kind === 'recessed' || l.kind === 'rectangular-area')).map((l): BlenderLight => {
          if (l.kind === 'rectangular-area') {
            const emitter = (l as LightFixture).rectangularEmitter;
            if (!emitter) throw new Error('Rectangular area light requires dimensions and orientation.');
            const kelvin = Number(l.kelvin ?? 3500);
            return {
              id: String(l.id), kind: 'rectangular-area', x: Number(l.x), y: Number(l.z), z: Number(l.y),
              power: Number(l.lumens ?? 1200) / 300, size: emitter.widthMm / 1000,
              color: '#' + kelvinToRgbHex(kelvin).toString(16).padStart(6, '0'),
              kelvin,
              on: l.on !== false,
              rectangularEmitter: {
                widthMm: emitter.widthMm, heightMm: emitter.heightMm, ...rectangularLightFrame(emitter),
                ...(emitter.spreadDeg !== undefined && { spreadDeg: emitter.spreadDeg }),
              },
            };
          }
          const iesRaw = typeof l.iesPreset === 'string' ? l.iesPreset : typeof l.ies === 'string' ? l.ies : undefined;
          const ies = iesRaw && (IES_PRESET_KEYS as string[]).includes(iesRaw) ? iesRaw : undefined;
          const preset = typeof l.kind === 'string' && typeof l.iesPreset === 'string' && Object.hasOwn(LIGHT_DEFAULTS, l.iesPreset)
            ? LIGHT_DEFAULTS[l.iesPreset as keyof typeof LIGHT_DEFAULTS] : undefined;
          const out: BlenderLight = {
            ...(typeof l.id === 'string' && { id: l.id }),
            ...(typeof l.emitterDiameterMm === 'number' && { emitterDiameterMm: l.emitterDiameterMm }),
            x: Number(l.x ?? 0),
            z: Number(l.y ?? l.z ?? 0),
            y: Number(typeof l.kind === 'string' ? l.z ?? 2400 : l.height ?? l.y ?? 2400),
            // Blender uses radiant watts. Specify a nominal white-light efficacy for lumen inputs.
            power: Number(l.power ?? (typeof l.kind === 'string' ? Number(l.lumens ?? preset?.lumens ?? 800) / 300 : 600)),
            size: Number(l.size ?? (typeof l.length === 'number' ? l.length / 1000 : 1.5)),
            kind: typeof l.kind === 'string' ? l.kind : undefined,
            beamDeg: typeof l.beamDeg === 'number' ? l.beamDeg : undefined,
            color: typeof l.color === 'string' ? l.color : typeof l.kind === 'string'
              ? '#' + kelvinToRgbHex(Number(l.kelvin ?? preset?.kelvin ?? 3000)).toString(16).padStart(6, '0') : undefined,
            ...(l.kind !== 'cove' && typeof l.color !== 'string' && typeof l.kelvin === 'number' &&
              Number.isFinite(l.kelvin) && l.kelvin >= 1500 && l.kelvin <= 8000 && { kelvin: l.kelvin }),
            ...(l.kind === 'recessed' && l.on === false && { on: false }),
          };
          if (typeof l.kind === 'string' && l.power == null) {
            out.normalizeBeamFlux = true;
            if (typeof l.color !== 'string') out.normalizeLuminousOutput = true;
          }
          const style = ArchitecturalLightStyleSchema.safeParse(l.style);
          if (style.success) {
            const geometry = architecturalLightGeometry({
              style: style.data,
              length: typeof l.length === 'number' && l.length > 0 ? l.length : undefined,
              rotationDeg: typeof l.rotationDeg === 'number' ? l.rotationDeg : undefined,
              profileDirection: l.profileDirection === 'up' || l.profileDirection === 'side' ||
                l.profileDirection === 'shallow-down' || l.profileDirection === 'diagonal-down' ? l.profileDirection : undefined,
            });
            if (geometry) {
              out.housing = { ...geometry, style: style.data };
              if (isDirectionalLinearProfile(style.data) && l.profileOptic === 'focused-60') {
                out.profileOptic = l.profileOptic;
              }
              out.normalizeBeamFlux = !geometry.area && l.power == null;
              if (!geometry.area && typeof l.beamEdgeSoftness === 'number') out.beamEdgeSoftness = l.beamEdgeSoftness;
            }
            out.on = l.on !== false;
          }
          if (l.kind === 'wall-wash' && !l.style && l.wallWash) {
            const iesText = wallWashIes(l as LightFixture);
            // Generated photometry already uses the fixture's unrotated world axes.
            return { ...out, emitterDiameterMm: 0, ...(iesText ? { iesText } : { on: false }) };
          }
          if (ies !== undefined) out.ies = ies;
          if (typeof l.iesRotationDeg === 'number' && Number.isFinite(l.iesRotationDeg)) out.iesRotationDeg = l.iesRotationDeg;
          const iesText = embeddedIesText(l.iesUrl);
          if (iesText) out.iesText = iesText;
          if (l.aim && typeof l.aim === 'object') {
            const a = l.aim as Record<string, unknown>;
            out.aim = { x: Number(a.x ?? 0), y: Number(a.y ?? -1), z: Number(a.z ?? 0) };
          }
          if ((out.kind === 'strip' || out.kind === 'cove') && !out.housing && !out.ies && !out.iesText &&
              typeof l.rotationDeg === 'number' && Number.isFinite(l.rotationDeg)) {
            out.rotationDeg = l.rotationDeg;
          }
          if (l.target && typeof l.target === 'object') {
            const target = l.target as NonNullable<LightFixture['target']>;
            if (out.housing) out.target = target;
            out.aim = { x: target.x - out.x, y: (target.z ?? 0) - out.y, z: target.y - out.z };
          }
          if (out.housing?.style === 'magnetic-track') {
            if (Array.isArray(l.headTargets)) out.headTargets = l.headTargets;
            if (Array.isArray(l.headOutputPercent)) out.headOutputPercent = l.headOutputPercent;
          }
          return out;
        });

    // Spaces don't carry explicit width/depth — derive the footprint from the
    // wall bounding box when present so floors/cameras match the drawn plan.
    let floorX = 0, floorZ = 0;
    let derivedW = 0;
    let derivedD = 0;
    if (walls.length) {
      let minX = Infinity;
      let maxX = -Infinity;
      let minZ = Infinity;
      let maxZ = -Infinity;
      for (const w of walls) {
        const rad = (w.angleDeg * Math.PI) / 180;
        const ex = w.x + Math.cos(rad) * w.length;
        const ez = w.z + Math.sin(rad) * w.length;
        minX = Math.min(minX, w.x, ex);
        maxX = Math.max(maxX, w.x, ex);
        minZ = Math.min(minZ, w.z, ez);
        maxZ = Math.max(maxZ, w.z, ez);
      }
      floorX = minX;
      floorZ = minZ;
      derivedW = maxX - minX;
      derivedD = maxZ - minZ;
    }
    const width = Number(r.width ?? (derivedW > 100 ? derivedW : 4000));
    const depth = Number(r.depth ?? (derivedD > 100 ? derivedD : 3500));
    const height = Number(r.height ?? (Math.max(0, ...walls.map(w => (w.bottom ?? 0) + (w.height ?? 0))) || 2700));

    // Default reflection probes: one centred at eye level, plus extras at
    // 1/4 and 3/4 along the longest axis if the room is bigger than 6m.
    const reflectionProbes: BlenderReflectionProbe[] = Array.isArray(r.reflectionProbes)
      ? (r.reflectionProbes as Array<Record<string, unknown>>).map((p) => ({
          x: Number(p.x ?? width / 2),
          y: Number(p.y ?? 1500),
          z: Number(p.z ?? depth / 2),
          size: Number(p.size ?? Math.max(width, depth) / 2),
          intensity: Number(p.intensity ?? 1),
        }))
      : defaultProbes(width, depth, height).map(p => ({ ...p, x: p.x + floorX, z: p.z + floorZ }));

    const outline = falseCeilingPolygon(ceilingRoom);
    const floorId = typeof r.floorFinishId === 'string' ? r.floorFinishId : undefined;
    const floorName = typeof r.floorFinishName === 'string' ? r.floorFinishName : floorId;
    const floorRepeat = FinishSampleSizeSchema.safeParse(r.floorFinishRepeat);
    const floorSheen = TileFinishSchema.safeParse(r.floorFinishSheen);
    const floorRoughness = floorSheen.success ? floorFinishRoughness(floorSheen.data) : undefined;
    const ring = ceilingRoom.walls.every(w => w.start && w.end) ? closedRoomBoundary(ceilingRoom) : null;
    if (ring && r.wallSkirting) trim.push(...roomSkirting({ walls: ceilingRoom.walls, wallSkirting: r.wallSkirting as Space['wallSkirting'],
      doors: r.doors as Space['doors'], windows: r.windows as Space['windows'] }));
    if (ring && Array.isArray(r.servicePoints)) trim.push(...roomServicePointPlates({
      walls: wallSource, doors: r.doors as Space['doors'], windows: r.windows as Space['windows'],
      servicePoints: r.servicePoints as Space['servicePoints'],
    }));
    const floorOutline = ring?.map(([x, y]) => ({ x, y }));
    if (ring) {
      for (const joint of wallJointChords(wallSource, Array.isArray(r.doors) ? r.doors : [],
        Array.isArray(r.windows) ? r.windows : [])) {
        const paint = wallTreatments.find(t => t.wallId === joint.wallId && !t.shapeMask);
        walls.push({ ...joint, ...plasterVariation(paint), ...(paint?.paintColor && { color: paint.paintColor }),
          ...(paint?.paintSheen && { paintSheen: paint.paintSheen, paintRoughness: wallPaintRoughness(paint.paintSheen) }) });
      }
    }
    const stairs = exportStairs(r.stairs);
    const columns = Array.isArray(r.columns) ? r.columns.flatMap(raw => {
      const col = ColumnSchema.safeParse(raw);
      return col.success ? [col.data] : [];
    }) : [];
    const beams = Array.isArray(r.beams) ? r.beams.flatMap(raw => {
      const beam = BeamSchema.safeParse(raw);
      return beam.success ? [beam.data] : [];
    }) : [];
    const structurePaint = SpaceSchema.shape.structurePaintColor.safeParse(r.structurePaintColor);
    const ceilingPaint = SpaceSchema.shape.ceilingPaintColor.safeParse(r.ceilingPaintColor);
    const structures = roomStructureBoxes({ columns, beams,
      structurePaintColor: structurePaint.success ? structurePaint.data : undefined }, height);
    const sweeps = Array.isArray(r.sweepSolids) ? r.sweepSolids.flatMap(raw => {
      const parsed = SweepSolidSchema.safeParse(raw);
      if (!parsed.success) return [];
      const mesh = renderSweepMesh(parsed.data, {
        modules: Array.isArray(r.modules) ? r.modules as Space['modules'] : [], walls: wallSource, moduleStyles,
      });
      if (!mesh) return [];
      sweepVertices += mesh.positions.length / 3;
      if (sweepVertices > 500_000) throw new Error('Native render exceeds 500,000 modeled profile vertices. Simplify the profiles or paths.');
      return [{ id: parsed.data.id, ...sweepFinishAppearance(parsed.data.materialId), ...mesh }];
    }) : [];
    const fc = ceilingRoom.falseCeiling;
    const ceilingZ = fc && outline.length >= 3 ? falseCeilingHeightMm(ceilingRoom) : 0;
    // The native light list omits switched-off lamps; use the saved design to
    // distinguish a managed cove bank from a legacy geometry-only ceiling.
    const hasCoveBank = hasManagedCeilingCove(ceilingRoom);
    const decor = Array.isArray(r.decor) ? r.decor.flatMap(raw => {
      const parsed = DecorInstanceSchema.safeParse(raw);
      return parsed.success ? [parsed.data] : [];
    }) : [];
    // An off lamp still represents an authored fixture, even when its mesh
    // emits nothing. Only unconfigured rooms should get the automatic fill.
    const hasAuthoredFixtures = (fc?.coveHeightMm && hasCoveBank) ||
      (Array.isArray(r.lights) && r.lights.some(light => light && !light.hidden))
      || decor.some(item => furnitureLampSettings(item) && (!furnitureModelUrl(item) || supplierLampOptics(item)));
    const floor = passageFloors.find(candidate => candidate.rooms.some(candidateRoom => candidateRoom.id === r.id));
    const passageRoom = floor?.rooms.find(candidate => candidate.id === r.id);
    const openDoors = passageRoom?.doors?.filter(door => !door.hidden && door.renderPassage) ?? [];
    const renderPassage = floor && passageRoom && openDoors.length === 1
      ? resolveRenderPassage(passageRoom, openDoors[0]!, floor.rooms)
      : undefined;
    const secondaryLighting = passageRoom ? RenderLightingSchema.safeParse(passageRoom.renderSetup?.lighting) : undefined;
    rooms.push({
      id: typeof r.id === 'string' ? r.id : undefined,
      ...(renderPassage && { renderPassage }),
      ...(secondaryLighting?.success && { connectedFixtureLighting: {
        fixtureOutputPercent: secondaryLighting.data.fixtureOutputPercent,
        fixtureOutputOverrides: secondaryLighting.data.fixtureOutputOverrides,
      } }),
      minX: floorX,
      minZ: floorZ,
      width,
      depth,
      height,
      walls,
      modules,
      ...(stairs.length && { stairs }),
      ...(structures.length && { structures }),
      ...(sweeps.length && { sweeps }),
      fittings,
      ...(!lights.length && hasAuthoredFixtures && { hasAuthoredFixtures: true as const }),
      ...(Array.isArray(r.decor) && { furniture: decor.flatMap(d => {
        const parts = catalogFurnitureParts(d);
        const subject = furnitureSubject(parts, d);
        if (subject) subjects.push(subject);
        const fit = furnitureModelFit(d);
        const url = furnitureModelUrl(d);
        const supplier = fit && url ? { catalogId: d.catalogItemId, url, variant: d.supplierVariant, upholstery: supplierUpholstery(d),
          throwUpholstery: supplierThrowUpholstery(d),
          tabletopVarnish: supplierTabletopVarnish(d),
          ...(d.ceramicGlaze && supportsCeramicGlaze(d) && { ceramicGlaze: CERAMIC_GLAZE }),
          ...(d.porcelainBody && supportsPorcelainBody(d) && { porcelainBody: true as const }),
          ...(supportsBackSilveredMirror(d) && d.mirrorConstruction && { mirrorConstruction: d.mirrorConstruction }),
          size: [fit.width, fit.depth, fit.height],
          center: [d.position.x, d.position.y, fit.bottom], yaw: d.orientation*Math.PI/180 } : undefined;
        const iesText = d.lamp?.globeDistribution === 'downward' && supportsPendantGlobeFinish(d)
          ? DOWNWARD_GLOBE_IES : supportsPendantPhotometry(d) ? embeddedIesText(d.lamp?.iesUrl) : undefined;
        const lampOptics = supplier && supplierLampOptics(d);
        const lampKelvin = (supplier ? !!lampOptics?.lumens : parts.some(part => part.lightBulb))
          ? furnitureLampSettings(d)?.kelvin : undefined;
        return parts.length ? [{ id: d.id, supplier, ...(iesText && { iesText }), ...(lampOptics?.lumens && { lampOptics }),
          ...(lampKelvin !== undefined && { lampKelvin }), parts: parts.map(part =>
          part.linen ? { ...part, linen: part.linen === 'relaxed-duvet' ? 'duvet' : part.linen,
            mesh: part.linen === 'curtain' ? curtainLinenMesh(part) : drapedLinenMesh(part, decor) ?? bedLinenMesh(part.linen) } : part) }] : [];
      }) }),
      subjects,
      trim,
      ceiling: fc && outline.length >= 3 ? {
        polygon: outline, height: ceilingZ, color: fc.color ?? '#f8fafc',
        ...(fc.finish && { finish: fc.finish }),
        fixtures: ceilingDownlights.positions,
        cove: fc.coveHeightMm ? ceilingCoveEdges(outline, fc.coveInsetMm ?? 80).map((edge, i) =>
          hasCoveBank ? { ...edge, fixtureId: COVE_LIGHT_ID_PREFIX + i } : edge) : [],
        coveHeight: fc.coveHeightMm ?? 0, coveColor: fc.coveColor ?? '#fff8e7',
        ...(fc.coveHeightMm && fc.coveProfile === 'concealed-upward' && hasCoveBank &&
          canUseConcealedCove(ceilingRoom) && { concealedCove: CONCEALED_COVE_GEOMETRY }),
      } : undefined,
      ...(floorOutline && { floorOutline }),
      ...(floorOutline && ceilingPaint.success && ceilingPaint.data && { ceilingPaintColor: ceilingPaint.data }),
      ...(floorOutline && floorId && floorName && { floorFinish: { materialId: floorId, materialName: floorName,
        color: floorFinishFallbackColor(floorName, floorId.startsWith('lp-')), polygon: floorOutline,
        ...(floorRoughness !== undefined && { roughness: floorRoughness, roughnessRange: cabinetRoughnessMapRange(floorRoughness) }),
        ...(floorRepeat.success && { repeat: floorRepeat.data }),
        ...(r.floorFinishMirror === true && { mirrored: true }) } }),
      floorTilings: visibleFloorTileRegions((Array.isArray(r.floorTilings) ? r.floorTilings as NonNullable<Space['floorTilings']> : [])
        .filter(tile => !tile.hidden && tile.polygon?.length >= 3 && tile.tileWidth > 0 && tile.tileHeight > 0)
        .map(tile => ({ ...tile, origin: tileJointOrigin(tile), ...(floorId && floorOutline &&
          isLegacyFullRoomBoardLayout(tile, floorOutline) && { legacyFullRoomBoardLayout: true as const }) })))
        .map(({ cutouts, ...tile }) => {
          const resolved = { ...tile, ...(cutouts && { coverageMesh: floorTileCoverageMesh({ ...tile, cutouts }) }) };
          if (!tile.pattern || tile.pattern === 'grid' || tile.pattern === 'running-bond') return resolved;
          const { positions, uv, indices, depthsMm } = patternedFloorTiles({ ...tile, cutouts }, tile.origin, true);
          return { ...resolved, ...(indices.length && {
            faces: { positions, uv, indices, ...(depthsMm && { depthsMm }) },
          }) };
        }),
      worktops: [...worktops, ...automaticWorktops].map(top => {
        const stock = automaticWorktops.includes(top) ? stockSurface(top.material) : undefined;
        return {
          id: top.id, polygon: top.polygon, cutouts: top.cutouts, thickness: top.thickness,
          material: top.material, materialName: top.material, edgeProfile: top.edgeProfile,
          ...(top.materialId && { materialId: top.materialId }),
          ...(top.edgeProfile === 'ogee' && { profileMesh: ogeeWorktopMesh(top.polygon, top.cutouts ?? [], top.thickness) }),
          finishRotationDeg: top.finishRotationDeg, finishRepeat: top.finishRepeat,
          renderRoughness: top.renderRoughness ?? stock?.roughness,
          ...(top.renderEdgeRoughness !== undefined && { renderEdgeRoughness: top.renderEdgeRoughness }),
          stoneReliefPercent: top.stoneReliefPercent,
          renderSubsurfaceMm: top.renderSubsurfaceMm,
          ...(stock && { metallic: stock.metalness, clearcoat: stock.clearcoat }),
          ...(top.renderBaseColor && { renderBaseColor: top.renderBaseColor }),
          color: top.renderBaseColor ?? colorForMaterialName(top.material ?? 'countertop'),
          topZ: displayWorktopTopZ(top, Array.isArray(r.modules) ? r.modules : [], moduleStyles),
        };
      }),
      lights,
      reflectionProbes,
    });
  }
  const legacyLighting = (parsed as { lighting?: BlenderLighting }).lighting;
  const designSun = blenderSunFromDesignState(parsed);
  const lighting: BlenderLighting | undefined =
    designSun || legacyLighting
      ? {
          ...legacyLighting,
          ...(designSun ? { sun: designSun } : {}),
        }
      : undefined;
  const parsedCam = (parsed as { camera?: BlenderScene['camera'] }).camera;
  return { rooms, lighting, ...(camera ?? parsedCam ? { camera: camera ?? parsedCam } : {}) };
}

/** Resolve uploaded finish samples in the rendering organisation's library. */
export async function stampOrgAlbedoOnScene(scene: BlenderScene, orgId: string): Promise<void> {
  const worktops = scene.rooms.flatMap(room => room.worktops ?? []);
  const parts = scene.rooms.flatMap(room => room.modules);
  // Catalogue faces are resolved only from the job's snapshot of the selected ID.
  const surfaces = [...parts.filter(part => part.laminateMasterId === undefined), ...worktops.filter(top => !top.materialId)];
  const floors = scene.rooms.flatMap(room => room.floorFinish ? [room.floorFinish] : []);
  const innerFaces = parts.flatMap(part => part.innerFace && part.innerFace.id === undefined ? [part.innerFace] : []);
  const names = new Set([...surfaces.flatMap(s => s.materialName ? [s.materialName] : []), ...innerFaces.map(face => face.name)]);
  const cabinetIds = new Set([...parts, ...innerFaces].flatMap(part => part.localMaterialId ?? []));
  const ids = [...new Set([...floors.map(f => f.materialId), ...worktops.flatMap(top => top.materialId ?? []), ...cabinetIds])];
  if (!names.size && !ids.length) return;
  const mats = await prisma.material.findMany({
    where: { orgId, OR: [{ name: { in: [...names] } }, { id: { in: ids } }] },
    select: { id: true, name: true },
  });
  const paths = new Map<string, string>();
  const frontNames = new Set(parts.filter(part => part.cabinetFront && part.laminateMasterId === undefined).map(p => p.materialName));
  const floorIds = new Set(floors.map(floor => floor.materialId));
  const cabinetMaps = new Map<string, Pick<BlenderModule, 'cabinetRoughness' | 'cabinetNormal' | 'cabinetMetalness'>>();
  const floorMaps = new Map<string, Pick<NonNullable<BlenderRoom['floorFinish']>, 'roughnessMap' | 'normalMap'>>();
  const samples = new Map<string, { name: string; albedo?: string }>();
  const nameCounts = new Map<string, number>();
  for (const { name } of mats) nameCounts.set(name, (nameCounts.get(name) ?? 0) + 1);
  for (const mat of mats) {
    const url = await findMaterialAlbedoUrl(orgId, mat.id);
    const local = url && fsPathFromUploadUrl(url);
    samples.set(mat.id, { name: mat.name, albedo: local || undefined });
    const uniqueName = nameCounts.get(mat.name) === 1;
    if (local && uniqueName) paths.set(mat.name, local);
    if ((uniqueName && frontNames.has(mat.name)) || floorIds.has(mat.id) || cabinetIds.has(mat.id)) {
      const [roughness, normal] = await Promise.all([findCabinetSurfaceMap(orgId, mat.id, 'roughness'),
        findCabinetSurfaceMap(orgId, mat.id, 'normal')]);
      const needsCabinetMaps = (uniqueName && frontNames.has(mat.name)) || cabinetIds.has(mat.id);
      const metalness = needsCabinetMaps ? await findCabinetSurfaceMap(orgId, mat.id, 'metalness') : undefined;
      if (roughness || normal || metalness) {
        const maps = { cabinetRoughness: roughness?.file, cabinetNormal: normal?.file,
          ...(metalness && { cabinetMetalness: metalness.file }) };
        if (uniqueName && frontNames.has(mat.name)) cabinetMaps.set(cabinetMaterialMapKey(mat.name, undefined, 1)!, maps);
        if (cabinetIds.has(mat.id)) cabinetMaps.set(cabinetMaterialMapKey(undefined, mat.id, 1)!, maps);
      }
      if (floorIds.has(mat.id)) floorMaps.set(mat.id, { roughnessMap: roughness?.file, normalMap: normal?.file });
    }
  }
  for (const surface of [...floors, ...worktops.filter(top => top.materialId)]) {
    // A name can change or be shared by two products. The saved floor ID does not.
    const sample = samples.get(surface.materialId!);
    surface.albedo = sample?.albedo;
    if (sample) {
      surface.materialName = sample.name;
      surface.color = 'material' in surface
        ? surface.renderBaseColor ?? colorForMaterialName(sample.name)
        : floorFinishFallbackColor(sample.name);
    }
  }
  for (const surface of surfaces) {
    const localId = 'localMaterialId' in surface ? surface.localMaterialId : undefined;
    if (localId) surface.albedo = samples.get(localId)?.albedo;
    else if (surface.materialName) surface.albedo = paths.get(surface.materialName);
  }
  for (const floor of floors) {
    const maps = floorMaps.get(floor.materialId);
    floor.roughnessMap = maps?.roughnessMap;
    floor.normalMap = maps?.normalMap;
  }
  for (const part of parts) {
    if ((!part.cabinetFront && !part.localMaterialId) || part.laminateMasterId || !part.materialName) continue;
    const maps = cabinetMaps.get(cabinetMaterialMapKey(part.materialName, part.localMaterialId, 1)!);
    if (!maps) continue;
    Object.assign(part, maps);
    if (part.innerFace && cabinetBackSharesOuter(part)) Object.assign(part.innerFace, maps);
  }
  for (const face of innerFaces) face.albedo = face.localMaterialId ? samples.get(face.localMaterialId)?.albedo : paths.get(face.name);
}

function cabinetBackSharesOuter(part: BlenderModule) {
  const back = part.innerFace;
  return back && part.laminateMasterId === undefined && back.id === undefined &&
    back.localMaterialId === part.localMaterialId && back.name === part.materialName;
}

/** Empty snapshot means no uploaded maps, even if the live library now has them. */
export function applyPinnedCabinetMaps(scene: BlenderScene, snapshot: CabinetMapSnapshot, version?: CabinetMapIdentityVersion) {
  const filesFor = (name?: string, id?: string) => {
    const key = cabinetMaterialMapKey(name, id, version);
    return key && Object.hasOwn(snapshot, key) ? snapshot[key] : undefined;
  };
  const disk = (file?: string) => file ? renderSwatchPath(file) : undefined;
  for (const room of scene.rooms) for (const part of room.modules) {
    if (!part.cabinetFront && !part.localMaterialId) continue;
    if (part.laminateMasterId === undefined) {
      const files = filesFor(part.materialName, part.localMaterialId);
      part.albedo = disk(files?.albedo);
      part.cabinetRoughness = disk(files?.roughness);
      part.cabinetNormal = disk(files?.normal);
      part.cabinetMetalness = disk(files?.metalness);
    }
    const back = part.innerFace;
    if (back && back.id === undefined) {
      back.albedo = disk(filesFor(back.name, back.localMaterialId)?.albedo);
      back.cabinetRoughness = cabinetBackSharesOuter(part) ? part.cabinetRoughness : undefined;
      back.cabinetNormal = cabinetBackSharesOuter(part) ? part.cabinetNormal : undefined;
      back.cabinetMetalness = cabinetBackSharesOuter(part) ? part.cabinetMetalness : undefined;
    }
  }
}

export function applyPinnedLaminateMaps(scene: BlenderScene, snapshot: LaminateMapSnapshot, coverage?: LaminateMapCoverage,
  recoveredIds: readonly number[] = []) {
  const recovered = new Set(recoveredIds);
  const coverageFor = (id: number | undefined) =>
    id !== undefined && recovered.has(id) ? 'assigned-surfaces-v2' : coverage;
  for (const room of scene.rooms) {
    for (const part of room.modules) {
      const outerCoverage = coverageFor(part.laminateMasterId);
      const outer = part.laminateMasterId && part.albedo && (outerCoverage || part.cabinetFront)
        ? snapshot[part.laminateMasterId] : undefined;
      if (outer?.roughness) {
        part.cabinetRoughness = renderSwatchPath(outer.roughness);
        // Older proofs used the roughness texture without remapping it to the chosen sheen.
        if (outerCoverage !== 'assigned-surfaces-v2') delete part.cabinetRoughnessRange;
      }
      if (outer?.normal) part.cabinetNormal = renderSwatchPath(outer.normal);
      const back = part.innerFace;
      const innerCoverage = coverageFor(back?.id);
      const inner = back?.id && back.albedo && (innerCoverage || part.cabinetFront) ? snapshot[back.id] : undefined;
      if (back && inner?.roughness) {
        back.cabinetRoughness = renderSwatchPath(inner.roughness);
        if (innerCoverage !== 'assigned-surfaces-v2') delete back.cabinetRoughnessRange;
      }
      if (back && inner?.normal) back.cabinetNormal = renderSwatchPath(inner.normal);
    }
    for (const wall of room.walls) for (const face of wall.finishes ?? []) {
      const wallCoverage = coverageFor(face.laminate?.id);
      const maps = face.laminate && face.laminateAlbedo && wallCoverage
        ? snapshot[face.laminate.id] : undefined;
      if (maps?.roughness) {
        face.laminateRoughnessMap = renderSwatchPath(maps.roughness);
        face.centerMappedLaminateRoughness = wallCoverage === 'assigned-surfaces-v2' && face.laminateRoughnessRange
          ? true : undefined;
      }
      if (maps?.normal) face.laminateNormalMap = renderSwatchPath(maps.normal);
    }
  }
}

export function applyPinnedWorktopMaps(scene: BlenderScene, snapshot: WorktopMapSnapshot) {
  for (const room of scene.rooms) for (const top of room.worktops ?? []) {
    if (!top.materialId || !Object.hasOwn(snapshot, top.materialId)) continue;
    const maps = snapshot[top.materialId]!;
    if (maps.materialName !== undefined) {
      top.materialName = maps.materialName;
      top.color = top.renderBaseColor ?? colorForMaterialName(maps.materialName);
    }
    top.albedo = maps.albedo ? renderSwatchPath(maps.albedo) : undefined;
    top.roughnessMap = maps.roughness ? renderSwatchPath(maps.roughness) : undefined;
    top.normalMap = maps.normal ? renderSwatchPath(maps.normal) : undefined;
  }
}

export function applyPinnedFloorFinish(
  room: BlenderRoom | undefined,
  swatch?: string,
  maps?: LaminateMapSnapshot[string],
  appearance?: FloorLaminateAppearance,
) {
  const floor = room?.floorFinish;
  if (!floor?.materialId.startsWith('lp-')) return;
  if (appearance) {
    floor.roughness ??= appearance.roughness;
    if (appearance.clearcoat !== undefined) floor.clearcoat = appearance.clearcoat;
  }
  if (!swatch) return;
  floor.albedo = swatch;
  floor.roughnessMap = maps?.roughness ? renderSwatchPath(maps.roughness) : undefined;
  floor.normalMap = maps?.normal ? renderSwatchPath(maps.normal) : undefined;
}

function defaultProbes(width: number, depth: number, height: number): BlenderReflectionProbe[] {
  const probes: BlenderReflectionProbe[] = [
    {
      x: width / 2,
      y: Math.min(1500, height * 0.55),
      z: depth / 2,
      size: Math.max(width, depth),
      intensity: 1,
    },
  ];
  const longest = Math.max(width, depth);
  if (longest > 6000) {
    if (width >= depth) {
      probes.push({ x: width * 0.25, y: 1500, z: depth / 2, size: longest / 2, intensity: 0.85 });
      probes.push({ x: width * 0.75, y: 1500, z: depth / 2, size: longest / 2, intensity: 0.85 });
    } else {
      probes.push({ x: width / 2, y: 1500, z: depth * 0.25, size: longest / 2, intensity: 0.85 });
      probes.push({ x: width / 2, y: 1500, z: depth * 0.75, size: longest / 2, intensity: 0.85 });
    }
  }
  return probes;
}

/** .blend download is the design as it is now, not a queued render. */
async function loadLatestDesignState(designId: string): Promise<string | null> {
  const v = await prisma.designVersion.findFirst({
    where: { designId },
    orderBy: { createdAt: 'desc' },
    select: { state: true },
  });
  return v?.state ?? null;
}

async function sceneFromState(
  designId: string, state: string | null, photographicFronts = false,
  useSavedFronts = true, legacySkirtingFinish = false, ceilingGridVersion: 0 | 1 | 2 = 2,
  useModuleMaterialIds = true,
): Promise<BlenderScene | null> {
  if (!state) return null;
  const scene = projectStateToScene(state, undefined, photographicFronts, useSavedFronts, legacySkirtingFinish, ceilingGridVersion, useModuleMaterialIds);
  const designRow = await prisma.design.findUnique({
    where: { id: designId },
    select: { orgId: true },
  });
  if (designRow?.orgId) {
    await stampOrgAlbedoOnScene(scene, designRow.orgId);
    const models = scene.rooms.flatMap(room => (room.furniture ?? []).flatMap(item => item.supplier ?? []));
    if (models.length) {
      const entries = await prisma.catalogItem.findMany({ where: { id: { in: models.map(m => m.catalogId) },
        OR: [{ orgId: designRow.orgId }, { orgId: null }] }, select: { id: true, modelUrl: true } });
      const allowed = new Map(entries.map(e => [e.id, e.modelUrl]));
      for (const model of models) {
        if (builtInFurnitureModelUrl(model.catalogId, model.variant) === model.url ||
            isFloorDrapeThrowModel(model.catalogId, model.url) || isTurnedDuvetModel(model.catalogId, model.url) ||
            roundedSofaModelUrl(model.catalogId) === model.url || litChandelierModelUrl(model.catalogId) === model.url ||
            relaxedBedModelUrl(model.catalogId) === model.url ||
            relaxedBedModelUrl(model.catalogId, 'long-drape') === model.url ||
            relaxedBedModelUrl(model.catalogId, 'long-drape-throw') === model.url ||
            relaxedBedModelUrl(model.catalogId, 'folded') === model.url ||
            relaxedBedModelUrl(model.catalogId, 'folded-with-throw') === model.url ||
            relaxedBedModelUrl(model.catalogId, 'folded-with-floor-throw') === model.url ||
            relaxedBedModelUrl(model.catalogId, 'gathered-with-floor-throw') === model.url ||
            relaxedBedModelUrl(model.catalogId, 'gathered-with-fuller-pillows') === model.url ||
            relaxedBedModelUrl(model.catalogId, 'long-drape-with-fuller-pillows') === model.url ||
            relaxedBedModelUrl(model.catalogId, 'long-drape-wide-throw') === model.url ||
            relaxedBedModelUrl(model.catalogId, 'long-drape-wide-throw', 'wool-boucle') === model.url ||
            relaxedBedModelUrl(model.catalogId, 'gathered-with-floor-throw', 'wool-boucle') === model.url ||
            relaxedBedModelUrl(model.catalogId, 'gathered-with-floor-throw', 'wool-boucle', true) === model.url ||
            relaxedBedModelUrl(model.catalogId, 'long-drape-with-fuller-pillows', undefined, true) === model.url) {
          const file = path.basename(model.url);
          const packed = path.resolve(__dirname, '../../scripts/furniture', file);
          model.file = await fs.access(packed).then(() => packed, () => path.resolve(__dirname, '../../../web/public/furniture', file));
        } else if (allowed.get(model.catalogId) === model.url) {
          const file = path.basename(model.url);
          if (model.url.startsWith(personalModelPrefix)) {
            model.file = await renderableFurnitureGlb(personalModelFile(file));
          } else {
            const subdir = model.url.toLowerCase().startsWith('/uploads/imports/') ? 'imports' : '';
            model.file = await renderableFurnitureGlb(path.resolve(env.UPLOAD_DIR, subdir, file));
          }
        }
      }
    }
  }
  return scene;
}

function runBlender(
  args: string[],
  cwd: string,
  extraEnv?: Record<string, string>,
  timeoutMs = env.BLENDER_TIMEOUT_MS,
  reportProgress?: (progress: NativeRenderProgress) => void,
): Promise<{ code: number; stderr: string; timedOut: boolean; allocationFailed: boolean }> {
  return new Promise((resolve) => {
    const child = spawn(env.BLENDER_PATH || 'blender', args, {
      cwd,
      env: { ...process.env, ...(extraEnv || {}) },
      // A verbose background render can fill an unread stdout pipe and stall.
      stdio: ['ignore', 'pipe', 'pipe'],
    });
    let stderr = '';
    let stdoutTail = '';
    let killed = false;
    let allocationFailed = false;
    const timer = setTimeout(() => {
      killed = true;
      child.kill('SIGKILL');
    }, timeoutMs);
    child.stderr?.on('data', (chunk) => {
      const entry = chunk.toString();
      allocationFailed ||= blenderAllocationFailure.test(stderr.slice(-64) + entry);
      stderr = (stderr + entry).slice(-8192);
    });
    child.stdout?.on('data', (chunk) => {
      const entry = stdoutTail + chunk.toString();
      allocationFailed ||= blenderAllocationFailure.test(entry);
      stdoutTail = entry.slice(-64);
    });
    if (reportProgress && child.stdout) {
      createInterface({ input: child.stdout }).on('line', line => {
        const progress = nativeRenderProgressFromLine(line);
        if (progress) reportProgress(progress);
      });
    }
    child.on('close', (code) => {
      clearTimeout(timer);
      resolve({ code: killed ? -1 : code ?? -1, stderr, timedOut: killed, allocationFailed });
    });
    child.on('error', (err) => {
      clearTimeout(timer);
      resolve({ code: -1, stderr: stderr + String(err), timedOut: killed, allocationFailed });
    });
  });
}

let cyclesProbe: { expires: number; result: Promise<CyclesDevice> } | undefined;

/** Probe once per worker and cache inline API probes across health requests. */
export async function probeCyclesDevice(): Promise<CyclesDevice> {
  if (!env.BLENDER_PATH) return 'unknown';
  if (cyclesProbe && cyclesProbe.expires > Date.now()) return cyclesProbe.result;
  const scriptPath = path.resolve(__dirname, '../../scripts/blender-render.py');
  const result = runBlender(['--background', '--python-exit-code', '1', '--python', scriptPath, '--', '--probe-cycles-device'],
    path.dirname(scriptPath), undefined, 8_000).then(({ code, stderr }): CyclesDevice => {
    const device = code === 0 && stderr.match(/^\[lamna-cycles-device\] (gpu|cpu)\r?$/m)?.[1];
    return device === 'cpu' || device === 'gpu' ? device : 'unknown';
  });
  cyclesProbe = { expires: Date.now() + 120_000, result };
  return result;
}

/** Equirectangular horizontal tier for `panorama_360` (2:1 aspect in Blender). */
export type PanoResolutionTier = '4k' | '6k' | '8k';

/** Match the scene seen by the camera to the room Blender actually draws. */
export function selectRenderRoom(scene: BlenderScene, roomId?: string, passageVersion?: 1 | 2) {
  const room = roomId ? scene.rooms.find(r => r.id === roomId) : scene.rooms[0];
  if (roomId && !room) throw new Error('Selected room does not exist in the pinned design revision');
  const link = passageVersion ? room?.renderPassage : undefined;
  const adjacent = link ? scene.rooms.find(candidate => candidate.id === link.adjacentRoomId) : undefined;
  delete scene.connectedPassage;
  if (room && link && adjacent && room.floorOutline && adjacent.floorOutline &&
      (passageVersion === 2 || !link.adjacentHasTreatment)) {
    const coordinates = adjacent.walls.filter(wall => wall.wallId === link.adjacentWallId);
    if (coordinates.length) {
      const axis = coordinates[0]!;
      const radians = axis.angleDeg * Math.PI / 180;
      const ux = Math.cos(radians), uy = Math.sin(radians);
      const origin = link.adjacentWallStart.x * ux + link.adjacentWallStart.y * uy;
      // Rebuild only the hall's duplicate wall span. The selected room retains the
      // physical separator, its opening and jambs, and its existing finish layers.
      const walls = adjacent.walls.flatMap(wall => {
        if (wall.wallId !== link.adjacentWallId) return [wall];
        const from = wall.x * ux + wall.z * uy - origin;
        const to = from + wall.length;
        const remaining: Array<[number, number]> = [[from, Math.min(to, link.adjacentFrom)], [Math.max(from, link.adjacentTo), to]];
        return remaining.filter(([start, end]) => end - start > .01)
          .map(([start, end]) => {
            const stub = { ...wall, x: wall.x + (start - from) * ux, z: wall.z + (start - from) * uy, length: end - start };
            return passageVersion === 2 && wall.finishes
              ? { ...stub, finishes: rebaseWallFinishes(wall, stub, wall.finishes) }
              : stub;
          });
      });
      const trim = room.trim?.filter(part => part.kind !== 'door' ||
        (part.key !== link.doorId && !part.key?.startsWith(link.doorId + '-')));
      const ownerWalls = passageVersion === 2 ? room.walls.map(wall => wall.wallId === link.wallId
        ? mergeSharedWallFinishes(wall, coordinates, link, room.height)
        : wall) : room.walls;
      scene.rooms = [{ ...room, walls: ownerWalls, trim }, { ...adjacent, walls }];
      scene.connectedPassage = true;
      return;
    }
  }
  scene.rooms = room ? [room] : [];
}

/** Project a finish onto a shorter or reversed chord without restarting its sample. */
function rebaseWallFinishes(source: BlenderWall, target: BlenderWall, faces: BlenderWallFinish[], targetSide?: number) {
  const angle = source.angleDeg * Math.PI / 180;
  const ux = Math.cos(angle), uy = Math.sin(angle);
  const direction = Math.cos((target.angleDeg - source.angleDeg) * Math.PI / 180) >= 0 ? 1 : -1;
  const start = (target.x - source.x) * ux + (target.z - source.z) * uy;
  return faces.flatMap(face => {
    const sourceFirst = face.from * source.length, sourceLast = face.to * source.length;
    const first = (sourceFirst - start) * direction, last = (sourceLast - start) * direction;
    const from = Math.max(0, Math.min(first, last)), to = Math.min(target.length, Math.max(first, last));
    const bottom = Math.max(target.bottom ?? 0, face.bottom);
    const top = Math.min((target.bottom ?? 0) + (target.height ?? Infinity), face.top);
    if (to - from <= .01 || top - bottom <= .01) return [];
    return [{ ...face, side: targetSide ?? face.side * direction, from: from / target.length, to: to / target.length,
      width: to - from, bottom, top, u: face.u + start + from * direction - sourceFirst,
      uEnd: face.u + start + to * direction - sourceFirst, v: face.v + bottom - face.bottom }];
  });
}

function plasterVariation(treatment?: Pick<WallTreatment, 'paintSheen' | 'plasterVariationPercent' | 'clayTextureStrengthPercent' | 'limewashVariationPercent'>) {
  const variation = wallPlasterVariationPercent(treatment);
  return variation === undefined ? {} : { plasterVariationPercent: variation };
}

function mergeSharedWallFinishes(owner: BlenderWall, adjacent: BlenderWall[], link: RenderPassage, roomHeight: number) {
  const texturedFinish = (sheen: BlenderWall['paintSheen']) =>
    sheen === 'limewash' || sheen === 'fine-plaster' || sheen === 'trowelled-clay' ? sheen : undefined;
  const retained = owner.finishes?.filter(face => face.side === link.ownerSide) ?? [];
  const back = adjacent.flatMap(wall => {
    const bottom = wall.bottom ?? 0;
    const paintColor = wall.color ?? '#e9e3d8', paintRoughness = wall.paintRoughness ?? .85;
    const base: BlenderWallFinish[] = paintColor !== (owner.color ?? '#e9e3d8') || paintRoughness !== (owner.paintRoughness ?? .85) ||
      texturedFinish(wall.paintSheen) !== texturedFinish(owner.paintSheen) ||
      (wall.plasterVariationPercent ?? 100) !== (owner.plasterVariationPercent ?? 100)
      ? [{ paintColor, paintRoughness, paintSheen: wall.paintSheen, ...(wall.plasterVariationPercent !== undefined && { plasterVariationPercent: wall.plasterVariationPercent }),
          side: link.adjacentSide, from: 0, to: 1, width: wall.length,
          bottom, top: bottom + (wall.height ?? roomHeight), u: 0, v: 0, layer: -1 }]
      : [];
    const inside = wall.finishes?.filter(face => face.side === link.adjacentSide) ?? [];
    return rebaseWallFinishes(wall, owner, [...base, ...inside], -link.ownerSide);
  });
  const finishes = [...retained, ...back];
  return owner.finishes || finishes.length ? { ...owner, finishes } : owner;
}

export interface NativeRenderParams {
  jobId: string;
  designId: string;
  kind: BlenderStillKind;
  lighting?: BlenderLighting;
  /** Phase 12 — picks the Blender render engine. Defaults to `eevee` for
   *  stills (panoramas always use Cycles regardless). `cycles-gpu` enables
   *  CUDA/OPTIX/HIP/METAL/oneAPI device discovery inside the Python script. */
  engine?: RenderEngine;
  panoResolution?: PanoResolutionTier;
  camera?: BlenderScene['camera'];
  roomId?: string;
  designVersionId?: string;
  threads?: number;
}

export async function prepareNativeRender(params: NativeRenderParams) {
  const designVersionId = requireDesignVersionId(params.designVersionId, `Render job ${params.jobId}`);
  const job = await prisma.renderJob.findUnique({ where: { id: params.jobId }, select: { payload: true } });
  const payload = job?.payload;
  const settings = payload && typeof payload === 'object' && !Array.isArray(payload) ? payload : undefined;
  const files = settings?.catalogueSwatches;
  if (files && typeof files === 'object' && !Array.isArray(files)) await verifyPinnedCataloguePhotos(files);
  const materialIdentityVersion = settings?.cabinetMapIdentityVersion;
  const scene = await sceneFromState(params.designId, await loadPinnedDesignState(params.designId, designVersionId),
    params.lighting?.interiorProfile === 'photographic-v1', settings?.doorPresentationVersion === 1,
    settings?.skirtingFinishVersion !== 1,
    settings?.ceilingGridVersion === 2 ? 2 : settings?.ceilingGridVersion === 1 ? 1 : 0, materialIdentityVersion === 2);
  if (!scene) throw new Error(`No DesignVersion for design ${params.designId}`);
  if (settings?.cabinetPullBrushVersion !== 1) {
    // Historical proofs keep the material frame approved in their first still.
    for (const room of scene.rooms) for (const part of room.modules) delete part.horizontalBrush;
  }
  const passageVersion = settings?.connectedPassageVersion;
  const usesCyclesStill = params.kind !== 'panorama_360' &&
    (params.engine === 'cycles-cpu' || params.engine === 'cycles-gpu');
  if (usesCyclesStill && settings?.frostedSkyVersion === 1) scene.frostedSkyVersion = 1;
  selectRenderRoom(scene, params.roomId, usesCyclesStill && (passageVersion === 1 || passageVersion === 2)
    ? passageVersion : undefined);
  if (settings?.cabinetMapSnapshot !== undefined) {
    const snapshot = CabinetMapSnapshotSchema.parse(settings.cabinetMapSnapshot);
    await verifyPinnedCabinetMaps(snapshot);
    applyPinnedCabinetMaps(scene, snapshot, materialIdentityVersion === 1 || materialIdentityVersion === 2 ? materialIdentityVersion : undefined);
  }
  if (files && typeof files === 'object' && !Array.isArray(files)) {
    const spans = CataloguePhotoSpanSnapshotSchema.optional().parse(settings?.cataloguePhotoSpans);
    for (const file of Object.values(files)) {
      if (typeof file !== 'string') continue;
      const span = spans ? spans[file] : cataloguePhotoSpanMm(file);
      if (span) for (const room of scene.rooms) (room.cataloguePhotoSpansMm ??= {})[renderSwatchPath(file)] = span;
    }
  }
  const bands = settings?.edgeBandFinishes;
  const swatchPath = (id: number | undefined) => {
    const file = id && files && typeof files === 'object' && !Array.isArray(files) ? files[String(id)] : undefined;
    return typeof file === 'string' ? renderSwatchPath(file) : undefined;
  };
  const floorId = typeof settings?.floorLaminateMasterId === 'number' ? settings.floorLaminateMasterId : undefined;
  const floorSwatch = swatchPath(floorId);
  const floorAppearance = FloorLaminateAppearanceSchema.optional().parse(settings?.floorLaminateAppearance);
  for (const room of scene.rooms) for (const wall of room.walls) for (const face of wall.finishes ?? []) {
    if (!face.laminate) continue;
    const { name, id, sheen } = face.laminate;
    const surface = stockSurface(name, sheen, id);
    face.laminateAlbedo = swatchPath(id);
    face.laminateRoughness = surface?.roughness;
    if (sheen && surface) face.laminateRoughnessRange = cabinetRoughnessMapRange(surface.roughness);
    face.laminateClearcoat = surface?.clearcoat;
  }
  for (const room of scene.rooms) for (const part of room.modules) {
    part.albedo = swatchPath(part.laminateMasterId) ?? part.albedo;
    if (part.innerFace) part.innerFace.albedo = swatchPath(part.innerFace.id) ?? part.innerFace.albedo;
    if (part.edgeBand && bands && typeof bands === 'object' && !Array.isArray(bands)) {
      const band = bands[part.edgeBand.code];
      if (band && typeof band === 'object' && !Array.isArray(band) && typeof band.id === 'number' && typeof band.name === 'string') {
        const albedo = swatchPath(band.id);
        part.edgeBand.finish = { color: colorForMaterialName(band.name, band.id), albedo };
        if (part.edgeBand.roughness === undefined) {
          const surface = edgeBandStockSurface(band.name, band.id);
          if (surface) {
            part.edgeBand.roughness = surface.roughness;
            part.edgeBand.clearcoat = surface.clearcoat;
            part.edgeBand.surfaceRelief = surface.surfaceRelief;
          }
        }
      }
    }
  }
  const connectedFloorFinishes = ConnectedFloorFinishesSchema.optional().parse(settings?.connectedFloorFinishes);
  const applyFloors = (snapshot?: LaminateMapSnapshot) => {
    applyPinnedFloorFinish(scene.rooms[0], floorSwatch, floorId ? snapshot?.[floorId] : undefined, floorAppearance);
    for (const room of scene.rooms.slice(1)) {
      const floor = room.id && connectedFloorFinishes && Object.hasOwn(connectedFloorFinishes, room.id)
        ? connectedFloorFinishes[room.id] : undefined;
      if (floor) applyPinnedFloorFinish(room, swatchPath(floor.id), snapshot?.[floor.id], floor.appearance);
    }
  };
  if (settings?.laminateMapSnapshot !== undefined) {
    const snapshot = LaminateMapSnapshotSchema.parse(settings.laminateMapSnapshot);
    await verifyPinnedCabinetMaps(snapshot);
    const coverage = LaminateMapCoverageSchema.optional().parse(settings.laminateMapCoverage);
    const recoveredIds = LaminateMapRecoveredIdsSchema.optional().parse(settings.laminateMapRecoveredIds);
    applyPinnedLaminateMaps(scene, snapshot, coverage, recoveredIds);
    applyFloors(snapshot);
  } else {
    applyFloors();
  }
  if (settings?.worktopMapSnapshot !== undefined) {
    const snapshot = WorktopMapSnapshotSchema.parse(settings.worktopMapSnapshot);
    await verifyPinnedCabinetMaps(snapshot, 'worktop');
    applyPinnedWorktopMaps(scene, snapshot);
  }
  // An explicitly submitted viewport can be an intentional off-centre detail.
  // Automatic furnishing composition applies only when the request has no pose.
  const stillSettings = params.kind !== 'panorama_360' ? settings : undefined;
  const stillFormat = stillSettings?.stillFormat;
  const aspect = stillFormat === 'portrait' ? 9 / 16 : stillFormat === 'square' ? 1 : 16 / 9;
  const framed = params.camera ?? cameraForScene(scene, aspect);
  if (framed) scene.camera = framed;
  (scene as { renderTrace?: { designVersionId: string; camera: string; still4k: string; workerBuildId: string } }).renderTrace = {
    designVersionId,
    camera: params.camera ? 'saved-view' : 'automatic',
    still4k: stillFormat === 'portrait' ? '2160x3840' : stillFormat === 'square' ? '2880x2880' : '3840x2160',
    workerBuildId: buildReleaseManifest().renderScriptHash,
  };
  // Caller-supplied lighting wins; otherwise inherit whatever the design has;
  // otherwise pick "noon" with the configured default HDRI.
  scene.lighting = {
    timeOfDay: 'noon',
    hdri: env.DEFAULT_HDRI || undefined,
    ...(scene.lighting || {}),
    ...(params.lighting ?? {}),
  };
  if (scene.lighting.timeOfDay === 'night') {
    scene.lighting.sun = params.lighting?.sun;
    scene.lighting.hdri = params.lighting?.hdri === 'park.hdr' ? 'night.hdr' : params.lighting?.hdri ?? 'night.hdr';
  }

  return { scene: { ...scene, ...(framed && stillSettings?.stillFocus && { stillFocus: stillSettings.stillFocus }) }, settings, stillFormat };
}

export async function renderWithBlender(params: NativeRenderParams): Promise<{
  outputUrl: string;
  renderCompute?: RenderEngine;
  meteredExposure?: number;
  softboxMeter?: { mode: string; watts: number };
  resolvedWhiteBalance?: { kelvin: number; tint: number };
  resolvedDaylightBalance?: { hdriStrength: number; fixtureOutputPercent: number };
  shotBlend?: ShotBlendReceipt;
  shotExr?: ShotBlendReceipt;
}> {
  const reportProgress = nativeRenderProgressReporter(params.jobId);
  reportProgress({ phase: 'preparing' });
  const { scene, settings, stillFormat } = await prepareNativeRender(params);
  const uploadDir = path.resolve(env.UPLOAD_DIR);
  const renderDir = path.join(uploadDir, 'renders');
  await fs.mkdir(renderDir, { recursive: true });

  const scenePath = path.join(renderDir, `${params.jobId}.scene.json`);
  const outputPath = path.join(renderDir, `${params.jobId}.png`);
  const captures = ([
    { field: 'shotBlend', format: 'blend', requested: settings?.keepBlend === true },
    { field: 'shotExr', format: 'exr', requested: settings?.keepSceneLinear === true },
  ] as const).filter(capture => capture.requested).map(capture => {
    const file = shotBlendPath(params.jobId, capture.format);
    return { ...capture, file, temp: `${file}.${randomUUID()}.${capture.format}` };
  });
  if (captures.length) await fs.mkdir(path.dirname(captures[0]!.file), { recursive: true });
  await fs.writeFile(scenePath, JSON.stringify(scene), 'utf8');

  const scriptPath = path.resolve(__dirname, '../../scripts/blender-render.py');

  logger.info({ jobId: params.jobId, kind: params.kind }, 'spawning blender');
  const panoRes = params.kind === 'panorama_360' ? (params.panoResolution ?? '4k') : '4k';
  const blenderArgs = [
    '--background',
    '--log', 'render',
    '--log-level', '1',
    '--python-exit-code', '1',
    '--python',
    scriptPath,
    '--',
    '--scene',
    scenePath,
    '--output',
    outputPath,
    '--kind',
    params.kind,
  ];
  if (params.kind === 'panorama_360') {
    blenderArgs.push('--pano-resolution', panoRes);
  } else if (stillFormat === 'portrait' || stillFormat === 'square') {
    blenderArgs.push('--still-format', stillFormat);
  }
  for (const capture of captures) blenderArgs.push(`--capture-shot-${capture.format}`, capture.temp);

  const timeoutMs = renderTimeoutMs(params.kind, env.BLENDER_TIMEOUT_MS, env.BLENDER_HQ_TIMEOUT_MS,
    params.engine, scene.lighting?.cyclesDetail);
  const cycles = params.kind === 'panorama_360' || params.engine === 'cycles-cpu' || params.engine === 'cycles-gpu';
  const device = params.engine === 'cycles-gpu' ? 'GPU' : 'CPU';
  const linearPath = path.join(renderDir, `.${params.jobId}.png.linear.exr`);
  const attempt = (threads: number | undefined, target: 'CPU' | 'GPU', budget: number, tiledGpu = false) => runBlender(
    [
      ...(threads ? ['--threads', String(threads)] : []),
      ...blenderArgs,
      ...(tiledGpu ? ['--gpu-memory-retry'] : []),
    ],
    path.dirname(scriptPath),
    {
      ...(env.HDRI_DIR ? { HDRI_DIR: env.HDRI_DIR } : {}),
      BLENDER_USE_CYCLES: cycles ? '1' : '0',
      BLENDER_CYCLES_DEVICE: target,
    },
    budget, reportProgress,
  );
  const started = Date.now();
  let result: Awaited<ReturnType<typeof runBlender>>;
  const captured: Partial<Record<'shotBlend' | 'shotExr', ShotBlendReceipt>> = {};
  try {
    result = await attempt(params.threads, device, timeoutMs);
    const timeRemaining = () => timeoutMs - (Date.now() - started);
    const canRetry = () => cycles && !result.timedOut && result.allocationFailed && timeRemaining() > 0;
    const retry = async (target: 'CPU' | 'GPU', threads: number | undefined, tiledGpu = false) => {
      logger.warn({ jobId: params.jobId, target, threads, tiledGpu }, 'retrying Cycles after an allocation failure');
      await Promise.all([outputPath, linearPath, ...captures.map(capture => capture.temp)]
        .map(file => fs.rm(file, { force: true })));
      const remaining = timeRemaining();
      if (remaining > 0) result = await attempt(threads, target, remaining, tiledGpu);
    };

    const tryTiledGpu = device === 'GPU' && params.kind !== 'panorama_360' &&
      scene.lighting?.cyclesDetail && canRetry();
    if (tryTiledGpu) await retry('GPU', params.threads, true);

    const retryThreads = Math.min(params.threads ?? 6, 6);
    const canReduceMemory = device === 'GPU' || params.threads === undefined || params.threads > retryThreads;
    const tiledGpuFailed = tryTiledGpu && result.code !== 0 && !result.timedOut && timeRemaining() > 0;
    if (canReduceMemory && (canRetry() || tiledGpuFailed)) await retry('CPU', retryThreads);
    if (result.code === 0 && !result.allocationFailed && captures.length) {
      const image = await fs.stat(outputPath).catch(() => null);
      if (image?.size) {
        for (const capture of captures) captured[capture.field] = await readShotBlendReceipt(capture.temp);
        const published: string[] = [];
        try {
          for (const { file, temp } of captures) {
            await fs.rename(temp, file);
            published.push(file);
          }
        } catch (error) {
          await Promise.allSettled(published.map(file => fs.rm(file, { force: true })));
          throw error;
        }
      }
    }
  } finally {
    await fs.unlink(scenePath).catch(() => undefined);
    if (scene.lighting?.autoExposure) await fs.unlink(linearPath).catch(() => undefined);
    await Promise.allSettled(captures.map(capture => fs.rm(capture.temp, { force: true })));
  }
  const { code, stderr, timedOut, allocationFailed } = result;
  if (code !== 0 || allocationFailed) {
    if (allocationFailed) {
      await Promise.allSettled([fs.rm(outputPath, { force: true }), fs.rm(linearPath, { force: true })]);
    }
    logger.error({ jobId: params.jobId, code, timedOut, timeoutMs, stderr: stderr.slice(-2000) }, 'blender render failed');
    if (timedOut) throw new Error(`Render timed out after ${Math.ceil(timeoutMs / 1000)} seconds. Retry the saved shot.`);
    if (allocationFailed) throw new Error('Blender ran out of memory while rendering this shot.');
    const glazingError = stderr.match(/^\[lamna-rated-glazing\] ([^\r\n]+)$/m)?.[1];
    if (glazingError) throw new Error(glazingError);
    const captureError = stderr.match(/^\[lamna-shot-(?:blend|exr)\] ([^\r\n]+)$/m)?.[1];
    if (captureError) throw new Error(captureError);
    throw new Error(`Blender exited with code ${code}`);
  }

  // Never report success without a verified artifact on disk — a "done" job
  // whose PNG 404s is worse than a failed job.
  const stat = await fs.stat(outputPath).catch(() => null);
  if (!stat || stat.size === 0) {
    throw new Error(`Blender exited 0 but produced no output at ${outputPath}`);
  }

  const publicUrl = `/uploads/renders/${params.jobId}.png`;
  const compute = stderr.match(/^\[lamna-render-compute\] (eevee|cycles-cpu|cycles-gpu)\r?$/m)?.[1];
  const exposure = stderr.match(/^\[lamna-render-exposure\] (-?\d+\.\d+)\r?$/m)?.[1];
  const fill = stderr.match(/^\[lamna-softbox-result\] (metered|manual|fixed) ([\d.e+-]+)\r?$/m);
  const whiteBalance = stderr.match(/^\[lamna-render-white-balance\] (\d{4,5}) (-?\d{1,2})\r?$/m);
  const daylightBalance = stderr.match(/^\[lamna-daylight-balance\] (\d+\.\d+) (\d{1,3})\r?$/m);
  return { outputUrl: publicUrl, renderCompute: compute as RenderEngine | undefined,
    ...captured,
    ...(daylightBalance && { resolvedDaylightBalance: { hdriStrength: Number(daylightBalance[1]), fixtureOutputPercent: Number(daylightBalance[2]) } }),
    ...(whiteBalance && { resolvedWhiteBalance: { kelvin: Number(whiteBalance[1]), tint: Number(whiteBalance[2]) } }),
    ...(fill && Number.isFinite(Number(fill[2])) && { softboxMeter: { mode: fill[1]!, watts: Number(fill[2]) } }),
    ...(exposure !== undefined && { meteredExposure: Number(exposure) }) };
}

export const blenderEnabled = (): boolean => Boolean(env.BLENDER_PATH);

/**
 * Build a `.blend` snapshot of a design. Reuses the same scene-projection
 * pipeline the renderer uses, then asks Blender to save the in-memory
 * scene as a `.blend` file (compressed) instead of rendering it.
 *
 * Returns the on-disk path so the caller can stream the file back to the
 * browser as a download.
 */
export async function exportDesignBlend(params: {
  designId: string;
  designName: string;
}): Promise<{ outputPath: string }> {
  if (!env.BLENDER_PATH) {
    throw new Error('BLENDER_PATH not configured — .blend export unavailable');
  }
  const scene = await sceneFromState(params.designId, await loadLatestDesignState(params.designId));
  if (!scene) throw new Error(`No DesignVersion for design ${params.designId}`);
  scene.lighting = {
    timeOfDay: 'noon',
    hdri: env.DEFAULT_HDRI || undefined,
    ...(scene.lighting || {}),
  };

  const exportDir = path.join(path.resolve(env.UPLOAD_DIR), 'exports');
  await fs.mkdir(exportDir, { recursive: true });

  const safeName = params.designName.replace(/[^\w.-]+/g, '_');
  const ts = Date.now();
  const scenePath = path.join(exportDir, `${params.designId}-${ts}.scene.json`);
  const outputPath = path.join(exportDir, `${safeName}-${ts}.blend`);
  await fs.writeFile(scenePath, JSON.stringify(scene), 'utf8');

  const scriptPath = path.resolve(__dirname, '../../scripts/blender-render.py');
  logger.info({ designId: params.designId, outputPath }, 'spawning blender (export .blend)');
  const { code, stderr } = await runBlender(
    [
      '--background',
      '--python-exit-code', '1',
      '--python',
      scriptPath,
      '--',
      '--scene',
      scenePath,
      '--output',
      outputPath,
      '--kind',
      'still_4k',
      '--save-blend',
    ],
    path.dirname(scriptPath),
    env.HDRI_DIR ? { HDRI_DIR: env.HDRI_DIR } : undefined
  );
  await fs.unlink(scenePath).catch(() => undefined);
  if (code !== 0) {
    logger.error({ code, stderr: stderr.slice(-2000) }, 'blender .blend export failed');
    const glazingError = stderr.match(/^\[lamna-rated-glazing\] ([^\r\n]+)$/m)?.[1];
    if (glazingError) throw new Error(glazingError);
    throw new Error(`Blender exited with code ${code}`);
  }
  return { outputPath };
}
