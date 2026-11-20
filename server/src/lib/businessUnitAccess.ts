/** X3 — optional branch filter. Empty query = org-wide (compat). */
export function businessUnitWhere(orgId: string, businessUnitId?: string | null): {
  orgId: string;
  businessUnitId?: string | null;
} {
  if (!businessUnitId?.trim()) return { orgId };
  return { orgId, businessUnitId: businessUnitId.trim() };
}

export function slugifyBusinessUnit(name: string): string {
  const s = name
    .trim()
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-|-$/g, '')
    .slice(0, 64);
  return s || 'unit';
}
