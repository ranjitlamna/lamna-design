import { prisma } from '../db.js';
import { BadRequest, NotFound } from '../errors.js';

export async function listOemPartners(orgId: string) {
  return prisma.oemPartner.findMany({
    where: { orgId },
    orderBy: { name: 'asc' },
  });
}

export async function createOemPartner(
  orgId: string,
  input: { name: string; machineSerial?: string; notes?: string; businessUnitId?: string }
) {
  const name = input.name.trim().slice(0, 120);
  if (!name) throw BadRequest('Name required');
  return prisma.oemPartner.create({
    data: {
      orgId,
      name,
      machineSerial: input.machineSerial?.trim().slice(0, 80) || null,
      notes: input.notes?.trim().slice(0, 4000) || null,
      businessUnitId: input.businessUnitId || null,
    },
  });
}

export async function getOemPartnerOrThrow(orgId: string, id: string) {
  const row = await prisma.oemPartner.findFirst({ where: { id, orgId } });
  if (!row) throw NotFound('OEM partner not found');
  return row;
}
