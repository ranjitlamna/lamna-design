import type { CatalogItem, LightFixture, Module, Point2D, Space } from '@lamna/types';
import {
  architecturalLightGeometry, automaticWorktopWithCutout, ceilingFixtureHeightAt, displayWorktopTopZ, LIGHTING_CATALOG,
  moduleCarcassCenterYMm, modulePlanCenter, modulePlanOutline, panelsOf, pointInPolygon,
  resolveCabinetStack, supportsWorktop, wallMounted, worktopReplacesAutomaticTop, type PanelSolid,
} from '@lamna/parametric';
import { newId } from './ids';

const margin = 5;

export function catalogueLightAt(ph: NonNullable<CatalogItem['photometrics']>, point: Point2D, room?: Space): LightFixture {
  const ceilingHeight = ph.style && room ? ceilingFixtureHeightAt(room, point) : undefined;
  const mounting = room && taskStripMount(ph, point, room);
  return {
    id: newId('light'), kind: ph.kind, ...point, z: ph.mountZ ?? ceilingHeight ?? 2400,
    style: ph.style, length: ph.length,
    lumens: ph.lumens, kelvin: ph.kelvin, beamDeg: ph.beamDeg,
    ...(ph.lumens != null && ph.kelvin != null && { catalogueRating: { lumens: ph.lumens, kelvin: ph.kelvin } }),
    iesPreset: ph.iesPreset, iesUrl: ph.iesUrl, on: true,
    ...mounting,
  };
}

function cabinetFrame(room: Space, module: Module) {
  const style = room.moduleStyles?.find(item => item.moduleId === module.id);
  const center = modulePlanCenter(module);
  const height = moduleCarcassCenterYMm(module, style);
  const rotationDeg = module.orientation ?? 0;
  const angle = rotationDeg * Math.PI / 180;
  return { center, height, rotationDeg, cos: Math.cos(angle), sin: Math.sin(angle),
    panels: panelsOf(module, undefined, { style }), suspended: wallMounted(module) };
}

function mountOnPanel(frame: ReturnType<typeof cabinetFrame>, panel: PanelSolid,
  housing: NonNullable<ReturnType<typeof architecturalLightGeometry>>, u: number, v: number) {
  const [cx, cy, cz] = panel.origin;
  const [width, thickness, depth] = panel.boxSize;
  const z = frame.height + cy - thickness / 2;
  if (!panel.thicknessAxis[1] || panel.shape?.kind === 'contour' || panel.shape?.holesMm?.length ||
      z < housing.height || width < housing.depth + 2 * margin || depth < housing.depth + 2 * margin) return;
  const length = Math.min(housing.width, width - 2 * margin);
  const halfWidth = (width - length) / 2 - margin;
  const halfDepth = (depth - housing.depth) / 2 - margin;
  const x = cx + Math.max(-halfWidth, Math.min(halfWidth, (u - .5) * width));
  const y = cz + Math.max(-halfDepth, Math.min(halfDepth, (v - .5) * depth));
  return {
    x: frame.center.x + x * frame.cos - y * frame.sin,
    y: frame.center.y + x * frame.sin + y * frame.cos,
    z, length, rotationDeg: frame.rotationDeg,
    u: .5 + (x - cx) / width, v: .5 + (y - cz) / depth,
  };
}

function taskStripMount(ph: NonNullable<CatalogItem['photometrics']>, point: Point2D, room: Space) {
  if (ph.style !== 'under-cabinet-strip' && ph.style !== 'shelf-strip') return;
  const housing = architecturalLightGeometry(ph)!;
  const candidates = room.modules.flatMap(module => {
    if (module.hidden || !pointInPolygon(point, modulePlanOutline(module))) return [];
    const frame = cabinetFrame(room, module);
    const dx = point.x - frame.center.x, dy = point.y - frame.center.y;
    const localX = dx * frame.cos + dy * frame.sin, localY = -dx * frame.sin + dy * frame.cos;
    return frame.panels.flatMap(panel => {
      if (!(frame.suspended && panel.role === 'bottom') && !(ph.style === 'shelf-strip' && panel.role === 'shelf')) return [];
      const u = .5 + (localX - panel.origin[0]) / panel.boxSize[0];
      const v = .5 + (localY - panel.origin[2]) / panel.boxSize[2];
      if (u < 0 || u > 1 || v < 0 || v > 1) return [];
      const placement = mountOnPanel(frame, panel, housing, u, v);
      if (!placement) return [];
      const { u: snappedU, v: snappedV, ...pose } = placement;
      return [{
        ...pose, distance: Math.abs(pose.z - (ph.mountZ ?? 1500)),
        panelMount: { moduleId: module.id, panelId: panel.id, u: snappedU, v: snappedV, nominalLength: housing.width },
      }];
    });
  });
  const best = candidates.sort((a, b) => a.distance - b.distance)[0];
  if (!best) return;
  const { distance: _distance, ...mount } = best;
  return mount;
}

const worktopStrip = LIGHTING_CATALOG.find(row => row.style === 'under-cabinet-strip')!;

/** Offer task lights only where a cabinet underside and solid work surface meet in plan. */
export function worktopTaskStrips(room: Space, lumens: number): LightFixture[] {
  const tops = (room.worktops ?? []).filter(top => !top.hidden && top.polygon.length >= 3);
  const automatic = room.modules.filter(module => supportsWorktop(module) &&
    !tops.some(top => worktopReplacesAutomaticTop(top, module))).map(module => {
    const style = room.moduleStyles?.find(entry => entry.moduleId === module.id);
    const stack = resolveCabinetStack(module, style);
    return { polygon: modulePlanOutline(module), height: stack.carcassTopMm + stack.countertopMm,
      cutouts: automaticWorktopWithCutout(module, style)?.cutouts };
  });
  const authored = tops.map(top => ({
    polygon: top.polygon,
    cutouts: top.cutouts,
    height: displayWorktopTopZ(top, room.modules, room.moduleStyles),
  }));
  return room.modules.flatMap(module => {
    if (module.hidden || !wallMounted(module)) return [];
    const host = { ...room, modules: [module] };
    const fixture = catalogueLightAt({ ...worktopStrip, lumens: worktopStrip.lumens ?? 380,
      kelvin: worktopStrip.kelvin ?? 3000 }, modulePlanCenter(module), host);
    if (!fixture.panelMount || room.lights?.some(light =>
      light.panelMount?.moduleId === module.id && light.panelMount.panelId === fixture.panelMount?.panelId)) return [];
    const overWorktop = [...authored, ...automatic].some(surface =>
      surface.height + 100 < fixture.z && pointInPolygon(fixture, surface.polygon) &&
      !surface.cutouts?.some(hole => pointInPolygon(fixture, hole)));
    return overWorktop ? [{ ...fixture, lumens }] : [];
  });
}

export function refreshTaskStripMounts(room: Space, moduleId: string) {
  if (!room.lights?.some(light => light.panelMount?.moduleId === moduleId)) return room.lights;
  const module = room.modules.find(unit => unit.id === moduleId);
  const frame = module && cabinetFrame(room, module);
  return room.lights.map(light => {
    const mount = light.panelMount;
    if (mount?.moduleId !== moduleId) return light;
    const panel = frame?.panels.find(item => item.id === mount.panelId);
    const housing = architecturalLightGeometry({ ...light, length: mount.nominalLength });
    const fit = frame && panel && housing && mountOnPanel(frame, panel, housing, mount.u, mount.v);
    if (!fit) return { ...light, panelMount: undefined };
    const { x, y, z, length, rotationDeg } = fit;
    return { ...light, x, y, z, length, rotationDeg };
  });
}
