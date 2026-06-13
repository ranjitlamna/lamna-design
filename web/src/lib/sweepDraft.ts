import { useWorkspaceStore } from '../stores/workspace.store';
import { useDesignStore } from '../stores/design.store';
import { newId } from './ids';

export interface SweepDraftPoint {
  x: number;
  y: number;
  elevation: number;
}

export function getSweepDraft(): SweepDraftPoint[] {
  return useWorkspaceStore.getState().sweepDraftPoints;
}

export function appendSweepDraftPoint(p: SweepDraftPoint) {
  useWorkspaceStore.getState().appendSweepDraftPoint(p);
}

export function clearSweepDraft() {
  useWorkspaceStore.getState().clearSweepDraft();
}

export function commitSweepDraft(roomId: string) {
  const ws = useWorkspaceStore.getState();
  const pts = ws.sweepDraftPoints;
  if (pts.length < 2) return;
  useDesignStore.getState().addSweepSolid(roomId, {
    id: newId('sweep'),
    profileId: ws.sweepProfileId,
    profileSizeMm: ws.sweepProfileSizeMm,
    path: pts.map((p) => ({ x: p.x, y: p.y })),
    pathElevations: pts.map((p) => p.elevation),
    mode: 'path',
    elevation: pts[0]?.elevation ?? 0,
    closedPath: false,
  });
  clearSweepDraft();
}

export function commitLatheSweep(roomId: string, center: SweepDraftPoint, edge: SweepDraftPoint) {
  const ws = useWorkspaceStore.getState();
  const radius = Math.hypot(edge.x - center.x, edge.y - center.y);
  if (radius < 50) return;
  useDesignStore.getState().addSweepSolid(roomId, {
    id: newId('sweep'),
    profileId: ws.sweepProfileId,
    profileSizeMm: ws.sweepProfileSizeMm,
    path: [
      { x: center.x, y: center.y },
      { x: edge.x, y: edge.y },
    ],
    mode: 'lathe',
    latheCenter: { x: center.x, y: center.y },
    latheRadius: radius,
    latheSegments: 32,
    elevation: center.elevation,
  });
  clearSweepDraft();
}
