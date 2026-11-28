import { ProjectSettingsSchema, type ProjectSettings } from '@lamna/types';
import { readLpProject } from './lamnaplus-cutlist.service.js';
import { prisma } from '../db.js';
import { BadRequest, NotFound } from '../errors.js';
import * as audit from './audit.service.js';
import { businessUnitWhere } from '../lib/businessUnitAccess.js';

export async function listForOrg(
  orgId: string,
  cursor?: string,
  limit = 50,
  businessUnitId?: string | null
) {
  const items = await prisma.project.findMany({
    where: businessUnitWhere(orgId, businessUnitId),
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
      salesChannelId: p.salesChannelId ?? null,
      businessUnitId: p.businessUnitId ?? null,
      createdAt: p.createdAt.toISOString(),
      updatedAt: p.updatedAt.toISOString(),
    })),
    nextCursor: hasMore ? trimmed[trimmed.length - 1]?.id : undefined,
  };
}

export async function getOrgDesignDefaults(orgId: string, asOf = new Date()): Promise<ProjectSettings> {
  const revision = await prisma.orgDesignDefault.findFirst({
    where: { orgId, createdAt: { lte: asOf } },
    orderBy: [{ createdAt: 'desc' }, { id: 'desc' }],
  });
  return ProjectSettingsSchema.parse(revision?.settings ?? { rules: [], bands: [] });
}

export async function saveOrgDesignDefaults(orgId: string, settings: ProjectSettings) {
  await prisma.orgDesignDefault.create({ data: { orgId, settings } });
  return settings;
}

export async function ensureProjectForSettings(orgId: string, token: string | undefined, id: string) {
  const existing = await prisma.project.findUnique({ where: { id } });
  if (existing || !/^[1-9]\d{0,14}$/.test(id)) return getOrThrow(orgId, id);
  if (!token) throw NotFound('Project not found');
  const upstream = await readLpProject(token, Number(id));
  if (!upstream.createdAt) throw BadRequest('LamnaPlus project creation date is missing');
  const createdAt = new Date(upstream.createdAt);
  const designSettings = await getOrgDesignDefaults(orgId, createdAt);
  await prisma.project.createMany({
    data: [{ id, orgId, name: upstream.name, lamnaPlusProjectId: id, createdAt, designSettings }],
    skipDuplicates: true,
  });
  return getOrThrow(orgId, id);
}

export async function create(orgId: string, actorId: string, name: string) {
  const createdAt = new Date();
  const designSettings = await getOrgDesignDefaults(orgId, createdAt);
  const project = await prisma.project.create({
    data: { orgId, name, createdAt, designSettings },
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

/** BI-C3 — set default sales channel for designs under this project. */
export async function patchProjectSalesChannel(
  orgId: string,
  actorId: string,
  id: string,
  salesChannelId: string | null
) {
  await getOrThrow(orgId, id);
  if (salesChannelId) {
    const ch = await prisma.salesChannel.findFirst({ where: { id: salesChannelId, orgId } });
    if (!ch) throw BadRequest('Unknown sales channel');
  }
  const updated = await prisma.project.update({ where: { id }, data: { salesChannelId } });
  await audit.record({
    orgId,
    actorId,
    action: 'project.sales_channel.update',
    subjectType: 'Project',
    subjectId: id,
    meta: { salesChannelId },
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
