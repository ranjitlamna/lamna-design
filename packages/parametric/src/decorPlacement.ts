import { FurnitureModelUrlSchema, type CatalogItem, type DecorInstance, type Point2D, type Space, type Worktop } from '@lamna/types';
import { displayWorktopTopZ, moduleCarcassCenterYMm, resolveCabinetStack } from './cabinetStack.js';
import { pointInPolygon } from './placementWarnings.js';
import { modulePlanOutline } from './planDrawScale.js';
import { automaticWorktopForDisplay, automaticWorktopWithCutout, modulePlanCenter, worktopReplacesAutomaticTop } from './worktop.js';
import { catalogFurnitureOutline, catalogFurnitureParts, furnitureModelFit, furnitureModelUrl, placedFurnitureModel, roundedSofaModelUrl, supportsPendantCableExtension } from './furniture.js';
import { beddingAccessoryElevation, sofaSurfaceHeight } from './drapedLinen.js';
import { openingFrameDimensions, openingTrim, wallChord } from './wallSolids.js';
import { isArcWall } from './arcs.js';
import { windowArchRise } from './windowArch.js';
import { ceilingFixtureHeightAt } from './ceilingLighting.js';
import { roomPolygon } from './roomPolygon.js';
import { studioPropById } from './studioProps.js';
import { collectionById } from './kitchenCollections.js';
import { residentialSupportHeight } from './residentialSupport.js';
import { panelsOf } from './panelsOf.js';
import { wardrobeBoard } from './wardrobeBoard.js';
import { venetianBlindId } from './venetianBlind.js';
import polygonClipping, { type Polygon } from 'polygon-clipping';

const countertopAppliance = /^built-in:decor:app-(?:hob-|induction-|cooktop-|mw-counter$|otg$)/;
const insetSinkId = 'built-in:decor:acc-inset-sink';
const countertopMixerId = 'built-in:decor:studio-arched-mixer';
const curtainId = 'built-in:decor:acc-curtains';
const vanityMirrorId = 'built-in:decor:art-vanity-mirror';
const timberSlatPanelId = 'built-in:decor:art-timber-slat-panel';

function windowTreatmentPlacement(room: Space, point: Point2D, dimensions: Pick<CatalogItem, 'defaultWidth' | 'defaultDepth' | 'defaultHeight'>,
  treatment: 'curtain' | 'surface-blind' | 'reveal-blind' = 'curtain') {
  const blind = treatment !== 'curtain';
  const reveal = treatment === 'reveal-blind';
  if (!room.windows?.length) return;
  const ring = roomPolygon(room);
  let nearest = 1200;
  let result: Pick<DecorInstance, 'position' | 'orientation' | 'z' | 'sizeFactors'> | undefined;
  for (const opening of room.windows) {
    const wall = room.walls.find(candidate => candidate.id === opening.wallId && !candidate.hidden);
    if (!wall || opening.hidden) continue;
    if (reveal && (isArcWall(wall) || windowArchRise(wall, opening))) continue;
    const chord = wallChord(wall, opening.position, opening.width, 0, opening.height);
    if (chord.length <= 0) continue;
    const angle = chord.angleDeg * Math.PI / 180;
    const dx = Math.cos(angle), dy = Math.sin(angle);
    const cx = chord.x + dx * chord.length / 2, cy = chord.z + dy * chord.length / 2;
    const distance = Math.hypot(point.x - cx, point.y - cy);
    if (distance > nearest) continue;
    const surfaceOffset = wall.thickness / 2 + Math.max(opening.sillProjection ?? 40, 40) + dimensions.defaultDepth / 2 + 12;
    const side = pointInPolygon({ x: cx - dy * surfaceOffset, y: cy + dx * surfaceOffset }, ring) ? 1 : -1;
    const sill = opening.sillHeight ?? 900;
    const ceiling = wall.height - (room.falseCeiling?.enabled ? room.falseCeiling.dropMm : 0);
    let clearance = surfaceOffset;
    let z = blind ? Math.max(0, sill - 12) : 15;
    let head = Math.min(ceiling - 25, sill + opening.height + (blind ? 36 : 120));
    let width = chord.length + (blind ? 32 : 300);
    if (reveal) {
      const { frame, depth } = openingFrameDimensions(opening, wall, true);
      const bars = (opening.glazingColumns ?? 1) > 1 || (opening.glazingRows ?? 1) > 1;
      // Applied glazing bars extend from the 6 mm pane, with at most 12 mm depth.
      const paneDepth = 3 + (bars ? Math.max(0, Math.min(12, ((depth ?? wall.thickness) - 6) / 2)) : 0);
      const fittingGap = 4;
      // Keep the back of the headrail clear of the glazing and its bars.
      clearance = Math.max(wall.thickness / 2 - 25, paneDepth + dimensions.defaultDepth / 2 + fittingGap);
      if (clearance >= wall.thickness / 2) continue;
      z = sill + frame / 2 + fittingGap;
      head = Math.min(ceiling - fittingGap, sill + opening.height - frame / 2 - fittingGap);
      width = chord.length - frame - 2 * fittingGap;
      if (width < dimensions.defaultWidth * .02 || head - z < dimensions.defaultHeight * .02) continue;
    }
    if (blind && head <= z) continue;
    nearest = distance;
    result = {
      position: { x: cx - side * dy * clearance, y: cy + side * dx * clearance },
      orientation: blind && side === -1 ? 180 - chord.angleDeg : chord.angleDeg === 0 ? 0 : -chord.angleDeg,
      z,
      sizeFactors: { width: Math.min(10, width / dimensions.defaultWidth), depth: 1,
        height: Math.max(.02, Math.min(10, (head - z) / dimensions.defaultHeight)) },
    };
  }
  return result;
}

