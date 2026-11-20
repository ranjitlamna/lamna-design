export type CatalogScopeKey = 'default' | 'org' | 'personal' | 'vendor';

export function deriveCatalogScope(row: {
  orgId: string | null;
  customModuleId?: string | null;
  promotedToOrgCatalog?: boolean | null;
  ownerUserId?: string | null;
}): CatalogScopeKey {
  if (!row.orgId) return 'default';
  if (row.promotedToOrgCatalog) return 'org';
  if (row.ownerUserId) return 'personal';
  if (row.customModuleId) return 'personal';
  return 'org';
}

/** Personal SKUs stay with the owner unless promoted or admin lists all. */
export function catalogItemVisibleToUser(
  row: { ownerUserId?: string | null; promotedToOrgCatalog?: boolean | null; orgId?: string | null },
  userId: string,
  opts?: { adminAll?: boolean }
): boolean {
  if (opts?.adminAll) return true;
  /** Platform / built-in DB rows (`orgId` null) stay visible to every org. */
  if (row.orgId === null) return true;
  if (row.promotedToOrgCatalog) return true;
  if (!row.ownerUserId) return true;
  return row.ownerUserId === userId;
}
