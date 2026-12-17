import { describe, expect, it } from 'vitest';
import { colorForMaterialName } from './materialAppearance.js';
import { matchFrontGrain, panelEdgeBandSurface, panelFinishKey, panelInnerFace, panelsOf, panelSolidToCutlistRow } from './panelsOf.js';
import { cabinetRoughnessMapRange, laminateSampleUv } from './materialAppearance.js';
import { roomFrontGrain } from './roomFrontGrain.js';
import { WardrobeInternalSchema, WorktopSchema, type Module, type WardrobeInternal } from '@lamna/types';
import { cabinetPullParts, looseRecordToModule, moduleToBlenderBoxes } from './blenderSceneBoxes.js';
import { customBodyCornerUvMetres, groovedMassingProfile, linkedMassingWorktop, meshCornerNormals, projectMassingWorktopFinish } from './customBodyMesh.js';

const base: Module = {
  id: 'm1',
  type: 'base',
  x: 0,
  y: 0,
  width: 600,
  height: 720,
  depth: 580,
  thick: 18,
  shelves: 1,
  drawers: 0,
  material: 'White Laminate',
};

describe('moduleToBlenderBoxes', () => {
  it.each(['base', 'massing'] as const)('exports the saved whole-module finish ID for %s', type => {
    const module = looseRecordToModule({ ...base, type, material: 'Imported stone', localMaterialId: 'stone-local' });
    const parts = moduleToBlenderBoxes(module).filter(part => part.materialName === module.material);
    expect(parts.length).toBeGreaterThan(0);
    expect(parts.every(part => part.localMaterialId === 'stone-local')).toBe(true);
    if (type === 'massing') expect(parts[0]!.geometry?.cornerUvMetres?.length).toBeGreaterThan(0);
    expect(looseRecordToModule({ ...base, localMaterialId: '' }).localMaterialId).toBeUndefined();
  });
  it('places saved hanging hardware inside a rotated wardrobe opening', () => {
    const unit = { ...base, width: 740, height: 2280, depth: 620, orientation: 90 };
    const rod: WardrobeInternal = { id: 'rail-1', moduleId: unit.id, kind: 'hanger-rod', anchor: 'shutter',
      u: 0, v: 0, width: 740, height: 2000, rodHeightFromBottomMm: 1400, rodDiameterMm: 30 };
    const rails = (inserts: WardrobeInternal[]) =>
      moduleToBlenderBoxes(unit, { doorStyle: 'open' }, true, inserts).filter(box => box.wardrobeRail);
    expect(rails([])).toHaveLength(0);
    const [box] = rails([rod]);
    expect(box).toMatchObject({ width: 703, height: 30, depth: 30, rotation: 90, metallic: .72 });
    expect(box!.y).toBeGreaterThan(1400);
    expect(box!.y).toBeLessThan(1600);
    expect(rails([{ ...rod, kind: 'clothing-rail' }])).toEqual([box]);
    const brass = WardrobeInternalSchema.parse({ ...rod, railFinish: 'satin-brass' });
    expect(rails([brass])).toEqual([{ ...box!, materialName: 'satin-brass',
      color: '#d9b77a', roughness: .32, metallic: 1 }]);
    const coated = WardrobeInternalSchema.parse({ ...rod, kind: 'clothing-rail', railFinish: 'matte-black' });
    expect(rails([coated])).toEqual([{ ...box!, materialName: 'matte-black',
      color: '#242326', roughness: .45, metallic: 0 }]);
  });
  it('honours dedicated skirting stock with an inherited cabinet liner', () => {
    const inner = { id: 7, name: 'Alimo 8080 SF' };
    const unit: Module = {
      ...base,
      materialRule: { roomCategory: 'kitchen', unitType: 'base', carcassCore: 'MR Plywood', shutterCore: 'HDHMR',
        inner, edgeBandCode: 'IN', hingeSku: '' },
      skirtingSpec: { material: 'Black plinth' },
    };
    const skirts = panelsOf(unit).filter(panel => panel.name.includes('Skirting'));
    expect(skirts).toHaveLength(4);
    expect(skirts.every(panel => panel.material === 'Black plinth' && !panel.panelMaterials?.inner)).toBe(true);
    expect(moduleToBlenderBoxes(unit).filter(box => box.materialName === 'Black plinth')).toHaveLength(4);
    const oldProof = moduleToBlenderBoxes(unit, undefined, true, [], false, true, true);
    expect(oldProof.some(box => box.materialName === 'Black plinth')).toBe(false);
    expect(panelsOf(unit).find(panel => panel.role === 'side-L')?.panelMaterials?.inner).toEqual(inner);

    const outer = { id: 150, name: 'Fine Touch 701 SF' };
    const overridden = { ...unit, panelMaterials: { [panelFinishKey(skirts[0]!)]: { outer } } };
    expect(moduleToBlenderBoxes(overridden)).toContainEqual(expect.objectContaining({
      materialName: outer.name, laminateMasterId: outer.id,
    }));
    const inherited = panelsOf({ ...unit, skirtingSpec: undefined }).filter(panel => panel.name.includes('Skirting'));
    expect(inherited.every(panel => panel.material === inner.name)).toBe(true);
  });

  it('carries a whole-unit or face laminate without replacing explicit finishes or the core', () => {
    const oak = { id: 150, name: 'Fine Touch 701 SF' };
    const walnut = { id: 3, name: 'Merino 14540 SF' };
    const side = panelsOf(base).find(panel => panel.role === 'side-L')!;
    const right = panelsOf(base).find(panel => panel.role === 'side-R')!;
    const coat = { ...base, material: oak.name, outerLaminate: oak,
      faceFinish: { left: walnut.name }, faceLaminate: { left: walnut },
      panelMaterials: { [panelFinishKey(right)]: { core: 'MR Plywood', outer: null } } };
    const matching = panelsOf(coat);
    expect(matching.find(panel => panel.id === side.id)?.panelMaterials?.outer).toEqual(walnut);
    expect(matching.find(panel => panel.id === right.id)?.panelMaterials).toMatchObject({ core: 'MR Plywood', outer: null });
    const exported = moduleToBlenderBoxes(looseRecordToModule(JSON.parse(JSON.stringify(coat))));
    expect(exported).toEqual(expect.arrayContaining([
      expect.objectContaining({ materialName: walnut.name, laminateMasterId: walnut.id }),
      expect.objectContaining({ materialName: oak.name, laminateMasterId: oak.id }),
    ]));
    const inner = { id: 7, name: 'Alimo 8080 SF' };
    const withRule = looseRecordToModule({ ...coat, materialRule: {
      carcassCore: 'MR Plywood', shutterCore: 'HDHMR', inner, edgeBandCode: 'IN',
    } });
    expect(panelsOf(withRule).find(panel => panel.id === side.id)?.panelMaterials)
      .toMatchObject({ outer: walnut, core: 'MR Plywood', inner, edgeBandCode: 'IN' });
    expect(moduleToBlenderBoxes({ ...coat, material: 'White Laminate', faceFinish: { left: 'White Laminate' } })
      .every(panel => panel.laminateMasterId === undefined)).toBe(true);
  });

  it('renders the built-in Shaker recess at the authored door datum in both profiles', () => {
    const unit = { ...base, orientation: 90 };
    const style = { doorStyle: 'shaker' as const, toeKick: { enabled: false } };
    const slab = moduleToBlenderBoxes(unit, { ...style, doorStyle: 'slab' });
    const rendered = moduleToBlenderBoxes(unit, style);
    const candidate = moduleToBlenderBoxes(unit, style, true, [], true);
    const door = rendered.find(box => box.cabinetFront)!;
    const { shutterRoutes, ...dimensions } = door;
    expect(dimensions).toEqual(slab.find(box => box.cabinetFront));
    expect(shutterRoutes).toHaveLength(1);
    const back = Math.min(...shutterRoutes![0]!.vertices.map(point => point[2]));
    expect((.5 - back) * door.depth).toBeCloseTo(5);
    expect(rendered.filter(box => !box.cabinetFront)).toEqual(slab.filter(box => !box.cabinetFront));
    expect(candidate.find(box => box.cabinetFront)).toEqual(door);
  });
  it('renders a saved clear shelf without replacing its supports or changing its dimensions', () => {
    const stock = moduleToBlenderBoxes(base);
    const glazed = moduleToBlenderBoxes(looseRecordToModule({ ...base, clearGlassShelves: true }));
    const shelfIndex = glazed.findIndex(box => box.cabinetGlass);
    const { x, y, z, width, depth, height } = stock[shelfIndex]!;
    expect(glazed[shelfIndex]).toMatchObject({ x, y, z, width, depth, height,
      cabinetGlass: true, cabinetGlassThicknessMm: height, materialName: 'Clear cabinet glass' });
    expect(glazed.filter((_, i) => i !== shelfIndex)).toEqual(stock.filter((_, i) => i !== shelfIndex));
  });
  it('exports clear glass for an individual adjustable shelf without changing its supports', () => {
    const shelf: WardrobeInternal = { id: 'adjustable-shelf', moduleId: base.id,
      kind: 'horizontal-partition', anchor: 'shutter', u: 20, v: 180, width: 480, height: 18,
      boardThicknessMm: 18, boardDepthMm: 380, insertMaterial: 'Natural Oak' };
    const divider: WardrobeInternal = { ...shelf, id: 'divider', kind: 'vertical-divider', height: 160 };
    const solid = moduleToBlenderBoxes(base, undefined, true, [shelf, divider]);
    const savedShelf = WardrobeInternalSchema.parse({ ...shelf, clearGlassShelf: true });
    const glazed = moduleToBlenderBoxes(base, undefined, true, [savedShelf, { ...divider, clearGlassShelf: true }]);
    const index = glazed.findIndex(box => box.cabinetGlass);
    expect(index).toBeGreaterThan(-1);
    const { x, y, z, width, height, depth } = solid[index]!;
    expect(glazed[index]).toMatchObject({ x, y, z, width, height, depth,
      materialName: 'Clear cabinet glass', cabinetGlass: true, cabinetGlassThicknessMm: 18 });
    expect(glazed.filter((_, i) => i !== index)).toEqual(solid.filter((_, i) => i !== index));
  });

  it('exports the requested stock radius for plain and routed opaque fronts', () => {
    const unit = looseRecordToModule({ ...base, frontEdgeRadiusMm: 6 });
    const slab = { doorStyle: 'slab' as const };
    const standard = moduleToBlenderBoxes(base, slab);
    const rounded = moduleToBlenderBoxes(unit, slab);
    expect(rounded.some(box => box.cabinetFront && box.cornerRadiusMm === 6)).toBe(true);
    expect(rounded).toEqual(standard.map(box => box.cabinetFront ? { ...box, cornerRadiusMm: 6 } : box));
    const shaker = { doorStyle: 'shaker' as const };
    const routed = moduleToBlenderBoxes(base, shaker);
    expect(routed.some(box => box.shutterRoutes?.length)).toBe(true);
    expect(moduleToBlenderBoxes(unit, shaker)).toEqual(
      routed.map(box => box.cabinetFront ? { ...box, cornerRadiusMm: 6 } : box));
    for (const doorStyle of ['glass', 'open'] as const) {
      expect(moduleToBlenderBoxes(unit, { doorStyle })).toEqual(moduleToBlenderBoxes(base, { doorStyle }));
    }
  });

  it('exports the raised preset without altering the front dimensions or pull mounts', () => {
    const unit = { ...base, orientation: 90 };
    const style = { doorStyle: 'raised' as const };
    const slab = moduleToBlenderBoxes(unit, { doorStyle: 'slab' }, true, [], true);
    const raised = moduleToBlenderBoxes(unit, style, true, [], true);
    const door = raised.find(box => box.cabinetFront)!;
    const { shutterRoutes, ...dimensions } = door;
    expect(dimensions).toEqual(slab.find(box => box.cabinetFront));
    expect(shutterRoutes).toHaveLength(1);
    expect(shutterRoutes?.[0]?.vertices).toHaveLength(16);
    expect(raised.filter(box => !box.cabinetFront)).toEqual(slab.filter(box => !box.cabinetFront));
    expect(moduleToBlenderBoxes(unit, style).find(box => box.cabinetFront)).toEqual(door);
  });
  it('exports clear glass on hinged shutters in both render profiles', () => {
    const unit = base;
    const style = { doorStyle: 'glass' as const };
    for (const photographic of [false, true]) {
      const rendered = moduleToBlenderBoxes(unit, style, true, [], photographic);
      expect(rendered.filter(box => box.cabinetGlass)).toEqual([
        expect.objectContaining({ materialName: 'Clear cabinet glass' }),
      ]);
      expect(rendered.some(box => box.cabinetFront)).toBe(false);
    }
  });

  it('fits a 5 mm pane and four frame members inside the rotated shutter datum', () => {
    const unit = { ...base, orientation: 90 };
    const style = { doorStyle: 'glass' as const, glassFrameWidthMm: 28, revealMm: 2 };
    const framelessStyle = { doorStyle: 'glass' as const, revealMm: style.revealMm };
    const frameless = moduleToBlenderBoxes(unit, framelessStyle, true, [], true);
    const rendered = moduleToBlenderBoxes(unit, style, true, [], true);
    const oldPane = frameless.find(box => box.cabinetGlass)!;
    const pane = rendered.find(box => box.cabinetGlass)!;
    expect(pane.width).toBeCloseTo(oldPane.width - 56 + .4);
    expect(pane.height).toBeCloseTo(oldPane.height - 56 + .4);
    expect(pane.z + pane.depth / 2).toBeCloseTo(oldPane.z + oldPane.depth / 2);
    expect(pane.depth).toBe(5);
    const rails = rendered.filter(box => box.materialName === 'Charcoal cabinet glazing frame');
    expect(rails).toHaveLength(4);
    expect(rails.every(box => box.depth === oldPane.depth && box.rotation === 90)).toBe(true);
    const hardware = rendered.filter(box => box.materialName === 'brushed-steel');
    expect(hardware).toHaveLength(3);
    for (const part of hardware) {
      expect(rails.some(rail => rail.width === 28 &&
        Math.abs(part.z + part.depth / 2 - rail.z - rail.depth / 2) < .001)).toBe(true);
    }
    expect(rendered.filter(box => !box.cabinetGlass && !rails.includes(box) && !hardware.includes(box)))
      .toEqual(frameless.filter(box => !box.cabinetGlass && box.materialName !== 'brushed-steel'));
    expect(panelsOf(unit, undefined, { style })).toEqual(panelsOf(unit, undefined, { style: { revealMm: style.revealMm } }));
    const glazingAndHardware = (boxes: typeof rendered) => boxes.filter(box =>
      box.cabinetGlass || ['Charcoal cabinet glazing frame', 'brushed-steel'].includes(box.materialName ?? ''));
    expect(glazingAndHardware(moduleToBlenderBoxes(unit, style))).toEqual(glazingAndHardware(rendered));
    const thicker = moduleToBlenderBoxes(unit, { ...style, glassThicknessMm: 8 }, true, [], true);
    expect(thicker.find(box => box.cabinetGlass)).toEqual({ ...pane, z: pane.z - 1.5, depth: 8 });
    expect(thicker.filter(box => !box.cabinetGlass)).toEqual(rendered.filter(box => !box.cabinetGlass));
    for (const glassStyle of [style, framelessStyle]) {
      const baseline = moduleToBlenderBoxes(unit, glassStyle);
      const polished = moduleToBlenderBoxes(unit, { ...glassStyle, glassRoughness: .005 });
      expect(polished).toEqual(baseline.map(part => part.cabinetGlass
        ? { ...part, cabinetGlassRoughness: .005 }
        : part));
    }
  });

  it('exports curved reeded glass within the same rotated frame without changing cutlist panels', () => {
    const unit = { ...base, orientation: 90 };
    const smooth = { doorStyle: 'glass' as const, glassFrameWidthMm: 24, revealMm: 2 };
    const reeded = { ...smooth, glassTexture: 'reeded' as const };
    const plainBoxes = moduleToBlenderBoxes(unit, smooth);
    const reededBoxes = moduleToBlenderBoxes(unit, reeded);
    const [plainPane] = plainBoxes.filter(part => part.cabinetGlass);
    const [reededPane] = reededBoxes.filter(part => part.cabinetGlass);
    const { geometry, ...framePlacement } = reededPane!;
    expect(framePlacement).toEqual(plainPane);
    expect(geometry!.cornerNormals).toHaveLength(geometry!.positions.length);
    const depths = geometry!.positions.filter((_, i) => i % 3 === 2);
    expect(Math.min(...depths)).toBeCloseTo(-.0025);
    expect(Math.max(...depths)).toBeCloseTo(.0025);
    expect(new Set(depths).size).toBeGreaterThan(3);
    const shallower = moduleToBlenderBoxes(unit, { ...reeded, glassReedDepthMm: .25 });
    const shallowPane = shallower.find(part => part.cabinetGlass)!;
    const shallowDepths = shallowPane.geometry!.positions.filter((z, i) => i % 3 === 2 && z > 0);
    expect(Math.max(...shallowDepths) - Math.min(...shallowDepths)).toBeCloseTo(.00025, 8);
    expect({ ...shallowPane, geometry }).toEqual(reededPane);
    expect(shallower.filter(part => !part.cabinetGlass)).toEqual(reededBoxes.filter(part => !part.cabinetGlass));
    expect(reededBoxes.filter(part => !part.cabinetGlass)).toEqual(plainBoxes.filter(part => !part.cabinetGlass));
    expect(panelsOf(unit, undefined, { style: reeded })).toEqual(panelsOf(unit, undefined, { style: smooth }));
  });

  it.each(['anti-reflective', 'low-reflection', 'reflective'] as const)('adds %s only to the optical finish of a smooth pane', (profile) => {
    const style = { doorStyle: 'glass' as const, glassFrameWidthMm: 24, glassTint: 'bronze' as const };
    const coating = { glassCoating: profile };
    const baseline = moduleToBlenderBoxes(base, style);
    expect(moduleToBlenderBoxes(base, { ...style, ...coating })).toEqual(baseline.map(part =>
      part.cabinetGlass ? { ...part, cabinetGlassCoating: profile } : part));
    const reeded = { ...style, glassTexture: 'reeded' as const };
    expect(moduleToBlenderBoxes(base, { ...reeded, ...coating })).toEqual(moduleToBlenderBoxes(base, reeded));
  });

  it.each(['smooth', 'reeded'] as const)('honours the thickness of a rotated frameless %s pane', (glassTexture) => {
    const unit = { ...base, orientation: 90 };
    const style = { doorStyle: 'glass' as const, glassTexture: glassTexture === 'reeded' ? glassTexture : undefined,
      glassTint: 'bronze' as const };
    const previous = moduleToBlenderBoxes(unit, style);
    const current = moduleToBlenderBoxes(unit, { ...style, glassThicknessMm: 9 });
    expect(current.filter(part => !part.cabinetGlass)).toEqual(previous.filter(part => !part.cabinetGlass));
    const before = previous.find(part => part.cabinetGlass)!;
    const after = current.find(part => part.cabinetGlass)!;
    expect(after.depth).toBe(9);
    expect(after.z + after.depth / 2).toBeCloseTo(before.z + before.depth / 2);
    expect(after.x).toBe(before.x);
    expect(after.rotation).toBe(before.rotation);
  });

  it.each([
    ['powder-coated-black', '#303234', .48, 0],
    ['satin-brass', '#d9b77a', .32, 1],
    ['satin-bronze', '#a17a55', .36, 1],
    ['commercial-bronze', '#fbdcb5', .36, 1],
  ] as const)('exports %s on the surround without changing the pane or frame placement', (glassFrameFinish, color, roughness, metallic) => {
    const originalStyle = { doorStyle: 'glass' as const, glassFrameWidthMm: 24, glassTint: 'bronze' as const, revealMm: 2 };
    const style = { ...originalStyle, glassFrameFinish };
    const original = moduleToBlenderBoxes(base, originalStyle);
    const candidate = moduleToBlenderBoxes(base, style);
    const expected = original.map(box => box.materialName === 'Charcoal cabinet glazing frame'
      ? { ...box, materialName: glassFrameFinish, color, roughness, metallic } : box);
    expect(candidate.filter(box => box.materialName === glassFrameFinish)).toHaveLength(4);
    expect(candidate).toEqual(expected);
    expect(panelsOf(base, undefined, { style })).toEqual(panelsOf(base, undefined, { style: originalStyle }));
  });

  it('omits open shutters in both current render profiles and keeps drawer fronts', () => {
    const unit = base;
    const style = { doorStyle: 'open' as const, toeKick: { enabled: false } };
    const legacy = moduleToBlenderBoxes(unit, style, true, [], false, false);
    const standard = moduleToBlenderBoxes(unit, style);
    const candidate = moduleToBlenderBoxes(unit, style, true, [], true);
    expect(legacy.filter(box => box.cabinetFront)).toHaveLength(1);
    expect(candidate.some(box => box.cabinetFront)).toBe(false);
    expect(candidate).toHaveLength(legacy.length - 1);
    expect(standard).toEqual(candidate);
    const drawer = { ...base, drawers: 1 };
    const closedDrawer = moduleToBlenderBoxes(drawer, { ...style, doorStyle: 'slab' });
    expect(moduleToBlenderBoxes(drawer, style).filter(box => box.cabinetFront))
      .toEqual(closedDrawer.filter(box => box.cabinetFront));
    expect(moduleToBlenderBoxes(drawer, style, true, [], true)).toEqual(moduleToBlenderBoxes(drawer, style));
  });
  it.each([
    base,
    { ...base, height: 2200, orientation: 90, catalogItemId: 'built-in:cab:wh-900x2200x580' },
  ])('grounds rendered skirting while preserving the authored stack and cutlist', unit => {
    const mod = { ...unit, skirtingSpec: { material: 'Black plinth' } };
    const legacy = moduleToBlenderBoxes(mod);
    const cutlist = panelsOf(mod).map(panelSolidToCutlistRow);
    const candidate = moduleToBlenderBoxes(mod, undefined, true, [], true);
    const skirting = candidate.filter(box => box.materialName === 'Black plinth');
    expect(skirting.length).toBeGreaterThan(0);
    for (const box of skirting) expect(box.y! - box.height / 2).toBeCloseTo(0);
    expect(candidate).toEqual(legacy.map(box => box.materialName === 'Black plinth'
      ? { ...box, y: box.y! - 6, height: box.height + 12 } : box));
    expect(panelsOf(mod).map(panelSolidToCutlistRow)).toEqual(cutlist);
  });
  it.each([{ ...base, type: 'wall' as const, mountBottomMm: 1400 }, base])(
    'preserves clear floor space when skirting is disabled or the unit is mounted', unit => {
    const style = unit.type === 'wall' ? undefined : { toeKick: { enabled: false } };
    expect(moduleToBlenderBoxes(unit, style, true, [], true)).toEqual(moduleToBlenderBoxes(unit, style));
  });
  it('exports explicit roughness map sheen only for the affected local shutter', () => {
    const shutter = panelsOf(base).find(panel => panel.role === 'shutter')!;
    const key = panelFinishKey(shutter);
    const defaults = moduleToBlenderBoxes(base);
    expect(defaults.every(box => box.cabinetRoughnessRange === undefined)).toBe(true);
    const change = moduleToBlenderBoxes({ ...base, panelSheen: { [key]: { outer: 'satin' } },
      panelSamples: { [key]: { outer: { widthMm: 1000, heightMm: 1000, rotationDeg: 0, offsetXmm: 0, offsetYmm: 0 } } } });
    const selected = change.filter(box => box.cabinetRoughnessRange !== undefined);
    expect(selected).toHaveLength(1);
    expect(selected[0]).toMatchObject({ cabinetFront: true, cabinetRoughnessRange: [0, .72],
      innerFace: { cabinetRoughnessRange: [0, .72] } });
    const back = moduleToBlenderBoxes({ ...base, panelSheen: { [key]: { outer: 'satin', inner: 'gloss' } } })
      .find(box => box.cabinetFront);
    expect(back).toMatchObject({ cabinetRoughnessRange: [0, .72],
      innerFace: { roughness: .14, cabinetRoughnessRange: [0, .28] } });
  });

  it('exports independent sheen ranges for a cabinet lining with an uploaded PBR finish', () => {
    const unit = { ...base, material: 'Scanned Walnut', localMaterialId: 'walnut-scan' };
    const side = panelsOf(unit).find(panel => panel.role === 'side-L')!;
    const key = panelFinishKey(side);
    const unedited = moduleToBlenderBoxes(unit);
    expect(unedited.every(box => box.cabinetRoughnessRange === undefined)).toBe(true);
    const edited = moduleToBlenderBoxes({
      ...unit, panelSheen: { [key]: { outer: 'satin', inner: 'gloss' } },
    });
    const affected = edited.filter(box => box.cabinetRoughnessRange !== undefined);
    expect(affected).toHaveLength(1);
    expect(affected[0]).toMatchObject({
      localMaterialId: unit.localMaterialId, cabinetRoughnessRange: [0, .72],
      innerFace: { localMaterialId: unit.localMaterialId, cabinetRoughnessRange: [0, .28] },
    });
  });

  it('keeps the mapped stock walnut appearance when smoking just one lining', () => {
    const cabinet = { ...base, material: 'Walnut Veneer' };
    const back = panelsOf(cabinet).find(panel => panel.role === 'back')!;
    const key = panelFinishKey(back);
    const unaltered = moduleToBlenderBoxes(cabinet);
    const tinted = moduleToBlenderBoxes({
      ...cabinet, panelFinishes: { [key]: { material: 'Smoked Walnut Veneer' } },
    });
    const index = tinted.findIndex(panel => panel.materialName === 'Smoked Walnut Veneer');
    expect(index).toBeGreaterThanOrEqual(0);
    expect(tinted.filter(panel => panel.materialName === 'Smoked Walnut Veneer')).toHaveLength(1);
    expect(tinted[index]).toEqual({ ...unaltered[index], materialName: 'Smoked Walnut Veneer' });
    expect(tinted.map((panel, i) => i === index ? unaltered[index] : panel)).toEqual(unaltered);
    expect(colorForMaterialName('Smoked Walnut Veneer')).toBe('#483322');
  });

  it('carries a backing filter on its inside face with the original finish and geometry', () => {
    const cabinet = { ...base, material: 'Walnut Veneer', localMaterialId: 'walnut-scan' };
    const original = moduleToBlenderBoxes(cabinet);
    const tinted = moduleToBlenderBoxes({ ...cabinet, backPanelInnerTint: '#808080' });
    const affected = tinted.filter(part => part.backPanelFilter);
    expect(affected).toHaveLength(1);
    expect(affected[0]?.backPanelFilter).toEqual({ index: 4, tint: '#808080' });
    expect(tinted.map(({ backPanelFilter, ...part }) => part)).toEqual(original);
    expect(moduleToBlenderBoxes({ ...cabinet, backPanelInnerTint: '#ffffff' })).toEqual(original);
  });

  it('uses the stock dielectric finish for colour-only fronts and honours explicit sheen', () => {
    const unit = { ...base, material: '#70756a' };
    const front = panelsOf(unit).find(panel => panel.role === 'shutter')!;
    const key = panelFinishKey(front);
    const stock = moduleToBlenderBoxes(unit);
    expect(stock.find(part => part.cabinetFront)).toMatchObject({ roughness: .58, metallic: 0 });
    expect(stock.find(part => !part.cabinetFront && part.materialName === unit.material)?.roughness).toBeUndefined();
    const gloss = moduleToBlenderBoxes({ ...unit, panelSheen: { [key]: { outer: 'gloss' } } });
    expect(gloss.find(part => part.cabinetFront)).toMatchObject({ roughness: .14, metallic: 0, clearcoat: 1 });
  });

  it.each([.14, .36, .57, .76])('remaps roughness with bounds and no clipping at nominal %s', roughness => {
    const [low, high] = cabinetRoughnessMapRange(roughness);
    expect(low).toBeGreaterThanOrEqual(0);
    expect(high).toBeLessThanOrEqual(1);
    expect(high).toBeGreaterThan(low);
    expect((low + high) / 2).toBeCloseTo(roughness);
  });

  it.each([[900, 0, 385], [1200, 90, 725], [900, 0, undefined]] as const)(
    'keeps blind opening and filler at the cutlist dimensions (width %s, yaw %s, opening %s)', (width, orientation, shutterWidthMm) => {
      const unit: Module = { ...base, type: 'corner', catalogItemId: 'built-in:cab:kcorn-base-blind-900x720x580-blind',
        width, orientation, shutterWidthMm };
      const native = moduleToBlenderBoxes(looseRecordToModule(unit));
      expect(native).toEqual(moduleToBlenderBoxes(unit));
      const parts = panelsOf(unit).filter(s => s.name === 'Shutter' || s.name === 'Blind Panel').map(panelSolidToCutlistRow);
      expect(parts).toHaveLength(2);
      expect(parts[0]!.width).toBe(shutterWidthMm ?? base.depth);
      for (const part of parts) expect(native).toContainEqual(expect.objectContaining({ width: part.width, height: part.length, depth: part.thick }));
    });
  it.each(['full-overlay', 'half-overlay', 'inset'] as const)('preserves %s mounting on a resized, rotated two-door unit', shutterMounting => {
    const mod: Module = { ...base, width: 1200, orientation: 90, shutterMounting, hingedShutterCount: 2 };
    const doors = moduleToBlenderBoxes(looseRecordToModule(mod)).filter(b => b.cabinetFront);
    const cutlist = panelsOf(mod).filter(s => s.role === 'shutter').map(panelSolidToCutlistRow);
    expect(doors).toHaveLength(2);
    expect(doors.map(b => [b.width, b.height, b.depth])).toEqual(cutlist.map(r => [r.width, r.length, r.thick]));
    expect(doors).toEqual(moduleToBlenderBoxes(mod).filter(b => b.cabinetFront));
  });
  it('draws the same mounted bar and selected finish for a compiled shutter', () => {
    const style = { pull: { kind: 'bar', size: 128, position: 'center', finish: 'matte-black' } } as const;
    const solids = panelsOf(base);
    const shutter = solids.find(solid => solid.frontKey)!;
    const parts = cabinetPullParts(solids, style).get(shutter.id)!;
    expect(parts).toHaveLength(3);
    const [bottom, top, rail] = parts;
    expect(bottom!.offset[2] - bottom!.size[2] / 2).toBe(shutter.boxSize[2] / 2);
    expect(top!.offset[1]).toBe(-bottom!.offset[1]);
    expect(rail!.size).toEqual([12, 128, 12]);
    expect(rail!.offset[2] - rail!.size[2] / 2).toBeLessThan(top!.offset[2] + top!.size[2] / 2);
    const rendered = moduleToBlenderBoxes({ ...base, orientation: 90 }, style).filter(part => part.materialName === 'matte-black');
    expect(rendered).toHaveLength(3);
    expect(rendered.at(-1)).toMatchObject({ rotation: 90, color: '#171719', cornerRadiusMm: rail!.radius });
    expect(cabinetPullParts(solids, { pull: { ...style.pull, kind: 'none' } }).size).toBe(0);
    expect(cabinetPullParts(solids, { pull: { kind: 'knob', size: 32, position: 'center', finish: 'aged-brass' } }).get(shutter.id)?.at(-1))
      .toMatchObject({ size: [32, 32, 12], color: '#b89a61' });
  });
  it('fits a long drawer and door pull along their mounting axes', () => {
    const drawerUnit = { ...base, drawers: 4 };
    const doorUnit = { ...base, width: 250 };
    const cases = [
      { unit: drawerUnit, drawer: true, requested: 320, expectedBar: [320, 12, 12] },
      { unit: doorUnit, drawer: false, requested: 368, expectedBar: [12, 368, 12] },
    ];
    for (const { unit, drawer, requested, expectedBar } of cases) {
      const solids = panelsOf(unit);
      const front = solids.find(part => part.role === (drawer ? 'drawer-front' : 'shutter'))!;
      const shortSide = Math.min(front.boxSize[0], front.boxSize[1]);
      expect(shortSide - 40).toBeLessThan(requested);
      const parts = cabinetPullParts(solids, { pull: { kind: 'bar', size: requested, position: 'top' } }).get(front.id)!;
      const bar = parts.at(-1)!;
      expect(bar.size).toEqual(expectedBar);
      expect(Math.abs(bar.offset[1]) + bar.size[1] / 2).toBeLessThanOrEqual(front.boxSize[1] / 2);
      const knob = cabinetPullParts(solids, { pull: { kind: 'knob', size: requested } }).get(front.id)!.at(-1)!;
      expect(knob.size).toEqual([shortSide - 40, shortSide - 40, 12]);
    }
  });
  it('tags only the long brushed segments on horizontal drawer hardware for the native frame', () => {
    const unit = { ...base, drawers: 2, orientation: 90 };
    const brushed = moduleToBlenderBoxes(unit).filter(part => part.materialName === 'brushed-steel');
    const bars = brushed.filter(part => part.width > 2 * part.height);
    expect(bars).toHaveLength(2);
    expect(bars.every(part => part.horizontalBrush && part.rotation === 90)).toBe(true);
    expect(brushed.filter(part => part.horizontalBrush)).toEqual(bars);
    expect(moduleToBlenderBoxes(base).some(part => part.horizontalBrush)).toBe(false);
    expect(moduleToBlenderBoxes(unit, { pull: { kind: 'bar', finish: 'polished' } })
      .some(part => part.horizontalBrush)).toBe(false);
  });
  it('resolves pinned render materials from panel overrides and inherited inner finishes', () => {
    const cabinet = looseRecordToModule({ ...base,
      materialRule: { inner: { id: 7, name: 'Alimo 8080 SF' }, edgeBandCode: 'IN' },
      panelMaterials: { [panelFinishKey(panelsOf(base)[0]!)]: { outer: { id: 471, name: 'Levin 1001' } } },
    });
    const boxes = moduleToBlenderBoxes(cabinet);
    expect(boxes).toContainEqual(expect.objectContaining({ materialName: 'Alimo 8080 SF', laminateMasterId: 7 }));
    expect(boxes).toContainEqual(expect.objectContaining({ materialName: 'Levin 1001', laminateMasterId: 471 }));
  });
  it('keeps the inside swatch on the inward carcass face when rotating a cabinet', () => {
    const inner = { id: 7, name: 'Alimo' }, outer = { id: 150, name: 'Fine Touch' };
    const solid = panelsOf(base).find(s => s.role === 'shutter')!;
    const mod = looseRecordToModule({ ...base, orientation: 90, materialRule: { inner },
      panelMaterials: { [panelFinishKey(solid)]: { inner, outer } } });
    expect(moduleToBlenderBoxes(mod)).toContainEqual(expect.objectContaining({
      laminateMasterId: 150, innerFace: { ...inner, index: 5, roughness: .45, metalness: 0 }, rotation: 90,
    }));
    expect(panelInnerFace('side-L', [18,720,580])).toBe(0);
    expect(panelInnerFace('side-R', [18,720,580])).toBe(1);
    expect(panelInnerFace('side-L', [720,580,18])).toBeUndefined();
    expect(panelInnerFace('other', [720,580,18])).toBeUndefined();
  });
  it.each([
    ['front', [4]], ['back', [5]], ['left', [1]], ['right', [0]],
  ] as const)('keeps the saved %s tape on the correct local edge of a rotated top', (edge, faces) => {
    const unit: Module = { ...base, type: 'open', orientation: 270, panelMaterials: { top: { edgeBandCode: 'C1' } },
      edgeBands: { front: 'none', back: 'none', left: 'none', right: 'none', [edge]: '1.0' } };
    const top = panelsOf(unit).find(p => p.role === 'top')!;
    expect(panelEdgeBandSurface(top)).toEqual({ code: 'C1', faces });
    expect(moduleToBlenderBoxes(looseRecordToModule(unit)).filter(p => p.edgeBand).map(p => p.edgeBand)).toEqual([{ code: 'C1', faces }]);
    expect(panelEdgeBandSurface({ ...top, f: 'none', b: '0.00', l: '', r: 'bare' })).toBeUndefined();
  });
  it('maps front-only shelf and side edging, without projecting it onto broad faces', () => {
    const unit: Module = { ...base, type: 'open', panelMaterials: { left: { edgeBandCode: 'C1' }, 'shelf-1': { edgeBandCode: 'C1' } },
      edgeBands: { front: '2', back: 'none', left: 'none', right: 'none' } };
    const edges = moduleToBlenderBoxes(looseRecordToModule(unit)).flatMap(p => p.edgeBand?.faces ?? []);
    expect(edges).toEqual([4, 4]);
    expect(looseRecordToModule({ ...unit, edgeBands: { front: 2 } }).edgeBands).toBeUndefined();
  });
  it('reserves the four narrow shutter faces for the project tape and skips ambiguous partial shutter banding', () => {
    const shutter = panelsOf(base).find(s => s.role === 'shutter')!;
    const inner = { id: 150, name: 'Fine Touch 701 SF' };
    const outer = { id: 471, name: 'Levin 1001' };
    const panelMaterials = { inner, outer, edgeBandCode: 'IN' };
    const cabinet = { ...base, orientation: 90, panelMaterials: { [panelFinishKey(shutter)]: panelMaterials } };
    expect(moduleToBlenderBoxes(cabinet)).toContainEqual(expect.objectContaining({
      laminateMasterId: 471, innerFace: { ...inner, index: 5, roughness: .57, metalness: 0, surfaceRelief: 'hpl-suede' }, rotation: 90,
      edgeBand: { code: 'IN', faces: [0, 1, 2, 3] },
    }));
    expect(panelEdgeBandSurface({ ...shutter, panelMaterials, r: 'none' })).toBeUndefined();
  });
  it.each([['matte', .76], ['satin', .36], ['gloss', .14]] as const)('changes only the taped edges for a %s tape specification', (edge, roughness) => {
    const unit: Module = { ...base, type: 'open', orientation: 90, edgeBands: { front: '1.0', back: 'none', left: 'none', right: 'none' },
      panelMaterials: { 'shelf-1': { edgeBandCode: 'IN', outer: { id: 471, name: 'Levin 1001' } } },
      panelSheen: { 'shelf-1': { outer: 'matte' } } };
    const before = moduleToBlenderBoxes(looseRecordToModule(unit));
    const after = moduleToBlenderBoxes(looseRecordToModule({ ...unit, panelSheen: { 'shelf-1': { outer: 'matte', edge } } }));
    expect(after).toEqual(before.map(p => !p.edgeBand ? p : { ...p, edgeBand: {
      code: 'IN', faces: [4], roughness, clearcoat: edge === 'gloss' ? 1 : undefined,
    } }));
    expect(after.find(p => p.edgeBand)?.roughness).toBe(.76);
    expect(before.find(p => p.edgeBand)?.edgeBand).toEqual({ code: 'IN', faces: [4] });
  });
  it('changes only the coat normal response when opening the pores of a gloss finish', () => {
    const cabinet = { ...base, material: 'Walnut Veneer' };
    const key = panelFinishKey(panelsOf(cabinet).find(panel => panel.role === 'shutter')!);
    const outer = (sheen: 'filled-pore-gloss' | 'open-pore-gloss') =>
      moduleToBlenderBoxes(looseRecordToModule({
        ...cabinet,
        panelSheen: { [key]: { outer: sheen, inner: 'filled-pore-gloss' } },
      })).find(box => box.cabinetFront)!;
    const filled = outer('filled-pore-gloss');
    expect(filled).toMatchObject({ clearcoat: 1, coatRoughness: .16, roughness: .36 });
    expect(filled.coatFollowsBaseNormal).toBeUndefined();
    expect(outer('open-pore-gloss')).toEqual({ ...filled, coatFollowsBaseNormal: true });
  });
  it('exports low sheen on an oak front while retaining a separate inner finish', () => {
    const key = panelFinishKey(panelsOf(base).find(panel => panel.role === 'shutter')!);
    const cabinet = looseRecordToModule({
      ...base,
      panelSheen: { [key]: { outer: 'low-sheen', inner: 'satin' } },
    });
    const front = moduleToBlenderBoxes(cabinet).find(box => box.cabinetFront)!;
    expect(front.roughness).toBe(.56);
    expect(front.innerFace?.roughness).toBe(.36);
    expect(front.clearcoat).toBeUndefined();
  });
  it('lets the designer override the stock press finish independently on either face', () => {
    const front = panelsOf(base).find(s => s.role === 'shutter')!;
    const key = panelFinishKey(front);
    const outer = { id: 150, name: 'Fine Touch 701 SF' };
    const inner = { id: 471, name: 'Levin 1001' };
    const mod = { ...base, panelMaterials: { [key]: { outer, inner } } };
    const original = moduleToBlenderBoxes(mod).find(box => box.cabinetFront)!;
    expect(original.surfaceRelief).toBe('hpl-suede');
    expect(original.innerFace?.surfaceRelief).toBeUndefined();
    const edited = looseRecordToModule({ ...mod, panelSheen: { [key]: { outer: 'gloss', inner: 'suede-hpl' } } });
    const box = moduleToBlenderBoxes(edited).find(box => box.cabinetFront)!;
    expect(box.surfaceRelief).toBeUndefined();
    expect(box.clearcoat).toBe(1);
    expect(box.innerFace?.surfaceRelief).toBe('hpl-suede');
    expect(panelsOf(edited).map(panelSolidToCutlistRow)).toEqual(panelsOf(mod).map(panelSolidToCutlistRow));
  });
  it('renders separate sheen for the same laminate without changing the panel cutlist', () => {
    const front = panelsOf(base).find(s => s.role === 'shutter')!;
    const laminate = { id: 7, name: 'White laminate' };
    const key = panelFinishKey(front);
    const cabinet = { ...base, panelMaterials: { [key]: { inner: laminate, outer: laminate } } };
    const resetInner = looseRecordToModule({ ...cabinet, panelSheen: { [key]: { outer: 'gloss' } } });
    expect(moduleToBlenderBoxes(resetInner)).toContainEqual(expect.objectContaining({
      laminateMasterId: 7, clearcoat: 1,
      innerFace: expect.objectContaining({ id: 7, roughness: .45 }),
    }));
    const edited = looseRecordToModule({ ...cabinet, panelSheen: { [key]: { outer: 'gloss', inner: 'matte' } } });
    expect(moduleToBlenderBoxes(edited)).toContainEqual(expect.objectContaining({
      laminateMasterId: 7, roughness: .14, clearcoat: 1, cabinetRoughnessRange: [0, .28],
      innerFace: expect.objectContaining({ id: 7, index: 5, roughness: .76, cabinetRoughnessRange: [.52, 1] }),
    }));
    expect(panelsOf(edited).map(panelSolidToCutlistRow)).toEqual(panelsOf(cabinet).map(panelSolidToCutlistRow));
  });
  it.each([0, 37, 90])('continues one physical sheet across a rotated double shutter at %i degrees', rotationDeg => {
    const cabinet = { ...base, width: 1000, hingedShutterCount: 2 as const, orientation: 90 };
    const doors = panelsOf(cabinet).filter(p => p.frontKey);
    expect(doors).toHaveLength(2);
    const stock = { id: 150, name: 'Fine Touch 701 SF' };
    const [left, right] = doors.map(p => ({ ...p, panelMaterials: { outer: stock } })).sort((a,b) => a.origin[0] - b.origin[0]);
    const sample = { widthMm: 1200, heightMm: 2400, rotationDeg, offsetXmm: 81, offsetYmm: -42 };
    const inner = { ...sample, rotationDeg: 19 };
    const samples = { [panelFinishKey(left!)]: { outer: sample }, [panelFinishKey(right!)]: { inner } };
    const match = matchFrontGrain([left!, right!, { ...right!, id: 'other-stock', panelMaterials: { outer: { ...stock, id: 5 } } },
      { ...right!, id: 'inset', origin: [0,0,0] }], left!, samples)!;
    expect(match.matches).toBe(1);
    const other = match.samples[panelFinishKey(right!)]!;
    expect(other.inner).toEqual(inner);
    expect(matchFrontGrain([left!, right!], left!, match.samples)?.changed).toBe(0);
    const mirrored = { ...sample, wrap: 'mirror' as const };
    const continued = matchFrontGrain([left!, right!], left!, match.samples, mirrored);
    expect(continued?.changed).toBe(1);
    expect(continued?.samples[panelFinishKey(right!)]?.outer?.wrap).toBe('mirror');
    const mid = (right!.origin[0] - left!.origin[0]) / 2;
    expect(laminateSampleUv(mid, 100, sample)).toEqual(laminateSampleUv(-mid, 100, other.outer!));
    const boxes = moduleToBlenderBoxes({ ...cabinet, panelSamples: match.samples, panelMaterials:
      Object.fromEntries(doors.map(p => [panelFinishKey(p), { outer: stock }])) });
    expect(boxes.filter(b => b.cabinetFront).map(b => b.sample?.outer)).toEqual(doors.map(p => match.samples[panelFinishKey(p)]?.outer));
    expect(boxes.find(b => b.cabinetFront)?.roughness).toBe(.57);
  });
  it('carries the sample past a gap and a change of mounting height on a rotated wall run', () => {
    const finish = { id: 150, name: 'Fine Touch 701 SF' };
    const make = (id: string, y: number, z: number, rotation = 90): Module => {
      const mod: Module = { ...base, type: 'wall', id, y, mountBottomMm: z, orientation: rotation };
      const front = panelsOf(mod).find(p => p.frontKey)!;
      return { ...mod, panelMaterials: { [panelFinishKey(front)]: { outer: finish } } };
    };
    const source = make('first', 0, 1400), next = make('second', 620, 1550);
    const anchor = panelsOf(source).find(p => p.frontKey)!;
    const sample = { widthMm: 1200, heightMm: 2400, rotationDeg: 90, offsetXmm: 30, offsetYmm: 10 };
    source.panelSamples = { [panelFinishKey(anchor)]: { outer: sample } };
    const changes = roomFrontGrain({ moduleStyles: [], modules: [source, next, { ...make('inset', 1240, 1400), x: 40 }, make('return', 0, 1400, 0)] },
      source.id, anchor.id);
    expect(changes).toHaveLength(1);
    expect(changes[0]?.moduleId).toBe('second');
    expect(Object.values(changes[0]!.samples)[0]?.outer).toEqual({ ...sample, offsetXmm: -590, offsetYmm: -140 });
    const automaticRoom = { modules: [{ ...source, panelSamples: undefined }, next, make('return', 0, 1400, 0)] };
    const automatic = roomFrontGrain(automaticRoom, source.id, anchor.id, sample);
    expect(automatic.map(result => result.moduleId).sort()).toEqual(['first', 'second']);
    expect(automatic.find(change => change.moduleId === 'first')?.samples[panelFinishKey(anchor)]?.outer).toEqual(sample);
    expect(automatic.find(change => change.moduleId === 'second')?.samples).toEqual(changes[0]!.samples);
    expect(roomFrontGrain({ modules: [automaticRoom.modules[0]!] }, source.id, anchor.id, sample)).toEqual([]);
  });
  it('exports independent sample transforms on a single shutter using the same stock on both sides', () => {
    const shutter = panelsOf(base).find(solid => solid.role === 'shutter')!;
    const key = panelFinishKey(shutter);
    const finish = { id: 7, name: 'Test stock' };
    const outer = { widthMm: 600, heightMm: 1200, rotationDeg: 90, offsetXmm: 50, offsetYmm: -20 };
    const sample = { outer, inner: { ...outer, widthMm: 300, rotationDeg: 0 } };
    const cabinet = looseRecordToModule({ ...base, panelMaterials: { [key]: { outer: finish, inner: finish } },
      panelSamples: { [key]: sample } });
    const boxes = moduleToBlenderBoxes(cabinet);
    expect(boxes.filter(box => box.sample)).toHaveLength(1);
    expect(boxes.find(box => box.cabinetFront)).toMatchObject({ sample, innerFace: { id: 7, index: 5 } });
  });
  it('keeps automatic photo cuts with numbered leaves after moving or rotating the cabinet', () => {
    const unit: Module = { ...base, hingedShutterCount: 2 };
    const fronts = panelsOf(unit).filter(s => s.role === 'shutter');
    expect(fronts).toHaveLength(2);
    const panelMaterials = Object.fromEntries(fronts.map(s => [panelFinishKey(s), { outer: { id: 150, name: 'Wood' } }]));
    const crops = (mod: Module) => moduleToBlenderBoxes(mod).filter(b => b.cabinetFront).map(b => b.photoAnchor!);
    const a = crops({ ...unit, panelMaterials });
    expect(a).toEqual(crops({ ...unit, x: unit.x + 900, orientation: 90, panelMaterials }));
    expect(a.flat().every(x => x >= 0 && x < 1)).toBe(true);
    expect(Math.abs(a[0]![0] - a[1]![0])).toBeGreaterThan(.35);
  });
  it('carries the shutter sample across a raised face and preserves independently finished inlays', () => {
    const poly = [{ x: 0, y: 0 }, { x: .5, y: 0 }, { x: 0, y: 1 }];
    const mod: Module = { ...base, shutterFace: { regions: [
      { id: 'host', kind: 'panel', poly }, { id: 'inlay', kind: 'inlay', finishId: 'Cherry inlay', poly },
    ] } };
    const shutter = panelsOf(mod).find(s => s.role === 'shutter')!;
    const key = panelFinishKey(shutter);
    const outer = { widthMm: 600, heightMm: 1200, rotationDeg: 90, offsetXmm: 50, offsetYmm: -20 };
    const edited = { ...mod, panelMaterials: { [key]: { outer: { id: 7, name: 'Test stock' } } }, panelSamples: { [key]: { outer } } };
    const boxes = moduleToBlenderBoxes(edited);
    const overlay = boxes.find(b => b.geometry && b.laminateMasterId === 7)!;
    expect(overlay.geometry!.uv![0]).toBeCloseTo(.5 + (-shutter.length / 2 + 20) / 600);
    expect(overlay.geometry!.uv![1]).toBeCloseTo(.5 + (shutter.width / 2 + 50) / 1200);
    const inlay = boxes.find(b => b.materialName === 'Cherry inlay')!;
    expect(inlay.geometry?.uv).toEqual([0,0,.5,0,0,1]);
    expect(inlay.laminateMasterId).toBeUndefined();
    expect(inlay.sample).toBeUndefined();
  });

  it('keeps raised oak UVs in the host sheet until the render resolves its albedo', () => {
    const poly = [{ x: .2, y: .3 }, { x: .8, y: .3 }, { x: .2, y: .7 }];
    const mod: Module = { ...base, material: 'Natural Oak', orientation: 90, x: 1300, y: 2200,
      shutterFace: { regions: [{ id: 'raised', kind: 'panel', poly }] } };
    const [host, raised] = moduleToBlenderBoxes(mod).filter(box => box.cabinetFront);
    expect(raised!.geometry!.uv).toEqual([.2, .3, .8, .3, .2, .7]);
    expect(raised!.oakStockUvOrigin![0]).toBeCloseTo((host!.z + host!.depth / 2) / 1000);
    expect(raised!.oakStockUvOrigin![1]).toBeCloseTo(host!.y! / 1000);
    expect(host!.oakStockUvOrigin).toBeUndefined();
  });

  it('aligns stock walnut face details with the host drawer or shutter sheet', () => {
    const poly = [{ x: .2, y: .3 }, { x: .8, y: .3 }, { x: .2, y: .7 }];
    const mod: Module = { ...base, material: 'Walnut Veneer', orientation: 90, x: 1300, y: 2200,
      shutterFace: { regions: [{ id: 'raised', kind: 'panel', poly }] } };
    const [host, raised] = moduleToBlenderBoxes(mod).filter(box => box.cabinetFront);
    expect(raised!.geometry!.uv).toEqual([.2, .3, .8, .3, .2, .7]);
    expect(raised!.walnutStockUvOrigin).toEqual([host!.z + host!.depth / 2, host!.y!].map(mm => mm / 1000));
    expect(host!.walnutStockUvOrigin).toBeUndefined();

    const key = panelFinishKey(panelsOf(mod).find(s => s.role === 'shutter')!);
    const outer = { widthMm: 600, heightMm: 1200, rotationDeg: 90, offsetXmm: 50, offsetYmm: -20 };
    const sampled = { ...mod, panelSamples: { [key]: { outer } } };
    const sampledFace = moduleToBlenderBoxes(sampled).find(box => box.cabinetFront && box.geometry);
    expect(sampledFace?.sample?.outer).toEqual(outer);
    expect(sampledFace?.walnutStockUvOrigin).toBeUndefined();
  });

  it('keeps independent oak inlays in the cabinet sheet, including vertical grain', () => {
    const poly = [{ x: .2, y: .3 }, { x: .8, y: .3 }, { x: .2, y: .7 }];
    const mod: Module = { ...base, material: '#ded7c9', orientation: 90, x: 1300, y: 2200,
      shutterFace: { regions: [{ id: 'inlay', kind: 'inlay', finishId: 'Natural Oak', poly }] } };
    const [host, inlay] = moduleToBlenderBoxes(mod, { oakGrainDirection: 'vertical' }).filter(box => box.cabinetFront);
    expect(inlay!.geometry!.uv).toEqual([.2, .3, .8, .3, .2, .7]);
    expect(inlay!.oakStockUvOrigin).toEqual([host!.z + host!.depth / 2, host!.y!].map(mm => mm / 1000));
    expect(inlay!.verticalOakGrain).toBe(true);
    expect(moduleToBlenderBoxes(mod).find(box => box.geometry)?.verticalOakGrain).toBeUndefined();
  });

  it('keeps a routed laminate, its board core and a clipped inlay separate', () => {
    const panel = panelsOf(base).find(s => s.role === 'shutter')!;
    const key = panelFinishKey(panel);
    const poly = [{x:0,y:0},{x:1,y:0},{x:1,y:1},{x:0,y:1}];
    const mod: Module = { ...base, panelMaterials: { [key]: { core:'HDHMR', outer:{id:150,name:'Fine Touch 701 SF'} } },
      shutterFace: { grooveWidthMm: 12, regions: [
        { id:'inlay', kind:'inlay', finishId:'Copper', poly },
        { id:'groove', kind:'groove', depthMm: 5, poly:[{x:.2,y:.6},{x:.8,y:.6}] },
      ] } };
    const boxes = moduleToBlenderBoxes(mod);
    expect(moduleToBlenderBoxes(mod, { doorStyle: 'shaker' }, true, [], true)
      .filter(box => box.cabinetFront)).toEqual(boxes.filter(box => box.cabinetFront));
    const shutter = boxes.find(b => b.shutterRoutes?.length)!;
    expect(shutter).toMatchObject({ routedCore:'HDHMR', laminateMasterId:150, materialName:'Fine Touch 701 SF' });
    const overlay = boxes.find(b => b.materialName === 'Copper')!;
    expect(overlay.shutterRoutes).toBeUndefined();
    const { positions, index } = overlay.geometry!;
    if (!index) throw new Error('Missing triangulated inlay');
    let area = 0;
    for (let i = 0; i < index.length; i += 3) {
      const [a,b,c] = [index[i]!*3,index[i+1]!*3,index[i+2]!*3];
      area += Math.abs((positions[b]!-positions[a]!)*(positions[c+1]!-positions[a+1]!) -
        (positions[c]!-positions[a]!)*(positions[b+1]!-positions[a+1]!))/2;
    }
    expect(area*1e6).toBeCloseTo(panel.width*panel.length-panel.width*.6*12, 3);
  });
  it('places a triangular finish on its rotated shutter and retains its door-relative texture coordinates', () => {
    const mod: Module = { ...base, shutterFace: { regions: [{ id: 'triangle', kind: 'inlay', finishId: 'Cherry inlay',
      poly: [{ x: 0, y: 0 }, { x: 0.5, y: 0 }, { x: 0, y: 1 }] }] } };
    const meshAt = (orientation: number) => moduleToBlenderBoxes({ ...mod, orientation })
      .find(box => box.materialName === 'Cherry inlay')!.geometry!;
    const flat = meshAt(0);
    const turned = meshAt(90);
    expect(turned).toMatchObject({ uv: [0, 0, 0.5, 0, 0, 1] });
    expect(turned.index).toHaveLength(3);
    for (let i = 0; i < flat.positions.length; i += 3) {
      expect(turned.positions[i]).toBeCloseTo(-flat.positions[i + 2]!);
      expect(turned.positions[i + 1]).toBeCloseTo(flat.positions[i + 1]!);
      expect(turned.positions[i + 2]).toBeCloseTo(flat.positions[i]!);
    }
  });
  it('keeps the implicit top and recessed plinth out of an L-corner notch', () => {
    const m = { ...base, type: 'corner' as const, width: 1050, depth: 900, orientation:90,
      catalogItemId:'pack:kcorn-base-L-900', faceFinish:{front:'walnut',top:'white'} };
    const boxes = moduleToBlenderBoxes(m);
    const tops = boxes.filter(b => b.materialName === 'countertop');
    expect(tops.map(b => [b.width,b.depth])).toEqual([[1050,580],[580,320]]);
    expect(boxes.filter(b => b.materialName === 'skirting')).toHaveLength(0);
    expect(boxes.some(b => b.materialName === 'walnut')).toBe(true);
    expect(moduleToBlenderBoxes(m,undefined,false).some(b=>b.materialName==='countertop')).toBe(false);
  });

  it('keeps the specified stainless material on the five corner skirting boards for the render worker', () => {
    const m = looseRecordToModule({ ...base, type:'corner', width:1050, depth:900,
      catalogItemId:'pack:kcorn-base-L-900', skirtingSpec:{material:'ss-finish',thicknessMm:12} });
    expect(moduleToBlenderBoxes(m).filter(b=>b.materialName==='ss-finish')).toHaveLength(5);
  });

  it('emits one box per panelsOf solid, not a single AABB', () => {
    const boxes = moduleToBlenderBoxes(base);
    expect(boxes.length).toBeGreaterThan(4);
    const left = boxes.find((b) => Math.abs(b.width - 18) < 0.5 && Math.abs(b.height - 720) < 0.5);
    expect(left).toBeTruthy();
    // 12 mm tile + 100 mm skirting + carcass centre.
    expect(left!.y).toBe(472);
    const shelf = boxes.find((b) => Math.abs(b.height - 18) < 0.5 && Math.abs(b.width - 564) < 2);
    expect(shelf).toBeTruthy();
    expect(shelf!.y).toBeDefined();
  });

  it('keeps the side panels inside the module footprint', () => {
    const boxes = moduleToBlenderBoxes(base);
    const sides = boxes.filter((b) => Math.abs(b.width - 18) < 0.5 && b.height > 400);
    expect(sides.length).toBeGreaterThanOrEqual(2);
    for (const side of sides) {
      expect(side.x).toBeGreaterThanOrEqual(-0.5);
      expect(side.x + side.width).toBeLessThanOrEqual(base.width + 0.5);
      expect(side.z).toBeGreaterThanOrEqual(-0.5);
      expect(side.z + side.depth).toBeLessThanOrEqual(base.depth + 0.5);
    }
  });

  it('retains a floor-sitting rectangular mass when a legacy profile is empty', () => {
    const boxes = moduleToBlenderBoxes({
      ...base,
      type: 'massing',
      massingProfile: { kind: 'polygon', uvPoints: [] },
    });
    expect(boxes).toHaveLength(1);
    expect(boxes[0]!.width).toBe(600);
    expect(boxes[0]!.height).toBe(720);
    expect(boxes[0]!.y).toBeUndefined();
  });

  it('places an elevated mass at its saved bottom without moving the local mesh', () => {
    const mass = { ...base, type: 'massing' as const, height: 120 };
    const [floor] = moduleToBlenderBoxes(mass);
    const [raised] = moduleToBlenderBoxes({ ...mass, mountBottomMm: 2300 });
    expect(raised).toMatchObject({ height: 120, y: 2360, geometry: floor!.geometry });
    expect(floor!.y).toBeUndefined();
  });

  it('preserves the exact applied finish and body-local metre UVs on rotated custom geometry', () => {
    const outerLaminate = { id: 150, name: 'Fine Touch 701 SF' };
    const mass = { ...base, type: 'massing' as const, outerLaminate, orientation: 35,
      importMeshGeometry: { positions: [0, 0, 0, .6, 0, 0, .6, .4, 0, 0, .4, 0], index: [0, 1, 2, 0, 2, 3] } };
    const [box] = moduleToBlenderBoxes(mass);
    expect(box).toMatchObject({ materialName: outerLaminate.name, laminateMasterId: 150, roughness: .57 });
    expect(box!.geometry!.cornerUvMetres).toEqual([0, 0, .6, 0, .6, .4, 0, 0, .6, .4, 0, .4]);
    expect(box!.geometry!.positions).not.toEqual(mass.importMeshGeometry.positions);
    expect(box!.geometry!.index).toEqual(mass.importMeshGeometry.index);
    expect(moduleToBlenderBoxes({ ...mass, outerLaminate: undefined })[0]!.geometry!.cornerUvMetres).toBeUndefined();
  });

  it('exports an oak mass with front grooves inside the original envelope', () => {
    const width = 1866;
    const depth = 24;
    const massingProfile = groovedMassingProfile(width, depth)!;
    expect(massingProfile.uvPoints).toHaveLength(164);
    expect(massingProfile.uvPoints.filter(p => p.v === depth / 2 - 4)).toHaveLength(80);
    const mass = { ...base, type: 'massing' as const, width, depth, height: 881, material: 'Natural Oak' };
    const [flat] = moduleToBlenderBoxes(mass);
    const [grooved] = moduleToBlenderBoxes({ ...mass, massingProfile });
    expect([grooved!.width, grooved!.height, grooved!.depth, grooved!.materialName])
      .toEqual([flat!.width, flat!.height, flat!.depth, flat!.materialName]);
    expect(grooved!.geometry!.positions.length).toBeGreaterThan(flat!.geometry!.positions.length);
    expect(groovedMassingProfile(1866, 8)).toBeUndefined();
  });

  it('exports a saved rounded massing edge with matching rotation and material coordinates', () => {
    const mass = { ...base, type: 'massing' as const, width: 1600, height: 100, depth: 30,
      material: 'Natural Oak' };
    const authored = { ...mass, massingEdgeRadiusMm: 20 };
    const [flat] = moduleToBlenderBoxes(mass);
    const [eased] = moduleToBlenderBoxes(looseRecordToModule(authored));
    const body = eased!.geometry!;
    expect([eased!.width, eased!.height, eased!.depth, eased!.materialName])
      .toEqual([flat!.width, flat!.height, flat!.depth, flat!.materialName]);
    expect(body.positions.length).toBeGreaterThan(flat!.geometry!.positions.length);
    expect(body.cornerNormals).toHaveLength(body.index!.length * 3);
    expect(body.cornerUvMetres).toHaveLength(body.index!.length * 2);
    expect(body.positions.filter((_, i) => i % 3 === 2).reduce((max, z) => Math.max(max, z), 0))
      .toBeCloseTo(.015, 8);
    const largestEdge = .45 * mass.depth;
    const [clamped] = moduleToBlenderBoxes({ ...mass, massingEdgeRadiusMm: largestEdge });
    expect(clamped).toEqual(eased);
    expect(moduleToBlenderBoxes({ ...mass, massingEdgeRadiusMm: 0 })).toEqual([flat]);
    const [rotated] = moduleToBlenderBoxes({ ...authored, orientation: 90 });
    const firstNormal = body.cornerNormals!.slice(0, 3);
    const turnedNormal = rotated!.geometry!.cornerNormals!.slice(0, 3);
    expect(turnedNormal[0]).toBeCloseTo(-firstNormal[2]!, 8);
    expect(turnedNormal[1]).toBeCloseTo(firstNormal[1]!, 8);
    expect(turnedNormal[2]).toBeCloseTo(firstNormal[0]!, 8);
    expect(rotated!.geometry!.cornerUvMetres).toEqual(body.cornerUvMetres);
  });

  it('keeps stock veneer coordinates and smooth side normals on a rotated curved massing body', () => {
    const uvPoints = Array.from({ length: 36 }, (_, segment) => ({
      u: 200 * Math.cos(segment * Math.PI / 18), v: 200 * Math.sin(segment * Math.PI / 18),
    }));
    const mass = { ...base, type: 'massing' as const, width: 400, depth: 400, material: 'Natural Oak',
      massingProfile: { kind: 'polygon' as const, uvPoints } };
    const [unrotated] = moduleToBlenderBoxes(mass);
    const [rotated] = moduleToBlenderBoxes({ ...mass, orientation: 35 });
    expect(rotated!.geometry!.index).toEqual(unrotated!.geometry!.index);
    expect(rotated!.geometry!.positions).not.toEqual(unrotated!.geometry!.positions);
    expect(rotated!.geometry!.cornerUvMetres).toEqual(unrotated!.geometry!.cornerUvMetres);
    expect(rotated!.geometry!.cornerNormals).toHaveLength(rotated!.geometry!.index!.length * 3);
    expect(rotated!.geometry!.cornerUvMetres).toHaveLength(rotated!.geometry!.index!.length * 2);
    const [painted] = moduleToBlenderBoxes({ ...mass, material: '#a09080' });
    expect(painted!.geometry!.cornerUvMetres).toBeUndefined();
    const [header] = moduleToBlenderBoxes({ ...mass, width: 2200, height: 240, depth: 200, massingProfile: undefined });
    const [linked] = moduleToBlenderBoxes({ ...mass, width: 2200, height: 240, depth: 200, massingProfile: undefined,
      localMaterialId: 'other-finish' });
    const originalUv = customBodyCornerUvMetres(linked!.geometry!);
    const rotatedUv = header!.geometry!.cornerUvMetres!;
    expect(linked!.geometry!.cornerUvMetres).toEqual(originalUv);
    expect(rotatedUv).toEqual(originalUv.map((_, i) => i % 2 ? originalUv[i - 1] : -originalUv[i + 1]!));
    const [vertical] = moduleToBlenderBoxes({ ...mass, width: 2200, height: 240, depth: 200,
      massingProfile: undefined, massingOakGrainDirection: 'vertical' });
    expect(vertical!.geometry!.cornerUvMetres).toEqual(originalUv);
    expect(vertical!.geometry!.positions).toEqual(header!.geometry!.positions);
    const [horizontal] = moduleToBlenderBoxes({ ...mass, massingOakGrainDirection: 'horizontal' });
    const uprightUv = unrotated!.geometry!.cornerUvMetres!;
    expect(horizontal!.geometry!.cornerUvMetres).toEqual(
      uprightUv.map((_, i) => i % 2 ? uprightUv[i - 1] : -uprightUv[i + 1]!));
    const linkedFinish = { ...mass, localMaterialId: 'other-finish' };
    expect(moduleToBlenderBoxes({ ...linkedFinish, massingOakGrainDirection: 'horizontal' }))
      .toEqual(moduleToBlenderBoxes(linkedFinish));
  });

  it('sets the linked sample size on modeled geometry without rescaling its metre coordinates', () => {
    const mass = { ...base, type: 'massing' as const, material: 'Custom stone', localMaterialId: 'stone' };
    const [original] = moduleToBlenderBoxes(mass);
    const size = { widthMm: 1200, heightMm: 900 };
    const [fitted] = moduleToBlenderBoxes({ ...mass, massingFinishRepeat: size });
    expect(fitted!.geometry).toEqual({ ...original!.geometry, localFinishSampleMm: size });
    const [unlinked] = moduleToBlenderBoxes({ ...mass, localMaterialId: undefined, massingFinishRepeat: size });
    expect(unlinked!.geometry!.localFinishSampleMm).toBeUndefined();
    const [imported] = moduleToBlenderBoxes({ ...mass, massingFinishRepeat: size, importMeshGeometry: {
      positions: [0, 0, 0, 1, 0, 0, 1, 1, 0], index: [0, 1, 2],
    } });
    expect(imported!.geometry!.localFinishSampleMm).toBeUndefined();
  });

  it('continues the worktop grain at its seam and follows the saved sample on the return', () => {
    const worktop = WorktopSchema.parse({
      id: 'island', polygon: [{ x: 0, y: 0 }, { x: 1000, y: 0 }, { x: 1000, y: 2000 }],
      topZ: 1000, thickness: 40, materialId: 'travertine',
    });
    const mass = { ...base, type: 'massing' as const, localMaterialId: 'travertine', massingFinishWorktopId: 'island' };
    expect(linkedMassingWorktop(mass, [worktop])).toEqual(worktop);
    expect(linkedMassingWorktop(mass, [{ ...worktop, materialId: 'other' }])).toBeUndefined();
    expect(linkedMassingWorktop(mass, [{ ...worktop, hidden: true }])).toBeUndefined();

    const returnFace = { positions: [0, .5, 0, 0, -.5, 0, 0, .5, -1], index: [0, 1, 2] };
    const position = [1000, 500, 2000] as const;
    expect(projectMassingWorktopFinish(returnFace, position, worktop)).toEqual([1, 2, 2, 2, 1, 1]);
    const rotated = projectMassingWorktopFinish(returnFace, position, {
      ...worktop, finishRotationDeg: 90, finishRepeat: { widthMm: 2000, heightMm: 1000 },
    });
    const expected = [1, -1, 1, -2, .5, -1];
    rotated.forEach((coordinate, index) => expect(coordinate).toBeCloseTo(expected[index]!, 10));
  });

  it('wraps curved bodies in physical perimeter metres with a single rear join', () => {
    const radius = 400;
    const points = Array.from({ length: 36 }, (_, i) => ({
      u: radius * Math.cos(i * Math.PI / 18), v: radius * Math.sin(i * Math.PI / 18),
    }));
    const mass = { ...base, type: 'massing' as const, width: 800, depth: 800,
      outerLaminate: { id: 150, name: 'Fine Touch 701 SF' },
      massingProfile: { kind: 'polygon' as const, uvPoints: points } };
    const [wrapped] = moduleToBlenderBoxes(mass);
    expect(wrapped).toMatchObject({ surfaceRelief: 'hpl-suede', roughness: .57 });
    const [plain] = moduleToBlenderBoxes({ ...mass, outerLaminate: undefined });
    const mesh = wrapped!.geometry!;
    expect(mesh.positions).toEqual(plain!.geometry!.positions);
    expect(mesh.index).toEqual(plain!.geometry!.index);
    const uv = mesh.cornerUvMetres!;
    const sides = uv.slice(-points.length * 12);
    const segmentMetres = 2 * radius * Math.sin(Math.PI / 36) / 1000;
    const joins: number[] = [];
    for (let i = 0; i < points.length; i++) {
      const base = i * 12;
      expect(sides[base]! - sides[base + 4]!).toBeCloseTo(segmentMetres);
      expect(sides[base + 3]! - sides[base + 1]!).toBeCloseTo(mass.height / 1000);
      const next = (i + 1) % points.length;
      if (Math.abs(sides[base + 4]! - sides[next * 12]!) > 1e-9) joins.push(next);
    }
    expect(joins).toEqual([27]);
    expect(moduleToBlenderBoxes({ ...mass, orientation: 90 })[0]!.geometry!.cornerUvMetres).toEqual(uv);
  });
});

