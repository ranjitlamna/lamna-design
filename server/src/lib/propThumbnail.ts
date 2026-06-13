import { PNG } from 'pngjs';
import type { PropMesh } from './glb.js';

/**
 * Software-rasterized thumbnail of a prop mesh: orthographic 3/4 view,
 * flat-shaded by triangle normal with a z-buffer. Returns encoded PNG bytes.
 */
export function renderPropThumbnail(
  mesh: PropMesh,
  opts: { size?: number; color?: [number, number, number]; background?: [number, number, number] } = {}
): Buffer {
  const size = opts.size ?? 256;
  const [cr, cg, cb] = opts.color ?? [0.62, 0.45, 0.28];
  const [bgR, bgG, bgB] = opts.background ?? [0.97, 0.98, 0.99];

  // 3/4 view: yaw 35°, pitch 22°.
  const yaw = (35 * Math.PI) / 180;
  const pitch = (22 * Math.PI) / 180;
  const cy = Math.cos(yaw);
  const sy = Math.sin(yaw);
  const cp = Math.cos(pitch);
  const sp = Math.sin(pitch);

  const n = mesh.positions.length / 3;
  const px = new Float64Array(n);
  const py = new Float64Array(n);
  const pz = new Float64Array(n);
  let minX = Infinity;
  let maxX = -Infinity;
  let minY = Infinity;
  let maxY = -Infinity;
  for (let i = 0; i < n; i++) {
    const x = mesh.positions[i * 3]!;
    const y = mesh.positions[i * 3 + 1]!;
    const z = mesh.positions[i * 3 + 2]!;
    // Yaw around Y, then pitch around X.
    const x1 = x * cy + z * sy;
    const z1 = -x * sy + z * cy;
    const y2 = y * cp - z1 * sp;
    const z2 = y * sp + z1 * cp;
    px[i] = x1;
    py[i] = y2;
    pz[i] = z2;
    if (x1 < minX) minX = x1;
    if (x1 > maxX) maxX = x1;
    if (y2 < minY) minY = y2;
    if (y2 > maxY) maxY = y2;
  }
  const spanX = Math.max(1e-9, maxX - minX);
  const spanY = Math.max(1e-9, maxY - minY);
  const margin = 0.12 * size;
  const scale = Math.min((size - 2 * margin) / spanX, (size - 2 * margin) / spanY);
  const offX = (size - spanX * scale) / 2 - minX * scale;
  const offY = (size - spanY * scale) / 2 - minY * scale;

  const sx = new Float64Array(n);
  const sy2 = new Float64Array(n);
  for (let i = 0; i < n; i++) {
    sx[i] = px[i]! * scale + offX;
    sy2[i] = size - (py[i]! * scale + offY); // flip Y for image space
  }

  const img = new PNG({ width: size, height: size });
  const zbuf = new Float64Array(size * size).fill(-Infinity);
  for (let p = 0; p < size * size; p++) {
    img.data[p * 4] = Math.round(bgR * 255);
    img.data[p * 4 + 1] = Math.round(bgG * 255);
    img.data[p * 4 + 2] = Math.round(bgB * 255);
    img.data[p * 4 + 3] = 255;
  }

  // Key light from upper-left-front (view space), plus ambient.
  const lx = -0.4;
  const ly = 0.75;
  const lz = 0.53;

  const tri = mesh.indices;
  for (let t = 0; t < tri.length; t += 3) {
    const a = tri[t]!;
    const b = tri[t + 1]!;
    const c = tri[t + 2]!;

    // Face normal in view space from transformed positions.
    const e1x = px[b]! - px[a]!;
    const e1y = py[b]! - py[a]!;
    const e1z = pz[b]! - pz[a]!;
    const e2x = px[c]! - px[a]!;
    const e2y = py[c]! - py[a]!;
    const e2z = pz[c]! - pz[a]!;
    let nx = e1y * e2z - e1z * e2y;
    let ny = e1z * e2x - e1x * e2z;
    let nz = e1x * e2y - e1y * e2x;
    const nl = Math.hypot(nx, ny, nz) || 1;
    nx /= nl;
    ny /= nl;
    nz /= nl;
    if (nz <= 0) continue; // backface (camera looks down -z after transform)

    const lambert = Math.max(0, nx * lx + ny * ly + nz * lz);
    const shade = 0.35 + 0.65 * lambert;
    const r8 = Math.min(255, Math.round(cr * shade * 255));
    const g8 = Math.min(255, Math.round(cg * shade * 255));
    const b8 = Math.min(255, Math.round(cb * shade * 255));

    const ax = sx[a]!;
    const ay = sy2[a]!;
    const bx = sx[b]!;
    const by = sy2[b]!;
    const cx = sx[c]!;
    const cyv = sy2[c]!;
    const minPx = Math.max(0, Math.floor(Math.min(ax, bx, cx)));
    const maxPx = Math.min(size - 1, Math.ceil(Math.max(ax, bx, cx)));
    const minPy = Math.max(0, Math.floor(Math.min(ay, by, cyv)));
    const maxPy = Math.min(size - 1, Math.ceil(Math.max(ay, by, cyv)));
    const area = (bx - ax) * (cyv - ay) - (by - ay) * (cx - ax);
    if (Math.abs(area) < 1e-9) continue;
    const inv = 1 / area;

    for (let yPix = minPy; yPix <= maxPy; yPix++) {
      for (let xPix = minPx; xPix <= maxPx; xPix++) {
        const qx = xPix + 0.5;
        const qy = yPix + 0.5;
        const w0 = ((bx - ax) * (qy - ay) - (by - ay) * (qx - ax)) * inv;
        const w1 = ((cx - bx) * (qy - by) - (cyv - by) * (qx - bx)) * inv;
        const w2 = ((ax - cx) * (qy - cyv) - (ay - cyv) * (qx - cx)) * inv;
        if (w0 < 0 || w1 < 0 || w2 < 0) continue;
        const depth = w1 * pz[a]! + w2 * pz[b]! + w0 * pz[c]!;
        const idx = yPix * size + xPix;
        if (depth <= zbuf[idx]!) continue;
        zbuf[idx] = depth;
        img.data[idx * 4] = r8;
        img.data[idx * 4 + 1] = g8;
        img.data[idx * 4 + 2] = b8;
        img.data[idx * 4 + 3] = 255;
      }
    }
  }

  return PNG.sync.write(img);
}
