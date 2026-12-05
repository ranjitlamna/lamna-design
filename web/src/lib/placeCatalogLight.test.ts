import { describe, expect, it } from 'vitest';
import { LIGHTING_CATALOG, moduleCarcassCenterYMm, modulePlanPoint, panelsOf } from '@lamna/parametric';
import { LightFixtureSchema, type Module, type Space } from '@lamna/types';
import { catalogueLightAt, refreshTaskStripMounts, worktopTaskStrips } from './placeCatalogLight';

const cabinet: Module = {
  id: 'wall-unit', type: 'wall', x: 1000, y: 1500, orientation: 90, mountBottomMm: 1630,
  width: 500, depth: 350, height: 700, thick: 18, shelves: 1, drawers: 0, material: 'MR Plywood',
};
const room: Space = {
  id: 'kitchen', name: 'Kitchen', walls: [], doors: [], windows: [], modules: [cabinet],
};
const strip = { ...LIGHTING_CATALOG.find(row => row.style === 'under-cabinet-strip')!, lumens: 380, kelvin: 3000 };

describe('catalogue task strip placement', () => {
  it('retains the specified output and colour after edits and schema round-trip', () => {
    const light = catalogueLightAt(strip, { x: 0, y: 0 }, room);
    const saved = LightFixtureSchema.parse({ ...light, lumens: 650, kelvin: 4100 });
    expect(saved).toMatchObject({ lumens: 650, kelvin: 4100, catalogueRating: { lumens: 380, kelvin: 3000 } });
    expect(LightFixtureSchema.parse({ ...saved, catalogueRating: undefined }).catalogueRating).toBeUndefined();
  });
  it('aligns to the rotated cabinet bottom and fits the real panel width', () => {
    const point = modulePlanPoint(cabinet, 180, 220);
    const centre = modulePlanPoint(cabinet, 250, 220);
    const bottom = panelsOf(cabinet).find(panel => panel.role === 'bottom')!;
    const fixture = catalogueLightAt(strip, point, room);
    expect(fixture).toMatchObject({ ...centre, z: 1630, rotationDeg: 90, length: bottom.boxSize[0] - 10 });
  });

  it('uses a compiled shelf underside on an open cabinet and preserves free placement outside it', () => {
    const open = { ...cabinet, type: 'open' as const, height: 2400, mountBottomMm: undefined };
    const shelf = panelsOf(open).find(panel => panel.role === 'shelf')!;
    const z = moduleCarcassCenterYMm(open) + shelf.origin[1] - shelf.boxSize[1] / 2;
    const profile = { ...LIGHTING_CATALOG.find(row => row.style === 'shelf-strip')!, lumens: 520, kelvin: 4000 };
    const point = modulePlanPoint(open, 250, 175);
    expect(catalogueLightAt(profile, point, { ...room, modules: [open] })).toMatchObject({ z, rotationDeg: 90 });
    expect(catalogueLightAt(strip, { x: 0, y: 0 }, room)).toMatchObject({ x: 0, y: 0, z: 1450, length: 600 });
    expect(catalogueLightAt(strip, point, { ...room, modules: [{ ...cabinet, hidden: true }] }))
      .toMatchObject({ ...point, z: 1450, length: 600 });
  });

  it('round-trips an attachment, fits a resized cabinet, and frees it if the panel is removed', () => {
    const light = LightFixtureSchema.parse(catalogueLightAt(strip, modulePlanPoint(cabinet, 250, 170), room));
    expect(light.panelMount).toMatchObject({ moduleId: cabinet.id, nominalLength: 600 });
    const moved = { ...cabinet, x: 1400, y: 875, orientation: -90, width: 800, mountBottomMm: 1525 };
    const attachment = { ...room, modules: [moved], lights: [light] };
    const [updated] = refreshTaskStripMounts(attachment, cabinet.id)!;
    expect(updated).toMatchObject({ ...modulePlanPoint(moved, 400, 170), z: 1525, rotationDeg: -90,
      length: 600, panelMount: light.panelMount, lumens: light.lumens });
    const [released] = refreshTaskStripMounts({ ...attachment, modules: [], lights: [updated!] }, cabinet.id)!;
    expect(released).toEqual({ ...updated, panelMount: undefined });
  });
});

describe('worktop task strips', () => {
  const base: Module = { ...cabinet, id: 'base', type: 'base', depth: 580, mountBottomMm: undefined };
  const kitchen = { ...room, modules: [cabinet, base] };

  it('places a real dimmable fixture on the rotated wall cabinet above its automatic worktop', () => {
    const [fixture] = worktopTaskStrips(kitchen, 200);
    expect(fixture).toMatchObject({ style: 'under-cabinet-strip', on: true,
      ...modulePlanPoint(cabinet, 250, 175), z: 1630, rotationDeg: 90, lumens: 200,
      catalogueRating: { lumens: 380, kelvin: 3000 }, panelMount: { moduleId: 'wall-unit' } });
    expect(worktopTaskStrips({ ...kitchen, lights: [fixture!] }, 200)).toEqual([]);
    expect(worktopTaskStrips(room, 200)).toEqual([]);
  });

  it('skips covered automatic tops and the holes in an authored slab', () => {
    const outline = (inset: number) => [
      modulePlanPoint(cabinet, inset, inset), modulePlanPoint(cabinet, 500 - inset, inset),
      modulePlanPoint(cabinet, 500 - inset, 350 - inset), modulePlanPoint(cabinet, inset, 350 - inset),
    ];
    const top = { id: 'desk', polygon: outline(0), sourceModuleIds: [base.id],
      topZ: 900, thickness: 40, overhang: 0, material: 'Grey Quartz', edgeProfile: 'square' as const };
    expect(worktopTaskStrips({ ...kitchen, worktops: [top] }, 200)).toHaveLength(1);
    expect(worktopTaskStrips({ ...kitchen, worktops: [{ ...top, cutouts: [outline(60)] }] }, 200)).toEqual([]);
  });
});
