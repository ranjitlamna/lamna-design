/**
 * BI-X1 — IFC4 import (stub). Future: stream STEP-21, map IfcWall/Slab/Window to our `DesignState` subset.
 */
export function parseIfc4Stub(_stepText: string): { entityCount: number; note: string } {
  return { entityCount: 0, note: 'not implemented — use server POST /designs/:id/ifc-import for the live path' };
}
