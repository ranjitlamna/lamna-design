import { toast } from 'sonner';
import type { CsgOp } from '@lamna/types';
import { useDesignStore } from '../stores/design.store';
import { useWorkspaceStore, type Selection } from '../stores/workspace.store';

function solidSelection(sel: Selection): { kind: 'module' | 'sweep-solid'; id: string; roomId: string } | null {
  if (!sel.id || !sel.parentId) return null;
  if (sel.kind === 'module' || sel.kind === 'sweep-solid') {
    return { kind: sel.kind, id: sel.id, roomId: sel.parentId };
  }
  return null;
}

/** Run CSG boolean using first multi-select as target, second as tool. */
export function runCsgBooleanFromSelection(op: CsgOp['op']): boolean {
  const ws = useWorkspaceStore.getState();
  const ds = useDesignStore.getState();
  const picks =
    ws.selectionMulti.length >= 2
      ? ws.selectionMulti
      : ws.selection.kind !== 'none'
        ? [ws.selection]
        : [];
  if (picks.length < 2) {
    toast.message('Select two solids (Shift+click): target first, tool second.');
    return false;
  }
  const target = solidSelection(picks[0]!);
  const tool = solidSelection(picks[1]!);
  if (!target || !tool) {
    toast.error('Boolean ops require module or sweep-solid selections.');
    return false;
  }
  if (target.kind !== 'module') {
    toast.error('Target must be a module (mesh host).');
    return false;
  }
  if (target.roomId !== tool.roomId) {
    toast.error('Both solids must be in the same room.');
    return false;
  }
  ds.addModuleCsgOp(target.roomId, target.id, { kind: tool.kind, entityId: tool.id }, op);
  toast.success(`Boolean ${op} applied.`);
  return true;
}

/**
 * Batch subtract — jaali/fretwork workflow. First selection is the target
 * module; EVERY other selected solid (modules or sweep solids) is subtracted
 * from it in one pass. Pairs with the pattern-array tool: array the motif,
 * box-select all motifs + the panel, run batch subtract once instead of N
 * manual boolean ops.
 */
export function runCsgBatchSubtractFromSelection(): boolean {
  const ws = useWorkspaceStore.getState();
  const ds = useDesignStore.getState();
  const picks = ws.selectionMulti.length >= 2 ? ws.selectionMulti : [];
  if (picks.length < 2) {
    toast.message('Shift+click the target panel first, then every cutting solid.');
    return false;
  }
  const target = solidSelection(picks[0]!);
  if (!target || target.kind !== 'module') {
    toast.error('Batch subtract target (first pick) must be a module.');
    return false;
  }
  const tools = picks.slice(1).map(solidSelection);
  if (tools.some((t) => !t)) {
    toast.error('Every cutting selection must be a module or sweep solid.');
    return false;
  }
  if (tools.some((t) => t!.roomId !== target.roomId)) {
    toast.error('All solids must be in the same room.');
    return false;
  }
  let applied = 0;
  for (const tool of tools) {
    if (tool!.id === target.id) continue;
    ds.addModuleCsgOp(target.roomId, target.id, { kind: tool!.kind, entityId: tool!.id }, 'subtract');
    applied++;
  }
  if (!applied) {
    toast.message('Nothing to subtract.');
    return false;
  }
  toast.success(`Batch subtract: ${applied} cut${applied === 1 ? '' : 's'} applied.`);
  return true;
}
