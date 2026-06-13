import type { CabinetFaceKey } from '../stores/workspace.store';
import { useDesignStore } from '../stores/design.store';

/** Apply a material slug to one carcass face on a module (undoable via design store). */
export function applyMaterialToModuleFace(
  roomId: string,
  moduleId: string,
  face: CabinetFaceKey,
  materialName: string
): void {
  const ds = useDesignStore.getState();
  const mod = ds.state.rooms.find((r) => r.id === roomId)?.modules.find((m) => m.id === moduleId);
  if (!mod) return;
  ds.updateModule(roomId, moduleId, {
    faceFinish: {
      ...(mod.faceFinish ?? {}),
      [face]: materialName,
    },
  });
}

/** Resolve panel name → carcass face for cutlist material override. */
export function panelNameToFaceKey(panel: string): CabinetFaceKey | null {
  const lower = panel.toLowerCase();
  if (lower.includes('drawer front')) return 'front';
  if (lower.includes('left panel')) return 'left';
  if (lower.includes('right panel')) return 'right';
  if (lower.includes('top panel')) return 'top';
  if (lower.includes('bottom panel')) return 'bottom';
  if (lower.includes('back panel')) return 'back';
  return null;
}
