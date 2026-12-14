import { describe, expect, it } from 'vitest';
import { kitchenCollection } from './kitchenCollections.js';
import { catalogFurnitureParts, furnitureLampSettings } from './furniture.js';
import { DECOR_SEED } from './decorCatalog.js';
import { placeCatalogDecor } from './decorPlacement.js';
import type { DecorInstance } from '@lamna/types';

const atOrigin = (catalogItemId: string): DecorInstance => ({
  id: 'test',
  catalogItemId,
  position: { x: 0, y: 0 },
  orientation: 0,
  scale: 1,
  z: 0,
});
describe('kitchen collection', () => {
  it('resolves every unique SKU to finite, positive geometry', () => {
    const ids = new Set(DECOR_SEED.map((e) => e.id));
    expect(new Set(kitchenCollection.map((e) => e.id)).size).toBe(kitchenCollection.length);
    expect(kitchenCollection.length).toBeGreaterThan(2000);
    for (const e of kitchenCollection) {
      const parts = catalogFurnitureParts(atOrigin(e.id));
      const shaped = parts.length > 1 || (parts[0]?.profile?.length ?? 0) > 4;
      expect(
        ids.has(e.id) &&
          shaped &&
          parts.every(
            (p) => p.center.every(Number.isFinite) && p.size.every((v) => Number.isFinite(v) && v > 0),
          ),
        e.id,
      ).toBe(true);
    }
  });
  it('preserves total luminous flux across the three-head configurations and honors off', () => {
    for (const entry of kitchenCollection.filter(
      (e) => e.group === 'lighting' && e.slug.endsWith('-2-2-0'),
    )) {
      const instance = atOrigin(entry.id);
      const flux = () => catalogFurnitureParts(instance).reduce((n, p) => n + (p.lightBulb?.lumens ?? 0), 0);
      expect(flux()).toBeCloseTo(furnitureLampSettings(instance)!.lumens);
      instance.lamp = { on: false, lumens: 690, kelvin: 3100 };
      expect(flux()).toBe(0);
    }
  });
  it('identifies closed opal diffusers without changing analytic task lamps', () => {
    for (const [key, opal] of [['sconce', true], ['globe', true], ['bell', undefined]] as const) {
      const instance = atOrigin('built-in:decor:collection-' + key + '-2-0-0');
      instance.lamp = { on: true, lumens: 180, kelvin: 3100 };
      const diffuser = catalogFurnitureParts(instance).find(part => part.lightBulb);
      expect(diffuser?.lightBulb?.opalDiffuser).toBe(opal);
      expect(diffuser?.lightBulb?.lumens).toBe(180);
    }
  });
  it('gives a microwave a keypad, an oven a pull and an espresso machine a drip tray', () => {
    const parts = (slug: string) => catalogFurnitureParts(atOrigin('built-in:decor:' + slug));
    expect(parts('app-mw-built').filter((p) => p.color === '#909398')).toHaveLength(12);
    expect(parts('app-oven-built').some((p) => p.finish === 'brushed-steel' && p.metalness === 1 && p.size[0] > 450)).toBe(true);
    expect(parts('collection-espresso-2-0-0').filter((p) => p.color === '#19232b').length).toBeGreaterThan(7);
    expect(parts('collection-bottom-2-0-0').filter((p) => p.finish === 'brushed-steel')).toHaveLength(2);
  });
  it.each([['app-oven-built', 1], ['app-oven-double', 2]] as const)(
    'recesses %s windows behind the rim and supports each exterior pull',
    (slug, compartments) => {
      const model = atOrigin('built-in:decor:' + slug);
      const parts = catalogFurnitureParts({ ...model, orientation: 90, z: 760, scale: .92 });
      const glass = parts.filter((p) => p.color === '#161f27');
      const pulls = parts.filter((p) => p.finish === 'brushed-steel' && p.color === '#aeb3b5' && p.metalness === 1);
      const rim = parts.filter((p) => p.color === '#19232b' && p.size[2] === 0.028 * 560 * .92);
      const front = (p: (typeof parts)[number]) => p.center[0] + p.size[2] / 2;
      expect(glass).toHaveLength(compartments);
      expect(pulls).toHaveLength(compartments);
      expect(rim).toHaveLength(4 * compartments);
      expect(parts.some((p) => p.color === '#566069')).toBe(false);
      for (const [i, pane] of glass.entries()) {
        expect(pane.metalness ?? 0).toBe(0);
        expect(pane.roughness).toBe(.15);
        expect(front(pane)).toBeLessThan(front(rim[4 * i]!));
        expect(front(pulls[i]!)).toBeGreaterThan(front(rim[4 * i]!));
        const brackets = parts.filter((p) => p.metalness === .78 && p.center[1] === pulls[i]!.center[1]);
        expect(brackets).toHaveLength(2);
        expect(brackets.every((bracket) => front(bracket) > front(rim[4 * i]!) &&
          front(bracket) > pulls[i]!.center[0] - pulls[i]!.size[2] / 2)).toBe(true);
      }
    },
  );
  it.each([['app-oven-built', 1], ['app-oven-double', 2]] as const)(
    'opens a recessed optical cavity for each %s glazed door',
    (slug, compartments) => {
      const instance = atOrigin('built-in:decor:' + slug);
      const opaque = catalogFurnitureParts(instance);
      const parts = catalogFurnitureParts({ ...instance, ovenDoorGlazing: 'smoked' });
      const panes = parts.filter(part => part.finish === 'oven-door-glass');
      expect(panes).toHaveLength(compartments);
      expect(opaque.some(part => part.finish === 'oven-door-glass')).toBe(false);
      expect(parts.filter(part => part.finish === 'brushed-steel' && part.color === '#aeb3b5' && part.metalness === 1)).toEqual(
        opaque.filter(part => part.finish === 'brushed-steel' && part.color === '#aeb3b5' && part.metalness === 1),
      );
      for (const pane of panes) {
        expect(pane.size[2]).toBeCloseTo(5);
        const rayY = pane.center[1];
        const blockers = parts.filter(part => part !== pane &&
          Math.abs(part.center[0]) < part.size[0] / 2 &&
          Math.abs(part.center[1] - rayY) < part.size[1] / 2 &&
          part.center[2] > -200);
        expect(blockers).toEqual([]);
      }
    },
  );
  it('places an under-cabinet bar on the underside of the selected wall unit', () => {
    const bar = DECOR_SEED.find((e) => e.id === 'built-in:decor:collection-strip-2-0-0')!;
    const module = {
      id: 'wall-unit',
      type: 'wall' as const,
      x: 100,
      y: 100,
      width: 800,
      height: 700,
      depth: 350,
      thick: 18,
      shelves: 1,
      drawers: 0,
      material: 'oak',
      mountBottomMm: 1530,
    };
    const placed = placeCatalogDecor(
      bar,
      { id: 'room', name: 'Kitchen', walls: [], modules: [module] },
      { x: 160, y: 150 },
      'bar',
      module.id,
    );
    expect(placed.z + bar.defaultHeight).toBe(1530);
  });
  it('coats only the doors of every enamel refrigerator, independent of a saved tint', () => {
    const items = kitchenCollection.filter(e => e.group === 'cold' && e.name.endsWith(' / Enamel'));
    expect(items).toHaveLength(60);
    for (const e of items) {
      const tint = '#aeb4b9'; // Painted the colour of steel, not bare steel.
      const parts = catalogFurnitureParts({ ...atOrigin(e.id), tint, orientation: 90 });
      const doors = parts.filter(p => p.finish === 'appliance-enamel');
      expect(doors).toHaveLength(e.key === 'french' ? 3 : e.key === 'wine' ? 1 : 2);
      for (const door of doors) {
        expect(door.color).toBe(tint);
        expect(door.metalness ?? 0).toBe(0);
        expect(door.roughness).toBe(.26);
      }
      expect(parts.some(p => p.metalness === .83 && !p.finish)).toBe(true);
    }
    const steel = catalogFurnitureParts({ ...atOrigin('built-in:decor:collection-french-2-0-0'), tint: '#dbdad3' });
    expect(steel.some(p => p.finish === 'appliance-enamel')).toBe(false);
  });
});
