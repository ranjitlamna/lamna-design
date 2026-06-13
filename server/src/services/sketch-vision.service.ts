import type { Wall } from '@lamna/types';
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
  };
}

export function wallsToPatches(roomId: string, walls: Wall[]): DesignAiPatch[] {
  return walls.map((wall) => ({ op: 'addWall' as const, roomId, wall }));
}

export async function resolveSketchToWallPatches(args: {
  roomId: string;
  payload?: Record<string, unknown>;
  orgId: string;
  userId: string;
}): Promise<{ patches: DesignAiPatch[]; message?: string; source: string }> {
  const sketch = normalizeSketchPayload(args.payload);

  if (sketch.polylineMm && sketch.polylineMm.length >= 2) {
    const walls = sketchToWallsFromPolyline2D(sketch.polylineMm, args.roomId, {
      closed: sketch.closed,
    });
    if (walls.length) {
      return {
        patches: wallsToPatches(args.roomId, walls),
        message: `Placed ${walls.length} wall segment(s) from sketch polyline.`,
        source: 'local-polyline',
      };
    }
  }

  if (sketch.imageBase64) {
    const points = await fetchVisionPolylineFromPlus({
      imageBase64: sketch.imageBase64,
      mime: sketch.mime,
      orgId: args.orgId,
      userId: args.userId,
    });
    if (points.length >= 2) {
      const walls = sketchToWallsFromPolyline2D(points, args.roomId);
      return {
        patches: wallsToPatches(args.roomId, walls),
        message: `Placed ${walls.length} wall segment(s) from sketch vision.`,
        source: 'plus-vision',
      };
    }
    return {
      patches: [],
      message: 'Vision could not extract wall lines — try a clearer photo or use Sketcher (K).',
      source: 'plus-vision-empty',
    };
  }

  return { patches: [], source: 'none' };
}

async function fetchVisionPolylineFromPlus(args: {
  imageBase64: string;
  mime?: string;
  orgId: string;
  userId: string;
}): Promise<[number, number][]> {
  const secret = env.LAMNAPLUS_WEBHOOK_SECRET?.trim();
  if (!secret) return [];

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
      return [];
    }
    const json = (await res.json()) as {
      data?: { pointsMm?: [number, number][] };
    };
    const pts = json.data?.pointsMm ?? [];
    return pts.filter(isPointPair).map((p) => [Number(p[0]), Number(p[1])]);
  } catch (err) {
    logger.warn({ err }, 'sketch vision plus proxy threw');
    return [];
  }
}