/** Refit placed stock curtains using the same window geometry as new placement. */
export function refitCurtainToWindow(room: Space, item: DecorInstance) {
  if (item.catalogItemId !== curtainId || item.catalogModel?.modelUrl) return;
  const dimensions = placedFurnitureModel(item);
  if (!dimensions) return;
  const placement = windowTreatmentPlacement(room, item.position, dimensions);
  return placement && { ...placement, scale: 1 };
}

/** Move drapery clear of its projecting sill without altering the fit. */
export function clearCurtainWindowSill(room: Space, item: DecorInstance): Point2D | undefined {
  if (item.catalogItemId !== curtainId || item.catalogModel?.modelUrl || !room.windows?.length) return;
  const panels = catalogFurnitureParts(item).filter(part => part.linen === 'curtain');
  const ring = roomPolygon(room);
  const clearance = 12;
  let move: { position: Point2D; distance: number } | undefined;

  for (const wall of room.walls) {
    for (const sill of openingTrim(wall, [], room.windows).filter(part => part.key.endsWith('-sill'))) {
      const angle = sill.rotation * Math.PI / 180;
      const across = { x: Math.cos(angle), y: Math.sin(angle) };
      const normal = { x: -across.y, y: across.x };
      const center = { x: sill.x + sill.width / 2, y: sill.z + sill.depth / 2 };
      const edge = sill.depth / 2;
      const inside = (side: number) => pointInPolygon({
        x: center.x + normal.x * (edge + clearance) * side,
        y: center.y + normal.y * (edge + clearance) * side,
      }, ring);
      const plus = inside(1), minus = inside(-1);
      if (!plus && !minus) continue;
      const centerOffset = (item.position.x - center.x) * normal.x + (item.position.y - center.y) * normal.y;
      const side = plus && (!minus || centerOffset >= 0) ? 1 : -1;
      let distance = 0;
      for (const { center: [x, y, z], size: [width, height, depth], yaw } of panels) {
        const along = (x - center.x) * across.x + (z - center.y) * across.y;
        const offset = ((x - center.x) * normal.x + (z - center.y) * normal.y) * side;
        const cosine = Math.abs(Math.cos(yaw + angle)), sine = Math.abs(Math.sin(yaw + angle));
        const halfSpan = (cosine * width + sine * depth) / 2;
        const halfDepth = (sine * width + cosine * depth) / 2;
        if (Math.abs(y - sill.y) >= (height + sill.height) / 2 ||
            Math.abs(along) >= sill.width / 2 + halfSpan ||
            offset - halfDepth >= edge || offset + halfDepth <= -edge) continue;
        distance = Math.max(distance, edge + clearance + halfDepth - offset);
      }
      if (distance <= (move?.distance ?? 0)) continue;
      const position = {
        x: item.position.x + normal.x * side * distance,
        y: item.position.y + normal.y * side * distance,
      };
      if (pointInPolygon(position, ring)) move = { position, distance };
    }
  }

  return move?.position;
}

/** Refit a stock blind to the nearest visible opening. */
export function refitBlindToWindow(room: Space, item: DecorInstance, mount: 'surface' | 'reveal' = 'surface') {
  if (item.catalogItemId !== venetianBlindId || item.catalogModel?.modelUrl) return;
  const dimensions = placedFurnitureModel(item);
  if (!dimensions) return;
  const placement = windowTreatmentPlacement(room, item.position, dimensions, mount === 'reveal' ? 'reveal-blind' : 'surface-blind');
  return placement && { ...placement, scale: 1 };
}

