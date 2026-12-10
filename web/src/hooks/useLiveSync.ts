/**
 * Live-sync engine: keeps LamnaPlus in lockstep with the in-canvas design state.
 *
 * Lamna Design is the front-end the designer drives. Every domain mutation
 * (room created, module placed, material assigned, dimension changed) becomes
 * a write into LamnaPlus *as it happens*, with a small in-server outbox queue
 * absorbing transient failures. Visual-only state (XY positions, walls,
 * dimensions, tracing background) stays purely client-side.
 *
 * Strategy: snapshot-diff reconciliation, not action-level hooks. We subscribe
 * to `useDesignStore.subscribe` and on every mutation:
 *
 *   1. (debounced 300 ms) Reconcile structural state — rooms→spaces and
 *      modules→space-items. CREATE / RENAME / DELETE are emitted as needed.
 *   2. (debounced 800 ms) Reconcile per-module cutlist. Each module's panels
 *      are hashed; only modules whose hash changed dispatch
 *      `cutlist.replace`. Material names are resolved to LP material ids via
 *      a name → id map built from `useLpMaterials`.
 *
 * Failure handling: every dispatch goes through the server's
 * `dispatchOrEnqueue`, which tries inline first and falls through to the
 * persistent outbox on any 5xx/network error. The user sees the queue depth
 * in the SyncStatusPill but the canvas never blocks.
 */

import { useEffect, useRef } from 'react';
import { useQueryClient } from '@tanstack/react-query';
import type { DesignState, Space } from '@lamna/types';
import { applyMfgRules, applySheetSchedule, productionRoom, collectFloorRollouts, generateCutlistForRooms, applyMachineKeepOutsToRows, parseEdgeTape, resolveRowStock, unresolvedStockDescription, moduleAccessoryHardware, hingeSetoutNote } from '@lamna/parametric';
import { useDesignStore } from '../stores/design.store';
import {
  lamnaPlusRetryDelay,
  lpSyncApi,
  useLpDesignLinks,
  useLpMaterials,
  useLpEdgeBandingMasters,
  type LpDesignLinks,
  type LpMaterial,
} from './useLamnaPlus';
import { buildFloorContextMap, composeSpaceName } from '../lib/floor-naming';
import { moduleDisplayName } from '../lib/moduleDisplayName';
import {
  modulesNeedingNewSpaceItem,
  parseLpResultId,
  shouldReplaceCutlist,
  shouldScheduleLiveSync,
} from '../lib/liveSyncSchedule';
import { normalizeMaterialName, resolveLpMaterial } from '../lib/lpMaterialResolve';
import { toast } from 'sonner';
import { designApi } from '../lib/api';
import type { CutlistRow } from '@lamna/types';

const STRUCTURAL_DEBOUNCE_MS = 300;
const CUTLIST_DEBOUNCE_MS = 800;

interface RoomWithFloor {
  room: Space;
  floorId: string;
}

/** Walks every (floor, room) pair in the design state. Single-floor designs
 * yield rooms with floorId='ground'. */
function* iterateRooms(state: DesignState): Generator<RoomWithFloor> {
  for (const floor of collectFloorRollouts(state)) {
    for (const room of floor.rooms) yield { room: productionRoom(room), floorId: floor.floorId ?? 'ground' };
  }
}

/** Server always sends these arrays. A partial body must not throw inside the subscriber. */
function usableLinks(links: LpDesignLinks | undefined | null): links is LpDesignLinks {
  return !!links
    && Array.isArray(links.spaceLinks)
    && Array.isArray(links.moduleLinks)
    && Array.isArray(links.cutlistLinks);
}

function buildMaterialIndex(materials: LpMaterial[] | undefined): Map<string, LpMaterial> {
  const map = new Map<string, LpMaterial>();
  if (!materials) return map;
  for (const m of materials) {
    map.set(normalizeMaterialName(m.name) + '\u0000' + m.id, m);
  }
  return map;
}

/** Stable hash of a module's cutlist payload — drives the
 * "did anything actually change?" gate. */
