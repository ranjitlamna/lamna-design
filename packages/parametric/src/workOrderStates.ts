/** Shop-floor work-order states (Design MES). Plus `label.scan` maps onto these. */

export const WORK_ORDER_STATES = [
  'draft',
  'cutting',
  'edging',
  'drilling',
  'assembly',
  'qc',
  'dispatch',
  'shipped',
] as const;

export type WorkOrderState = (typeof WORK_ORDER_STATES)[number];

export const WORK_ORDER_TRANSITIONS: Record<WorkOrderState, WorkOrderState[]> = {
  draft: ['cutting'],
  cutting: ['edging', 'draft'],
  edging: ['drilling', 'cutting'],
  drilling: ['assembly', 'edging'],
  assembly: ['qc', 'drilling'],
  qc: ['dispatch', 'assembly'],
  dispatch: ['shipped', 'qc'],
  shipped: [],
};

export function canTransition(from: string, to: string): boolean {
  const allowed = WORK_ORDER_TRANSITIONS[from as WorkOrderState];
  return !!allowed?.includes(to as WorkOrderState);
}

export type PanelMesKind = 'panel.cut' | 'panel.drill' | 'panel.qc' | 'panel.pack';

export function scanTypeToMesKind(scanType?: string | null): PanelMesKind | null {
  const t = (scanType ?? 'production').trim().toLowerCase();
  if (t === 'onsite') return null;
  if (t === 'drilling') return 'panel.drill';
  if (t === 'qc') return 'panel.qc';
  if (t === 'packing' || t === 'dispatch') return 'panel.pack';
  return 'panel.cut';
}

export function nextStateAfterAllScanned(
  state: string,
  mesKind: PanelMesKind
): WorkOrderState | null {
  if (state === 'cutting' && mesKind === 'panel.cut') return 'edging';
  if (state === 'drilling' && mesKind === 'panel.drill') return 'assembly';
  if (state === 'qc' && mesKind === 'panel.qc') return 'dispatch';
  return null;
}

export const FACTORY_WO_STATES = WORK_ORDER_STATES.filter((s) => s !== 'draft');
