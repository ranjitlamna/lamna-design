import type {
  ConstructionMethod,
  ConstructionMethodTypeDefault,
  CreateConstructionMethodRequest,
  EdgebandSpec,
  MachiningDefaults,
  ModuleType,
  UpdateConstructionMethodRequest,
} from '@lamna/types';
import { ModuleTypeSchema } from '@lamna/types';
import { prisma } from '../db.js';
import { BadRequest, NotFound } from '../errors.js';
import * as audit from './audit.service.js';

type DbRow = {
  id: string;
  orgId: string;
  name: string;
  carcassMaterial: string;
  backMaterial: string;
  edgebandSpecJson: string;
  hardwareJson: string;
  machiningDefaultsJson: string;
  isOrgDefault: boolean;
  createdAt: Date;
  updatedAt: Date;
};

function parseJson<T>(raw: string, fallback: T): T {
  try {
    return JSON.parse(raw) as T;
  } catch {
    return fallback;
  }
}

export function rowToDto(row: DbRow): ConstructionMethod {
  return {
    id: row.id,
    orgId: row.orgId,
    name: row.name,
    carcassMaterial: row.carcassMaterial,
    backMaterial: row.backMaterial,
    edgebandSpec: parseJson<EdgebandSpec>(row.edgebandSpecJson, {}),
    hardware: parseJson(row.hardwareJson, []),
    machiningDefaults: parseJson<MachiningDefaults>(row.machiningDefaultsJson, {}),
    isOrgDefault: row.isOrgDefault,
    createdAt: row.createdAt.toISOString(),
    updatedAt: row.updatedAt.toISOString(),
  };
}

async function clearOrgDefault(orgId: string, exceptId?: string) {
  await prisma.constructionMethod.updateMany({
    where: { orgId, isOrgDefault: true, ...(exceptId ? { id: { not: exceptId } } : {}) },
    data: { isOrgDefault: false },
  });
}

export async function listForOrg(orgId: string): Promise<ConstructionMethod[]> {
  const rows = await prisma.constructionMethod.findMany({
    where: { orgId },
    orderBy: [{ isOrgDefault: 'desc' }, { name: 'asc' }],
  });
  return rows.map(rowToDto);
}

export async function create(
  orgId: string,
  actorId: string,
  input: CreateConstructionMethodRequest
): Promise<ConstructionMethod> {
  if (input.isOrgDefault) await clearOrgDefault(orgId);
  const created = await prisma.constructionMethod.create({
    data: {
      orgId,
      name: input.name,
      carcassMaterial: input.carcassMaterial,
      backMaterial: input.backMaterial,
      edgebandSpecJson: JSON.stringify(input.edgebandSpec ?? {}),
      hardwareJson: JSON.stringify(input.hardware ?? []),
      machiningDefaultsJson: JSON.stringify(input.machiningDefaults ?? {}),
      isOrgDefault: input.isOrgDefault ?? false,
    },
  });
  await audit.record({
    orgId,
    actorId,
    action: 'constructionMethod.create',
    subjectType: 'ConstructionMethod',
    subjectId: created.id,
  });
  return rowToDto(created);
}

export async function update(
  orgId: string,
  actorId: string,
  id: string,
  input: UpdateConstructionMethodRequest
): Promise<ConstructionMethod> {
  const existing = await prisma.constructionMethod.findFirst({ where: { id, orgId } });
  if (!existing) throw NotFound('Construction method not found');
  if (input.isOrgDefault) await clearOrgDefault(orgId, id);
  const updated = await prisma.constructionMethod.update({
    where: { id },
    data: {
      ...(input.name !== undefined ? { name: input.name } : {}),
      ...(input.carcassMaterial !== undefined ? { carcassMaterial: input.carcassMaterial } : {}),
      ...(input.backMaterial !== undefined ? { backMaterial: input.backMaterial } : {}),
      ...(input.edgebandSpec !== undefined
        ? { edgebandSpecJson: JSON.stringify(input.edgebandSpec) }
        : {}),
      ...(input.hardware !== undefined ? { hardwareJson: JSON.stringify(input.hardware) } : {}),
      ...(input.machiningDefaults !== undefined
        ? { machiningDefaultsJson: JSON.stringify(input.machiningDefaults) }
        : {}),
      ...(input.isOrgDefault !== undefined ? { isOrgDefault: input.isOrgDefault } : {}),
    },
  });
  await audit.record({
    orgId,
    actorId,
    action: 'constructionMethod.update',
    subjectType: 'ConstructionMethod',
    subjectId: id,
  });
  return rowToDto(updated);
}

export async function remove(orgId: string, actorId: string, id: string): Promise<void> {
  const existing = await prisma.constructionMethod.findFirst({ where: { id, orgId } });
  if (!existing) throw NotFound('Construction method not found');
  await prisma.constructionMethodTypeDefault.deleteMany({ where: { constructionMethodId: id } });
  await prisma.constructionMethod.delete({ where: { id } });
  await audit.record({
    orgId,
    actorId,
    action: 'constructionMethod.delete',
    subjectType: 'ConstructionMethod',
    subjectId: id,
  });
}

export async function getTypeDefaults(orgId: string): Promise<ConstructionMethodTypeDefault[]> {
  const rows = await prisma.constructionMethodTypeDefault.findMany({
    where: { orgId },
    orderBy: { moduleType: 'asc' },
  });
  return rows.map((r) => ({
    moduleType: ModuleTypeSchema.parse(r.moduleType),
    constructionMethodId: r.constructionMethodId,
  }));
}

export async function setTypeDefault(
  orgId: string,
  actorId: string,
  moduleType: ModuleType,
  constructionMethodId: string
): Promise<ConstructionMethodTypeDefault> {
  const method = await prisma.constructionMethod.findFirst({
    where: { id: constructionMethodId, orgId },
  });
  if (!method) throw NotFound('Construction method not found');
  const row = await prisma.constructionMethodTypeDefault.upsert({
    where: { orgId_moduleType: { orgId, moduleType } },
    create: { orgId, moduleType, constructionMethodId },
    update: { constructionMethodId },
  });
  await audit.record({
    orgId,
    actorId,
    action: 'constructionMethod.setTypeDefault',
    subjectType: 'ConstructionMethodTypeDefault',
    subjectId: row.id,
    meta: { moduleType, constructionMethodId },
  });
  return { moduleType, constructionMethodId };
}

export async function clearTypeDefault(
  orgId: string,
  actorId: string,
  moduleType: ModuleType
): Promise<void> {
  if (!ModuleTypeSchema.safeParse(moduleType).success) {
    throw BadRequest('Invalid module type');
  }
  await prisma.constructionMethodTypeDefault.deleteMany({ where: { orgId, moduleType } });
  await audit.record({
    orgId,
    actorId,
    action: 'constructionMethod.clearTypeDefault',
    subjectType: 'ConstructionMethodTypeDefault',
    subjectId: moduleType,
  });
}