function hashCutlist(panels: unknown[]): string {
  // Cheap FNV-1a on the canonical JSON. The exact algorithm doesn't matter as
  // long as it's deterministic and not catastrophically collision-prone.
  const s = JSON.stringify(panels);
  let h = 0x811c9dc5;
  for (let i = 0; i < s.length; i++) {
    h ^= s.charCodeAt(i);
    h = Math.imul(h, 0x01000193);
  }
  return (h >>> 0).toString(16);
}

interface UseLiveSyncOptions {
  designId: string | null;
  /** Disable while the user is in a destructive flow we don't want to mirror. */
  enabled?: boolean;
  /** Called when sync emits writes; useful for the SyncStatusPill animation. */
  onActivity?: (count: number) => void;
  /** Called when material resolution fails — surface in the UI. */
  onMissingMaterial?: (names: string[]) => void;
}

export function useLiveSync(opts: UseLiveSyncOptions): {
  enabled: boolean;
  ready: boolean;
} {
  const { designId, enabled = true, onActivity, onMissingMaterial } = opts;
  const qc = useQueryClient();

  const linksQ = useLpDesignLinks(designId);
  const lpProjectId = linksQ.data?.design?.lamnaPlusProjectId
    ? Number(linksQ.data.design.lamnaPlusProjectId)
    : null;
  const materialsQ = useLpMaterials(lpProjectId);
  const scopedTapesQ = useLpEdgeBandingMasters(lpProjectId, true);
  const serverRevision = useDesignStore((s) => s.serverRevision);
  const projectBands = useDesignStore((s) => s.projectSettings?.bands);

  // Refs so the subscriber closure always sees the latest snapshot without
  // re-subscribing on every change.
  const linksRef = useRef<LpDesignLinks | undefined>(linksQ.data);
  const materialsRef = useRef<LpMaterial[] | undefined>(materialsQ.data);
  const lpProjectIdRef = useRef<number | null>(lpProjectId);
  const designIdRef = useRef<string | null>(designId);
  const enabledRef = useRef<boolean>(enabled);
  const onActivityRef = useRef<typeof onActivity>(onActivity);
  const onMissingMaterialRef = useRef<typeof onMissingMaterial>(onMissingMaterial);
  const missingReportedRef = useRef<Set<string>>(new Set());

  useEffect(() => {
    linksRef.current = linksQ.data;
  }, [linksQ.data]);
  useEffect(() => {
    materialsRef.current = materialsQ.isSuccess ? materialsQ.data : undefined;
  }, [materialsQ.data, materialsQ.isSuccess]);
  useEffect(() => {
    lpProjectIdRef.current = lpProjectId;
  }, [lpProjectId]);
  useEffect(() => {
    designIdRef.current = designId;
  }, [designId]);
  useEffect(() => {
    enabledRef.current = enabled;
  }, [enabled]);
  useEffect(() => {
    onActivityRef.current = onActivity;
  }, [onActivity]);
  useEffect(() => {
    onMissingMaterialRef.current = onMissingMaterial;
  }, [onMissingMaterial]);

  useEffect(() => {
    if (!designId) return;

    let structuralTimer: ReturnType<typeof setTimeout> | null = null;
    let cutlistTimer: ReturnType<typeof setTimeout> | null = null;
    let disposed = false;
    let lastTick = {
      revision: useDesignStore.getState().revision,
      serverRevision: useDesignStore.getState().serverRevision,
    };
    // We snapshot the state so reconcile can run async without races.
    let pendingStructural = false;
    let pendingCutlist = false;

    const refreshLinks = () =>
      qc.invalidateQueries({ queryKey: ['lp', 'design-links', designId] });

    async function reconcileStructural() {
      pendingStructural = false;
      if (!enabledRef.current) return;
      const dId = designIdRef.current;
      const lpProj = lpProjectIdRef.current;
      const links = linksRef.current;
      if (!dId || !lpProj || !usableLinks(links)) return;
      const state = useDesignStore.getState().state;
      const floorMap = buildFloorContextMap(state);

      // Build current sets keyed the same way as link rows.
      type RoomKey = string; // `${floorId}::${roomId}`
      const roomKey = (floorId: string, roomId: string): RoomKey => `${floorId}::${roomId}`;
      const currentRooms = new Map<RoomKey, { room: Space; floorId: string; desiredName: string }>();
      for (const { room, floorId } of iterateRooms(state)) {
        const desiredName = composeSpaceName(room.name, floorMap.get(floorId));
        currentRooms.set(roomKey(floorId, room.id), { room, floorId, desiredName });
      }
      const linkByRoom = new Map<RoomKey, (typeof links.spaceLinks)[number]>();
      for (const sl of links.spaceLinks) {
        linkByRoom.set(roomKey(sl.floorId, sl.roomId), sl);
      }

      let activity = 0;
      const writes: Promise<unknown>[] = [];
      const spaceCreates: Array<{ key: RoomKey; done: Promise<{ resultIds?: string }> }> = [];

      // 1. Rooms — create / rename / delete spaces.
      for (const [key, entry] of currentRooms) {
        const link = linkByRoom.get(key);
        if (!link) {
          activity++;
          const done = lpSyncApi.createSpace({
            designId: dId,
            lamnaPlusProjectId: lpProj,
            roomId: entry.room.id,
            floorId: entry.floorId,
            name: entry.desiredName,
          });
          spaceCreates.push({ key, done });
          writes.push(done);
        } else if (link.nameKey !== entry.desiredName) {
          activity++;
          writes.push(
            lpSyncApi.renameSpace({
              designId: dId,
              lpSpaceId: Number(link.lpSpaceId),
              name: entry.desiredName,
            })
          );
        }
      }
      for (const [key, link] of linkByRoom) {
        if (!currentRooms.has(key)) {
          activity++;
          writes.push(
            lpSyncApi.deleteSpace({ designId: dId, lpSpaceId: Number(link.lpSpaceId) })
          );
        }
      }

      await Promise.allSettled(writes);
      writes.length = 0;

      // Same pass: new spaces must be addressable before module create.
      // hydrateFromServer does not bump `revision`, so a "next cycle" never comes.
      if (spaceCreates.length > 0) {
        for (const { key, done } of spaceCreates) {
          try {
            const out = await done;
            const lpSpaceId = parseLpResultId(out.resultIds, 'lpSpaceId');
            const entry = currentRooms.get(key);
            if (lpSpaceId && entry && !linkByRoom.has(key)) {
              linkByRoom.set(key, {
                id: `pending-${key}`,
                designId: dId,
                roomId: entry.room.id,
                floorId: entry.floorId,
                lpSpaceId: String(lpSpaceId),
                lamnaPlusProjectId: String(lpProj),
                nameKey: entry.desiredName,
              });
            }
          } catch {
            /* create failed — skip modules until a later tick */
          }
        }
        try {
          const fresh = await qc.fetchQuery({
            queryKey: ['lp', 'design-links', dId],
            queryFn: async () => {
              const res = await designApi.get<LpDesignLinks>(`/lamnaplus/designs/${dId}/links`);
              return res.data;
            },
          });
          if (usableLinks(fresh)) {
            linksRef.current = fresh;
            for (const sl of fresh.spaceLinks) {
              linkByRoom.set(roomKey(sl.floorId, sl.roomId), sl);
            }
          }
        } catch {
          /* keep inline resultIds map */
        }
      }

      // 2. Modules — room must already have an lpSpaceId (created above or linked).
      const activeLinks = linksRef.current ?? links;
      if (!usableLinks(activeLinks)) return;
      const moduleByLink = new Map<string, (typeof links.moduleLinks)[number]>();
      for (const ml of activeLinks.moduleLinks) moduleByLink.set(ml.moduleId, ml);

      const moduleOrder: string[] = [];
      for (const { room } of iterateRooms(state)) {
        for (const mod of room.modules) moduleOrder.push(mod.id);
      }
      const stolen = modulesNeedingNewSpaceItem(activeLinks.moduleLinks, moduleOrder);

      const seenModuleIds = new Set<string>();
      for (const { room, floorId } of iterateRooms(state)) {
        const sl = linkByRoom.get(roomKey(floorId, room.id));
        if (!sl) continue;
        const lpSpaceId = Number(sl.lpSpaceId);
        for (const mod of room.modules) {
          seenModuleIds.add(mod.id);
          const desiredName = moduleDisplayName(mod);
          const link = stolen.has(mod.id) ? undefined : moduleByLink.get(mod.id);
          if (!link || Number(link.lpSpaceId) !== lpSpaceId) {
            activity++;
            try {
              // Sequential — same display name must not race Plus name-match.
              const created = lpSyncApi.createSpaceItem({
                designId: dId,
                roomId: room.id,
                moduleId: mod.id,
                lpSpaceId,
                name: desiredName,
                description: `${mod.id} ${mod.type} ${mod.width}×${mod.height}×${mod.depth}mm`,
              });
              writes.push(created);
              await created;
            } catch {
              /* next tick */
            }
          } else if (link.nameKey !== desiredName) {
            activity++;
            writes.push(
              lpSyncApi.renameSpaceItem({
                designId: dId,
                lpSpaceItemId: Number(link.lpSpaceItemId),
                name: desiredName,
              })
            );
          }
        }
      }
      for (const [moduleId, link] of moduleByLink) {
        if (!seenModuleIds.has(moduleId)) {
          activity++;
          writes.push(
            lpSyncApi.deleteSpaceItem({
              designId: dId,
              lpSpaceItemId: Number(link.lpSpaceItemId),
            })
          );
        }
      }

      onActivityRef.current?.(activity);
      await Promise.allSettled(writes);
      if (writes.length > 0) {
        try {
          const fresh = await qc.fetchQuery({
            queryKey: ['lp', 'design-links', dId],
            queryFn: async () => {
              const res = await designApi.get<LpDesignLinks>(`/lamnaplus/designs/${dId}/links`);
              return res.data;
            },
          });
          if (usableLinks(fresh)) linksRef.current = fresh;
        } catch {
          void refreshLinks();
        }
        scheduleCutlist();
      } else {
        void refreshLinks();
      }
    }

    async function reconcileCutlist() {
      pendingCutlist = false;
      if (!enabledRef.current) return;
      const dId = designIdRef.current;
      const lpProj = lpProjectIdRef.current;
      const links = linksRef.current;
      const materials = materialsRef.current;
      if (!dId || !lpProj || !materials || !usableLinks(links)) return;
      const state = useDesignStore.getState().state;

      if (!links.moduleLinks.length) return;
      const masters = await qc.fetchQuery({
        queryKey: ['lp', 'edge-banding-masters', lpProj], staleTime: 60_000,
        queryFn: async () => (await designApi.get<{items: {id: number; notation?: string | null}[]}>(`/lamnaplus/projects/${lpProj}/edge-banding-masters`)).data.items,
      });
      const tapes = new Map<string, number>();
      for (const master of masters ?? []) {
        const key = master.notation?.trim().toLowerCase();
        if (key) tapes.set(key, tapes.has(key) ? 0 : master.id);
      }
      const scopedTapes = new Map<string, number>();
      for (const master of scopedTapesQ.data ?? []) {
        const key = master.notation?.trim().toLowerCase();
        if (key) scopedTapes.set(key, scopedTapes.has(key) ? 0 : master.id);
      }
      const bandFinishes = new Map(projectBands?.map(band => [band.code, band.laminate]));
      const matIndex = buildMaterialIndex(materials);
      const moduleLink = new Map<string, (typeof links.moduleLinks)[number]>();
      for (const ml of links.moduleLinks) moduleLink.set(ml.moduleId, ml);
      const cutlistLink = new Map<string, (typeof links.cutlistLinks)[number]>();
      for (const cl of links.cutlistLinks) cutlistLink.set(cl.moduleId, cl);

      const pendingMaterialNames = new Map<string, Pick<CutlistRow, 'material' | 'thick' | 'stockCore' | 'panelMaterials'>>();
      const rowsByModule = new Map<string, CutlistRow[]>();
      for (const { room } of iterateRooms(state)) {
        const modules = new Map(room.modules.map(module => [module.id, module]));
        const raw = applyMachineKeepOutsToRows(generateCutlistForRooms([room], undefined, true), state.machineProfiles);
        const rows = applySheetSchedule(applyMfgRules(raw, state.mfgRules ?? [], { moduleResolver: row => modules.get(row.moduleId ?? '') }), state.stockSelections);
        for (const row of rows) {
          if (!row.moduleId) continue;
          const bucket = rowsByModule.get(row.moduleId) ?? [];
          bucket.push(row);
          rowsByModule.set(row.moduleId, bucket);
        }
        for (const mod of room.modules) {
          if (!moduleLink.get(mod.id)) continue;
          for (const r of rowsByModule.get(mod.id) ?? []) {
            if (r.stockSelection || r.finishCatalogue || resolveRowStock(matIndex, r, Number(lpProj), resolveLpMaterial)) continue;
            const { outer, inner, core } = r.panelMaterials ?? {};
            if (inner && !outer) continue;
            const material = r.finishMaterial ?? r.material;
            pendingMaterialNames.set(JSON.stringify([material, r.thick, r.stockCore, outer?.id, inner?.id, core]),
              { material, thick: r.thick, stockCore: r.stockCore, panelMaterials: r.panelMaterials });
          }
        }
      }
      if (pendingMaterialNames.size > 0) {
        try {
          const stock = [...pendingMaterialNames.values()];
          for (let offset = 0; offset < stock.length; offset += 200) {
            await designApi.post('/lamnaplus/materials/ensure', {
              lamnaPlusProjectId: lpProj,
              stock: stock.slice(offset, offset + 200),
            });
          }
          await qc.invalidateQueries({ queryKey: ['lp', 'materials', lpProj] });
        } catch {
          /* cutlist reconcile will surface missing names */
        }
      }
      let activeIndex = matIndex;
      if (pendingMaterialNames.size > 0) {
        try {
          const res = await designApi.get<{ items: LpMaterial[] }>(
            `/lamnaplus/projects/${lpProj}/materials`
          );
          activeIndex = buildMaterialIndex(res.data.items);
        } catch {
          activeIndex = matIndex;
        }
      }

      const writes: Promise<unknown>[] = [];
      const missingMaterials = new Set<string>();
      let activity = 0;

      for (const { room } of iterateRooms(state)) {
        for (const mod of room.modules) {
          const link = moduleLink.get(mod.id);
          if (!link) continue; // module not yet space-item'd

          const revision = useDesignStore.getState().serverRevision;
          if (!revision || revision < 1) continue;
          const hardware = moduleAccessoryHardware(mod).map(({ sku, qty }) => ({ sku, qty }));
          const missingForModule = new Set<string>();
          const panels = panelsForModule(rowsByModule.get(mod.id) ?? [], activeIndex, missingForModule, tapes, scopedTapes, bandFinishes, Number(lpProj))
            .map(panel => hardware.length ? { ...panel, importIntent: { ...panel.importIntent, hardware } } : panel);
          for (const missing of missingForModule) missingMaterials.add(missing);
          if (missingForModule.size || panels.length === 0) continue;
          const contentHash = hashCutlist(panels);
          const existing = cutlistLink.get(mod.id);
          if (
            !shouldReplaceCutlist({
              contentHash,
              existingHash: existing?.contentHash,
              moduleSpaceItemId: link.lpSpaceItemId,
              existingSpaceItemId: existing?.lpSpaceItemId,
              existingCutlistIds: existing?.lpCutlistIds,
              panelCount: panels.length,
            })
          ) {
            continue;
          }

          activity++;
          writes.push(
            lpSyncApi.replaceCutlist({
              designId: dId,
              moduleId: mod.id,
              lamnaPlusProjectId: lpProj,
              lpSpaceId: Number(link.lpSpaceId),
              lpSpaceItemId: Number(link.lpSpaceItemId),
              contentHash,
              revision,
              panels,
            })
          );
        }
      }

      if (missingMaterials.size > 0) {
        const newOnes = [...missingMaterials].filter(
          (n) => !missingReportedRef.current.has(n)
        );
        if (newOnes.length > 0) {
          newOnes.forEach((n) => missingReportedRef.current.add(n));
          onMissingMaterialRef.current?.([...missingMaterials]);
        }
      }

      onActivityRef.current?.(activity);
      const results = await Promise.allSettled(writes);
      const issued = results.some(
        (result) =>
          result.status === 'rejected' &&
          (result.reason as { response?: { status?: number } })?.response?.status === 409,
      );
      if (issued) toast.warning('Factory already has this design. Live cutlist was not replaced.');
      results.forEach(result => { if (result.status === 'rejected') retryThrottled(result.reason); });
      if (writes.length) void refreshLinks();
    }

    function scheduleStructural() {
      if (structuralTimer) clearTimeout(structuralTimer);
      pendingStructural = true;
      structuralTimer = setTimeout(() => {
        void reconcileStructural();
      }, STRUCTURAL_DEBOUNCE_MS);
    }
    function retryThrottled(error: unknown) {
      const response = (error as { response?: { status?: number; headers?: Record<string, unknown> } })?.response;
      if (response?.status !== 429) return;
      scheduleCutlist(lamnaPlusRetryDelay(0, error));
    }

    function scheduleCutlist(delay = CUTLIST_DEBOUNCE_MS) {
      if (disposed) return;
      if (cutlistTimer) clearTimeout(cutlistTimer);
      pendingCutlist = true;
      cutlistTimer = setTimeout(() => {
        void reconcileCutlist().catch(error => { pendingCutlist = true; retryThrottled(error); });
      }, delay);
    }

    // Initial reconcile in case the design was loaded with rooms/modules but
    // never synced (e.g. designs created pre-inversion).
    scheduleStructural();
    scheduleCutlist();

    const unsub = useDesignStore.subscribe((s) => {
      const next = { revision: s.revision, serverRevision: s.serverRevision };
      if (!shouldScheduleLiveSync(lastTick, next)) return;
      lastTick = next;
      scheduleStructural();
      scheduleCutlist();
    });

    return () => {
      disposed = true;
      unsub();
      if (structuralTimer) clearTimeout(structuralTimer);
      if (cutlistTimer) clearTimeout(cutlistTimer);
      // Suppress unused warnings — these flags would matter if we expose
      // a sync-on-unload behaviour later.
      void pendingStructural;
      void pendingCutlist;
    };
  }, [designId, qc, lpProjectId, serverRevision, materialsQ.isSuccess, materialsQ.data, scopedTapesQ.data, projectBands, linksQ.data?.moduleLinks]);

  return {
    enabled,
    ready: !!designId && !!lpProjectId && !!linksQ.data && materialsQ.isSuccess,
  };
}