describe('rotated assembly stack', () => {
  it('keeps the top and recessed plinth over a cabinet facing the opposite wall', () => {
    const b = moduleToBlenderBoxes({ ...base, orientation: 180, x: 3000, y: 2000, skirtingSpec: { material: 'Black plinth', thicknessMm: 15 } });
    const top = b.find(x => x.materialName === 'countertop')!;
    expect(top.x).toBeCloseTo(2400);
    expect(top.z).toBeCloseTo(1420);
    const skirts = b.filter(x => x.materialName === 'Black plinth');
    expect(skirts).toHaveLength(4);
    expect(skirts.every(x => Math.min(x.width, x.depth) === 15)).toBe(true);
    expect(Math.max(...skirts.map(s => s.z + s.depth))).toBeCloseTo(2000);
    expect(b.some(x => x.materialName === 'skirting')).toBe(false);
  });
});
it('softens shared mesh edges in a render without changing vertices, indices or hard creases', () => {
  const geometry = { positions: [
    0, 0, 0, 1, 0, 0, 0, 1, 0,
    1, 0, 0, 0, 0, 0, 0, -.8, -.6,
  ] };
  const flat = meshCornerNormals(geometry, 30);
  const smooth = meshCornerNormals(geometry, 45);
  expect(flat.slice(0, 3)).toEqual([0, 0, 1]);
  expect(smooth[1]).toBeCloseTo(-.3162278);
  expect(smooth[2]).toBeCloseTo(.9486833);
  expect(smooth.slice(0, 3)).toEqual(smooth.slice(12, 15));
  expect(smooth.slice(6, 9)).toEqual([0, 0, 1]);
  const unit = { ...base, importMeshGeometry: geometry, importMeshSmoothAngleDeg: 45 };
  const compiled = moduleToBlenderBoxes(looseRecordToModule(unit))[0]!;
  expect(compiled.geometry).toEqual({ ...geometry, cornerNormals: smooth });
  expect(moduleToBlenderBoxes({ ...unit, importMeshSmoothAngleDeg: undefined })[0]?.geometry).toEqual(geometry);
});

it('exports the saved smoothing angle on a traced massing profile independently of its finish', () => {
  const unit = looseRecordToModule({
    ...base, type: 'massing', width: 600, depth: 24, material: 'Travertine',
    localMaterialId: 'project-stone', massingProfile: groovedMassingProfile(600, 24),
  });
  const flat = moduleToBlenderBoxes(unit)[0]!.geometry!;
  const smooth = moduleToBlenderBoxes({ ...unit, importMeshSmoothAngleDeg: 60 })[0]!.geometry!;
  expect(flat.cornerNormals).toBeUndefined();
  expect(smooth).toEqual({ ...flat, cornerNormals: meshCornerNormals(flat, 60) });
  expect(smooth.cornerNormals).not.toEqual(meshCornerNormals(flat, 0));
});
