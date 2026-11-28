import { describe, expect, it } from 'vitest';
import { catalogPlacementRefusal } from './catalogPlacement';

describe('catalogPlacementRefusal', () => {
  it('blocks an unresolved or retired variant and allows a qualified one', () => {
    expect(catalogPlacementRefusal({ name: 'Base 600', purchasingStatus: 'unresolved' })).toContain('purchasing list');
    expect(catalogPlacementRefusal({ name: 'Old hinge', purchasingStatus: 'retired' })).toContain('retired');
    expect(catalogPlacementRefusal({ name: 'Base 600', purchasingStatus: 'qualified' })).toBeUndefined();
    expect(catalogPlacementRefusal({ name: 'Base 600' })).toBeUndefined();
  });
});
