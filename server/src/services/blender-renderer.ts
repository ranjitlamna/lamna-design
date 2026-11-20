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
import path from 'node:path';
import { spawn } from 'node:child_process';
import { fileURLToPath } from 'node:url';

import { blenderSunFromDesignState, looseRecordToModule, moduleToBlenderBoxes } from '@lamna/parametric';
import { prisma } from '../db.js';
import { env } from '../config/env.js';
import { requireDesignVersionId } from './pinned-design-version.js';
import { logger } from '../logger.js';
import type { BlenderStillKind } from './render-kinds.js';
import { findMaterialAlbedoUrl, fsPathFromUploadUrl } from '../lib/materialAlbedo.js';

const __dirname = path.dirname(fileURLToPath(import.meta.url));

export type RenderEngine = 'eevee' | 'cycles-cpu' | 'cycles-gpu';

interface BlenderModule {
  x: number;
  z: number;
  width: number;
  height: number;
  depth: number;
  rotation?: number;
  color?: string;
  /** Design `Module.material` name — used to stamp org albedo maps. */
  materialName?: string;
  /** Absolute filesystem path to a JPEG/PNG albedo (K5). */
  albedo?: string;
  /** Vertical centre in mm. Omit → sit on floor (`height/2`). */
  y?: number;
}

interface BlenderWall {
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
  /** Phase 11 (q6) — IES profile preset key (see {@link IES_PRESETS}). */
  ies?: string;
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
  width: number;
  depth: number;
  height: number;
  walls: BlenderWall[];
  modules: BlenderModule[];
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
  const stateRooms = (parsed as { rooms?: unknown[] })?.rooms;
  if (!Array.isArray(stateRooms)) return { rooms };
  for (const r of stateRooms as Array<Record<string, unknown>>) {
    const walls = Array.isArray(r.walls)
      ? (r.walls as Array<Record<string, unknown>>).map((w) => {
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
          return {
            x: sx,
            z: sz,
            length,
            angleDeg,
            thickness: Number(w.thickness ?? 120),
          };
        })
      : [];
    const moduleStyles = Array.isArray(r.moduleStyles)
      ? (r.moduleStyles as Array<{ moduleId?: string; toeKick?: { enabled?: boolean; height?: number; depth?: number } }>)
      : [];
    const modules = Array.isArray(r.modules)
      ? (r.modules as Array<Record<string, unknown>>).flatMap((m) => {
          const planY = Number(m.y ?? m.z ?? 0);
          const mod = looseRecordToModule({ ...m, y: planY });
          const style = moduleStyles.find((s) => s.moduleId === mod.id);
          const compiled = moduleToBlenderBoxes(mod, style);
          const color = typeof m.color === 'string' ? m.color : undefined;
          return compiled.map((b) => {
            const out: BlenderModule = {
              x: b.x,
              z: b.z,
              width: b.width,
              height: b.height,
              depth: b.depth,
              rotation: b.rotation ?? Number(m.orientation ?? m.rotation ?? 0),
              materialName: b.materialName ?? (typeof m.material === 'string' ? m.material : undefined),
            };
            if (color) out.color = color;
            if (typeof b.y === 'number') out.y = b.y;
            return out;
          });
        })
      : [];
    const lights = Array.isArray(r.lights)
      ? (r.lights as Array<Record<string, unknown>>).map((l) => {
          const iesRaw = typeof l.ies === 'string' ? l.ies : undefined;
          const ies = iesRaw && (IES_PRESET_KEYS as string[]).includes(iesRaw) ? iesRaw : undefined;
          const out: BlenderLight = {
            x: Number(l.x ?? 0),
            z: Number(l.y ?? l.z ?? 0),
            y: Number(l.height ?? l.y ?? 2400),
            power: Number(l.power ?? 600),
            size: Number(l.size ?? 1.5),
            color: typeof l.color === 'string' ? l.color : undefined,
          };
          if (ies !== undefined) out.ies = ies;
          if (l.aim && typeof l.aim === 'object') {
            const a = l.aim as Record<string, unknown>;
            out.aim = { x: Number(a.x ?? 0), y: Number(a.y ?? -1), z: Number(a.z ?? 0) };
          }
          return out;
        })
      : [];

    // Spaces don't carry explicit width/depth — derive the footprint from the
    // wall bounding box when present so floors/cameras match the drawn plan.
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
      derivedW = maxX - minX;
      derivedD = maxZ - minZ;
    }
    const width = Number(r.width ?? (derivedW > 100 ? derivedW : 4000));
    const depth = Number(r.depth ?? (derivedD > 100 ? derivedD : 3500));
    const height = Number(r.height ?? 2700);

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
      : defaultProbes(width, depth, height);

    rooms.push({
      width,
      depth,
      height,
      walls,
      modules,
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

/** Stamp org Material albedo files onto blender modules that share a material name (K5). */
export async function stampOrgAlbedoOnScene(scene: BlenderScene, orgId: string): Promise<void> {
  const names = new Set<string>();
  for (const r of scene.rooms) {
    for (const m of r.modules) {
      if (m.materialName) names.add(m.materialName);
    }
  }
  if (names.size === 0) return;
  const mats = await prisma.material.findMany({
    where: { orgId, name: { in: [...names] } },
    select: { id: true, name: true },
  });
  const byName = new Map(mats.map((row) => [row.name, row]));
  for (const r of scene.rooms) {
    for (const m of r.modules) {
      const row = m.materialName ? byName.get(m.materialName) : undefined;
      if (!row) continue;
      const url = await findMaterialAlbedoUrl(orgId, row.id);
      if (!url) continue;
      const fsPath = fsPathFromUploadUrl(url);
      if (fsPath) m.albedo = fsPath;
    }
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

async function loadPinnedDesignState(designId: string, designVersionId: string): Promise<string | null> {
  const v = await prisma.designVersion.findFirst({
    where: { id: designVersionId, designId },
    select: { state: true },
  });
  return v?.state ?? null;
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
  if (designRow?.orgId) await stampOrgAlbedoOnScene(scene, designRow.orgId);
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
  designVersionId?: string;
}): Promise<{ outputUrl: string }> {
  const designVersionId = requireDesignVersionId(params.designVersionId, `Render job ${params.jobId}`);
  const scene = await sceneForDesign(params.designId, designVersionId);
  if (!scene) throw new Error(`No DesignVersion for design ${params.designId}`);
  if (params.camera) scene.camera = params.camera;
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
