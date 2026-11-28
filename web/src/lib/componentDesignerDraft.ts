import type { CustomModuleParameter, Module, PanelDefinition } from '@lamna/types';

export interface ComponentDesignerDraft {
  name: string;
  width: number;
  height: number;
  depth: number;
  thick: number;
  shelves: number;
  drawers: number;
  drawerHeight: number;
  material: string;
  panels: PanelDefinition[];
  parameters: CustomModuleParameter[];
}

/** Author draft → placeable custom module. Same solids as 3D / cutlist (no GLB). */
export function draftToCustomModule(
  draft: ComponentDesignerDraft,
  paramOverrides: Record<string, number>,
  id: string,
  pos: { x: number; y: number } = { x: 0, y: 0 }
): Module {
  return {
    id,
    type: 'custom',
    x: pos.x,
    y: pos.y,
    width: draft.width,
    height: draft.height,
    depth: draft.depth,
    thick: draft.thick,
    shelves: draft.shelves,
    drawers: draft.drawers,
    material: draft.material,
    customPanelsRaw: draft.panels,
    customParameterValues: { drawerHeight: draft.drawerHeight, ...Object.fromEntries(draft.parameters.map(p => [p.name, p.default])), ...paramOverrides },
  };
}

export function solidIdToDraftIndex(solidId: string, panels: PanelDefinition[]): number {
  const base = solidId.split('#')[0] ?? solidId;
  return panels.findIndex((p) => p.id === base);
}
