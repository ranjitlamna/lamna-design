import { cataloguePanelSheen } from '@lamna/parametric';

export function defaultPanelSheenLabel(finish?: { id: number; name: string } | null) {
  const sheen = finish && cataloguePanelSheen(finish.name, finish.id);
  if (sheen === 'gloss') return 'Material default · High gloss (approximate)';
  if (sheen === 'suede-hpl') return 'Material default · Suede HPL (approximate)';
  return 'Material default';
}
