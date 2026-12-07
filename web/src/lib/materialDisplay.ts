import type { StockCore } from '@lamna/types';
export { colorForMaterialName } from '@lamna/parametric';

export const LAMNA_DESIGN_MATERIAL_MIME = 'application/x-lamna-design-material';

export interface LamnaDesignMaterialDragPayload {
  name: string;
  id: string;
  stockCore?: StockCore;
  laminateMasterId?: number;
  localMaterialId?: string;
}
