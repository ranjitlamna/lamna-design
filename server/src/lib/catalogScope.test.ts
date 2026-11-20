import { describe, expect, it } from 'vitest';
import { catalogItemVisibleToUser, deriveCatalogScope } from './catalogScope.js';

describe('K7 catalog scope', () => {
  it('treats ownerUserId + unpromoted as personal', () => {
    expect(
      deriveCatalogScope({
        orgId: 'org1',
        ownerUserId: 'u1',
        promotedToOrgCatalog: false,
      })
    ).toBe('personal');
  });

  it('promoted SKU is org even with ownerUserId', () => {
    expect(
      deriveCatalogScope({
        orgId: 'org1',
        ownerUserId: 'u1',
        promotedToOrgCatalog: true,
      })
    ).toBe('org');
  });

  it('hides another user personal SKU', () => {
    expect(
      catalogItemVisibleToUser(
        { orgId: 'org1', ownerUserId: 'u1', promotedToOrgCatalog: false },
        'u2'
      )
    ).toBe(false);
    expect(
      catalogItemVisibleToUser(
        { orgId: 'org1', ownerUserId: 'u1', promotedToOrgCatalog: false },
        'u1'
      )
    ).toBe(true);
  });

  it('keeps platform SKUs visible even with ownerUserId', () => {
    expect(
      catalogItemVisibleToUser(
        { orgId: null, ownerUserId: 'u1', promotedToOrgCatalog: false },
        'u2'
      )
    ).toBe(true);
  });
});
