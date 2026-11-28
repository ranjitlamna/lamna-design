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
import { CatalogAccessoryRefSchema, DecorInstanceSchema } from '@lamna/types';
import { moduleFittingPlacements, moduleRunnerPlacements, panelsOf } from '@lamna/parametric';
import { catalogFurnitureParts, furnitureSubject, type FurniturePart } from '@lamna/parametric';
import path from 'node:path';
import { spawn } from 'node:child_process';
import { fileURLToPath } from 'node:url';

import type { Space, Wall } from '@lamna/types';
import { moduleCarcassCenterYMm, modulePlanCenter, pointInPolygon, openingTrim, displayWorktopTopZ, stockSurface, colorForMaterialName, wallSolids, blenderSunFromDesignState, looseRecordToModule, moduleToBlenderBoxes } from '@lamna/parametric';
import { prisma } from '../db.js';
import { env } from '../config/env.js';
import { loadPinnedDesignState, requireDesignVersionId } from './pinned-design-version.js';
import { buildReleaseManifest } from './release-manifest.js';
import { logger } from '../logger.js';
import type { BlenderStillKind } from './render-kinds.js';
import { findMaterialAlbedoUrl, fsPathFromUploadUrl } from '../lib/materialAlbedo.js';
import { productionSelection, tileJointOrigin, closedRoomBoundary, kelvinToRgbHex, falseCeilingHeightMm, falseCeilingPolygon, ceilingCoveEdges, ceilingDownlights } from '@lamna/parametric';
import { cameraForScene, type BlenderSubjectRoom } from './blender-camera.js';

const __dirname = path.dirname(fileURLToPath(import.meta.url));

export type RenderEngine = 'eevee' | 'cycles-cpu' | 'cycles-gpu';

interface BlenderModule {
  geometry?: import('@lamna/parametric').CustomBodyMesh;
  x: number;
  z: number;
  width: number;
  height: number;
  depth: number;
  rotation?: number;
  color?: string;
  metallic?: number;
  roughness?: number;
  /** Design `Module.material` name — used to stamp org albedo maps. */
  materialName?: string;
  /** Absolute filesystem path to a JPEG/PNG albedo (K5). */
  albedo?: string;
  /** Vertical centre in mm. Omit → sit on floor (`height/2`). */
  y?: number;
}

interface BlenderWall {
  bottom?: number;
  height?: number;
  color?: string;
  x: number;
  z: number;
  length: number;
  angleDeg: number;
  thickness: number;
}