/** The supplied chair meshes have their seat front on positive local plan Y. */
export function diningChairOrientation(room: Space, chair: DecorInstance) {
  if (chair.z > 50 || (chair.catalogItemId !== 'built-in:decor:chair-dining' &&
      chair.catalogItemId !== 'built-in:decor:studio-bentwood-dining-chair')) return;
  const point = chair.position;
  const sides = (room.decor ?? []).flatMap(table => {
    if (table.z > 50 || placedFurnitureModel(table)?.decorKind !== 'dining') return [];
    const fit = furnitureModelFit(table);
    if (!fit || fit.height < 650 || fit.height > 850 || /:(?:desk-|table-side-)/.test(table.catalogItemId)) return [];
    const angle = table.orientation * Math.PI / 180;
    const dx = point.x - table.position.x, dy = point.y - table.position.y;
    const x = dx * Math.cos(angle) - dy * Math.sin(angle);
    const y = dx * Math.sin(angle) + dy * Math.cos(angle);
    const wx = fit.width / 2, wy = fit.depth / 2;
    if (Math.abs(x) <= wx && Math.abs(y) > wy) {
      return [{ gap: Math.abs(y) - wy, angle: table.orientation + (y > 0 ? 180 : 0) }];
    }
    if (Math.abs(y) <= wy && Math.abs(x) > wx) {
      return [{ gap: Math.abs(x) - wx, angle: table.orientation + (x > 0 ? -90 : 90) }];
    }
    return [];
  }).filter(side => side.gap <= 650).sort((a, b) => a.gap - b.gap);
  const [nearest, other] = sides;
  if (!nearest || (other && other.gap - nearest.gap < 100)) return;
  return ((nearest.angle % 360) + 360) % 360;
}

function plumbingSupportPoints(item: DecorInstance): Point2D[] {
  if (item.catalogItemId === insetSinkId) return [item.position];
  // Deck gasket measured from the bottom of the bundled mixer GLB. The
  // spout overhangs the sink, so the model centre can be over the cutout.
  const widthScale = item.scale * (item.sizeFactors?.width ?? 1);
  const depthScale = item.scale * (item.sizeFactors?.depth ?? 1);
  const yaw = item.orientation * Math.PI / 180;
  const cos = Math.cos(yaw), sin = Math.sin(yaw);
  return [-41, 13].flatMap(x => [-124.5, -70.5].map(y => ({
    x: item.position.x + x * widthScale * cos + y * depthScale * sin,
    y: item.position.y - x * widthScale * sin + y * depthScale * cos,
  })));
}

function plumbingMountsOnTop(id: string, points: Point2D[], top: Worktop) {
  return !top.hidden && points.every(point => pointInPolygon(point, top.polygon) &&
    (top.cutouts ?? []).some(hole => pointInPolygon(point, hole)) === (id === insetSinkId));
}

/** Use the bundled basin's under-rim profile to lay out an opening in an authored slab. */
export function insetBasinWorktopOpening(room: Space, item: DecorInstance) {
  if (item.catalogItemId !== insetSinkId || item.catalogModel?.modelUrl) return;
  const fit = furnitureModelFit(item);
  if (!fit) return;
  const yaw = item.orientation * Math.PI / 180;
  const cos = Math.cos(yaw), sin = Math.sin(yaw);
  const ellipse = (radius: number) => Array.from({ length: 72 }, (_, index) => {
    const angle = index * Math.PI / 36;
    const x = Math.cos(angle) * fit.width * radius;
    const y = Math.sin(angle) * fit.depth * radius;
    return { x: item.position.x + x * cos + y * sin, y: item.position.y - x * sin + y * cos };
  });
  const opening = ellipse(.475);
  const polygon = (points: Point2D[]): Polygon => [points.map(({x, y}) => [x, y])];
  const rim = polygon(ellipse(.5));
  const candidates = (room.worktops ?? []).filter(top => !top.hidden && top.polygon.length >= 3 &&
    polygonClipping.difference(rim, polygon(top.polygon)).length === 0);
  const [top] = candidates;
  if (!top || candidates.length !== 1 || (top.cutouts ?? []).some(hole =>
    hole.length >= 3 && polygonClipping.intersection(rim, polygon(hole)).length > 0)) return;
  return { worktopId: top.id, cutouts: [...(top.cutouts ?? []), opening] };
}

/** The sink needs an opening; the mixer needs solid countertop at its base. */
export function worktopPlumbingElevation(room: Space, item: DecorInstance) {
  const id = item.catalogItemId;
  if (id !== insetSinkId && id !== countertopMixerId) return;
  const points = plumbingSupportPoints(item);
  const tops = (room.worktops ?? []).filter(top => !top.hidden);
  const heights = tops.filter(top => plumbingMountsOnTop(id, points, top))
    .map(top => displayWorktopTopZ(top, room.modules, room.moduleStyles));
  for (const module of room.modules) {
    const outline = modulePlanOutline(module);
    if (module.hidden || !points.every(point => pointInPolygon(point, outline)) ||
        tops.some(top => worktopReplacesAutomaticTop(top, module))) continue;
    const style = room.moduleStyles?.find(style => style.moduleId === module.id);
    const automatic = automaticWorktopWithCutout(module, style);
    if (automatic) {
      if (plumbingMountsOnTop(id, points, automatic)) heights.push(automatic.topZ);
    } else if (id === countertopMixerId) {
      const stack = resolveCabinetStack(module, style);
      if (stack.countertopMm > 0) heights.push(stack.carcassTopMm + stack.countertopMm);
    }
  }
  // Let the designer resolve vertically stacked, ambiguous supports.
  const distinct = [...new Set(heights)];
  return distinct.length === 1 ? distinct[0] : undefined;
}

