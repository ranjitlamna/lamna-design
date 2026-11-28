import type { Module } from '@lamna/types';
import type { PanelSolid } from './panelsOf.js';
import { runnerArticle, runnerUsesMirroredPreview, sensysCrossPlate, SENSYS_HINGES } from './builtInSupplyCatalog.js';

export const SENSYS_WIDE_HINGES = [
  { sku: '9099540', application: 'full overlay' },
  { sku: '9099550', application: 'half overlay' },
] as const;

export function isWideSensys(sku: string) {
  return SENSYS_WIDE_HINGES.some(article => article.sku === sku);
}

export function isSensysCupBore(sku: string, hole: { xMm: number; yMm: number; diameterMm: number; depthMm: number }) {
  return hole.xMm === 0 && hole.yMm === 0 && hole.diameterMm === 35 &&
    (isWideSensys(sku) ? hole.depthMm >= 11.6 : hole.depthMm === 12.9);
}

export function sensysArticle(ref: { catalogItemId?: string; sku?: string | null; brand?: string | null }) {
  return [...SENSYS_HINGES, ...SENSYS_WIDE_HINGES].find(article => ref.catalogItemId === 'built-in:hettich-' + article.sku ||
    (ref.sku === article.sku && ref.brand?.trim().toLowerCase() === 'hettich'));
}

/** Coordinates use the installed door's cabinet-left and bottom edges, viewed from the front. */
export function moduleFittingPlacements(refs: Module['catalogAccessoryRefs'], panels: PanelSolid[]) {
  return (refs ?? []).flatMap(ref => {
    const article = sensysArticle({catalogItemId: ref.catalogItemId, sku: ref.hardwareSku, brand: ref.hardwareVariant?.brand});
    if (!article) return [];
    return (ref.hingeMounts ?? []).slice(0, ref.qty ?? 1).flatMap(mount => {
      const door = panels.find(panel => panel.role === 'shutter' && panel.frontKey === mount.frontKey);
      if (!door || door.name.startsWith('Sliding shutter ') || door.shape || Math.abs(door.thicknessAxis[2]) !== 1) return [];
      const [w, h, t] = door.boxSize;
      const inset = mount.setbackMm + 17.5;
      const maxThickness = isWideSensys(article.sku) ? 32 : 24;
      if (t < 15 || t > maxThickness || w < inset + 17.5 || mount.heightMm < 26 || mount.heightMm > h - 26) return [];
      const right = mount.side === 'right';
      const cupX = right ? w - inset : inset;
      return [{sku: article.sku, frontKey: mount.frontKey, panelId: door.id, right,
        x: door.origin[0] - w / 2 + cupX, y: door.origin[1] - h / 2 + mount.heightMm,
        z: door.origin[2] - t / 2, cupX, cupY: mount.heightMm, screwX: cupX + (right ? -5.5 : 5.5)}];
    });
  });
}
export function hingeSetoutNote(p: NonNullable<import('@lamna/types').CutlistRow['shutterDatum']>[number]) {
  const cup = isWideSensys(p.sku) ? ' Ø35 (bore depth per approved table)' : ' Ø35x12.9';
  return 'Sensys '+p.sku+' '+p.frontKey+' back (front-view lower-left mm): cup '+p.cupX+','+p.cupY+
    cup+'; fixing marks '+p.screwX+','+(p.cupY-26)+' / '+p.screwX+','+(p.cupY+26);
}

export function sensysPlatePreviews(refs: Module['catalogAccessoryRefs'], panels: PanelSolid[], hinges: ReturnType<typeof moduleFittingPlacements>) {
  const plates = (refs ?? []).flatMap(ref => {
    const plate = sensysCrossPlate({ catalogItemId: ref.catalogItemId, sku: ref.hardwareSku, brand: ref.hardwareVariant?.brand });
    return plate ? [plate] : [];
  });
  if (plates.length !== 1) return [];
  return hinges.flatMap(hinge => {
    const gable = panels.find(panel => panel.type === (hinge.right ? 'right' : 'left') &&
      panel.role === (hinge.right ? 'side-R' : 'side-L') && !panel.shape && Math.abs(panel.thicknessAxis[0]) === 1);
    if (!gable || gable.boxSize[2] < 37 || Math.abs(hinge.y - gable.origin[1]) + 16 > gable.boxSize[1] / 2) return [];
    const position: [number, number, number] = [
      gable.origin[0] + (hinge.right ? -1 : 1) * gable.boxSize[0] / 2,
      hinge.y,
      gable.origin[2] + gable.boxSize[2] / 2 - 37,
    ];
    return [{ sku: plates[0]!.sku, height: plates[0]!.height, panelId: gable.id, position, right: hinge.right }];
  });
}
/** Mount preview rails against drawer bay gables. Factory holes come from the approved sheet. */
export function moduleRunnerPlacements(refs: Module['catalogAccessoryRefs'], panels: PanelSolid[]) {
  const runners = refs?.filter(r => r.role === 'runner' || r.role === 'slide') ?? [];
  const ref = runners.length === 1 ? runners[0] : undefined;
  const runner = ref && runnerArticle({catalogItemId:ref.catalogItemId, sku:ref.hardwareSku, brand:ref.hardwareVariant?.brand});
  if (!runner?.cad) return [];
  return panels.filter(p => p.role === 'drawer-side' && /^Drawer \d+ (Left|Right) Side$/.test(p.name)).map(p => {
    const right = p.thicknessAxis[0] > 0;
    const mirror = right && runnerUsesMirroredPreview(runner.sku);
    return {sku:runner.sku, asset:'/hardware/'+runner.id+'/'+(right && !mirror?'right':'left')+'.glb', mirror,
      x:p.origin[0]+(right?1:-1)*(runner.deduction-p.thick)/2,
      y:p.origin[1]-p.boxSize[1]/2, z:p.origin[2]+p.boxSize[2]/2};
  });
}
export function cutlistDatum({sku,frontKey,cupX,cupY,screwX,right}: ReturnType<typeof moduleFittingPlacements>[number]) {
  return {sku,frontKey,cupX,cupY,screwX,right};
}
