import { z } from 'zod';

/** Saved design revision these panels belong to. Zero is an unsaved draft. */
export const ReplaceRevisionSchema = z.number().int().min(1);

export function releaseLineId(designId: string, revision: number, moduleId: string, panelKey: string): string {
  return `${designId}:${revision}:${moduleId}:${panelKey}`;
}

/**
 * Issued revision and release line win over anything the client put on the panel.
 * A retry of the same revision keeps the same line id.
 */
export function stampReplaceImportIntent(
  body: { designId: string; moduleId: string; revision: number },
  panel: { panel_type: string; importIntent?: Record<string, unknown> }
): Record<string, unknown> {
  const panelKey = panel.panel_type;
  return {
    ...(panel.importIntent ?? {}),
    source: 'lamna-design',
    designId: body.designId,
    moduleId: body.moduleId,
    panelKey,
    revision: body.revision,
    releaseLineId: releaseLineId(body.designId, body.revision, body.moduleId, panelKey),
  };
}
