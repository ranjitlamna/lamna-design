export type QaPlanKind = 'module' | 'wall' | 'door' | 'window' | 'dimension';

export const QA_PLAN_NAME_PREFIX = 'qa:';

/** Konva `name` token for a plan entity; read by the QA inspector, never by app code. */
export function qaPlanNodeName(kind: QaPlanKind, id: string): string {
  return `${QA_PLAN_NAME_PREFIX}${kind}:${id}`;
}