function parseEdgeCode(code: string): { thickness?: number; width?: number; notation?: string } | null {
  const parsed = parseEdgeTape(code);
  if (!parsed.ok || parsed.gaugeMm === 0) return null;
  return { thickness: parsed.gaugeMm, width: parsed.widthMm, notation: parsed.notation };
}

/**
 * Generates LamnaPlus-shaped panel inputs for a single module. Material lookup
 * is by case-insensitive name match against the org's LP material catalog.
 */
function panelsForModule(
  rows: CutlistRow[],
  matIndex: Map<string, LpMaterial>,
  missing: Set<string>,
  tapes: Map<string, number>,
  scopedTapes: Map<string, number>,
  bandFinishes: Map<string, { id: number; name: string }>,
  projectId: number,
): Array<{
  panel_type: string;
  num_copies: number;
  description?: string;
  importIntent?: { shutterDatum?: NonNullable<CutlistRow['shutterDatum']>; projectEdgeCodes?: Record<string, string>; projectEdgeLaminate?: string };
  panel: { material_id: number; length: number; width: number; thickness: number; uom: 'mm' };
  top_edge_banding?: { edge_banding_master_id: number; thickness?: number; width?: number; uom: 'mm' };
  bottom_edge_banding?: { edge_banding_master_id: number; thickness?: number; width?: number; uom: 'mm' };
  left_edge_banding?: { edge_banding_master_id: number; thickness?: number; width?: number; uom: 'mm' };
  right_edge_banding?: { edge_banding_master_id: number; thickness?: number; width?: number; uom: 'mm' };
}> {
  const panels: ReturnType<typeof panelsForModule> = [];
  const unresolvedEdges: string[] = [];
  for (const r of rows) {
    const mat = resolveRowStock(matIndex, r, projectId, resolveLpMaterial);
    if (!mat) {
      missing.add(unresolvedStockDescription(r));
      continue;
    }
    const defaultEb = mat.edgeBandingMasterId ?? null;
    const rowEdges: string[] = [];
    const projectCodes = new Set((r.edgeBandCodes ?? (r.panelMaterials?.edgeBandCode ? [r.panelMaterials.edgeBandCode] : []))
      .map(code => code.toLowerCase()));
    const edge = (raw: string) => {
      if (!raw?.trim() || /^(0|bare|none)$/i.test(raw.trim())) return undefined;
      const parsed = parseEdgeCode(raw);
      if (!parsed) {
        if (raw?.trim() && !/^(0|bare|none)$/i.test(raw.trim())) {
          rowEdges.push(raw);
          unresolvedEdges.push(raw);
        }
        return undefined;
      }
      const notation = parsed.notation?.toLowerCase();
      const mapping = notation && projectCodes.has(notation) ? scopedTapes : tapes;
      const master = notation ? mapping.get(notation) : defaultEb;
      if (!master) {
        rowEdges.push(raw);
        unresolvedEdges.push(raw);
        return undefined;
      }
      return {
        edge_banding_master_id: master,
        thickness: parsed.thickness ?? 0,
        width: parsed.width ?? 22,
        uom: 'mm' as const,
      };
    };
    const top = edge(r.f);
    const bottom = edge(r.b);
    const left = edge(r.l);
    const right = edge(r.r);
    if (rowEdges.length) continue;
    const code = r.panelMaterials?.edgeBandCode?.toUpperCase();
    const projectEdgeCodes = Object.fromEntries(
      [['top', r.f], ['bottom', r.b], ['left', r.l], ['right', r.r]]
        .filter(([, raw]) => Boolean(code) && parseEdgeCode(raw!)?.notation?.toUpperCase() === code)
        .map(([side]) => [side, code!]),
    );
    const bandFinish = code ? bandFinishes.get(code) : undefined;
    const projectEdgeLaminate = bandFinish && [r.panelMaterials?.outer?.id, r.panelMaterials?.inner?.id].includes(bandFinish.id)
      ? bandFinish.name : undefined;
    panels.push({
      panel_type: r.panel,
      num_copies: r.copies * (r.qty ?? 1),
      description: [
        r.info, ...(r.shutterDatum ?? []).map(hingeSetoutNote),
        r.panelMaterials?.edgeBandCode ? 'Project edge band: ' + r.panelMaterials.edgeBandCode : undefined,
      ].filter(Boolean).join('; ') || undefined,
      ...((r.shutterDatum?.length || Object.keys(projectEdgeCodes).length) && { importIntent: {
        ...(r.shutterDatum?.length && { shutterDatum: r.shutterDatum }),
        ...(Object.keys(projectEdgeCodes).length && { projectEdgeCodes, projectEdgeLaminate }),
      } }),
      panel: {
        material_id: mat.id,
        length: r.length,
        width: r.width,
        thickness: r.thick,
        uom: 'mm',
      },
      top_edge_banding: top,
      bottom_edge_banding: bottom,
      left_edge_banding: left,
      right_edge_banding: right,
    });
  }
  if (unresolvedEdges.length) {
    for (const code of unresolvedEdges) missing.add(`edge ${code}`);
    return [];
  }
  return panels.length === rows.length ? panels : [];
}
