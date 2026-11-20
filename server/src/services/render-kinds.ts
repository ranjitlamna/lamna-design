export const STILL_RENDER_KINDS = ['still_hd', 'still_fhd', 'still_4k'] as const;
export type StillRenderKind = (typeof STILL_RENDER_KINDS)[number];

export type BlenderStillKind = StillRenderKind | 'panorama_360';

export const STILL_RESOLUTION_PX: Record<StillRenderKind, [number, number]> = {
  still_hd: [1280, 720],
  still_fhd: [1920, 1080],
  still_4k: [3840, 2160],
};

export function isStillRenderKind(kind: string): kind is StillRenderKind {
  return (STILL_RENDER_KINDS as readonly string[]).includes(kind);
}
