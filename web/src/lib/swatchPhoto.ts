let cataloguePhotoRevision = 0;
const photoRevisionListeners = new Set<() => void>();

export function getCataloguePhotoRevision() { return cataloguePhotoRevision; }

export function subscribeToCataloguePhotoChanges(listener: () => void) {
  photoRevisionListeners.add(listener);
  return () => { photoRevisionListeners.delete(listener); };
}

export function notifyCataloguePhotoChanged() {
  cataloguePhotoRevision++;
  photoRevisionListeners.forEach(listener => listener());
}

export function parseSwatchSpanMm(value: unknown): readonly [number, number] | undefined {
  if (typeof value !== 'string' || !/^\d+(?:\.\d+)?,\d+(?:\.\d+)?$/.test(value)) return;
  const [w, h] = value.split(',').map(Number);
  if (w && h && w >= 1 && h >= 1 && w <= 100000 && h <= 100000) return [w, h];
}

/** Use the registered photo span when available. Otherwise fit the clean photo to a nominal sheet without stretching it. */
export function wallLaminateSampleSize(
  width: number,
  height: number,
  registered?: readonly [number, number],
): { sampleWidthMm: number; sampleHeightMm: number } {
  const valid = (mm: number) => Number.isFinite(mm) && mm >= 50 && mm <= 10000;
  if (registered?.every(valid)) {
    return { sampleWidthMm: registered[0], sampleHeightMm: registered[1] };
  }
  const sheet = { sampleWidthMm: 1219.2, sampleHeightMm: 2438.4 };
  if (!Number.isFinite(width) || !Number.isFinite(height) || width <= 0 || height <= 0) return sheet;
  const [limitX, limitY] = width <= height ? [1219.2, 2438.4] : [2438.4, 1219.2];
  const scale = Math.min(limitX / width, limitY / height);
  const mm = (pixels: number) => Math.round(pixels * scale * 100) / 100;
  return valid(mm(width)) && valid(mm(height))
    ? { sampleWidthMm: mm(width), sampleHeightMm: mm(height) }
    : sheet;
}

/** Use the same cropped photograph for material mapping and its physical aspect ratio. */
export async function decodeSwatchPhoto(blob: Blob): Promise<HTMLCanvasElement> {
  return (await readSwatchPhoto(blob)).canvas;
}

export async function readSwatchPhoto(blob: Blob) {
  const bitmap = await createImageBitmap(blob);
  try {
    const canvas = document.createElement('canvas');
    const ctx = canvas.getContext('2d');
    if (!ctx) throw new Error('Could not read the laminate photo.');
    const factor = Math.min(1, 2048 / Math.max(bitmap.width, bitmap.height),
      Math.sqrt(2_097_152 / (bitmap.width * bitmap.height)));
    canvas.width = Math.max(1, Math.round(bitmap.width * factor));
    canvas.height = Math.max(1, Math.round(bitmap.height * factor));
    ctx.drawImage(bitmap, 0, 0, canvas.width, canvas.height);
    const cropped = swatchPhoto(canvas);
    return { canvas: cropped, framed: cropped !== canvas, sourceWidth: bitmap.width, sourceHeight: bitmap.height };
  } finally {
    bitmap.close();
  }
}

/** Keep the folded repeat away from shadows immediately inside a detected frame. */
export function insetFramedSwatch(canvas: HTMLCanvasElement): HTMLCanvasElement {
  const x = canvas.width * .06, y = canvas.height * .06;
  const cropped = document.createElement('canvas');
  cropped.width = Math.round(canvas.width - 2 * x);
  cropped.height = Math.round(canvas.height - 2 * y);
  const context = cropped.getContext('2d');
  if (!context) return canvas;
  context.drawImage(canvas, x, y, canvas.width - 2 * x, canvas.height - 2 * y, 0, 0, cropped.width, cropped.height);
  return cropped;
}