/** Keep objects seated on a single moved slab, not objects manually offset above it. */
export function worktopMountedDecorElevations(room: Space, tops: Worktop[]): Map<string, number> {
  const changed = new Map<string, number>();
  for (const item of room.decor ?? []) {
    const id = item.catalogItemId;
    const appliance = countertopAppliance.test(id) || collectionById.get(id)?.key === 'induction';
    const mount = studioPropById.get(id)?.mount ?? collectionById.get(id)?.mount;
    if (!appliance && mount !== 'surface' && !/^built-in:decor:(acc-|plant-tabletop|lt-table)/.test(id)) continue;
    if (id === curtainId || id === venetianBlindId) continue;
    const plumbing = id === insetSinkId || id === countertopMixerId ? plumbingSupportPoints(item) : undefined;
    const onSurface = (top: Worktop) => plumbing
      ? plumbingMountsOnTop(id, plumbing, top)
      : !top.hidden && pointInPolygon(item.position, top.polygon) &&
      (appliance || !(top.cutouts ?? []).some(hole => pointInPolygon(item.position, hole)));
    const supports = (room.worktops ?? []).filter(top => onSurface(top) &&
      Math.abs(displayWorktopTopZ(top, room.modules, room.moduleStyles) - item.z) <= .5);
    if (supports.length !== 1) continue;
    const next = tops.find(top => top.id === supports[0]!.id);
    if (next && onSurface(next) && next.topZ !== supports[0]!.topZ) changed.set(item.id, next.topZ);
  }
  return changed;
}

export function snapshotFurnitureModel(item: CatalogItem): DecorInstance['catalogModel'] {
  if (!item.decorKind) return undefined;
  return { name: item.name, decorKind: item.decorKind,
    ...(item.category && {category: item.category}), ...(item.skuCode && {skuCode: item.skuCode}),
    ...(item.supplierVariants && {variants: item.supplierVariants}),
    ...(item.decorKind === 'sofa' && item.supplierSupportGrid && { supplierSupportGrid: item.supplierSupportGrid }),
    ...(item.modelUrl && FurnitureModelUrlSchema.safeParse(item.modelUrl).success && { modelUrl: item.modelUrl }),
    defaultWidth: item.defaultWidth, defaultDepth: item.defaultDepth, defaultHeight: item.defaultHeight };
}

export function ceilingDecorElevation(room: Space, item: DecorInstance): number | undefined {
  const id = item.catalogItemId;
  const mount = studioPropById.get(id)?.mount ?? collectionById.get(id)?.mount;
  if (mount !== 'ceiling' && !/^built-in:decor:lt-(chandelier|pendant)/.test(id)) return;
  const fit = furnitureModelFit(item);
  if (!fit) return;
  const elevation = ceilingFixtureHeightAt(room, item.position) - fit.height - (fit.bottom - item.z);
  if (elevation >= 0) return elevation;
}

export function pendantCableExtensionToCeiling(room: Space, item: DecorInstance): number | undefined {
  if (!supportsPendantCableExtension(item)) return;
  const nominalElevation = ceilingDecorElevation(room, { ...item, pendantCableExtensionMm: undefined });
  if (nominalElevation === undefined) return;
  const extension = nominalElevation - item.z;
  if (extension >= 0 && extension <= 10000) return extension;
}

export function canRestOnSurface(item: DecorInstance): boolean {
  const id = item.catalogItemId;
  if (id === insetSinkId || id === countertopMixerId || id === curtainId || id === venetianBlindId) return false;
  const mount = studioPropById.get(id)?.mount ?? collectionById.get(id)?.mount;
  return mount ? mount === 'surface' : /^built-in:decor:(acc-|plant-tabletop|lt-table)/.test(id);
}

