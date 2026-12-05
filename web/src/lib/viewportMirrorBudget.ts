import { Box3, Frustum, Matrix4, Vector3, type Camera } from 'three';

export interface MirrorCandidate {
  id: string;
  origin: Vector3;
  normal: Vector3;
  width: number;
  height: number;
}

export function chooseViewportMirrors(camera: Camera, panes: Iterable<MirrorCandidate>, limit: number): string[] {
  if (limit === 0) return [];
  const frustum = new Frustum().setFromProjectionMatrix(new Matrix4().multiplyMatrices(camera.projectionMatrix, camera.matrixWorldInverse));
  const eye = new Vector3().setFromMatrixPosition(camera.matrixWorld);
  const toEye = new Vector3();
  const bounds = new Box3();
  const halfSize = new Vector3();
  const scores: { id: string; weight: number }[] = [];
  for (const pane of panes) {
    const facing = toEye.subVectors(eye, pane.origin).dot(pane.normal);
    if (facing <= 0.001) continue;
    halfSize.set(Math.abs(pane.normal.z) * pane.width / 2, pane.height / 2, Math.abs(pane.normal.x) * pane.width / 2);
    bounds.min.copy(pane.origin).sub(halfSize);
    bounds.max.copy(pane.origin).add(halfSize);
    if (!frustum.intersectsBox(bounds)) continue;
    const distance = Math.max(.1, toEye.length());
    scores.push({ id: pane.id, weight: pane.width * pane.height * facing / distance ** 3 });
  }
  return scores.sort((a, b) => b.weight - a.weight || a.id.localeCompare(b.id)).slice(0, limit).map(p => p.id);
}
