import { furnitureModelUrl } from '@lamna/parametric';
import type { DecorInstance } from '@lamna/types';
import type { BlenderCamera } from '@lamna/parametric';
import type { RenderLightingInput, StillFormat } from '../hooks/useRender';

export type StillPreviewBackdrop = {
  hdri: NonNullable<RenderLightingInput['backdropHdri']>;
  exposure: number;
  rotationDeg: number;
  elevationDeg?: number;
};

/** Viewport snapshot + presentation-fit hooks — wired from Preview3D. */
let captureJpegFn: (() => string | null) | null = null;
let capturePngFn: (() => string | null) | null = null;
let captureHiResFn: (() => string | null) | null = null;
let applyPresentationCameraFn: (() => boolean) | null = null;
let captureStillFramingFn: ((still: BlenderCamera, format: StillFormat, backdrop?: StillPreviewBackdrop) => Promise<string | null>) | null = null;
const pendingMaterialTextures = new Set<Promise<unknown>>();

let presentationFitResolve: ((success: boolean) => void) | null = null;

export function registerViewportSnapshotCapture(
  fn: (() => string | null) | null,
  format: 'jpeg' | 'png' = 'jpeg'
) {
  if (format === 'png') capturePngFn = fn;
  else captureJpegFn = fn;
}

/** 2× pixel-ratio PNG for AI Render input (rev 18). */
export function registerHiResViewportSnapshotCapture(fn: (() => string | null) | null) {
  captureHiResFn = fn;
}

/** Wired from Preview3D — re-apply interior camera right before snapshot. */
export function registerPresentationCameraApply(fn: (() => boolean) | null) {
  applyPresentationCameraFn = fn;
}

export function applyPresentationCameraNow(): boolean {
  return applyPresentationCameraFn?.() ?? false;
}

export function registerStillFramingCapture(fn: typeof captureStillFramingFn): void {
  captureStillFramingFn = fn;
}

export async function captureStillFraming(still: BlenderCamera, format: StillFormat = 'landscape', backdrop?: StillPreviewBackdrop): Promise<string | null> {
  return captureStillFramingFn?.(still, format, backdrop) ?? null;
}

export async function waitForAnimationFrames(count: number): Promise<void> {
  for (let i = 0; i < count; i += 1) {
    await new Promise<void>((resolve) => requestAnimationFrame(() => resolve()));
  }
}

export function trackViewportMaterialTexture(load: Promise<unknown>): void {
  pendingMaterialTextures.add(load);
  const done = () => pendingMaterialTextures.delete(load);
  void load.then(done, done);
}

export async function waitForViewportMaterialTextures(timeoutMs = 10_000): Promise<void> {
  const deadline = performance.now() + timeoutMs;
  while (pendingMaterialTextures.size > 0) {
    if (performance.now() >= deadline) throw new Error('Finish images are still loading. Try the capture again.');
    await waitForAnimationFrames(1);
  }
}

/** Resolves when the WebGL canvas registers a snapshot hook (lazy Preview3D mount). */
export async function waitForViewportCaptureReady(timeoutMs = 10_000): Promise<void> {
  const start = performance.now();
  while (performance.now() - start < timeoutMs) {
    if (capturePngFn || captureHiResFn) return;
    await waitForAnimationFrames(1);
  }
  throw new Error('Open the 3D view first — Preview captures the live viewport.');
}

export function captureViewportSnapshotDataUrl(format: 'jpeg' | 'png' = 'jpeg'): string | null {
  return format === 'png' ? capturePngFn?.() ?? null : captureJpegFn?.() ?? null;
}

export function getPresentationCapture(): (() => string | null) | null {
  return captureHiResFn;
}

export function captureHiResViewportSnapshotDataUrl(): string | null {
  return captureHiResFn?.() ?? capturePngFn?.() ?? null;
}

/** Resolves when Preview3D finishes an interior presentation camera fit. */
export function waitForPresentationFit(timeoutMs = 8000): Promise<boolean> {
  return new Promise((resolve) => {
    const done = (success: boolean) => {
      clearTimeout(timer);
      if (presentationFitResolve === done) presentationFitResolve = null;
      resolve(success);
    };
    const timer = setTimeout(() => done(false), timeoutMs);
    presentationFitResolve = done;
  });
}

export function notifyPresentationFitDone(success = true): void {
  presentationFitResolve?.(success);
  presentationFitResolve = null;
}

const supplierInstances = new Map<string, string>();

export function registerSupplierInstance(id: string, url: string) {
  supplierInstances.set(id, url);
  return () => { if (supplierInstances.get(id) === url) supplierInstances.delete(id); };
}

export async function waitForSupplierInstances(items: DecorInstance[]) {
  const models = items.flatMap(item => {
    const url = furnitureModelUrl(item);
    return url ? [{ id: item.id, key: url + '#' + (item.supplierVariant ?? '') }] : [];
  });
  const until = performance.now() + 15000;
  while (models.some(item => supplierInstances.get(item.id) !== item.key)) {
    if (performance.now() >= until) throw new Error('A supplier model has not loaded. Check the catalogue asset and retry the capture.');
    await waitForAnimationFrames(1);
  }
}