interface BlenderLight {
  x: number;
  z: number;
  y: number;
  power: number;
  size: number;
  color?: string;
  kind?: string;
  beamDeg?: number;
  /** Phase 11 (q6) — IES profile preset key (see {@link IES_PRESETS}). */
  ies?: string;
  iesText?: string;
  /** Optional aim direction; defaults to straight down. */
  aim?: { x: number; y: number; z: number };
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
  id?: string;
  minX?: number;
  minZ?: number;
  width: number;
  depth: number;
  height: number;
  walls: BlenderWall[];
  modules: BlenderModule[];
  fittings?: Array<{sku: string; right: boolean; runnerAsset?: string; mirror?: boolean; x: number; y: number; z: number; yaw: number}>;
  furniture?: { id: string; parts: FurniturePart[]; supplier?: {
    catalogId: string; url: string; variant?: string; file?: string; size: number[]; center: number[]; yaw: number;
  } }[];
  subjects?: BlenderSubjectRoom['subjects'];
  trim?: BlenderModule[];
  ceiling?: {
    polygon: ReturnType<typeof falseCeilingPolygon>; height: number; color: string;
    fixtures: ReturnType<typeof ceilingDownlights>; cove: ReturnType<typeof ceilingCoveEdges>;
    coveHeight: number; coveColor: string;
  };
  floorOutline?: Array<{x: number; y: number}>;
  floorFinish?: { polygon: Array<{x: number; y: number}>; materialId: string; materialName: string; color: string; albedo?: string };
  floorTilings?: Space['floorTilings'];
  worktops?: Array<Pick<NonNullable<Space['worktops']>[number], 'id' | 'polygon' | 'cutouts' | 'topZ' | 'thickness' | 'material' | 'finishRotationDeg' | 'finishRepeat'> & { color: string; materialName?: string; albedo?: string }>;
  lights: BlenderLight[];
  /** Phase 11 (q6) — reflection probes for EEVEE/Cycles glossy fidelity. */
  reflectionProbes?: BlenderReflectionProbe[];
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

interface BlenderLighting {
  hdri?: string;
  hdriStrength?: number;
  exposure?: number;
  timeOfDay?: 'dawn' | 'noon' | 'dusk' | 'night';
  sun?: {
    azimuthDeg: number;
    elevationDeg: number;
    strength: number;
    color?: string;
  };
}

export interface BlenderScene {
  rooms: BlenderRoom[];
  lighting?: BlenderLighting;
  camera?: { pos: [number, number, number]; target: [number, number, number]; fovDeg: number };
}

export function projectStateToScene(
  stateJson: string,
  camera?: BlenderScene['camera']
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
  for (const r of stateRooms as Array<Record<string, unknown>>) {
    if (!r || typeof r !== 'object' || (typeof r.id === 'string' && visited.has(r.id))) continue;
    if (typeof r.id === 'string') visited.add(r.id);
    const trim: BlenderModule[] = [];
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
          const treatments = Array.isArray(r.wallTreatments) ? r.wallTreatments as NonNullable<Space['wallTreatments']> : [];
          const treatment = treatments.find(t => t.wallId === wall.id && !t.hidden && !t.shapeMask);
          const doors = Array.isArray(r.doors) ? r.doors : [], windows = Array.isArray(r.windows) ? r.windows : [];
          trim.push(...openingTrim(wall, doors, windows));
          return wallSolids(wall, doors, windows)
            .map(span => ({ ...span, color: treatment?.paintColor }));

        })
      : [];
    const moduleStyles = Array.isArray(r.moduleStyles)
      ? (r.moduleStyles as Array<{ moduleId?: string; toeKick?: { enabled?: boolean; height?: number; depth?: number } }>)
      : [];
    const selection = productionSelection(Array.isArray(r.modules) ? r.modules : []);
    const worktops = (Array.isArray(r.worktops) ? r.worktops as NonNullable<Space['worktops']> : []).filter(t => selection.includesWorktop(t) && !t.hidden && t.polygon?.length >= 3);
    const subjects: NonNullable<BlenderSubjectRoom['subjects']> = [];
    const fittings: NonNullable<BlenderRoom['fittings']> = [];
    const modules = Array.isArray(r.modules)
      ? (r.modules as Array<Record<string, unknown>>).flatMap((m) => {
          if (m.hidden || m.excludedFromProduction) return [];
          const planY = Number(m.y ?? m.z ?? 0);
          const mod = looseRecordToModule({ ...m, y: planY });
          const style = moduleStyles.find((s) => s.moduleId === mod.id);
          const center = modulePlanCenter(mod);
          if (Array.isArray(m.catalogAccessoryRefs)) {
            const refs = CatalogAccessoryRefSchema.array().max(50).safeParse(m.catalogAccessoryRefs);
            if (refs.success) {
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
          if (mod.type !== 'massing') subjects.push({ x: center.x, z: center.y, width: mod.width, depth: mod.depth,
            yaw: ((mod.orientation ?? 0) % 360 + 360) % 360, top, bottom: Math.min(mod.mountBottomMm ?? 0, top - mod.height) });
          const covered = worktops.some(top => top.sourceModuleIds?.includes(mod.id) || pointInPolygon(center, top.polygon));
          const inserts = Array.isArray(r.wardrobeInternals) ? r.wardrobeInternals.filter(insert => insert.moduleId === mod.id) : [];
          const compiled = moduleToBlenderBoxes(mod, style, !covered, inserts);
          const color = typeof m.color === 'string' ? m.color : undefined;
          return compiled.map((b) => {
            const out: BlenderModule = {
              ...(b.geometry ? { geometry: b.geometry } : {}),
              x: b.x,
              z: b.z,
              width: b.width,
              height: b.height,
              depth: b.depth,
              rotation: b.rotation ?? Number(m.orientation ?? m.rotation ?? 0),
              materialName: b.materialName ?? (typeof m.material === 'string' ? m.material : undefined),
            };
            out.color = b.color ?? (color && /^#[0-9a-f]{6}$/i.test(color) ? color : colorForMaterialName(out.materialName ?? 'White Laminate'));
            const surface = stockSurface(out.materialName ?? '');
            out.metallic = b.metallic ?? surface?.metalness;
            out.roughness = b.roughness ?? surface?.roughness;
            if (typeof b.y === 'number') out.y = b.y;
            return out;
          });
        })
      : [];
    const lights = Array.isArray(r.lights)
      ? (r.lights as Array<Record<string, unknown>>).filter(l => l.on !== false && !l.hidden).map((l) => {
          const iesRaw = typeof l.iesPreset === 'string' ? l.iesPreset : typeof l.ies === 'string' ? l.ies : undefined;
          const ies = iesRaw && (IES_PRESET_KEYS as string[]).includes(iesRaw) ? iesRaw : undefined;
          const out: BlenderLight = {
            x: Number(l.x ?? 0),
            z: Number(l.y ?? l.z ?? 0),
            y: Number(typeof l.kind === 'string' ? l.z ?? 2400 : l.height ?? l.y ?? 2400),
            // Blender uses radiant watts. Specify a nominal white-light efficacy for lumen inputs.
            power: Number(l.power ?? (typeof l.kind === 'string' ? Number(l.lumens ?? 800) / 300 : 600)),
            size: Number(l.size ?? (typeof l.length === 'number' ? l.length / 1000 : 1.5)),
            kind: typeof l.kind === 'string' ? l.kind : undefined,
            beamDeg: typeof l.beamDeg === 'number' ? l.beamDeg : undefined,
            color: typeof l.color === 'string' ? l.color : typeof l.kind === 'string'
              ? '#' + kelvinToRgbHex(Number(l.kelvin ?? 3000)).toString(16).padStart(6, '0') : undefined,
          };
          if (ies !== undefined) out.ies = ies;
          if (typeof l.iesUrl === 'string' && l.iesUrl.length <= 300000) {
            const inline = /^data:[^,]*;base64,([a-z0-9+/=]+)$/i.exec(l.iesUrl);
            if (inline) {
              const iesText = Buffer.from(inline[1]!, 'base64').toString('utf8');
              if (/^IES(?:NA)?[:A-Z0-9-]*/i.test(iesText.trimStart()) && /^TILT=NONE\s*$/im.test(iesText)) out.iesText = iesText;
            }
          }
          if (l.aim && typeof l.aim === 'object') {
            const a = l.aim as Record<string, unknown>;
            out.aim = { x: Number(a.x ?? 0), y: Number(a.y ?? -1), z: Number(a.z ?? 0) };
          }
          if (l.target && typeof l.target === 'object') {
            const target = l.target as { x: number; y: number };
            out.aim = { x: target.x - out.x, y: -out.y, z: target.y - out.z };
          }
          return out;
        })
      : [];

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

    const ceilingRoom = { walls: Array.isArray(r.walls) ? r.walls as Wall[] : [], falseCeiling: r.falseCeiling as Space['falseCeiling'] };
    const outline = falseCeilingPolygon(ceilingRoom);
    const floorId = typeof r.floorFinishId === 'string' ? r.floorFinishId : undefined;
    const floorName = typeof r.floorFinishName === 'string' ? r.floorFinishName : floorId;
    const ring = ceilingRoom.walls.every(w => w.start && w.end) ? closedRoomBoundary(ceilingRoom) : null;
    const floorOutline = ring?.map(([x, y]) => ({ x, y }));
    const fc = ceilingRoom.falseCeiling;
    rooms.push({
      id: typeof r.id === 'string' ? r.id : undefined,
      minX: floorX,
      minZ: floorZ,
      width,
      depth,
      height,
      walls,
      modules,
      fittings,
      ...(Array.isArray(r.decor) && { furniture: r.decor.flatMap(raw => {
        const item = DecorInstanceSchema.safeParse(raw);
        if (!item.success) return [];
        const parts = catalogFurnitureParts(item.data);
        const subject = furnitureSubject(parts);
        if (subject) subjects.push(subject);
        const d = item.data, m = d.catalogModel;
        const supplier = m?.modelUrl ? { catalogId: d.catalogItemId, url: m.modelUrl, variant: d.supplierVariant,
          size: [m.defaultWidth*(d.sizeFactors?.width ?? 1)*d.scale, m.defaultDepth*(d.sizeFactors?.depth ?? 1)*d.scale,
            m.defaultHeight*(d.sizeFactors?.height ?? 1)*d.scale],
          center: [d.position.x, d.position.y, d.z], yaw: d.orientation*Math.PI/180 } : undefined;
        return parts.length ? [{ id: d.id, parts, supplier }] : [];
      }) }),
      subjects,
      trim,
      ceiling: fc && outline.length >= 3 ? {
        polygon: outline, height: falseCeilingHeightMm(ceilingRoom), color: fc.color ?? '#f8fafc',
        fixtures: ceilingDownlights(outline, fc.lights ?? 0),
        cove: fc.coveHeightMm ? ceilingCoveEdges(outline, fc.coveInsetMm ?? 80) : [],
        coveHeight: fc.coveHeightMm ?? 0, coveColor: fc.coveColor ?? '#fff8e7',
      } : undefined,
      ...(floorOutline && { floorOutline }),
      ...(floorOutline && floorId && floorName && { floorFinish: { materialId: floorId, materialName: floorName,
        color: colorForMaterialName(floorName), polygon: floorOutline } }),
      floorTilings: (Array.isArray(r.floorTilings) ? r.floorTilings as NonNullable<Space['floorTilings']> : [])
        .filter(tile => !tile.hidden && tile.polygon?.length >= 3 && tile.tileWidth > 0 && tile.tileHeight > 0)
        .map(tile => ({ ...tile, origin: tileJointOrigin(tile) })),
      worktops: worktops.map(top => ({ id: top.id, polygon: top.polygon, cutouts: top.cutouts, thickness: top.thickness,
        material: top.material, materialName: top.material, finishRotationDeg: top.finishRotationDeg, finishRepeat: top.finishRepeat,
        color: colorForMaterialName(top.material ?? 'countertop'),
        topZ: displayWorktopTopZ(top, Array.isArray(r.modules) ? r.modules : [], moduleStyles) })),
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
  const surfaces = scene.rooms.flatMap(room => [...room.modules, ...(room.worktops ?? []), ...(room.floorFinish ? [room.floorFinish] : [])]);
  const names = new Set(surfaces.flatMap(s => s.materialName ? [s.materialName] : []));
  if (names.size === 0) return;
  const floors = scene.rooms.flatMap(room => room.floorFinish ? [room.floorFinish] : []);
  const mats = await prisma.material.findMany({
    where: { orgId, OR: [{ name: { in: [...names] } }, { id: { in: floors.map(f => f.materialId) } }] },
    select: { id: true, name: true },
  });
  const paths = new Map<string, string>();
  for (const mat of mats) {
    const url = await findMaterialAlbedoUrl(orgId, mat.id);
    const local = url && fsPathFromUploadUrl(url);
    if (local) paths.set(mat.name, local);
  }
  for (const floor of floors) {
    const sample = mats.find(m => m.id === floor.materialId);
    if (sample && floor.materialName === floor.materialId) {
      floor.materialName = sample.name;
      floor.color = colorForMaterialName(sample.name);
    }
  }
  for (const surface of surfaces) {
    if (surface.materialName) surface.albedo = paths.get(surface.materialName);
  }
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

async function sceneFromState(designId: string, state: string | null): Promise<BlenderScene | null> {
  if (!state) return null;
  const scene = projectStateToScene(state);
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
        if (allowed.get(model.catalogId) === model.url) model.file = path.join(env.UPLOAD_DIR, path.basename(model.url));
      }
    }
  }
  return scene;
}

async function sceneForDesign(designId: string, designVersionId: string): Promise<BlenderScene | null> {
  return sceneFromState(designId, await loadPinnedDesignState(designId, designVersionId));
}

function runBlender(
  args: string[],
  cwd: string,
  extraEnv?: Record<string, string>
): Promise<{ code: number; stderr: string }> {
  return new Promise((resolve) => {
    const child = spawn(env.BLENDER_PATH || 'blender', args, {
      cwd,
      env: { ...process.env, ...(extraEnv || {}) },
    });
    let stderr = '';
    let killed = false;
    const timer = setTimeout(() => {
      killed = true;
      child.kill('SIGKILL');
    }, env.BLENDER_TIMEOUT_MS);
    child.stderr?.on('data', (chunk) => {
      stderr += chunk.toString();
    });
    child.on('close', (code) => {
      clearTimeout(timer);
      resolve({ code: killed ? -1 : code ?? -1, stderr });
    });
    child.on('error', (err) => {
      clearTimeout(timer);
      resolve({ code: -1, stderr: stderr + String(err) });
    });
  });
}

/** Equirectangular horizontal tier for `panorama_360` (2:1 aspect in Blender). */
export type PanoResolutionTier = '4k' | '6k' | '8k';

/** Match the scene seen by the camera to the room Blender actually draws. */
export function selectRenderRoom(scene: BlenderScene, roomId?: string) {
  const room = roomId ? scene.rooms.find(r => r.id === roomId) : scene.rooms[0];
  if (roomId && !room) throw new Error('Selected room does not exist in the pinned design revision');
  scene.rooms = room ? [room] : [];
}

export async function renderWithBlender(params: {
  jobId: string;
  designId: string;
  kind: BlenderStillKind;
  lighting?: BlenderLighting;
  /** Phase 12 — picks the Blender render engine. Defaults to `eevee` for
   *  stills (panoramas always use Cycles regardless). `cycles-gpu` enables
   *  CUDA/OPTIX/HIP/METAL device discovery inside the Python script. */
  engine?: RenderEngine;
  panoResolution?: PanoResolutionTier;
  camera?: BlenderScene['camera'];
  roomId?: string;
  designVersionId?: string;
}): Promise<{ outputUrl: string }> {
  const designVersionId = requireDesignVersionId(params.designVersionId, `Render job ${params.jobId}`);
  const scene = await sceneForDesign(params.designId, designVersionId);
  if (!scene) throw new Error(`No DesignVersion for design ${params.designId}`);
  selectRenderRoom(scene, params.roomId);
  // An explicitly submitted viewport can be an intentional off-centre detail.
  // Automatic furnishing composition applies only when the request has no pose.
  const framed = params.camera ?? cameraForScene(scene);
  if (framed) scene.camera = framed;
  (scene as { renderTrace?: { designVersionId: string; camera: string; still4k: string; workerBuildId: string } }).renderTrace = {
    designVersionId,
    camera: params.camera ? 'saved-view' : 'automatic',
    still4k: '3840x2160',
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

  const uploadDir = path.resolve(env.UPLOAD_DIR);
  const renderDir = path.join(uploadDir, 'renders');
  await fs.mkdir(renderDir, { recursive: true });

  const scenePath = path.join(renderDir, `${params.jobId}.scene.json`);
  const outputPath = path.join(renderDir, `${params.jobId}.png`);
  await fs.writeFile(scenePath, JSON.stringify(scene), 'utf8');

  const scriptPath = path.resolve(__dirname, '../../scripts/blender-render.py');

  logger.info({ jobId: params.jobId, kind: params.kind }, 'spawning blender');
  const panoRes = params.kind === 'panorama_360' ? (params.panoResolution ?? '4k') : '4k';
  const blenderArgs = [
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
    params.kind,
  ];
  if (params.kind === 'panorama_360') {
    blenderArgs.push('--pano-resolution', panoRes);
  }

  const { code, stderr } = await runBlender(
    blenderArgs,
    path.dirname(scriptPath),
    {
      ...(env.HDRI_DIR ? { HDRI_DIR: env.HDRI_DIR } : {}),
      ...(params.engine === 'cycles-cpu' ? { BLENDER_USE_CYCLES: '1' } : {}),
      ...(params.engine === 'cycles-gpu'
        ? { BLENDER_USE_CYCLES: '1', BLENDER_CYCLES_DEVICE: 'GPU' }
        : {}),
    }
  );
  await fs.unlink(scenePath).catch(() => undefined);
  if (code !== 0) {
    logger.error({ jobId: params.jobId, code, stderr: stderr.slice(-2000) }, 'blender render failed');
    throw new Error(`Blender exited with code ${code}`);
  }

  // Never report success without a verified artifact on disk — a "done" job
  // whose PNG 404s is worse than a failed job.
  const stat = await fs.stat(outputPath).catch(() => null);
  if (!stat || stat.size === 0) {
    throw new Error(`Blender exited 0 but produced no output at ${outputPath}`);
  }

  const publicUrl = `/uploads/renders/${params.jobId}.png`;
  return { outputUrl: publicUrl };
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
    throw new Error(`Blender exited with code ${code}`);
  }
  return { outputPath };
}
