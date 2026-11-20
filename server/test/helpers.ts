import jwt from 'jsonwebtoken';
import type { Role } from '@lamna/types';
import { prisma } from '../src/db.js';

export interface TestUser {
  id: string;
  orgId: string;
  email: string;
  roles: Role[];
  token: string;
}

export async function ensureOrg(orgId: string, name = 'Test Org') {
  await prisma.org.upsert({
    where: { id: orgId },
    create: { id: orgId, name },
    update: {},
  });
}

export async function ensureUser(opts: {
  id: string;
  orgId: string;
  email?: string;
  roles?: Role[];
}): Promise<TestUser> {
  const roles = opts.roles ?? ['member'];
  const email = opts.email ?? `${opts.id}@example.test`;
  await ensureOrg(opts.orgId);
  await prisma.user.upsert({
    where: { id: opts.id },
    create: { id: opts.id, orgId: opts.orgId, email, roles: roles.join(',') },
    update: { orgId: opts.orgId, email, roles: roles.join(',') },
  });
  const token = jwt.sign(
    { userId: opts.id, orgId: opts.orgId, email, roles },
    process.env.JWT_SECRET as string,
    { algorithm: 'HS256', expiresIn: '1h' }
  );
  return { id: opts.id, orgId: opts.orgId, email, roles, token };
}

export async function resetDatabase() {
  // Order matters because of FKs.
  await prisma.apiKey.deleteMany();
  await prisma.webhookDelivery.deleteMany();
  await prisma.webhookSubscription.deleteMany();
  await prisma.auditLog.deleteMany();
  await prisma.shareTokenRevocation.deleteMany();
  await prisma.comment.deleteMany();
  await prisma.notification.deleteMany();
  await prisma.mesUsageRecord.deleteMany();
  await prisma.productionDesign.deleteMany();
  await prisma.workOrder.deleteMany();
  await prisma.renderJob.deleteMany();
  await prisma.renderCredits.deleteMany();
  await prisma.designVersion.deleteMany();
  await prisma.design.deleteMany();
  await prisma.project.deleteMany();
  await prisma.customModule.deleteMany();
  await prisma.material.deleteMany();
  await prisma.oemPartner.deleteMany();
  await prisma.catalogItem.deleteMany();
  await prisma.user.deleteMany();
  await prisma.businessUnit.deleteMany();
  await prisma.org.deleteMany();
}
