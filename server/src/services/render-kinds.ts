export const STILL_RENDER_KINDS = ['still_hd', 'still_fhd', 'still_4k'] as const;
export type StillRenderKind = (typeof STILL_RENDER_KINDS)[number];

export type BlenderStillKind = StillRenderKind | 'panorama_360';

export const HIGH_RESOLUTION_KINDS = ['still_4k', 'panorama_360'];

/** Detailed Cycles stills also use the HQ budget for extra samples and light bounces. */
export function renderTimeoutMs(kind: string, standard: number, highResolution?: number,
  engine?: string, cyclesDetail?: boolean) {
  const detailedStill = isStillRenderKind(kind) && cyclesDetail && (engine === 'cycles-cpu' || engine === 'cycles-gpu');
  return HIGH_RESOLUTION_KINDS.includes(kind) || detailedStill
    ? (highResolution ?? Math.min(1_800_000, standard * 4)) : standard;
}

export const STILL_RESOLUTION_PX: Record<StillRenderKind, [number, number]> = {
  still_hd: [1280, 720],
  still_fhd: [1920, 1080],
  still_4k: [3840, 2160],
};

export function isStillRenderKind(kind: string): kind is StillRenderKind {
  return (STILL_RENDER_KINDS as readonly string[]).includes(kind);
}
