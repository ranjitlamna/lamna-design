import { useEffect, useMemo, useRef } from 'react';
import { useThree } from '@react-three/fiber';
import * as THREE from 'three';
import { infer3d } from '@lamna/parametric';
import type { Space } from '@lamna/types';
import { useWorkspaceStore } from '../../stores/workspace.store';
import { buildSceneCandidates } from '../../lib/sceneInference';
import { appendSweepDraftPoint, commitSweepDraft, commitLatheSweep } from '../../lib/sweepDraft';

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

function ndcFromEvent(gl: HTMLCanvasElement, e: PointerEvent): { x: number; y: number } {
  const r = gl.getBoundingClientRect();
  return {
    x: ((e.clientX - r.left) / r.width) * 2 - 1,
    y: -((e.clientY - r.top) / r.height) * 2 + 1,
  };
}

/**
 * 3D path picking for Follow Me — raycast + infer3d snap on wall/module edges.
 */
export function Sweep3DLayer({ room }: { room: Space }) {
  const tool = useWorkspaceStore((s) => s.activeTool);
  const sweepMode = useWorkspaceStore((s) => s.sweepMode);
  const orbitNav = useWorkspaceStore((s) => s.orbitNavActive);
  const draft = useWorkspaceStore((s) => s.sweepDraftPoints);
  const axisLock = useWorkspaceStore((s) => s.infer3dAxisLock);
  const { camera, scene, gl } = useThree();
  const raycaster = useRef(new THREE.Raycaster());

  const active = tool === 'sweep' && !orbitNav;
  const candidates = useMemo(
    () => (active ? buildSceneCandidates(room, {}) : null),
    [active, room]
  );

  useEffect(() => {
    if (!active || !candidates) return undefined;
    const el = gl.domElement;
    const rc = raycaster.current;

    const pick = (e: PointerEvent) => {
      if (e.button !== 0) return;
      const { x, y } = ndcFromEvent(el, e);
      rc.setFromCamera(new THREE.Vector2(x, y), camera);
      const hits = rc.intersectObjects(scene.children, true).filter((h) => h.object.visible);
      const hit = hits[0];
      if (!hit) return;

      const cursorMm = { x: hit.point.x / M, y: hit.point.y / M, z: hit.point.z / M };
      const tolMm = tolMmAt(camera, el.clientHeight, hit.point, 14);
      const enabled: Partial<Record<string, boolean>> = {};
      if (axisLock === 'x') enabled['axis-y'] = enabled['axis-z'] = false;
      if (axisLock === 'y') enabled['axis-x'] = enabled['axis-z'] = false;
      if (axisLock === 'z') enabled['axis-x'] = enabled['axis-y'] = false;
      const last = draft[draft.length - 1];
      const inf = infer3d(cursorMm, candidates, {
        tolMm,
        from: last ? { x: last.x, y: last.elevation, z: last.y } : undefined,
        enabled,
      });
      const p = inf.point;
      const plan = { x: p.x, y: p.z, elevation: p.y };

      if (sweepMode === 'lathe') {
        if (draft.length === 0) {
          appendSweepDraftPoint(plan);
        } else {
          commitLatheSweep(room.id, draft[0]!, plan);
        }
        return;
      }

      const first = draft[0];
      if (first && draft.length >= 2 && Math.hypot(first.x - plan.x, first.y - plan.y) < 50) {
        commitSweepDraft(room.id);
        return;
      }
      appendSweepDraftPoint(plan);
    };

    const onMove = (e: PointerEvent) => {
      const { x, y } = ndcFromEvent(el, e);
      rc.setFromCamera(new THREE.Vector2(x, y), camera);
      const hits = rc.intersectObjects(scene.children, true).filter((h) => h.object.visible);
      const hit = hits[0];
      if (!hit) {
        useWorkspaceStore.getState().setSweepDraftCursor(null);
        return;
      }
      const cursorMm = { x: hit.point.x / M, y: hit.point.y / M, z: hit.point.z / M };
      const tolMm = tolMmAt(camera, el.clientHeight, hit.point, 14);
      const last = draft[draft.length - 1];
      const inf = infer3d(cursorMm, candidates, {
        tolMm,
        from: last ? { x: last.x, y: last.elevation, z: last.y } : undefined,
      });
      const p = inf.point;
      useWorkspaceStore.getState().setSweepDraftCursor({ x: p.x, y: p.z, elevation: p.y });
    };

    el.addEventListener('pointerdown', pick);
    el.addEventListener('pointermove', onMove);
    return () => {
      el.removeEventListener('pointerdown', pick);
      el.removeEventListener('pointermove', onMove);
    };
  }, [active, axisLock, camera, candidates, draft, gl, room.id, scene.children, sweepMode]);

  return null;
}
