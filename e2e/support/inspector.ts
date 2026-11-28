import type { Page } from '@playwright/test';

export type QaPlanNode = {
  id: string;
  kind: 'module' | 'wall' | 'door' | 'window' | 'dimension';
  stageIndex: number;
  visible: boolean;
  boundsMm: { x: number; y: number; width: number; height: number };
  /** Viewport CSS px (present once the inspector build includes it). */
  screenRect?: { x: number; y: number; width: number; height: number };
  selected: boolean;
  /** Stroke drawn by the node's first Konva shape (present once the inspector build includes it). */
  renderedStroke?: { stroke: string; strokeWidth: number } | null;
};

export type LamnaQA = {
  version: number;
  canvases(): string[];
  scene: {
    objects(canvasId: string, filter?: Record<string, unknown>): unknown[];
    counts(canvasId: string): Record<string, unknown>;
    screenPoint(canvasId: string, moduleId: string): { x: number; y: number } | null;
  };
  plan(): QaPlanNode[];
  selection(): Record<string, unknown>;
  renderer(canvasId: string): Record<string, unknown>;
  perf(): Record<string, unknown>;
  store: { designSummary(): Record<string, unknown> };
};

export async function qaInspectorReady(page: Page): Promise<boolean> {
  return page.evaluate(() => typeof (window as unknown as { __lamnaQA?: LamnaQA }).__lamnaQA !== 'undefined');
}

export async function waitForQaInspector(page: Page, timeoutMs = 30_000): Promise<{ version: number }> {
  const deadline = Date.now() + timeoutMs;
  while (Date.now() < deadline) {
    let version: number | undefined;
    try {
      version = await page.evaluate(() => (window as unknown as { __lamnaQA?: LamnaQA }).__lamnaQA?.version);
    } catch (err) {
      // A dev-server reload / redirect can swap the document mid-poll; retry on the new one.
      if (!/Execution context was destroyed|navigation/i.test(String(err))) throw err;
    }
    if (version != null) return { version };
    await page.waitForTimeout(200);
  }
  throw new Error('window.__lamnaQA not available — is VITE_QA_INSPECTOR=1 set for the dev server?');
}

export async function qaDesignSummary(page: Page): Promise<Record<string, unknown>> {
  return page.evaluate(() => {
    const api = (window as unknown as { __lamnaQA?: LamnaQA }).__lamnaQA;
    if (!api) throw new Error('__lamnaQA missing');
    return api.store.designSummary();
  });
}

export async function qaSelection(page: Page): Promise<Record<string, unknown>> {
  return page.evaluate(() => {
    const api = (window as unknown as { __lamnaQA?: LamnaQA }).__lamnaQA;
    if (!api) throw new Error('__lamnaQA missing');
    return api.selection();
  });
}

export async function qaPlan(page: Page): Promise<QaPlanNode[]> {
  return page.evaluate(() => {
    const api = (window as unknown as { __lamnaQA?: LamnaQA }).__lamnaQA;
    if (!api) throw new Error('__lamnaQA missing');
    return api.plan();
  });
}

export async function qaRenderer(page: Page, canvasId: string): Promise<Record<string, unknown>> {
  return page.evaluate((cid) => {
    const api = (window as unknown as { __lamnaQA?: LamnaQA }).__lamnaQA;
    if (!api) throw new Error('__lamnaQA missing');
    return api.renderer(cid);
  }, canvasId);
}

export async function qaScreenPoint(
  page: Page,
  canvasId: string,
  moduleId: string
): Promise<{ x: number; y: number } | null> {
  return page.evaluate(
    ({ cid, mid }) => {
      const api = (window as unknown as { __lamnaQA?: LamnaQA }).__lamnaQA;
      if (!api) return null;
      return api.scene.screenPoint(cid, mid) as { x: number; y: number } | null;
    },
    { cid: canvasId, mid: moduleId }
  );
}

export type QaMaterialSnap = {
  uuid: string;
  name: string;
  color: string;
  mapUrl?: string;
  emissive: string;
  emissiveIntensity: number;
};

export type QaObject = {
  uuid: string;
  name: string;
  type: string;
  lamnaModuleId?: string;
  lamnaRoomId?: string;
  visible: boolean;
  positionMm: [number, number, number];
  rotationDeg: [number, number, number];
  scale: [number, number, number];
  worldBoxMm: { min: [number, number, number]; max: [number, number, number] };
  geometry: { type: string; vertexCount: number; sizeMm: [number, number, number] };
  material: QaMaterialSnap[];
};

