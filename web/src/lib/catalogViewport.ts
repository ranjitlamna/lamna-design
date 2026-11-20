import type { ModuleType } from '@lamna/types';

export type CatalogViewportMode = 'panelsOf' | 'glb' | 'massing' | 'importMesh';

/**
 * M6 — catalog GLB is display-only. Default viewport compiles `panelsOf`
 * so 3D matches cutlist. Set `displayOnlyModel` to keep the pretty mesh.
 */
export function catalogModuleViewport(opts: {
  moduleType: ModuleType | string;
  exploded: number;
  modelUrl?: string | null;
  displayOnlyModel?: boolean;
  hasImportMesh?: boolean;
}): CatalogViewportMode {
  if (opts.hasImportMesh) return 'importMesh';
  if (opts.moduleType === 'massing') return 'massing';
  const glb = Boolean(opts.modelUrl);
  if (glb && opts.displayOnlyModel === true && opts.exploded === 0) return 'glb';
  return 'panelsOf';
}
