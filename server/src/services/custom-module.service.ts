import type { CustomModuleParameter, PanelDefinition } from '@lamna/types';
import { prisma } from '../db.js';
import { NotFound } from '../errors.js';
import * as audit from './audit.service.js';
import {
  buildCarcassParamEnv,
  panelsToCutlistRows,
  resolveAllPanels,
} from '@lamna/parametric';

function parseParameters(raw: string | null | undefined): CustomModuleParameter[] | undefined {
  if (!raw?.trim()) return undefined;
  try {
    const v = JSON.parse(raw) as unknown;
    if (!Array.isArray(v)) return undefined;
    return v as CustomModuleParameter[];
  } catch {
    return undefined;
  }
}

export async function listForOrg(orgId: string) {
  const rows = await prisma.customModule.findMany({
    where: { orgId },
    orderBy: { updatedAt: 'desc' },
  });
  return rows.map((r) => ({
    id: r.id,
    name: r.name,
    panels: JSON.parse(r.panels) as PanelDefinition[],
    parameters: parseParameters(r.parameters),
    defaultWidth: r.defaultWidth,
    defaultHeight: r.defaultHeight,
    defaultDepth: r.defaultDepth,
    createdAt: r.createdAt.toISOString(),
  }));
}

export async function create(
  orgId: string,
  actorId: string,
  input: {
    name: string;
    panels: PanelDefinition[];
    parameters?: CustomModuleParameter[];
    defaultWidth: number;
    defaultHeight: number;
    defaultDepth: number;
  }
) {
  const created = await prisma.customModule.create({
    data: {
      orgId,
      authorId: actorId,
      name: input.name,
      panels: JSON.stringify(input.panels),
      parameters: input.parameters?.length ? JSON.stringify(input.parameters) : null,
      defaultWidth: input.defaultWidth,
      defaultHeight: input.defaultHeight,
      defaultDepth: input.defaultDepth,
    },
  });
  await audit.record({
    orgId,
    actorId,
    action: 'customModule.create',
    subjectType: 'CustomModule',
    subjectId: created.id,
  });
  return {
    id: created.id,
    name: created.name,
    panels: JSON.parse(created.panels) as PanelDefinition[],
    parameters: parseParameters(created.parameters),
    defaultWidth: created.defaultWidth,
    defaultHeight: created.defaultHeight,
    defaultDepth: created.defaultDepth,
    createdAt: created.createdAt.toISOString(),
  };
}

/**
 * Publish a parametric custom module as a catalog SKU for this org (Infurnia
 * “save to personal catalog”). `customModuleId` on the row wires cutlist / 3D
 * to the stored panel graph; other orgs never see this SKU.
 */
export async function publishToOrgCatalog(orgId: string, actorId: string, customModuleId: string) {
  const cm = await prisma.customModule.findFirst({ where: { id: customModuleId, orgId } });
  if (!cm) throw NotFound('Custom module not found');
  const panels = JSON.parse(cm.panels) as PanelDefinition[];
  const parameters = parseParameters(cm.parameters);
  const thick = panels[0]?.thick ?? 18;
  const env = buildCarcassParamEnv({
    width: cm.defaultWidth,
    height: cm.defaultHeight,
    depth: cm.defaultDepth,
    thick,
    shelves: 0,
    drawers: 0,
    drawerHeight: 150,
    parameters,
  });
  const resolvedPanels = resolveAllPanels(panels, env);
  const cutlist = panelsToCutlistRows(resolvedPanels);

  const item = await prisma.catalogItem.create({
    data: {
      orgId,
      ownerUserId: actorId,
      name: cm.name,
      type: 'custom',
      domain: 'module',
      defaultWidth: cm.defaultWidth,
      defaultHeight: cm.defaultHeight,
      defaultDepth: cm.defaultDepth,
      defaultThick: thick,
      defaultShelves: 0,
      defaultDrawers: 0,
      customModuleId: cm.id,
      moduleParametersJson: parameters?.length ? JSON.stringify(parameters) : null,
      publishedCutlistJson: cutlist.length ? JSON.stringify(cutlist) : null,
      publishedPanelsRawJson: panels.length ? JSON.stringify(panels) : null,
    },
  });
  await audit.record({
    orgId,
    actorId,
    action: 'customModule.publish_catalog',
    subjectType: 'CatalogItem',
    subjectId: item.id,
    meta: { sourceCustomModuleId: customModuleId },
  });
  return { catalogItemId: item.id };
}

export async function remove(orgId: string, actorId: string, id: string) {
  const existing = await prisma.customModule.findFirst({ where: { id, orgId } });
  if (!existing) throw NotFound('Custom module not found');
  await prisma.customModule.delete({ where: { id } });
  await audit.record({
    orgId,
    actorId,
    action: 'customModule.delete',
    subjectType: 'CustomModule',
    subjectId: id,
  });
}
