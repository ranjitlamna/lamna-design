/**
 * BI-W3 — user-authored `SectionPlane` is a first-class entity; plan authoring
 * is implemented by {@link sectionTool} in `../floor-plan/tools/SectionTool`.
 * This module re-exports the handler so the design shell can document the
 * ticket contract in one place.
 */
export { sectionTool as sectionPlaneTool, resetSectionTool as resetSectionPlaneTool } from '../floor-plan/tools/SectionTool';
