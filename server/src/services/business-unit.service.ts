import { prisma } from '../db.js';
import { BadRequest, NotFound } from '../errors.js';
import { slugifyBusinessUnit } from '../lib/businessUnitAccess.js';

export async function listBusinessUnits(orgId: string) {
  return prisma.businessUnit.findMany({
    where: { orgId },
    orderBy: { name: 'asc' },
  });
}

export async function createBusinessUnit(orgId: string, name: string, slug?: string) {
  const trimmed = name.trim().slice(0, 80);
  if (!trimmed) throw BadRequest('Name required');
  const s = (slug?.trim() || slugifyBusinessUnit(trimmed)).slice(0, 64);
  return prisma.businessUnit.create({
    data: { orgId, name: trimmed, slug: s },
  });
}

export async function getBusinessUnitOrThrow(orgId: string, id: string) {
  const row = await prisma.businessUnit.findFirst({ where: { id, orgId } });
  if (!row) throw NotFound('Business unit not found');
  return row;
}