/** Return cabinet bottom and shelf elevations with room for the accessory. */
export function cabinetShelfSupports(room: Space, item: DecorInstance) {
  const fit = canRestOnSurface(item) && furnitureModelFit(item);
  if (!fit) return [];
  return room.modules.flatMap(module => {
    if (module.hidden || module.excludedFromProduction || !pointInPolygon(item.position, modulePlanOutline(module))) return [];
    const style = room.moduleStyles?.find(value => value.moduleId === module.id);
    const center = modulePlanCenter(module);
    const angle = (module.orientation ?? 0) * Math.PI / 180;
    // Furniture yaw turns in the opposite direction to cabinet plan rotation.
    const relative = item.orientation * Math.PI / 180 + angle;
    const dx = item.position.x - center.x, dz = item.position.y - center.y;
    const localX = dx * Math.cos(angle) + dz * Math.sin(angle);
    const localZ = -dx * Math.sin(angle) + dz * Math.cos(angle);
    const footprintWidth = Math.abs(Math.cos(relative)) * fit.width + Math.abs(Math.sin(relative)) * fit.depth;
    const footprintDepth = Math.abs(Math.sin(relative)) * fit.width + Math.abs(Math.cos(relative)) * fit.depth;
    const centerY = moduleCarcassCenterYMm(module, style);
    if (module.type === 'massing' || module.importMeshGeometry) return [];
    const carcass = panelsOf(module, undefined, { style });
    const inserts = (room.wardrobeInternals ?? []).flatMap(insert => {
      if (insert.moduleId !== module.id) return [];
      const board = wardrobeBoard(module, insert, style);
      if (!board) return [];
      return [{
        ...board,
        id: insert.id,
        name: insert.clearGlassShelf ? 'Glass shelf' : insert.kind === 'horizontal-partition' ? 'Horizontal partition' : 'Shelf',
        role: insert.kind === 'vertical-divider' ? 'divider' : 'shelf',
      }];
    });
    const panels = [...carcass, ...inserts];
    return panels.flatMap(shelf => {
      const [x, y, z] = shelf.origin;
      const [width, height, depth] = shelf.boxSize;
      if ((shelf.role !== 'shelf' && shelf.role !== 'bottom') || Math.abs(localX - x) + footprintWidth / 2 > width / 2 ||
          Math.abs(localZ - z) + footprintDepth / 2 > depth / 2) return [];
      const shelfTop = y + height / 2;
      const intersects = panels.some(board => {
        const [bx, by, bz] = board.origin;
        const [bw, bh, bd] = board.boxSize;
        return Math.abs(localX - bx) < (footprintWidth + bw) / 2 &&
          Math.abs(localZ - bz) < (footprintDepth + bd) / 2 &&
          by + bh / 2 > shelfTop + .001 && by - bh / 2 < shelfTop + fit.height - .001;
      });
      return intersects ? [] : [{ id: shelf.id, moduleId: module.id, name: shelf.name, z: centerY + shelfTop }];
    });
  }).sort((a, b) => a.z - b.z);
}

const cloudSofaBearingUrls = new Set([
  '/furniture/studio-sofa-cloud.glb',
  '/furniture/studio-sofa-cloud-brown-leather.glb',
  '/furniture/studio-sofa-cloud-scanned-linen.glb',
]);

function rugBearingOutline(item: DecorInstance) {
  const url = furnitureModelUrl(item);
  if (!url || !cloudSofaBearingUrls.has(url)) return catalogFurnitureOutline(item);
  const size = furnitureModelFit(item);
  if (!size) return [];

  // The three Cloud sofa finishes share a recessed plinth. Its measured
  // floor contact fits inside this normalized envelope.
  const corners = [
    [-.392, -.322], [.392, -.322], [.392, .380], [-.392, .380],
  ] as const;
  const yaw = item.orientation * Math.PI / 180;
  const cos = Math.cos(yaw), sin = Math.sin(yaw);
  return corners.map(([u, v]) => {
    const x = u * size.width, y = v * size.depth;
    return {
      x: item.position.x + cos * x + sin * y,
      y: item.position.y + cos * y - sin * x,
    };
  });
}

export function rugSupportElevation(room: Space, item: DecorInstance): number | undefined {
  const kind = placedFurnitureModel(item)?.decorKind;
  if (kind !== 'sofa' && kind !== 'chair' && kind !== 'dining' && kind !== 'bed') return;
  const outline = rugBearingOutline(item);
  if (outline.length < 3) return;

  const elevations = (room.decor ?? []).flatMap(rug => {
    if (!rug.catalogItemId.startsWith('built-in:decor:rug-') || rug.catalogModel?.modelUrl) return [];
    const pile = catalogFurnitureParts(rug).find(part => part.finish?.startsWith('rug-') && part.finish !== 'rug-binding');
    if (!pile) return [];
    const [cx, cy, cz] = pile.center;
    const [width, height, depth] = pile.size;
    const halfWidth = width / 2 - (pile.cornerRadiusMm ?? 0);
    const halfDepth = depth / 2 - (pile.cornerRadiusMm ?? 0);
    if (halfWidth <= 0 || halfDepth <= 0) return [];
    const cos = Math.cos(pile.yaw), sin = Math.sin(pile.yaw);
    const supported = outline.every(point => {
      const dx = point.x - cx, dz = point.y - cz;
      const x = (dx * cos - dz * sin) / halfWidth;
      const z = (dx * sin + dz * cos) / halfDepth;
      return pile.shape === 'cylinder' ? x * x + z * z <= 1 : Math.abs(x) <= 1 && Math.abs(z) <= 1;
    });
    return supported ? [cy + height / 2] : [];
  });
  return elevations.length ? Math.max(...elevations) : undefined;
}

