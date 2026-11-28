import { CustomCarcassDefaultsSchema, type CustomCarcassDefaults, type CustomModuleParameter, type PanelDefinition } from '@lamna/types';
import { prisma } from '../db.js';
import { BadRequest, NotFound } from '../errors.js';
import * as audit from './audit.service.js';
import {
  buildCarcassParamEnv,
  panelsToCutlistRows,
  resolveAllPanels,
} from '@lamna/parametric';

// Older templates stored the parameter array directly. Both shapes expose the same API.
function templateSettings(raw: string | null): { parameters?: CustomModuleParameter[]; carcassDefaults?: CustomCarcassDefaults } {
  if (!raw) return {};
  try {
    const value = JSON.parse(raw);
    if (Array.isArray(value)) return { parameters: value };
    const defaults = CustomCarcassDefaultsSchema.safeParse(value?.carcassDefaults);
    return { parameters: Array.isArray(value?.parameters) ? value.parameters : undefined,
      carcassDefaults: defaults.success ? defaults.data : undefined };
  } catch { return {}; }
}

function validateTemplate(panels: PanelDefinition[], env: Record<string, number>) {
  try { return resolveAllPanels(panels, env, true); }
  catch (e) { throw BadRequest(e instanceof Error ? e.message : 'Invalid panel formula'); }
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
    ...templateSettings(r.parameters),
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
    carcassDefaults?: CustomCarcassDefaults;
    panels: PanelDefinition[];
    parameters?: CustomModuleParameter[];
    defaultWidth: number;
    defaultHeight: number;
    defaultDepth: number;
  }
) {
  validateTemplate(input.panels, buildCarcassParamEnv({
    width: input.defaultWidth, depth: input.defaultDepth, height: input.defaultHeight,
    thick: input.panels[0]?.thick ?? 18, shelves: 0, drawers: 0, drawerHeight: 150,
    ...input.carcassDefaults, parameters: input.parameters,
  }));
  const created = await prisma.customModule.create({
    data: {
      orgId,
      authorId: actorId,
      name: input.name,
      panels: JSON.stringify(input.panels),
      parameters: input.carcassDefaults ? JSON.stringify({ carcassDefaults: input.carcassDefaults, parameters: input.parameters })
        : input.parameters?.length ? JSON.stringify(input.parameters) : null,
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
    ...templateSettings(created.parameters),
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
  const { parameters, carcassDefaults } = templateSettings(cm.parameters);
  const thick = carcassDefaults?.thick ?? panels[0]?.thick ?? 18;
  const env = buildCarcassParamEnv({
    width: cm.defaultWidth,
    height: cm.defaultHeight,
    depth: cm.defaultDepth,
    thick,
    shelves: 0,
    drawers: 0,
    drawerHeight: 150,
    ...carcassDefaults,
    parameters,
  });
  const resolvedPanels = validateTemplate(panels, env);
  const cutlist = panelsToCutlistRows(resolvedPanels);

  const item = await prisma.catalogItem.create({
    data: {
      orgId,
      ownerUserId: actorId,
      name: cm.name,
      type: 'custom',
      domain: 'module',
      category: 'custom-cabinets',
      defaultWidth: cm.defaultWidth,
      defaultHeight: cm.defaultHeight,
      defaultDepth: cm.defaultDepth,
      defaultThick: thick,
      defaultShelves: env.shelves,
      defaultDrawers: env.drawers,
      placementDefaults: carcassDefaults ? JSON.stringify({ defaultDrawerHeight: env.drawerHeight }) : null,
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
