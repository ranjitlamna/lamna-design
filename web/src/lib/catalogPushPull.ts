import type { CatalogViewportMode } from './catalogViewport';

/** D9 — face push/pull on compiled catalog solids when massing tool is on. Plain drag stays parametric. */
export function catalogFacePushPullEnabled(opts: {
  viewportMode: CatalogViewportMode;
  massingTool: boolean;
  exploded: number;
}): boolean {
  if (!opts.massingTool || opts.exploded !== 0) return false;
  return opts.viewportMode === 'panelsOf' || opts.viewportMode === 'importMesh' || opts.viewportMode === 'glb';
}

export function panelSolidsToMergedBoxSpecs(
  solids: Array<{ origin: [number, number, number]; boxSize: [number, number, number] }>,
  mmToM = 0.001
): Array<{ originM: [number, number, number]; sizeM: [number, number, number] }> {
  return solids.map((s) => ({
    originM: [s.origin[0] * mmToM, s.origin[1] * mmToM, s.origin[2] * mmToM],
    sizeM: [s.boxSize[0] * mmToM, s.boxSize[1] * mmToM, s.boxSize[2] * mmToM],
  }));
}
