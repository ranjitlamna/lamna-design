# IFC import / export

## Export

`GET /api/v1/designs/:id/export.ifc` — full STEP IFC4 from `@lamna/parametric` (`designToIfc`).

## Import (roadmap — WS-D-30)

MVP scope: **walls**, **openings**, **furnishing elements** mapped into `DesignState` rooms.

`POST /api/v1/designs/:id/ifc-import` is reserved; it currently returns **501 Not Implemented** until `packages/parametric/src/ifcImport.ts` is completed.

Unsupported element types will be listed here once the parser ships.
