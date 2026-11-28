/**
 * Stub LamnaPlus HTTP server for fault-injection tests.
 *
 * A real `node:http` server on 127.0.0.1 that implements the subset of the
 * Plus REST surface the Design server calls during factory release and live
 * sync (materials, cutlists, labels, optimizer, layout runs, spaces). Point
 * the real client at it by setting `env.LAMNAPLUS_API_URL` (or
 * `process.env.LAMNAPLUS_API_URL` before the config module loads) to `url`.
 *
 * Fault injection: `failAt(n, mode)` makes the n-th request (1-based, counted
 * from the last `reset()`/`failAt()`) answer 503.
 *   - `before`: Plus rejects the request without applying it.
 *   - `after`:  Plus applies the write, then the response is lost (503).
 *
 * Label minting mirrors Plus `createDesignLabelBatch`: a repeat for the same
 * design revision returns the panels already stored instead of appending.
 */
import http from 'node:http';
import { buildLabelQrPayloadV1, nestPanelsGuillotine } from '@lamna/parametric';
import type { AddressInfo } from 'node:net';

export type FailMode = 'before' | 'after';

export interface StubRequestLog {
  seq: number;
  method: string;
  path: string;
  status: number;
}

export interface StubMaterial {
  id: number;
  project_id: number;
  name: string;
  thickness: number;
}

export interface StubCutlistRow {
  id: number;
  project_id: number;
  space_id: number;
  module_id: number | null;
  panel_type: string | null;
  importGroupId: string | null;
  importIntent: unknown;
}

export interface StubLabel {
  qrPayload: string;
  panelUuid: string;
  projectId: number;
  designId: string | null;
  clientRevision: number | null;
  panelIdentifier: string;
}

export interface StubLayoutRun {
  id: number;
  projectId: number;
  source: string | null;
}

export interface StubSpace {
  id: number;
  project_id: number;
  name: string;
}

export interface StubLamnaPlusState {
  materials: StubMaterial[];
  cutlistRows: StubCutlistRow[];
  labels: StubLabel[];
  layoutRuns: StubLayoutRun[];
  spaces: StubSpace[];
  spaceItems: Array<{ id: number; space_id: number; name: string; description?: string }>;
}

export interface StubLamnaPlus {
  url: string;
  state: StubLamnaPlusState;
  requests: StubRequestLog[];
  /** Delay (ms) applied before handling each request. */
  latencyMs: number;
  failAt(n: number, mode?: FailMode): void;
  clearFailure(): void;
  /** Wipe state, request log, and failure injection. */
  reset(): void;
  callsTo(method: string, pathPrefix: string): number;
  close(): Promise<void>;
}

type Handler = (body: Record<string, unknown>, query: URLSearchParams, params: string[]) => {
  status?: number;
  json: unknown;
};

function emptyState(): StubLamnaPlusState {
  return { materials: [], cutlistRows: [], labels: [], layoutRuns: [], spaces: [], spaceItems: [] };
}

