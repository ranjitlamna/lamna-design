/**
 * CPU preview renderer — the no-Blender fallback for the render queue.
 *
 * Previously the dev fallback marked jobs "done" with a URL that never
 * existed (instant 404 in the UI). This module software-rasterizes the
 * actual design scene (floor + walls + modules, flat-shaded, 3/4 ortho
 * view with a z-buffer) and writes a real PNG under `UPLOAD_DIR/renders/`,
 * so every "done" job has a verifiable artifact. It is clearly labelled a
 * preview — photoreal output still requires the Blender pipeline.
 */
import fs from 'node:fs/promises';
import path from 'node:path';
import { PNG } from 'pngjs';
import { prisma } from '../db.js';
import { env } from '../config/env.js';
import { logger } from '../logger.js';
import { projectStateToScene, selectRenderRoom, type BlenderScene } from './blender-renderer.js';
import { requireDesignVersionId } from './pinned-design-version.js';

interface Box {
  geometry?: import('@lamna/parametric').CustomBodyMesh;
  /** Center in plan, mm. */
  cx: number;
  cz: number;
  /** Bottom and top, mm (y-up). */
  y0: number;
  y1: number;
  /** Half extents along the box's local axes, mm. */
  hx: number;
  hz: number;
  /** Plan rotation, radians. */
  rot: number;
  color: [number, number, number];
}

