import { describe, expect, it } from 'vitest';
import type { Module } from '@lamna/types';
import { componentFittingIssue } from './componentFittingCompatibility.js';
import { fittingRef, hafeleMetalDrawer, hettichMetalDrawer, tandemBox, withWidthMatchedBottle } from './componentFittingProfiles.js';
import { moduleToCutlist } from './engine.js';

const base: Module = { id: 'fitting-test', x: 0, y: 0, type: 'base', width: 600, height: 720, depth: 580,
  thick: 18, shelves: 0, drawers: 3, material: 'White Laminate' };

describe('component fitting compatibility', () => {
  it('swaps the exact Ebco basket when cabinet width changes and blocks unsupported widths', () => {
    const narrow = { ...base, drawers: 0, width: 150, catalogItemId: 'built-in:cab:kpull-bottle-150x720x580' };
    const first = withWidthMatchedBottle(narrow);
    const second = withWidthMatchedBottle({ ...first, width: 200 });
    expect(first.catalogAccessoryRefs?.[0]?.hardwareSku).toBe('BPOSC2-100');
    expect(second.catalogAccessoryRefs?.[0]?.hardwareSku).toBe('BPOSC2-150');
    expect(withWidthMatchedBottle({ ...second, width: 225 }).catalogAccessoryRefs).toHaveLength(0);
    expect(componentFittingIssue({ ...second, width: 225 })).toContain('150, 200, or 250');
  });

  it('refuses a shelf in the Ebco corner mechanism bay and checks the clear dimensions', () => {
    const corner: Module = { ...base, catalogItemId: 'built-in:cab:kcorn-base-blind-900x720x580-blind',
      type: 'corner', drawers: 0, width: 900, depth: 550 };
    expect(componentFittingIssue({ ...corner, shelves: 1 }, 'MCM90G-L-AT')).toContain('no shelves');
    expect(componentFittingIssue({ ...corner, depth: 580 }, 'MCM90G-L-AT')).toContain('530–540');
    expect(componentFittingIssue(corner, 'MCM90G-L-AT')).toBeUndefined();
  });

  it.each([[hettichMetalDrawer, 540, 429, 540, 54], [hafeleMetalDrawer, 545, 421, 524, 63]] as const)(
    'uses the sourced bottom and back rules and retains a production hold', (profile, bw, bl, rw, rh) => {
      const module = { ...base, catalogItemId: 'built-in:cab:ktandem-base-600x720x580-3dr',
        catalogAccessoryRefs: [{ ...fittingRef(profile.sku, 'tandem-box', 3), metalDrawerProfile: profile }] };
      const rows = moduleToCutlist(module);
      expect(rows.find(row => row.panel === 'Drawer 1 Bottom')).toMatchObject({ width: bw, length: bl, thick: 16 });
      expect(rows.find(row => row.panel === 'Drawer 1 Back')).toMatchObject({ width: rw, length: rh, thick: 16 });
      expect(componentFittingIssue(module, profile.sku, profile)).toBeUndefined();
      expect(componentFittingIssue(module)).toContain('before production issue');
    },
  );

  it('uses the published metal system cut sizes instead of wooden sides and box fronts', () => {
    const metal = { ...base, catalogItemId: 'built-in:cab:ktandem-base-600x720x580-3dr',
      catalogAccessoryRefs: [fittingRef(tandemBox.sku, 'tandem-box', 3)] };
    const rows = moduleToCutlist(metal);
    expect(rows.find(row => row.panel === 'Drawer 1 Bottom')).toMatchObject({ width: 489, length: 426, thick: 16 });
    expect(rows.find(row => row.panel === 'Drawer 1 Back')).toMatchObject({ width: 477, length: 84, thick: 16 });
    expect(rows.some(row => /Drawer 1 Left Side|Drawer 1 Box Front/.test(row.panel))).toBe(false);
    expect(moduleToCutlist({ ...metal, width: 700 }).find(row => row.panel === 'Drawer 1 Bottom')?.width).toBe(589);
  });
});