/** Crop a uniform catalogue frame only when a distinct photograph fills its centre. */
export function swatchPhoto(canvas: HTMLCanvasElement): HTMLCanvasElement {
  const w = canvas.width, h = canvas.height;
  const context = canvas.getContext('2d');
  if (!context || Math.min(w, h) < 48) return canvas;
  const pixels = context.getImageData(0, 0, w, h).data;
  const edges = [Array.from({ length: w }, (_, x) => x),
    Array.from({ length: w }, (_, x) => (h-1)*w+x),
    Array.from({ length: h }, (_, y) => y*w),
    Array.from({ length: h }, (_, y) => y*w+w-1)];
  const perimeter = edges.flat();
  const border = [0,1,2].map(c => {
    const values = perimeter.map(i => pixels[4*i+c]!).sort((a,b) => a-b);
    return values[Math.floor(values.length/2)]!;
  });
  const near = (i: number) => border.every((v,c) => Math.abs(v-pixels[i*4+c]!) < 18);
  const matchingSides = edges.filter(edge => edge.filter(near).length >= .9*edge.length).length;
  const whiteFrame = border.every(v => v >= 235) && matchingSides >= 3 &&
    edges.every(edge => edge.filter(i => Math.min(pixels[i*4]!, pixels[i*4+1]!, pixels[i*4+2]!) >= 174).length >= .9*edge.length);
  if (matchingSides < 4 && !whiteFrame) {
    // Some catalogue crops retain paper on only one or two sides. Require
    // a thin, nearly white line with a sharp transition to darker print.
    const rim = (edge: number[], step: number, depth: number) => {
      const line = edge.slice(Math.floor(edge.length / 10), Math.ceil(.9 * edge.length));
      const maximum = Math.min(12, Math.ceil(depth * .016));
      let transition = false;
      for (let n = 0; n <= maximum; n++) {
        let paper = 0, print = 0;
        for (const index of line) {
          const i = 4 * (index + step * n);
          const lo = Math.min(pixels[i]!, pixels[i+1]!, pixels[i+2]!);
          const hi = Math.max(pixels[i]!, pixels[i+1]!, pixels[i+2]!);
          if (lo >= 195 && hi >= 238) paper++;
          if (hi < 215) print++;
        }
        if (paper < .92 * line.length) {
          if (!n) return 0;
          if (print >= .85 * line.length) return n + 1;
          if (transition) return 0;
          transition = true; // One antialiased line between the paper and print.
        } else if (transition) return 0;
      }
      return 0;
    };
    let left = rim(edges[2]!, 1, w), right = rim(edges[3]!, -1, w);
    let top = rim(edges[0]!, w, h), bottom = rim(edges[1]!, -w, h);
    if (!(left || right || top || bottom)) return canvas;
    left ||= 1; right ||= 1; top ||= 1; bottom ||= 1;
    const cropped = document.createElement('canvas');
    cropped.width = w - left - right;
    cropped.height = h - top - bottom;
    const ctx = cropped.getContext('2d');
    if (!ctx) return canvas;
    ctx.drawImage(canvas, left, top, cropped.width, cropped.height, 0, 0, cropped.width, cropped.height);
    return cropped;
  }
  const x1 = Math.floor(w/4), x2 = w-x1, y1 = Math.floor(h/4), y2 = h-y1;
  let matches = 0, dark = 0;
  for (let y=y1; y<y2; y++) for (let x=x1; x<x2; x++) {
    const i = y*w+x;
    if (near(i)) matches++;
    if (Math.max(pixels[4*i]!, pixels[4*i+1]!, pixels[4*i+2]!) < 160) dark++;
  }
  if (matches > .1*(x2-x1)*(y2-y1)) return canvas;
  const thinWhite = whiteFrame && dark >= .9*(x2-x1)*(y2-y1);
  if (matchingSides < 4 && !thinWhite) return canvas;
  const row = (y: number) => {
    let count = 0;
    for (let x=x1; x<x2; x++) if (near(y*w+x)) count++;
    return count >= .9*(x2-x1);
  };
  const column = (x: number) => {
    let count = 0;
    for (let y=y1; y<y2; y++) if (near(y*w+x)) count++;
    return count >= .9*(y2-y1);
  };
  let left = 0, right = w - 1, top = 0, bottom = h - 1;
  while (left < x1 && column(left)) left++;
  while (right >= x2 && column(right)) right--;
  while (top < y1 && row(top)) top++;
  while (bottom >= y2 && row(bottom)) bottom--;
  const narrowestBorder = Math.min(left, top, w - 1 - right, h - 1 - bottom);
  if (!thinWhite && narrowestBorder < 2) return canvas;
  if (right - left + 1 < .72 * w || bottom - top + 1 < .72 * h) return canvas;
  for (let inset = 2; inset <= .06 * Math.min(w, h); inset++) {
    const x = left + inset, y = top + inset;
    if ([y, bottom - inset].some(cy => [x, right - inset].some(cx => near(cy * w + cx)))) continue;
    const cropped = document.createElement('canvas');
    cropped.width = right - left + 1 - 2 * inset;
    cropped.height = bottom - top + 1 - 2 * inset;
    const ctx = cropped.getContext('2d');
    if (!ctx) return canvas;
    ctx.drawImage(canvas, x, y, cropped.width, cropped.height, 0, 0, cropped.width, cropped.height);
    return cropped;
  }
  return canvas;
}
