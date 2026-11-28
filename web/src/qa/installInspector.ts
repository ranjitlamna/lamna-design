import type { DesignState } from '@lamna/types';
import { temporalStore, useDesignStore } from '../stores/design.store';
import { useWorkspaceStore } from '../stores/workspace.store';
import { designSummaryCounts, stableDesignStateHash } from './stateHash';
import {
  rendererStats,
  sceneObjectCounts,
  sceneTriangles,
  snapshotSceneObjects,
  type CanvasRegistration,
  type QaCounts,
  type QaObject,
} from './sceneInspector';
import * as THREE from 'three';
import { getPlanSnapshot } from './planInspector';
import { designGeometrySnapshot } from './geometrySnapshot';

const canvases = new Map<string, CanvasRegistration>();

export function registerQaCanvas(
  id: string,
  scene: CanvasRegistration['scene'],
  gl: CanvasRegistration['gl'],
  camera?: CanvasRegistration['camera']
): void {
  canvases.set(id, { scene, gl, camera });
}

export function unregisterQaCanvas(id: string): void {
  canvases.delete(id);
}

const frameSamples: number[] = [];
let longTasks = 0;

export function recordFrameSample(deltaMs: number): void {
  frameSamples.push(deltaMs);
  if (frameSamples.length > 120) frameSamples.shift();
}

export function recordLongTask(): void {
  longTasks += 1;
}

function percentile(sorted: number[], p: number): number {
  if (!sorted.length) return 0;
  const idx = Math.min(sorted.length - 1, Math.floor((p / 100) * sorted.length));
  return sorted[idx]!;
}

export function installLamnaQaInspector(): void {
  if (typeof window === 'undefined') return;
  if ((window as unknown as { __lamnaQA?: unknown }).__lamnaQA) return;

  const api = {
    version: 1 as const,
    canvases(): string[] {
      return [...canvases.keys()].sort();
    },
    scene: {
      objects(canvasId: string, filter?: Parameters<typeof snapshotSceneObjects>[1]): QaObject[] {
        const reg = canvases.get(canvasId);
        if (!reg) return [];
        return structuredClone(snapshotSceneObjects(reg.scene, filter));
      },
      counts(canvasId: string): QaCounts {
        const reg = canvases.get(canvasId);
        if (!reg) return { byType: {}, byModuleId: {}, uniqueMaterials: 0, uniqueTextures: 0, uniqueGeometries: 0 };
        return structuredClone(sceneObjectCounts(reg.scene));
      },
      screenPoint(canvasId: string, moduleId: string): { x: number; y: number } | null {
        const reg = canvases.get(canvasId);
        if (!reg?.camera) return null;
        const objs = snapshotSceneObjects(reg.scene, { moduleId, visibleOnly: true });
        if (!objs.length) return null;
        const min = [Infinity, Infinity, Infinity];
        const max = [-Infinity, -Infinity, -Infinity];
        for (const o of objs) {
          for (let i = 0; i < 3; i++) {
            min[i] = Math.min(min[i]!, o.worldBoxMm.min[i]!);
            max[i] = Math.max(max[i]!, o.worldBoxMm.max[i]!);
          }
        }
        const v = new THREE.Vector3(
          (min[0]! + max[0]!) / 2 / 1000,
          (min[1]! + max[1]!) / 2 / 1000,
          (min[2]! + max[2]!) / 2 / 1000
        );
        v.project(reg.camera);
        if (!Number.isFinite(v.x) || v.z > 1) return null;
        const el = reg.gl.domElement;
        return {
          x: (v.x * 0.5 + 0.5) * el.clientWidth,
          y: (-v.y * 0.5 + 0.5) * el.clientHeight,
        };
      },
    },
    plan(): ReturnType<typeof getPlanSnapshot> {
      const design = useDesignStore.getState();
      const ws = useWorkspaceStore.getState();
      const selected = [ws.selection, ...ws.selectionMulti] as { kind: string; id?: string }[];
      if (design.selectedModuleId) selected.push({ kind: 'module', id: design.selectedModuleId });
      return getPlanSnapshot(selected);
    },
    selection(): {
      designStoreIds: string[];
      workspaceSelection: unknown;
      consistent: boolean;
    } {
      const design = useDesignStore.getState();
      const ws = useWorkspaceStore.getState();
      const ids: string[] = [];
      if (design.selectedModuleId) ids.push(design.selectedModuleId);
      if (design.selectedRoomId) ids.push(design.selectedRoomId);
      const wsSel = ws.selection;
      const consistent =
        wsSel.kind === 'module' ? wsSel.id === design.selectedModuleId :
        wsSel.kind === 'room' ? wsSel.id === design.selectedRoomId :
        wsSel.kind === 'none';
      return {
        designStoreIds: ids,
        workspaceSelection: structuredClone(wsSel),
        consistent,
      };
    },
    renderer(canvasId: string) {
      const reg = canvases.get(canvasId);
      if (!reg) {
        return {
          geometries: 0,
          textures: 0,
          calls: 0,
          triangles: 0,
          programs: 0,
          pixelRatio: 1,
          contextLost: false,
          sceneTriangles: 0,
        };
      }
      const stats = rendererStats(reg.gl);
      const counts = sceneObjectCounts(reg.scene);
      return structuredClone({
        ...stats,
        meshes: counts.byType.Mesh ?? 0,
        sceneTriangles: sceneTriangles(reg.scene),
      });
    },
    deliverServerCopy(state: DesignState, serverRevision: number) {
      const cur = useDesignStore.getState();
      cur.restoreUnsavedDraft({
        ...cur.state,
        designName: `${cur.state.designName ?? 'Design'} (unsaved)`,
      });
      useDesignStore.getState().hydrateFromServer(state, serverRevision);
      return useDesignStore.getState().pendingServerRevision;
    },
    perf() {
      const sorted = [...frameSamples].sort((a, b) => a - b);
      const mem = (performance as unknown as { memory?: { usedJSHeapSize: number } }).memory;
      return {
        frameMsP50: percentile(sorted, 50),
        frameMsP95: percentile(sorted, 95),
        longTasks,
        jsHeapUsedMb: mem ? Math.round(mem.usedJSHeapSize / (1024 * 1024)) : undefined,
      };
    },
    store: {
      designSummary() {
        const state = useDesignStore.getState().state;
        const counts = designSummaryCounts(state);
        return {
          revision: useDesignStore.getState().revision,
          ...counts,
          stateHash: stableDesignStateHash(state),
        };
      },
      history() {
        const t = temporalStore.getState();
        return { past: t.pastStates.length, future: t.futureStates.length };
      },
      geometry() {
        return structuredClone(designGeometrySnapshot(useDesignStore.getState().state));
      },
    },
  };

  Object.freeze(api.scene);
  Object.freeze(api.store);
  Object.freeze(api);
  Object.defineProperty(window, '__lamnaQA', {
    value: api,
    writable: false,
    configurable: false,
    enumerable: false,
  });
}