export type QaCounts = {
  byType: Record<string, number>;
  byModuleId: Record<string, number>;
  uniqueMaterials: number;
  uniqueTextures: number;
  uniqueGeometries: number;
};

export type QaRendererStats = {
  geometries: number;
  textures: number;
  calls: number;
  triangles: number;
  programs: number;
  pixelRatio: number;
  contextLost: boolean;
  /** Triangles on visible scene meshes, not the compositor's last pass. */
  sceneTriangles?: number;
};

export type QaPerf = {
  frameMsP50: number;
  frameMsP95: number;
  longTasks: number;
  jsHeapUsedMb?: number;
};

export type QaDesignSummary = {
  revision: number;
  floors: number;
  rooms: number;
  modules: number;
  walls: number;
  openings: number;
  stateHash: string;
};

export type QaGeometryRoom = {
  id: string;
  floorId: string | null;
  walls: { id: string; start: { x: number; y: number }; end: { x: number; y: number }; thickness?: number; height?: number }[];
  constraints: { id: string; kind: string; refs: string[]; value?: number }[];
  modules: {
    id: string;
    type: string;
    x: number;
    y: number;
    width: number;
    height: number;
    depth: number;
    orientation: number;
    material?: string;
  }[];
};

export type QaGeometry = { activeFloorId: string | null; rooms: QaGeometryRoom[] };

type QaWindow = {
  __lamnaQA?: {
    scene: {
      objects(canvasId: string, filter?: Record<string, unknown>): QaObject[];
      counts(canvasId: string): QaCounts;
    };
    renderer(canvasId: string): QaRendererStats;
    perf(): QaPerf;
    store: {
      designSummary(): QaDesignSummary;
      geometry?: () => QaGeometry;
      history?: () => { past: number; future: number };
    };
  };
};

/** zundo history depth (past / future entries) — read-only. */
export async function qaHistory(page: Page): Promise<{ past: number; future: number }> {
  return page.evaluate(() => {
    const api = (window as unknown as QaWindow).__lamnaQA;
    if (!api?.store.history) throw new Error('__lamnaQA.store.history missing');
    return api.store.history();
  });
}

export async function qaObjects(
  page: Page,
  canvasId: string,
  filter?: { type?: string; moduleId?: string; roomId?: string; visibleOnly?: boolean }
): Promise<QaObject[]> {
  return page.evaluate(
    ({ cid, f }) => {
      const api = (window as unknown as QaWindow).__lamnaQA;
      if (!api) throw new Error('__lamnaQA missing');
      return api.scene.objects(cid, f);
    },
    { cid: canvasId, f: filter }
  );
}

export async function qaCounts(page: Page, canvasId: string): Promise<QaCounts> {
  return page.evaluate((cid) => {
    const api = (window as unknown as QaWindow).__lamnaQA;
    if (!api) throw new Error('__lamnaQA missing');
    return api.scene.counts(cid);
  }, canvasId);
}

export async function qaRendererStats(page: Page, canvasId: string): Promise<QaRendererStats> {
  return page.evaluate((cid) => {
    const api = (window as unknown as QaWindow).__lamnaQA;
    if (!api) throw new Error('__lamnaQA missing');
    return api.renderer(cid);
  }, canvasId);
}

export async function qaPerf(page: Page): Promise<QaPerf> {
  return page.evaluate(() => {
    const api = (window as unknown as QaWindow).__lamnaQA;
    if (!api) throw new Error('__lamnaQA missing');
    return api.perf();
  });
}

export async function qaSummary(page: Page): Promise<QaDesignSummary> {
  return page.evaluate(() => {
    const api = (window as unknown as QaWindow).__lamnaQA;
    if (!api) throw new Error('__lamnaQA missing');
    return api.store.designSummary();
  });
}

export async function qaGeometry(page: Page): Promise<QaGeometry> {
  return page.evaluate(() => {
    const api = (window as unknown as QaWindow).__lamnaQA;
    if (!api?.store.geometry) throw new Error('__lamnaQA.store.geometry missing — rebuild web with the QA inspector');
    return api.store.geometry();
  });
}

export async function qaCanvases(page: Page): Promise<string[]> {
  return page.evaluate(() => {
    const api = (window as unknown as { __lamnaQA?: { canvases(): string[] } }).__lamnaQA;
    return api ? api.canvases() : [];
  });
}

export { waitForSceneStable } from './stable-wait';
