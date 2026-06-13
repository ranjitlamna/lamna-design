import { PNG } from 'pngjs';

/**
 * Dependency-light PNG pixel ops used when no generative provider is
 * configured: deterministic tone/contrast/saturation enhancement, optionally
 * limited to a feathered mask region (white = apply).
 */

export interface ToneOpts {
  /** 0..1 — strength of the S-curve contrast boost. */
  contrast?: number;
  /** 0..1 — saturation lift. */
  saturation?: number;
  /** -1..1 — brightness shift. */
  brightness?: number;
}

function clamp255(v: number): number {
  return v < 0 ? 0 : v > 255 ? 255 : v;
}

/** Smoothstep S-curve around mid-grey, then saturation in linear-ish space. */
function tonePixel(
  r: number,
  g: number,
  b: number,
  contrast: number,
  saturation: number,
  brightness: number
): [number, number, number] {
  const curve = (v: number): number => {
    const x = v / 255;
    const s = x * x * (3 - 2 * x); // smoothstep — gentle contrast
    const mixed = x + (s - x) * contrast + brightness;
    return mixed * 255;
  };
  let nr = curve(r);
  let ng = curve(g);
  let nb = curve(b);
  const lum = 0.2126 * nr + 0.7152 * ng + 0.0722 * nb;
  nr = lum + (nr - lum) * (1 + saturation);
  ng = lum + (ng - lum) * (1 + saturation);
  nb = lum + (nb - lum) * (1 + saturation);
  return [clamp255(nr), clamp255(ng), clamp255(nb)];
}

/** Box-blur a single-channel weight map (in place safe via double buffer). */
function blurWeights(w: Float32Array, width: number, height: number, radius: number): Float32Array {
  if (radius <= 0) return w;
  const tmp = new Float32Array(w.length);
  // Horizontal pass.
  for (let y = 0; y < height; y++) {
    for (let x = 0; x < width; x++) {
      let acc = 0;
      let cnt = 0;
      for (let k = -radius; k <= radius; k++) {
        const xx = x + k;
        if (xx < 0 || xx >= width) continue;
        acc += w[y * width + xx]!;
        cnt++;
      }
      tmp[y * width + x] = acc / cnt;
    }
  }
  const out = new Float32Array(w.length);
  // Vertical pass.
  for (let y = 0; y < height; y++) {
    for (let x = 0; x < width; x++) {
      let acc = 0;
      let cnt = 0;
      for (let k = -radius; k <= radius; k++) {
        const yy = y + k;
        if (yy < 0 || yy >= height) continue;
        acc += tmp[yy * width + x]!;
        cnt++;
      }
      out[y * width + x] = acc / cnt;
    }
  }
  return out;
}

/**
 * Build per-pixel 0..1 weights from a mask PNG (white = 1). The mask may be a
 * different resolution than the target — sampled bilinearly. Feathered with a
 * box blur so edits blend into surroundings.
 */
export function maskToWeights(
  maskPng: Buffer,
  targetW: number,
  targetH: number,
  featherPx = 6
): Float32Array {
  const mask = PNG.sync.read(maskPng);
  const weights = new Float32Array(targetW * targetH);
  for (let y = 0; y < targetH; y++) {
    const v = (y / Math.max(1, targetH - 1)) * (mask.height - 1);
    const y0 = Math.floor(v);
    const y1 = Math.min(mask.height - 1, y0 + 1);
    const fy = v - y0;
    for (let x = 0; x < targetW; x++) {
      const u = (x / Math.max(1, targetW - 1)) * (mask.width - 1);
      const x0 = Math.floor(u);
      const x1 = Math.min(mask.width - 1, x0 + 1);
      const fx = u - x0;
      const lum = (xx: number, yy: number) => {
        const i = (yy * mask.width + xx) * 4;
        return (mask.data[i]! + mask.data[i + 1]! + mask.data[i + 2]!) / (3 * 255);
      };
      const top = lum(x0, y0) * (1 - fx) + lum(x1, y0) * fx;
      const bot = lum(x0, y1) * (1 - fx) + lum(x1, y1) * fx;
      weights[y * targetW + x] = top * (1 - fy) + bot * fy;
    }
  }
  return blurWeights(weights, targetW, targetH, featherPx);
}

/**
 * Tone/contrast/saturation enhancement on PNG bytes, optionally restricted to
 * a mask region. Returns re-encoded PNG.
 */
export function enhancePngRegion(
  srcPng: Buffer,
  maskPng: Buffer | undefined,
  opts: ToneOpts = {}
): Buffer {
  const img = PNG.sync.read(srcPng);
  const contrast = opts.contrast ?? 0.35;
  const saturation = opts.saturation ?? 0.18;
  const brightness = opts.brightness ?? 0.02;

  const weights = maskPng ? maskToWeights(maskPng, img.width, img.height) : undefined;

  for (let i = 0; i < img.width * img.height; i++) {
    const w = weights ? weights[i]! : 1;
    if (w <= 0.003) continue;
    const o = i * 4;
    const [nr, ng, nb] = tonePixel(
      img.data[o]!,
      img.data[o + 1]!,
      img.data[o + 2]!,
      contrast,
      saturation,
      brightness
    );
    img.data[o] = clamp255(img.data[o]! + (nr - img.data[o]!) * w);
    img.data[o + 1] = clamp255(img.data[o + 1]! + (ng - img.data[o + 1]!) * w);
    img.data[o + 2] = clamp255(img.data[o + 2]! + (nb - img.data[o + 2]!) * w);
  }
  return PNG.sync.write(img);
}
