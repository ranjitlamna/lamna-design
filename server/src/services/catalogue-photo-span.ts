import { createHash } from 'node:crypto';

// Span of the clean photograph, not the nominal dimensions of the product.
// Fine Touch Fullsheet 2025, p.49, design 701 (SF): registered against
// the 1200 x 2400 mm layout; the rendition includes ~2% more on each axis.
const celticOakSpan = [1225, 2443] as const;
const registered = new Map<string, readonly [number, number]>([
  ['3048a946ff690d5d0529e51734098e0d987ad3f8c3bb396e284a563f4353cc2d.webp', celticOakSpan],
  ['c8e29fcb850723b8d6a4f4004ebd2e262fbedcd6f3b499b2bdfc738c0a5c9ee2.jpg', celticOakSpan],
  // Merino 14540 SF, IBO ECUHDVPNXR. The cropped swatch shows the advertised
  // 4 × 8 ft sheet. Register the served rendition by its bytes.
  ['0c369dcf1e4cb2993f917f1a0af98a4936c92007c436aecddb82e746440156f5.webp', [1219.2, 2438.4]],
]);

export function cataloguePhotoSpanMm(snapshotFile: string) {
  return registered.get(snapshotFile);
}

export function servedPhotoSpanMm(bytes: Buffer, type: string) {
  const ext = type === 'image/webp' ? 'webp' : type === 'image/jpeg' ? 'jpg' : type === 'image/png' ? 'png' : undefined;
  if (ext) return cataloguePhotoSpanMm(createHash('sha256').update(bytes).digest('hex') + '.' + ext);
}
