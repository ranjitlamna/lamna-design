import { describe, expect, it } from 'vitest';
import { businessUnitWhere, slugifyBusinessUnit } from './businessUnitAccess.js';

describe('X3 business unit filter', () => {
  it('omits branch when query empty so existing lists stay org-wide', () => {
    expect(businessUnitWhere('org1')).toEqual({ orgId: 'org1' });
    expect(businessUnitWhere('org1', '  ')).toEqual({ orgId: 'org1' });
  });

  it('adds FK when id present', () => {
    expect(businessUnitWhere('org1', 'bu-hyd')).toEqual({ orgId: 'org1', businessUnitId: 'bu-hyd' });
  });

  it('slugifies names', () => {
    expect(slugifyBusinessUnit('Hyderabad Factory')).toBe('hyderabad-factory');
  });
});
