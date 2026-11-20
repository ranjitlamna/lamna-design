import { randomUUID } from 'node:crypto';
import type { Door, Wall, WindowOpening } from '@lamna/types';
import { sketchToWallsFromPolyline2D } from '@lamna/parametric';
import { env } from '../config/env.js';
import { logger } from '../logger.js';
import type { DesignAiPatch } from './estimator-bridge.service.js';

export interface SketchVisionPayload {
  imageBase64?: string;
  mime?: string;
  /** Plan polyline in mm [[x,y],...] from Sketcher tool or client. */
  polylineMm?: [number, number][];
  closed?: boolean;
  openings?: SketchOpening[];
}

export interface SketchOpening {
  kind: 'door' | 'window';
  wallId?: string;
  wallIndex?: number;
  position: number;
  width: number;
  height: number;
  sillHeight?: number;
}

function isPointPair(v: unknown): v is [number, number] {
  return (
    Array.isArray(v) &&
    v.length >= 2 &&
    Number.isFinite(Number(v[0])) &&
    Number.isFinite(Number(v[1]))
  );
}

export function normalizeSketchPayload(payload: Record<string, unknown> | undefined): SketchVisionPayload {
  const raw = payload?.polylineMm ?? payload?.pointsMm;
  const polylineMm = Array.isArray(raw)
    ? raw.filter(isPointPair).map((p) => [Number(p[0]), Number(p[1])] as [number, number])
    : undefined;
  return {
    imageBase64: typeof payload?.imageBase64 === 'string' ? payload.imageBase64 : undefined,
    mime: typeof payload?.mime === 'string' ? payload.mime : 'image/png',
    polylineMm,
    closed: payload?.closed === true,
    openings: parseOpenings(payload?.openings),
  };
}

export function parseOpenings(raw: unknown): SketchOpening[] {
  if (!Array.isArray(raw)) return [];
  const out: SketchOpening[] = [];
  for (const item of raw) {
    if (!item || typeof item !== 'object') continue;
    const o = item as Record<string, unknown>;
    const kind = o.kind === 'window' ? 'window' : o.kind === 'door' ? 'door' : null;
    const width = Number(o.width);
    const height = Number(o.height);
    const position = Number(o.position);
    if (!kind || !Number.isFinite(width) || width <= 0 || !Number.isFinite(height) || height <= 0) continue;
    if (!Number.isFinite(position) || position < 0) continue;
    const sill = o.sillHeight != null ? Number(o.sillHeight) : undefined;
    out.push({
      kind,
      wallId: typeof o.wallId === 'string' ? o.wallId : undefined,
      wallIndex: Number.isFinite(Number(o.wallIndex)) ? Number(o.wallIndex) : undefined,
      position,
      width,
      height,
      sillHeight: sill != null && Number.isFinite(sill) ? sill : undefined,
    });
  }
  return out;
}

export function openingsToPatches(roomId: string, openings: SketchOpening[], walls: Wall[]): DesignAiPatch[] {
  const patches: DesignAiPatch[] = [];
  for (const o of openings) {
    const wall =
      (o.wallId ? walls.find((w) => w.id === o.wallId) : undefined) ??
      (o.wallIndex != null ? walls[o.wallIndex] : undefined) ??
      walls[0];
    if (!wall) continue;
    if (o.kind === 'door') {
      const door: Door = {
        id: randomUUID(),
        wallId: wall.id,
        position: o.position,
        width: o.width,
        height: o.height,
      };
      patches.push({ op: 'addDoor', roomId, door });
    } else {
      const window: WindowOpening = {
        id: randomUUID(),
        wallId: wall.id,
        position: o.position,
        width: o.width,
        height: o.height,
        ...(o.sillHeight != null ? { sillHeight: o.sillHeight } : {}),
      };
      patches.push({ op: 'addWindow', roomId, window });
    }
  }
  return patches;
}

export function wallsToPatches(roomId: string, walls: Wall[]): DesignAiPatch[] {
  return walls.map((wall) => ({ op: 'addWall' as const, roomId, wall }));
}

