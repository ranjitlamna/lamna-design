import { useWorkspaceStore, type Tool } from '../stores/workspace.store';
import { sanitizeToolForView } from './toolContext';

/** Activate a modeling tool consistently from the rail, keyboard or command search. */
export function activateEditorTool(tool: Tool) {
  const workspace = useWorkspaceStore.getState();
  if (sanitizeToolForView(tool, workspace.viewMode) !== tool) workspace.setViewMode("split");
  workspace.setOrbitNavActive(false);
  workspace.setZoomWindowActive(false);
  workspace.setTool(tool);
  if (tool === "furnish") workspace.openPanel("catalog", { toggle: false });
}
