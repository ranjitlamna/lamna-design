import { prisma } from '../db.js';
import { NotFound } from '../errors.js';
import * as audit from './audit.service.js';

export async function listForOrg(orgId: string, cursor?: string, limit = 50) {
  const items = await prisma.project.findMany({
    where: { orgId },
    take: limit + 1,
    cursor: cursor ? { id: cursor } : undefined,
    skip: cursor ? 1 : 0,
    orderBy: [{ updatedAt: 'desc' }, { id: 'desc' }],
  });
  const hasMore = items.length > limit;
  const trimmed = hasMore ? items.slice(0, limit) : items;
  return {
    items: trimmed.map((p) => ({
      id: p.id,
      orgId: p.orgId,
      name: p.name,
      createdAt: p.createdAt.toISOString(),
      updatedAt: p.updatedAt.toISOString(),
    })),
    nextCursor: hasMore ? trimmed[trimmed.length - 1]?.id : undefined,
  };
}

export async function create(orgId: string, actorId: string, name: string) {
  const project = await prisma.project.create({
    data: { orgId, name },
  });
  await audit.record({
    orgId,
    actorId,
    action: 'project.create',
    subjectType: 'Project',
    subjectId: project.id,
  });
  return project;
}

export async function getOrThrow(orgId: string, id: string) {
  const project = await prisma.project.findFirst({ where: { id, orgId } });
  if (!project) throw NotFound('Project not found');
  return project;
}

export async function rename(orgId: string, actorId: string, id: string, name: string) {
  await getOrThrow(orgId, id);
  const updated = await prisma.project.update({ where: { id }, data: { name } });
  await audit.record({
    orgId,
    actorId,
    action: 'project.rename',
    subjectType: 'Project',
    subjectId: id,
    meta: { name },
  });
  return updated;
}

export async function remove(orgId: string, actorId: string, id: string) {
  await getOrThrow(orgId, id);
  await prisma.project.delete({ where: { id } });
  await audit.record({
    orgId,
    actorId,
    action: 'project.delete',
    subjectType: 'Project',
    subjectId: id,
  });
}