export async function startStubLamnaPlus(): Promise<StubLamnaPlus> {
  let state = emptyState();
  let nextId = 1000;
  const id = () => ++nextId;
  let failure: { n: number; mode: FailMode } | null = null;
  let counted = 0;
  const requests: StubRequestLog[] = [];

  const routes: Array<{ method: string; pattern: RegExp; handle: Handler }> = [
    { method: 'GET', pattern: /^\/edge-banding-master(?:\/project\/\d+)?$/, handle: () => ({ json: [{ id: 7, notation: 'C1', name: 'C1' }, { id: 8, notation: 'C2', name: 'C2' }] }) },
    { method: 'GET', pattern: /^\/space-item$/, handle: (_b, q) => ({ json: state.spaceItems.filter(i => i.space_id === Number(q.get('space_id'))) }) },
    { method: 'POST', pattern: /^\/space-item$/, handle: b => {
      const items = (b.space_items as {name: string; description?: string}[]).map(i => ({ ...i, space_id: Number(b.space_id), id: id() }));
      state.spaceItems.push(...items);
      return { status: 201, json: items };
    } },
    { method: 'PUT', pattern: /^\/space-item\/(\d+)$/, handle: (b, _q, [itemId]) => {
      const item = state.spaceItems.find(i => i.id === Number(itemId));
      if (item) Object.assign(item, b);
      return { status: item ? 200 : 404, json: item ?? {} };
    } },
    { method: 'GET', pattern: /^\/space_mapping\/project\/(\d+)$/, handle: (_b, _q, [projectId]) =>
      ({ json: state.spaces.filter(i => i.project_id === Number(projectId)) }) },
    { method: 'GET', pattern: /^\/cutlists\/layout-runs\/(\d+)$/, handle: (_b, _q, [runId]) =>
      ({ json: { data: state.layoutRuns.find(i => i.id === Number(runId)) } }) },
    {
      method: 'GET',
      pattern: /^\/materials$/,
      handle: (_b, q) => ({
        json: state.materials.filter((m) => m.project_id === Number(q.get('project_id'))).map(m => ({ boardSize: '1220X2440', wood_type: 'MDF', edge_banding_master_id: 7, ...m })),
      }),
    },
    {
      method: 'POST',
      pattern: /^\/materials$/,
      handle: (b) => {
        const thickness = Number(b.laminate_thickness ?? 18);
        const m: StubMaterial = {
          id: id(),
          project_id: Number(b.project_id),
          name: `${String(b.laminate_name)} ${String(b.wood_type)} ${thickness}`,
          thickness,
        };
        state.materials.push(m);
        return { status: 201, json: { materials: [m] } };
      },
    },
    {
      method: 'GET',
      pattern: /^\/cutlists$/,
      handle: (_b, q) => {
        const projectId = Number(q.get('project_id'));
        const spaceId = Number(q.get('space_id'));
        const moduleId = q.get('module_id');
        return {
          json: state.cutlistRows.filter(
            (r) =>
              r.project_id === projectId &&
              r.space_id === spaceId &&
              (moduleId == null || r.module_id === Number(moduleId))
          ),
        };
      },
    },
    {
      method: 'POST',
      pattern: /^\/cutlists$/,
      handle: (b) => {
        const panels = Array.isArray(b.panels) ? (b.panels as Array<Record<string, unknown>>) : [];
        const created = panels.map((p) => {
          const row: StubCutlistRow = {
            id: id(),
            project_id: Number(b.project_id),
            space_id: Number(b.space_id),
            module_id: b.module_id != null ? Number(b.module_id) : null,
            panel_type: typeof p.panel_type === 'string' ? p.panel_type : null,
            importGroupId: typeof p.importGroupId === 'string' ? p.importGroupId : null,
            importIntent: p.importIntent ?? null,
          };
          state.cutlistRows.push(row);
          return row;
        });
        return { status: 201, json: created };
      },
    },
    {
      method: 'DELETE',
      pattern: /^\/cutlists\/(\d+)$/,
      handle: (_b, _q, [rowId]) => {
        const before = state.cutlistRows.length;
        state.cutlistRows = state.cutlistRows.filter((r) => r.id !== Number(rowId));
        return before === state.cutlistRows.length
          ? { status: 404, json: { error: 'Cutlist row not found' } }
          : { json: { ok: true } };
      },
    },
    {
      method: 'POST',
      pattern: /^\/cutlists\/design-hardware-boq$/,
      handle: () => ({ json: { wrote: 0, unmatched: [] } }),
    },
    {
      method: 'GET',
      pattern: /^\/cutlists\/labels$/,
      handle: (_b, q) => ({
        json: {
          panels: state.labels
            .filter(
              (l) =>
                l.designId === q.get('designId') &&
                l.clientRevision === Number(q.get('clientRevision'))
            )
            .map((l) => ({
              panelUuid: l.panelUuid,
              qrPayload: l.qrPayload,
              panelIdentifier: l.panelIdentifier,
            })),
        },
      }),
    },
    {
      method: 'POST',
      pattern: /^\/cutlists\/labels\/design-batch$/,
      handle: (b) => {
        const panels = Array.isArray(b.panels) ? (b.panels as Array<Record<string, unknown>>) : [];
        const designId = typeof b.designId === 'string' ? b.designId : null;
        const clientRevision = typeof b.clientRevision === 'number' ? b.clientRevision : null;
        const minted = panels.map((p, i) => {
          const copyIndex = Number(p.copyIndex ?? i + 1);
          const moduleId = typeof p.module === 'string' ? p.module.trim() : '';
          const panelIdentifier = `${moduleId ? moduleId + '|' : ''}${String(p.panel)}#${copyIndex}`;
          const existing = state.labels.find(
            (l) =>
              l.designId === designId &&
              l.clientRevision === clientRevision &&
              l.panelIdentifier === panelIdentifier,
          );
          if (existing) {
            return { panelUuid: existing.panelUuid, qrPayload: existing.qrPayload, panelIdentifier };
          }
          const panelUuid = `uuid-${id()}`;
          const label: StubLabel = {
            panelUuid,
            qrPayload: buildLabelQrPayloadV1({
              panelUuid, projectName: 'Factory trial', panelName: String(p.panel), copyIndex,
              lengthMm: Number(p.lengthMm), widthMm: Number(p.widthMm), thickMm: Number(p.thickMm),
              material: String(p.material ?? ''), designId: designId ?? undefined,
              clientRevision: clientRevision ?? undefined,
              versionId: typeof b.versionId === 'string' ? b.versionId : undefined,
              boardId: typeof p.boardId === 'string' ? p.boardId : undefined,
            }),
            projectId: Number(b.projectId),
            designId,
            clientRevision,
            panelIdentifier,
          };
          state.labels.push(label);
          return { panelUuid: label.panelUuid, qrPayload: label.qrPayload, panelIdentifier };
        });
        return { status: 201, json: { panels: minted } };
      },
    },
    {
      method: 'GET',
      pattern: /^\/cutlists\/offcuts\/nest$/,
      handle: () => ({ json: [] }),
    },
    {
      method: 'POST',
      pattern: /^\/optimizer\/nest$/,
      handle: (b) => ({ json: nestPanelsGuillotine(b.rows as Parameters<typeof nestPanelsGuillotine>[0],
        b.boards as Parameters<typeof nestPanelsGuillotine>[1], { machine: 'beam-saw' }) }),
    },
    {
      method: 'GET',
      pattern: /^\/cutlists\/layout-runs\/entity\/project\/(\d+)$/,
      handle: (_b, _q, params) => ({
        json: {
          data: state.layoutRuns.filter(r => r.projectId === Number(params[0])),
        },
      }),
    },
    {
      method: 'POST',
      pattern: /^\/cutlists\/layout-runs$/,
      handle: (b) => {
        const run: StubLayoutRun = {
          ...b,
          id: id(),
          projectId: Number(b.projectId),
          source: typeof b.source === 'string' ? b.source : null,
        };
        state.layoutRuns.push(run);
        return { status: 201, json: { data: { id: run.id } } };
      },
    },
    {
      method: 'POST',
      pattern: /^\/cutlists\/layout-runs\/(\d+)\/offcuts\/register$/,
      handle: () => ({ json: { registered: 0 } }),
    },
    {
      method: 'POST',
      pattern: /^\/space_mapping(\/temporary)?$/,
      handle: (b) => {
        const space: StubSpace = { id: id(), project_id: Number(b.project_id), name: String(b.name) };
        state.spaces.push(space);
        return { status: 201, json: space };
      },
    },
  ];

  const server = http.createServer((req, res) => {
    const chunks: Buffer[] = [];
    req.on('data', (c: Buffer) => chunks.push(c));
    req.on('end', () => {
      void (async () => {
        if (stub.latencyMs > 0) await new Promise((r) => setTimeout(r, stub.latencyMs));
        const url = new URL((req.url ?? '/').replace(/^\/api(?=\/)/, ''), 'http://stub.local');
        const method = req.method ?? 'GET';
        counted += 1;
        const seq = counted;
        let body: Record<string, unknown> = {};
        try {
          const text = Buffer.concat(chunks).toString('utf8');
          body = text ? (JSON.parse(text) as Record<string, unknown>) : {};
        } catch {
          body = {};
        }
        const route = routes.find((r) => r.method === method && r.pattern.test(url.pathname));
        const fail = failure && failure.n === seq ? failure.mode : null;

        let status = 404;
        let json: unknown = { error: `stub: no route for ${method} ${url.pathname}` };
        if (fail === 'before') {
          status = 503;
          json = { error: 'Plus unavailable (injected before apply)' };
        } else if (route) {
          const params = url.pathname.match(route.pattern)!.slice(1);
          const out = route.handle(body, url.searchParams, params);
          status = out.status ?? 200;
          json = out.json;
          if (fail === 'after') {
            status = 503;
            json = { error: 'Plus unavailable (injected after apply)' };
          }
        }
        requests.push({ seq, method, path: url.pathname, status });
        res.writeHead(status, { 'Content-Type': 'application/json' });
        res.end(JSON.stringify(json));
      })();
    });
  });

  await new Promise<void>((resolve) => server.listen(0, '127.0.0.1', resolve));
  const { port } = server.address() as AddressInfo;

  const stub: StubLamnaPlus = {
    url: `http://127.0.0.1:${port}/api`,
    get state() {
      return state;
    },
    requests,
    latencyMs: 0,
    failAt(n, mode = 'before') {
      failure = { n, mode };
      counted = 0;
    },
    clearFailure() {
      failure = null;
    },
    reset() {
      state = emptyState();
      failure = null;
      counted = 0;
      requests.length = 0;
      stub.latencyMs = 0;
    },
    callsTo(method, pathPrefix) {
      return requests.filter((r) => r.method === method && r.path.startsWith(pathPrefix)).length;
    },
    close: () =>
      new Promise<void>((resolve, reject) => {
        server.closeAllConnections?.();
        server.close((err) => (err ? reject(err) : resolve()));
      }),
  };
  return stub;
}
