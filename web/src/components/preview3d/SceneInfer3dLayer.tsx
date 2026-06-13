import { useEffect, useMemo, useRef, useState } from 'react';
import { useThree } from '@react-three/fiber';
import * as THREE from 'three';
import { infer3d, type Infer3dResult } from '@lamna/parametric';
import type { Space } from '@lamna/types';
import { useWorkspaceStore } from '../../stores/workspace.store';
import { buildSceneCandidates } from '../../lib/sceneInference';
import { inferKindLabel } from '../../lib/sketchInference';
import { Infer3dOverlay } from './Infer3dOverlay';

const M = 0.001;

function tolMmAt(camera: THREE.Camera, canvasH: number, worldPtM: THREE.Vector3, pullPx: number): number {
  if (camera instanceof THREE.PerspectiveCamera) {
    const distM = camera.position.distanceTo(worldPtM);
    const worldHM = 2 * Math.tan((camera.fov * Math.PI) / 180 / 2) * distM;
    return pullPx * (worldHM / Math.max(1, canvasH)) * 1000;
  }
  if (camera instanceof THREE.OrthographicCamera) {
    const worldHM = (camera.top - camera.bottom) / (camera.zoom || 1);
    return pullPx * (worldHM / Math.max(1, canvasH)) * 1000;
  }
  return pullPx;
}

/**
 * Scene-wide inference cues during massing / select in the 3D viewport.
 * Raycasts the cursor, runs `infer3d` against module + wall geometry,
 * and paints SketchUp-style markers.
 */
export function SceneInfer3dLayer({ room }: { room: Space }) {
  const tool = useWorkspaceStore((s) => s.activeTool);
  const session = useWorkspaceStore((s) => s.sketch3d);
  const selection = useWorkspaceStore((s) => s.selection);
  const axisLock = useWorkspaceStore((s) => s.infer3dAxisLock);
  const { camera, scene, gl } = useThree();
  const raycaster = useRef(new THREE.Raycaster());
  const [result, setResult] = useState<Infer3dResult | null>(null);

  // Massing, sweep, move gizmo, sketch-3d face pick, draft-spline in 3D.
  const active =
    tool === 'massing' ||
    tool === 'sweep' ||
    tool === 'move' ||
    tool === 'draft-spline' ||
    (tool === 'sketch-3d' && !session?.plane);

  const excludeId =
    selection.kind === 'module' && selection.parentId === room.id ? selection.id : undefined;

  const candidates = useMemo(
    () => (active ? buildSceneCandidates(room, { excludeModuleId: excludeId }) : null),
    [active, room, excludeId]
  );

  useEffect(() => {
    if (!active || !candidates) {
      setResult(null);
      return undefined;
    }
    const el = gl.domElement;
    const rc = raycaster.current;
    let rafId = 0;
    let pending: PointerEvent | null = null;

    const process = () => {
      rafId = 0;
      const e = pending;
      pending = null;
      if (!e) return;
      const rect = el.getBoundingClientRect();
      const ndcX = ((e.clientX - rect.left) / rect.width) * 2 - 1;
      const ndcY = -((e.clientY - rect.top) / rect.height) * 2 + 1;
      rc.setFromCamera(new THREE.Vector2(ndcX, ndcY), camera);
      const hits = rc.intersectObjects(scene.children, true).filter((h) => h.object.visible);
      const hit = hits[0];
      if (!hit) {
        setResult(null);
        return;
      }
      const cursorMm = {
        x: hit.point.x / M,
        y: hit.point.y / M,
        z: hit.point.z / M,
      };
      const tolMm = tolMmAt(camera, el.clientHeight, hit.point, 14);
      const enabled: Partial<Record<Infer3dResult['kind'], boolean>> = {};
      if (axisLock === 'x') enabled['axis-y'] = enabled['axis-z'] = false;
      if (axisLock === 'y') enabled['axis-x'] = enabled['axis-z'] = false;
      if (axisLock === 'z') enabled['axis-x'] = enabled['axis-y'] = false;
      const inf = infer3d(cursorMm, candidates, { tolMm, enabled });
      setResult(inf.kind === 'free' ? null : inf);
      const label = inferKindLabel(inf.kind);
      if (label) useWorkspaceStore.getState().setHud({ snap: label });
    };

    const onMove = (e: PointerEvent) => {
      pending = e;
      if (!rafId) rafId = requestAnimationFrame(process);
    };

    el.addEventListener('pointermove', onMove);
    return () => {
      el.removeEventListener('pointermove', onMove);
      if (rafId) cancelAnimationFrame(rafId);
      setResult(null);
    };
  }, [active, axisLock, camera, candidates, gl, scene]);

  if (!active) return null;
  return <Infer3dOverlay result={result} />;
}