export function surfaceAccessoryElevation(room: Space, item: DecorInstance): number | undefined {
  if (!canRestOnSurface(item)) return;
  const point = item.position;
  const bedding = beddingAccessoryElevation(item, room.decor ?? []);
  if (bedding !== undefined) return bedding;

  const hasStockAtPoint = (top: Worktop) => pointInPolygon(point, top.polygon) &&
    !(top.cutouts ?? []).some(hole => pointInPolygon(point, hole));
  const tops = (room.worktops ?? []).filter(top => !top.hidden);
  const heights = tops.filter(hasStockAtPoint).map(top => displayWorktopTopZ(top, room.modules, room.moduleStyles));
  for (const module of room.modules) {
    if (module.hidden || module.excludedFromProduction || !pointInPolygon(point, modulePlanOutline(module)) ||
        tops.some(top => worktopReplacesAutomaticTop(top, module))) continue;
    const style = room.moduleStyles?.find(value => value.moduleId === module.id);
    const automatic = automaticWorktopForDisplay(module, style);
    if (automatic) {
      if (hasStockAtPoint(automatic)) heights.push(automatic.topZ);
    } else {
      const stack = resolveCabinetStack(module, style);
      if (stack.countertopMm > 0) heights.push(stack.carcassTopMm + stack.countertopMm);
      else if (module.type === 'base' || module.type === 'open' || module.type === 'corner') {
        const center = modulePlanCenter(module);
        const angle = (module.orientation ?? 0) * Math.PI / 180;
        const dx = point.x - center.x, dz = point.y - center.y;
        const localX = dx * Math.cos(angle) + dz * Math.sin(angle);
        const localZ = -dx * Math.sin(angle) + dz * Math.cos(angle);
        const centerY = moduleCarcassCenterYMm(module, style);
        for (const panel of panelsOf(module, undefined, { style })) {
          if (panel.role !== 'top') continue;
          const [x, y, z] = panel.origin;
          const [width, height, depth] = panel.boxSize;
          if (Math.abs(localX - x) <= width / 2 && Math.abs(localZ - z) <= depth / 2) {
            heights.push(centerY + y + height / 2);
          }
        }
      }
    }
  }

  for (const support of room.decor ?? []) {
    if (support.id === item.id) continue;
    if (/^built-in:decor:studio-(?:bed|sofa)-/.test(support.catalogItemId) && !support.catalogModel?.modelUrl) {
      const surface = residentialSupportHeight(support, point.x, point.y);
      if (surface !== undefined) heights.push(surface);
      continue;
    }
    const seat = sofaSurfaceHeight(support, point.x, point.y);
    if (seat !== undefined) {
      heights.push(seat);
      continue;
    }
    if (furnitureModelUrl(support) === '/furniture/draped-table.glb') {
      const model = placedFurnitureModel(support)!;
      const angle = support.orientation * Math.PI / 180;
      const dx = point.x - support.position.x, dz = point.y - support.position.y;
      const cos = Math.cos(angle), sin = Math.sin(angle);
      // Measured tabletop under the bundled cloth. Its outer overhang cannot support a prop.
      if (Math.abs(dx * cos - dz * sin) < model.defaultWidth * support.scale * (support.sizeFactors?.width ?? 1) * .45 &&
          Math.abs(dx * sin + dz * cos) < model.defaultDepth * support.scale * (support.sizeFactors?.depth ?? 1) * .4) {
        heights.push(support.z + .9283 * model.defaultHeight * support.scale * (support.sizeFactors?.height ?? 1));
      }
      continue;
    }
    const kind = placedFurnitureModel(support)?.decorKind;
    if (kind !== 'dining' && kind !== 'sofa' && kind !== 'bed' && kind !== 'chair') continue;
    // The bundled table's catalog bounds include the legs. Its flat top occupies 85% of that span.
    const topRadius = furnitureModelUrl(support) === '/furniture/studio-coffee-table-round-01.glb' ? .85 : 1;
    for (const part of catalogFurnitureParts(support)) {
      const [x, y, z] = part.center, [w, h, d] = part.size;
      const dx = point.x - x, dz = point.y - z;
      const cos = Math.cos(part.yaw), sin = Math.sin(part.yaw);
      const localX = (dx * cos - dz * sin) / (w / 2);
      const localZ = (dx * sin + dz * cos) / (d / 2);
      const supported = part.shape === 'cylinder'
        ? localX * localX + localZ * localZ <= topRadius * topRadius
        : Math.abs(localX) <= 1 && Math.abs(localZ) <= 1;
      if (supported) heights.push(y + h / 2);
    }
  }
  if (!heights.length) return;
  // Draped meshes hang below their supporting surface.
  const drape = /:acc-(throw|quilt)$/.test(item.catalogItemId)
    ? (placedFurnitureModel(item)?.defaultHeight ?? 0) * .78 : 0;
  return Math.max(0, Math.max(...heights) - drape);
}

