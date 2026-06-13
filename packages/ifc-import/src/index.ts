/**
 * @lamna/ifc-import — canonical re-export of the live IFC STEP parser.
 * The implementation lives in `@lamna/parametric` (`ifcImport.ts`); this
 * package exists so downstream tools can depend on a stable import path.
 */
export { importIfc, type IfcImportResult } from '@lamna/parametric';