function hexToRgb(hex: string | undefined, fallback: [number, number, number]): [number, number, number] {
  if (!hex || !/^#[0-9a-fA-F]{6}$/.test(hex)) return fallback;
  return [
    parseInt(hex.slice(1, 3), 16) / 255,
    parseInt(hex.slice(3, 5), 16) / 255,
    parseInt(hex.slice(5, 7), 16) / 255,
  ];
}

function sceneToBoxes(scene: BlenderScene): { boxes: Box[]; floor: Box | null } {
  const boxes: Box[] = [];
  let minX = Infinity;
  let maxX = -Infinity;
  let minZ = Infinity;
  let maxZ = -Infinity;
  const grow = (x: number, z: number) => {
    minX = Math.min(minX, x);
    maxX = Math.max(maxX, x);
    minZ = Math.min(minZ, z);
    maxZ = Math.max(maxZ, z);
  };

  for (const room of scene.rooms) {
    for (const w of room.walls) {
      const rad = (w.angleDeg * Math.PI) / 180;
      const ex = w.x + Math.cos(rad) * w.length;
      const ez = w.z + Math.sin(rad) * w.length;
      grow(w.x, w.z);
      grow(ex, ez);
      boxes.push({
        cx: (w.x + ex) / 2,
        cz: (w.z + ez) / 2,
        y0: w.bottom ?? 0,
        y1: (w.bottom ?? 0) + (w.height ?? room.height ?? 2700),
        hx: w.length / 2,
        hz: Math.max(40, w.thickness / 2),
        rot: rad,
        color: hexToRgb(w.color, [0.88, 0.87, 0.84]),
      });
    }
    for (const m of room.modules) {
      const rad = ((m.rotation ?? 0) * Math.PI) / 180;
      grow(m.x, m.z);
      grow(m.x + m.width, m.z + m.depth);
      boxes.push({
        geometry: m.geometry,
        cx: m.x + m.width / 2,
        cz: m.z + m.depth / 2,
        y0: (m.y ?? m.height / 2) - m.height / 2,
        y1: (m.y ?? m.height / 2) + m.height / 2,
        hx: m.width / 2,
        hz: m.depth / 2,
        rot: rad,
        color: hexToRgb(m.color, [0.62, 0.45, 0.28]),
      });
    }
  }

  if (!boxes.length) return { boxes, floor: null };
  const pad = 400;
  const floor: Box = {
    cx: (minX + maxX) / 2,
    cz: (minZ + maxZ) / 2,
    y0: -60,
    y1: 0,
    hx: (maxX - minX) / 2 + pad,
    hz: (maxZ - minZ) / 2 + pad,
    rot: 0,
    color: [0.78, 0.72, 0.62],
  };
  return { boxes, floor };
}

/** 8 corners of an oriented box (y-up world, mm). */
function boxCorners(b: Box): number[][] {
  if (b.geometry) {
    const vertices: number[][] = [];
    const p = b.geometry.positions;
    const cy = (b.y0 + b.y1) / 2;
    for (let i = 0; i < p.length; i += 3) vertices.push([b.cx + 1000 * p[i]!, cy + 1000 * p[i + 1]!, b.cz + 1000 * p[i + 2]!]);
    return vertices;
  }
  const c = Math.cos(b.rot);
  const s = Math.sin(b.rot);
  const out: number[][] = [];
  for (const [lx, lz] of [
    [-b.hx, -b.hz],
    [b.hx, -b.hz],
    [b.hx, b.hz],
    [-b.hx, b.hz],
  ] as const) {
    const wx = b.cx + lx * c - lz * s;
    const wz = b.cz + lx * s + lz * c;
    out.push([wx, b.y0, wz], [wx, b.y1, wz]);
  }
  return out; // order: (corner i bottom, corner i top) × 4
}

/** Quad faces (as corner indices into boxCorners output) of the box. */
const BOX_FACES: number[][] = [
  [0, 2, 4, 6], // bottom (y0)
  [1, 3, 5, 7], // top (y1)
  [0, 1, 3, 2], // side 0-1
  [2, 3, 5, 4], // side 1-2
  [4, 5, 7, 6], // side 2-3
  [6, 7, 1, 0], // side 3-0
];

export function renderScenePreviewPng(
  scene: BlenderScene,
  opts: { width?: number; height?: number } = {}
): Buffer {
  const W = opts.width ?? 1600;
  const H = opts.height ?? 900;
  const { boxes, floor } = sceneToBoxes(scene);
  const all = floor ? [floor, ...boxes] : boxes;

  // View: yaw/pitch ortho. Viewport camera (Blender Z-up metres) when present (E4).
  let yaw = (32 * Math.PI) / 180;
  let pitch = (28 * Math.PI) / 180;
  const cam = scene.camera;
  if (cam?.pos && cam?.target) {
    const dx = cam.target[0] - cam.pos[0];
    const dy = cam.target[2] - cam.pos[2];
    const dz = cam.target[1] - cam.pos[1];
    yaw = Math.atan2(dz, dx);
    pitch = Math.atan2(dy, Math.hypot(dx, dz));
  }
  const cy = Math.cos(yaw);
  const sy = Math.sin(yaw);
  const cp = Math.cos(pitch);
  const sp = Math.sin(pitch);
  const project = (x: number, y: number, z: number): [number, number, number] => {
    const x1 = x * cy + z * sy;
    const z1 = -x * sy + z * cy;
    const y2 = y * cp - z1 * sp;
    const z2 = y * sp + z1 * cp;
    return [x1, y2, z2];
  };

  const projected = all.map((b) => boxCorners(b).map(([x, y, z]) => project(x!, y!, z!)));
  let minX = Infinity;
  let maxX = -Infinity;
  let minY = Infinity;
  let maxY = -Infinity;
  for (const corners of projected) {
    for (const [x, y] of corners) {
      minX = Math.min(minX, x!);
      maxX = Math.max(maxX, x!);
      minY = Math.min(minY, y!);
      maxY = Math.max(maxY, y!);
    }
  }
  if (!Number.isFinite(minX)) {
    minX = -1;
    maxX = 1;
    minY = -1;
    maxY = 1;
  }
  const margin = 0.08 * Math.min(W, H);
  const scale = Math.min((W - 2 * margin) / Math.max(1e-9, maxX - minX), (H - 2 * margin) / Math.max(1e-9, maxY - minY));
  const offX = (W - (maxX - minX) * scale) / 2 - minX * scale;
  const offY = (H - (maxY - minY) * scale) / 2 - minY * scale;
  const toScreen = (p: [number, number, number]): [number, number, number] => [
    p[0] * scale + offX,
    H - (p[1] * scale + offY),
    p[2],
  ];

  const png = new PNG({ width: W, height: H });
  const zbuf = new Float64Array(W * H).fill(Infinity);
  // Sky gradient background.
  for (let y = 0; y < H; y++) {
    const t = y / H;
    const r = Math.round(235 + 12 * t);
    const g = Math.round(240 + 8 * t);
    const b = Math.round(248 + 4 * t);
    for (let x = 0; x < W; x++) {
      const i = (y * W + x) * 4;
      png.data[i] = r;
      png.data[i + 1] = g;
      png.data[i + 2] = b;
      png.data[i + 3] = 255;
    }
  }

  // Light direction (view space), normalized.
  const L = [0.35, 0.8, -0.49];
  const lLen = Math.hypot(L[0]!, L[1]!, L[2]!);
  L[0]! /= lLen;
  L[1]! /= lLen;
  L[2]! /= lLen;

  const drawTri = (
    a: [number, number, number],
    b: [number, number, number],
    c: [number, number, number],
    color: [number, number, number],
    shade: number
  ) => {
    const minPx = Math.max(0, Math.floor(Math.min(a[0], b[0], c[0])));
    const maxPx = Math.min(W - 1, Math.ceil(Math.max(a[0], b[0], c[0])));
    const minPy = Math.max(0, Math.floor(Math.min(a[1], b[1], c[1])));
    const maxPy = Math.min(H - 1, Math.ceil(Math.max(a[1], b[1], c[1])));
    const area = (b[0] - a[0]) * (c[1] - a[1]) - (c[0] - a[0]) * (b[1] - a[1]);
    if (Math.abs(area) < 1e-9) return;
    for (let y = minPy; y <= maxPy; y++) {
      for (let x = minPx; x <= maxPx; x++) {
        const w0 = ((b[0] - x) * (c[1] - y) - (c[0] - x) * (b[1] - y)) / area;
        const w1 = ((c[0] - x) * (a[1] - y) - (a[0] - x) * (c[1] - y)) / area;
        const w2 = 1 - w0 - w1;
        if (w0 < 0 || w1 < 0 || w2 < 0) continue;
        const z = w0 * a[2] + w1 * b[2] + w2 * c[2];
        const zi = y * W + x;
        if (z >= zbuf[zi]!) continue;
        zbuf[zi] = z;
        const i = zi * 4;
        png.data[i] = Math.min(255, Math.round(color[0] * shade * 255));
        png.data[i + 1] = Math.min(255, Math.round(color[1] * shade * 255));
        png.data[i + 2] = Math.min(255, Math.round(color[2] * shade * 255));
        png.data[i + 3] = 255;
      }
    }
  };

  all.forEach((box, bi) => {
    const corners = projected[bi]!.map(toScreen);
    const drawFace = (i0: number, i1: number, i2: number, i3?: number) => {
      const a = corners[i0]!;
      const b = corners[i1]!;
      const c = corners[i2]!;
      // Face normal in view space (screen y is flipped; use projected coords pre-flip via z for depth only).
      const ux = b[0] - a[0];
      const uy = b[1] - a[1];
      const uz = b[2] - a[2];
      const vx = c[0] - a[0];
      const vy = c[1] - a[1];
      const vz = c[2] - a[2];
      let nx = uy * vz - uz * vy;
      let ny = uz * vx - ux * vz;
      let nz = ux * vy - uy * vx;
      const nLen = Math.hypot(nx, ny, nz) || 1;
      nx /= nLen;
      ny /= nLen;
      nz /= nLen;
      // Backface: camera looks down +z in view space; skip faces pointing away.
      if (nz > 0 && !box.geometry) return;
      if (nz > 0) { nx = -nx; ny = -ny; nz = -nz; }
      const lambert = Math.max(0, nx * L[0]! + -ny * L[1]! + -nz * L[2]!);
      const shade = 0.45 + 0.55 * lambert;
      drawTri(a, b, c, box.color, shade);
      if (i3 != null) drawTri(a, c, corners[i3]!, box.color, shade);
    };
    if (box.geometry) {
      const indices = box.geometry.index;
      const count = indices?.length ?? corners.length;
      for (let i = 0; i + 2 < count; i += 3) drawFace(indices?.[i] ?? i, indices?.[i + 1] ?? i + 1, indices?.[i + 2] ?? i + 2);
    } else {
      for (const f of BOX_FACES) drawFace(f[0]!, f[1]!, f[2]!, f[3]!);
    }
  });

  return PNG.sync.write(png);
}

/**
 * Render a CPU preview for a queued render job and write the PNG where the
 * Blender pipeline would have. Returns the public URL of the real artifact.
 */
export async function renderPreviewForJob(params: {
  roomId?: string;
  jobId: string;
  designId: string;
  designVersionId?: string;
  camera?: BlenderScene['camera'];
}): Promise<{ outputUrl: string }> {
  const designVersionId = requireDesignVersionId(
    params.designVersionId,
    `Render job ${params.jobId}`
  );
  const version = await prisma.designVersion.findFirst({
    where: { id: designVersionId, designId: params.designId },
    select: { state: true },
  });
  if (!version?.state) {
    throw new Error(`No DesignVersion for design ${params.designId} — nothing to render`);
  }
  const scene = projectStateToScene(version.state, params.camera);
  selectRenderRoom(scene, params.roomId);
  const buf = renderScenePreviewPng(scene);

  const renderDir = path.join(path.resolve(env.UPLOAD_DIR), 'renders');
  await fs.mkdir(renderDir, { recursive: true });
  const outputPath = path.join(renderDir, `${params.jobId}.png`);
  await fs.writeFile(outputPath, buf);
  logger.info({ jobId: params.jobId, outputPath }, 'CPU preview render written');
  return { outputUrl: `/uploads/renders/${params.jobId}.png` };
}