function nearbyDecorWall(room: Space, point: Point2D, fit: { width: number; depth: number; height: number; bottom: number },
  ceilingDrop: number, maximumDistance: number) {
  const ring = roomPolygon(room);
  let nearest = maximumDistance;
  let placement: Pick<DecorInstance, 'position' | 'orientation'> | undefined;
  const half = fit.width / 2;
  const top = fit.bottom + fit.height;
  const openings = [...(room.doors ?? []), ...(room.windows ?? [])];
  for (const wall of room.walls) {
    if (wall.hidden || wall.shape === 'arc' || !wall.start || !wall.end) continue;
    const dx = wall.end.x - wall.start.x, dy = wall.end.y - wall.start.y;
    const length = Math.hypot(dx, dy);
    if (length < fit.width || wall.height - ceilingDrop < top) continue;
    const ux = dx / length, uy = dy / length;
    const along = Math.max(half, Math.min(length - half, (point.x - wall.start.x) * ux + (point.y - wall.start.y) * uy));
    const cx = wall.start.x + ux * along, cy = wall.start.y + uy * along;
    const distance = Math.hypot(point.x - cx, point.y - cy);
    if (distance > nearest) continue;
    if (openings.some(opening => {
      const sill = 'sillHeight' in opening ? opening.sillHeight ?? 900 : 0;
      return opening.wallId === wall.id && !opening.hidden &&
        along + half > opening.position && along - half < opening.position + opening.width &&
        fit.bottom < sill + opening.height && top > sill;
    })) continue;
    const offset = (wall.thickness + fit.depth) / 2 + 1;
    const side = pointInPolygon({ x: cx - uy * offset, y: cy + ux * offset }, ring) ? 1 : -1;
    placement = {
      position: { x: cx - side * uy * offset, y: cy + side * ux * offset },
      orientation: Math.atan2(-side * uy, side * ux) * 180 / Math.PI,
    };
    nearest = distance;
  }
  return placement;
}

export function supportsArtworkWallFit(item: DecorInstance): boolean {
  return item.catalogItemId === vanityMirrorId ||
    (studioPropById.get(item.catalogItemId)?.mount === 'wall' && placedFurnitureModel(item)?.decorKind === 'art');
}

export function refitArtworkToWall(room: Space, item: DecorInstance) {
  if (!supportsArtworkWallFit(item)) return;
  const fit = furnitureModelFit(item);
  if (!fit) return;
  const placement = nearbyDecorWall(room, item.position, fit, 0, 900);
  if (!placement) return;

  const angle = placement.orientation * Math.PI / 180;
  const normal = { x: Math.sin(angle), y: Math.cos(angle) };
  const wallDepth = placement.position.x * normal.x + placement.position.y * normal.y - fit.depth / 2 - 1;
  let backingDepth = 0;
  for (const backing of room.decor ?? []) {
    if (backing.catalogItemId !== timberSlatPanelId) continue;
    if (Math.cos((backing.orientation - placement.orientation) * Math.PI / 180) < .99999) continue;
    const panel = furnitureModelFit(backing);
    if (!panel) continue;

    const front = backing.position.x * normal.x + backing.position.y * normal.y + panel.depth / 2;
    if (Math.abs(front - panel.depth - wallDepth) > 3) continue;
    const dx = backing.position.x - placement.position.x;
    const dy = backing.position.y - placement.position.y;
    const lateral = Math.abs(dx * normal.y - dy * normal.x);
    if (lateral >= (panel.width + fit.width) / 2 ||
        panel.bottom >= fit.bottom + fit.height || panel.bottom + panel.height <= fit.bottom) continue;
    // Avoid fitting the frame across an exposed edge of the backing.
    if (lateral + fit.width / 2 > panel.width / 2 ||
        panel.bottom > fit.bottom || panel.bottom + panel.height < fit.bottom + fit.height) return;
    backingDepth = Math.max(backingDepth, front - wallDepth);
  }
  placement.position.x += normal.x * backingDepth;
  placement.position.y += normal.y * backingDepth;
  return placement;
}

