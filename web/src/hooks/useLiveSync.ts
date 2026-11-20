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
import type { DesignState, Module, Space } from '@lamna/types';
import { applyMfgRules, moduleToCutlist } from '@lamna/parametric';
import { useDesignStore } from '../stores/design.store';
import {
  lpSyncApi,
  useLpDesignLinks,
  useLpMaterials,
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
  if (state.floors && state.floors.length > 0) {
    // The active floor's rooms live on `state.rooms` — `floors[].rooms` is
    // the snapshot of inactive floors. Active floor matches state.activeFloorId.
    for (const floor of state.floors) {
      const isActive = floor.id === state.activeFloorId;
      const rooms = isActive ? state.rooms : floor.rooms;
      for (const room of rooms) yield { room, floorId: floor.id };
    }
  } else {
    for (const room of state.rooms) yield { room, floorId: 'ground' };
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
    map.set(normalizeMaterialName(m.name), m);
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
  const serverRevision = useDesignStore((s) => s.serverRevision);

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
    materialsRef.current = materialsQ.data;
  }, [materialsQ.data]);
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
          if (!link) {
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
      if (!dId || !lpProj || !usableLinks(links)) return;
      const state = useDesignStore.getState().state;

      const matIndex = buildMaterialIndex(materials);
      const moduleLink = new Map<string, (typeof links.moduleLinks)[number]>();
      for (const ml of links.moduleLinks) moduleLink.set(ml.moduleId, ml);
      const cutlistLink = new Map<string, (typeof links.cutlistLinks)[number]>();
      for (const cl of links.cutlistLinks) cutlistLink.set(cl.moduleId, cl);

      const pendingMaterialNames = new Set<string>();
      for (const { room } of iterateRooms(state)) {
        for (const mod of room.modules) {
          if (!moduleLink.get(mod.id)) continue;
          for (const r of moduleProductionRows(mod, state)) {
            if (!resolveLpMaterial(matIndex, r.material)) pendingMaterialNames.add(r.material);
          }
        }
      }
      if (pendingMaterialNames.size > 0) {
        try {
          await designApi.post('/lamnaplus/materials/ensure', {
            lamnaPlusProjectId: lpProj,
            materialNames: [...pendingMaterialNames],
          });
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

          const panels = panelsForModule(mod, state, activeIndex, missingMaterials);
          if (panels.length === 0) continue;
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
      await Promise.allSettled(writes);
      void refreshLinks();
    }

    function scheduleStructural() {
      if (structuralTimer) clearTimeout(structuralTimer);
      pendingStructural = true;
      structuralTimer = setTimeout(() => {
        void reconcileStructural();
      }, STRUCTURAL_DEBOUNCE_MS);
    }
    function scheduleCutlist() {
      if (cutlistTimer) clearTimeout(cutlistTimer);
      pendingCutlist = true;
      cutlistTimer = setTimeout(() => {
        void reconcileCutlist();
      }, CUTLIST_DEBOUNCE_MS);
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
      unsub();
      if (structuralTimer) clearTimeout(structuralTimer);
      if (cutlistTimer) clearTimeout(cutlistTimer);
      // Suppress unused warnings — these flags would matter if we expose
      // a sync-on-unload behaviour later.
      void pendingStructural;
      void pendingCutlist;
    };
  }, [designId, qc, lpProjectId, serverRevision]);

  return {
    enabled,
    ready: !!designId && !!lpProjectId && !!linksQ.data,
  };
}

function moduleProductionRows(mod: Module, state: DesignState): CutlistRow[] {
  return applyMfgRules(moduleToCutlist(mod), state.mfgRules ?? [], {
    moduleResolver: () => mod,
  });
}

function parseEdgeCode(code: string): { thickness?: number; width?: number } | null {
  if (!code || code === '0') return null;
  const parts = code.split('*');
  return {
    thickness: parts[1] ? Number(parts[1]) : undefined,
    width: parts[2] ? Number(parts[2]) : undefined,
  };
}

/**
 * Generates LamnaPlus-shaped panel inputs for a single module. Material lookup
 * is by case-insensitive name match against the org's LP material catalog.
 */
function panelsForModule(
  mod: Module,
  state: DesignState,
  matIndex: Map<string, LpMaterial>,
  missing: Set<string>
): Array<{
  panel_type: string;
  num_copies: number;
  description?: string;
  panel: { material_id: number; length: number; width: number; thickness: number; uom: 'mm' };
  top_edge_banding?: { edge_banding_master_id: number; thickness?: number; width?: number; uom: 'mm' };
  bottom_edge_banding?: { edge_banding_master_id: number; thickness?: number; width?: number; uom: 'mm' };
  left_edge_banding?: { edge_banding_master_id: number; thickness?: number; width?: number; uom: 'mm' };
  right_edge_banding?: { edge_banding_master_id: number; thickness?: number; width?: number; uom: 'mm' };
}> {
  const rows = moduleProductionRows(mod, state);
  const panels: ReturnType<typeof panelsForModule> = [];
  for (const r of rows) {
    const mat = resolveLpMaterial(matIndex, r.material);
    if (!mat) {
      missing.add(r.material);
      continue;
    }
    const defaultEb = mat.edgeBandingMasterId ?? null;
    const edge = (raw: string) => {
      if (!defaultEb) return undefined;
      const parsed = parseEdgeCode(raw);
      if (!parsed && (!raw || raw === '0')) return undefined;
      return {
        edge_banding_master_id: defaultEb,
        thickness: parsed?.thickness ?? 0.8,
        width: parsed?.width ?? 22,
        uom: 'mm' as const,
      };
    };
    panels.push({
      panel_type: r.panel,
      num_copies: r.copies,
      description: r.info || undefined,
      panel: {
        material_id: mat.id,
        length: r.length,
        width: r.width,
        thickness: r.thick,
        uom: 'mm',
      },
      top_edge_banding: edge(r.f),
      bottom_edge_banding: edge(r.b),
      left_edge_banding: edge(r.l),
      right_edge_banding: edge(r.r),
    });
  }
  return panels;
}
