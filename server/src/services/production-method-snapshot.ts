import { ModuleTypeSchema, type DesignState } from '@lamna/types';
import { resolveWorkscopeRooms } from '@lamna/parametric';
import { prisma } from '../db.js';
import { BadRequest } from '../errors.js';
import { rowToDto } from './construction-method.service.js';

/** Only the organization master can supply rules for a new design revision. */
export async function captureProductionMethods(state: DesignState, orgId: string) {
  const rooms = [...state.rooms, ...(state.floors ?? []).flatMap(f => f.rooms ?? []),
    ...(state.buildings ?? []).flatMap(b => b.floors.flatMap(f => f.rooms ?? []))];
  const ids = [state.constructionMethodId, ...rooms.map(room => room.constructionMethodId)].filter((id): id is string => !!id);
  const typeDefaults = await prisma.constructionMethodTypeDefault.findMany({ where: { orgId } });
  const methods = await prisma.constructionMethod.findMany({
    where: { orgId, OR: [{ isOrgDefault: true }, { id: { in: [...ids, ...typeDefaults.map(d => d.constructionMethodId)] } }] },
  });
  return { ...state, productionMethods: methods.length ? {
    methods: methods.map(rowToDto),
    typeDefaults: typeDefaults.map(d => ({ moduleType: ModuleTypeSchema.parse(d.moduleType), constructionMethodId: d.constructionMethodId })),
  } : undefined };
}

export function requireIssuedMethods(state: DesignState) {
  const known = new Set(state.productionMethods?.methods.map(m => m.id));
  const selected = [state.constructionMethodId, ...resolveWorkscopeRooms(state).map(room => room.constructionMethodId)];
  if (selected.some(id => id && !known.has(id))) {
    throw BadRequest('Construction method has no saved specification. Select an available method and save a new design revision before release.');
  }
}