/** Catalogue quick-add may use the selected cabinet. Canvas clicks and drops use their actual plan point. */
export function placeCatalogDecor(item: CatalogItem, room: Space, point: Point2D, id: string, selectedModuleId?: string | null): DecorInstance {
  const catalogItemId = item.id ?? `built-in:decor:${item.name}`;
  const instance: DecorInstance = { id, catalogItemId, position: point, z: 0, orientation: 0, scale: 1,
    ...(item.decorKind && { catalogModel: snapshotFurnitureModel(item) }),
    ...(roundedSofaModelUrl(catalogItemId) && { sofaArmShape: 'rounded' }),
    drawingPrefix: item.decorKind && item.decorKind !== 'appliance' ? 'FF' : 'AP' };
  instance.orientation = diningChairOrientation(room, instance) ?? 0;
  if (catalogItemId === insetSinkId || catalogItemId === countertopMixerId) {
    instance.z = worktopPlumbingElevation(room, instance) ?? 0;
    return instance;
  }
  const mount = studioPropById.get(catalogItemId)?.mount ?? collectionById.get(catalogItemId)?.mount;
  if (collectionById.get(catalogItemId)?.key === 'strip') {
    const host = room.modules.find(mod => mod.type === 'wall' && !mod.hidden &&
      (selectedModuleId ? mod.id === selectedModuleId : pointInPolygon(point,modulePlanOutline(mod))));
    instance.z = Math.max(0,(host?.mountBottomMm ?? 1400)-item.defaultHeight);
    if(host) {
      instance.position = modulePlanCenter(host);
      instance.orientation = -(host.orientation ?? 0);
    }
    return instance;
  }
  const isVanityMirror = catalogItemId === vanityMirrorId;
  const isShowerColumn = catalogItemId === 'built-in:decor:bath-shower-column';
  const isSlatPanel = catalogItemId === timberSlatPanelId;
  if (isVanityMirror || isShowerColumn || isSlatPanel || mount === 'wall') {
    // The column's catalogue height already includes the clearance under its valve.
    const base = isShowerColumn || isSlatPanel ? 0 : isVanityMirror ? 1100 : Math.max(0, 1500 - item.defaultHeight / 2);
    const ceilingDrop = isSlatPanel && room.falseCeiling?.enabled ? room.falseCeiling.dropMm : 0;
    if (isVanityMirror) instance.z = base;
    const placement = nearbyDecorWall(room, point, {
      width: item.defaultWidth, depth: item.defaultDepth, height: item.defaultHeight, bottom: base,
    }, ceilingDrop, isShowerColumn ? Infinity : 900);
    if (placement) Object.assign(instance, placement, { z: base });
    return instance;
  }
  // Keep the whole folded stack on the mattress when the drop lands beside the headboard.
  if (catalogItemId === 'built-in:decor:acc-blanket-folded' || catalogItemId === 'built-in:decor:studio-quilt-stack') {
    for (const bed of room.decor ?? []) {
      const model = placedFurnitureModel(bed);
      if (model?.decorKind !== 'bed' || /:(bed-headboard|bed-bunk|bed-loft|bed-cot)$/.test(bed.catalogItemId)) continue;
      const a = bed.orientation * Math.PI / 180, cos = Math.cos(a), sin = Math.sin(a);
      const dx = point.x - bed.position.x, dz = point.y - bed.position.y;
      const x = dx * cos - dz * sin, z = dx * sin + dz * cos;
      const width = model.defaultWidth * bed.scale * (bed.sizeFactors?.width ?? 1);
      const depth = model.defaultDepth * bed.scale * (bed.sizeFactors?.depth ?? 1);
      if (Math.abs(x) > width / 2 || Math.abs(z) > depth / 2) continue;
      const side = (width * .96 - item.defaultWidth) / 2;
      const foot = (depth * .96 - item.defaultDepth) / 2;
      const head = Math.max(-foot, -depth / 2 + 80 * bed.scale * (bed.sizeFactors?.depth ?? 1) + item.defaultDepth / 2);
      if (side < 0 || head > foot) continue;
      const u = Math.max(-side, Math.min(side, x)), v = Math.max(head, Math.min(foot, z));
      point = { x: bed.position.x + u * cos + v * sin, y: bed.position.y - u * sin + v * cos };
      instance.position = point;
      instance.orientation = bed.orientation;
      break;
    }
  }
  if (catalogItemId === curtainId || catalogItemId === venetianBlindId) {
    return { ...instance, ...windowTreatmentPlacement(room, point, item, catalogItemId === venetianBlindId ? 'surface-blind' : 'curtain') };
  }
  if (mount === 'ceiling' || /^built-in:decor:lt-(chandelier|pendant)/.test(catalogItemId)) {
    const ceiling = room.walls.length ? Math.max(...room.walls.map(w => w.height)) : 2700;
    instance.z = Math.max(0, ceiling - (room.falseCeiling?.enabled ? room.falseCeiling.dropMm : 0) - item.defaultHeight);
    return instance;
  }
  if (canRestOnSurface(instance)) {
    instance.z = surfaceAccessoryElevation(room, instance) ?? 0;
    return instance;
  }
  if (!countertopAppliance.test(catalogItemId)) return instance;
  const tops = (room.worktops ?? []).filter(top => !top.hidden);
  const selected = room.modules.find(mod => mod.id === selectedModuleId && !mod.hidden);
  function supportAt(position: Point2D) {
    const mod = room.modules.find(candidate => !candidate.hidden &&
      resolveCabinetStack(candidate, room.moduleStyles?.find(s => s.moduleId === candidate.id)).countertopMm > 0 &&
      pointInPolygon(position, modulePlanOutline(candidate)));
    const orientation = -(mod?.orientation ?? 0);
    const surfaces = tops.filter(top => pointInPolygon(position, top.polygon));
    if (surfaces.length) return { position, orientation, z: Math.max(...surfaces.map(top => displayWorktopTopZ(top, room.modules, room.moduleStyles))) };
    if (!mod || tops.some(top => top.sourceModuleIds?.includes(mod.id) || pointInPolygon(modulePlanCenter(mod), top.polygon))) return;
    const stack = resolveCabinetStack(mod, room.moduleStyles?.find(s => s.moduleId === mod.id));
    return { position, orientation, z: stack.carcassTopMm + stack.countertopMm };
  }
  const support = (selected && supportAt(modulePlanCenter(selected))) ?? supportAt(point);
  return { ...instance, ...support };
}