export async function resolveSketchToWallPatches(args: {
  roomId: string;
  payload?: Record<string, unknown>;
  orgId: string;
  userId: string;
  existingWalls?: Wall[];
}): Promise<{ patches: DesignAiPatch[]; message?: string; source: string }> {
  const sketch = normalizeSketchPayload(args.payload);

  const attachOpenings = (walls: Wall[], wallPatches: DesignAiPatch[], wallMsg: string, source: string) => {
    const openingPatches = openingsToPatches(args.roomId, sketch.openings ?? [], walls);
    const nWall = wallPatches.filter((p) => p.op === 'addWall').length;
    const nOpen = openingPatches.length;
    return {
      patches: [...wallPatches, ...openingPatches],
      message:
        nOpen > 0
          ? `${wallMsg} + ${nOpen} opening(s).`
          : nWall > 0
            ? wallMsg
            : undefined,
      source,
    };
  };

  if (sketch.polylineMm && sketch.polylineMm.length >= 2) {
    const walls = sketchToWallsFromPolyline2D(sketch.polylineMm, args.roomId, {
      closed: sketch.closed,
    });
    if (walls.length) {
      return attachOpenings(
        walls,
        wallsToPatches(args.roomId, walls),
        `Placed ${walls.length} wall segment(s) from sketch polyline.`,
        'local-polyline'
      );
    }
  }

  if (sketch.imageBase64) {
    const vision = await fetchVisionFromPlus({
      imageBase64: sketch.imageBase64,
      mime: sketch.mime,
      orgId: args.orgId,
      userId: args.userId,
    });
    const openings = [...(sketch.openings ?? []), ...vision.openings];
    sketch.openings = openings;
    if (vision.points.length >= 2) {
      const walls = sketchToWallsFromPolyline2D(vision.points, args.roomId);
      return attachOpenings(
        walls,
        wallsToPatches(args.roomId, walls),
        `Placed ${walls.length} wall segment(s) from sketch vision.`,
        'plus-vision'
      );
    }
    if (openings.length && (args.existingWalls?.length ?? 0) > 0) {
      return attachOpenings(args.existingWalls ?? [], [], 'No new walls.', 'plus-vision-openings');
    }
    return {
      patches: [],
      message: 'Vision could not extract wall lines — try a clearer photo or use Sketcher (K).',
      source: 'plus-vision-empty',
    };
  }

  if ((sketch.openings?.length ?? 0) > 0 && (args.existingWalls?.length ?? 0) > 0) {
    return attachOpenings(args.existingWalls ?? [], [], 'Openings from payload.', 'payload-openings');
  }

  return { patches: [], source: 'none' };
}

async function fetchVisionFromPlus(args: {
  imageBase64: string;
  mime?: string;
  orgId: string;
  userId: string;
}): Promise<{ points: [number, number][]; openings: SketchOpening[] }> {
  const secret = env.LAMNAPLUS_WEBHOOK_SECRET?.trim();
  if (!secret) return { points: [], openings: [] };

  const base = env.LAMNAPLUS_API_URL.replace(/\/$/, '');
  const url = `${base}/internal/lamna-design/ai/assist`;

  try {
    const res = await fetch(url, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${secret}`,
        'X-Lamna-Org-Id': args.orgId,
        'X-Lamna-User-Id': args.userId,
      },
      body: JSON.stringify({
        action: 'sketch_to_walls',
        payload: { imageBase64: args.imageBase64, mime: args.mime ?? 'image/png' },
      }),
      signal: AbortSignal.timeout(60_000),
    });
    if (!res.ok) {
      logger.warn({ status: res.status }, 'sketch vision plus proxy failed');
      return { points: [], openings: [] };
    }
    const json = (await res.json()) as {
      data?: { pointsMm?: [number, number][]; openings?: unknown };
    };
    const pts = json.data?.pointsMm ?? [];
    return {
      points: pts.filter(isPointPair).map((p) => [Number(p[0]), Number(p[1])] as [number, number]),
      openings: parseOpenings(json.data?.openings),
    };
  } catch (err) {
    logger.warn({ err }, 'sketch vision plus proxy threw');
    return { points: [], openings: [] };
  }
}
