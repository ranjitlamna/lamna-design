import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { WORK_ORDER_STATES, WORK_ORDER_TRANSITIONS, type WorkOrderState } from '@lamna/parametric';
import type { HardwareScheduleTypedRow } from '@lamna/parametric';
import type { CutlistRow, HardwareSheetRef } from '@lamna/types';
import { designApi } from '../lib/api';

/**
 * React Query hooks for the work-order REST surface (server side:
 * `server/src/routes/v1/work-orders.ts`). Used by both the admin dashboard
 * and the new `/station` shop-floor route.
 */

export { WORK_ORDER_STATES, WORK_ORDER_TRANSITIONS, type WorkOrderState };
export const TRANSITIONS = WORK_ORDER_TRANSITIONS;

export interface WorkOrderArtifact {
  kind:
    | 'cutlist_csv'
    | 'cutlist_tsv'
    | 'cix_bundle'
    | 'cnc_bundle'
    | 'edgeband_csv'
    | 'gcode'
    | 'labels_pdf'
    | 'quote_pdf'
    | 'other';
  url: string;
  filename?: string;
  createdAt?: string;
}

export interface WorkOrder {
  id: string;
  orgId: string;
  designId: string;
  state: WorkOrderState;
  notes: string | null;
  /** Stored as JSON string on the server (see prisma schema). May be missing
   *  on legacy rows. */
  artifacts?: string | null;
  /** Design revision captured when the WO was created (MES vs live design). */
  pinnedDesignRevision?: number | null;
  factoryJobId?: string | null;
  createdAt: string;
  updatedAt: string;
  design?: {
    id: string;
    name: string;
    /** Present on list/detail when the server joins `currentVersion`. */
    currentVersion?: { revision: number } | null;
  };
}

export function useWorkOrders() {
  return useQuery({
    queryKey: ['work-orders'],
    queryFn: async () => {
      const res = await designApi.get<{ items: WorkOrder[] }>('/work-orders');
      return res.data.items;
    },
  });
}

export function useWorkOrder(id: string | null) {
  return useQuery({
    queryKey: ['work-order', id],
    enabled: !!id,
    queryFn: async () => {
      const res = await designApi.get<WorkOrder>(`/work-orders/${id}`);
      return res.data;
    },
  });
}

/** Parse the JSON-encoded artifacts column into downloadable file rows. */
export function parseArtifacts(raw: WorkOrder['artifacts']): WorkOrderArtifact[] {
  if (!raw) return [];
  try {
    const v = JSON.parse(raw);
    if (!Array.isArray(v)) return [];
    return (v as WorkOrderArtifact[]).filter(
      (a) => a && typeof a.url === 'string' && a.kind !== ('factory_handoff' as WorkOrderArtifact['kind'])
    );
  } catch {
    return [];
  }
}

export type WorkOrderCoverageEnrichedRow = {
  /** WS-P0-02 — stable id, used by the coverage search `panelId:` filter. */
  panelId?: string;
  panel: string;
  copies: number;
  width: number;
  length: number;
  thick: number;
  material: string;
  /** WS-P0-02 — derived material tags for the `materialTag:` filter. */
  materialTags?: string[];
  info?: string;
  premillMm?: number;
  connectorSku?: string;
  hardwareSku?: string;
  cncTags?: string[];
  reviewFlags?: string[];
  publishBlockReasons?: string[];
  appliedRules?: string[];
};

interface RevisionHardwarePick {
  room: string;
  unit: string;
  sku: string;
  role: string;
  qty: number;
  sheets: HardwareSheetRef[];
}

export interface WorkOrderCoverage {
  labelRows?: CutlistRow[];
  labelRoomLocations?: Record<string, string>;
  hardwareChanges?: Array<{ key: string; issued?: RevisionHardwarePick; live?: RevisionHardwarePick }>;
  hardwareSchedule?: HardwareScheduleTypedRow[];
  hardwareSheets?: Array<{ room: string; moduleId: string; sku: string; sheet: HardwareSheetRef }>;
  worktops?: Array<{ roomId: string; topId: string; label: string; material: string; thickness: number; openings: number }>;
  /** Design revision frozen on this work order (null on legacy rows). */
  pinnedRevision?: number | null;
  /** Head revision on the design today. */
  liveRevision?: number | null;
  /** True when live revision differs from the pinned snapshot. */
  drift?: boolean;
  /** When `drift` is true: quick counts from the live head (not full rows). */
  liveScopeMissing?: boolean;
  liveSummary?: {
    rowCount: number;
    flaggedCount: number;
    publishBlockedCount: number;
  };
  rowCount: number;
  coverage: Record<string, number>;
  flagged: Array<{ panel: string; reviewFlags?: string[] }>;
  publishBlocked?: Array<{ panel: string; publishBlockReasons?: string[] }>;
  enriched: WorkOrderCoverageEnrichedRow[];
  /** Live-head enriched rows when drift + `withDiff` on the API. */
  liveEnriched?: WorkOrderCoverageEnrichedRow[];
  rowDiff?: {
    added: WorkOrderCoverageEnrichedRow[];
    removed: WorkOrderCoverageEnrichedRow[];
    changed: Array<{ key: string; panel: string; fields: string[] }>;
  };
  /** Panel row keys marked cut on the shop floor (MES ledger). */
  cutPanelKeys?: string[];
  cutCount?: number;
  pieceCount?: number;
  pieceCutCount?: number;
  drillPanelKeys?: string[];
  qcPanelKeys?: string[];
  packedPanelKeys?: string[];
  missingCutKeys?: string[];
  pack?: {
    metrics: { panelCount: number; volumeM3: number; totalAreaSqm: number };
    cartons: Array<{ index: number; panelKeys: string[]; volumeM3: number; panelCount: number }>;
    exploded: Array<{ panel: string; key: string; role: string; x: number; y: number; width: number; height: number }>;
  };
  timeline?: Array<{ at: string; from: string | null; to: string | null; trigger: string; actorId: string | null }>;
}

export function useWorkOrderCoverage(id: string | null) {
  return useQuery({
    queryKey: ['work-order-coverage', id, 'withDiff'],
    enabled: !!id,
    staleTime: 15_000,
    queryFn: async () => {
      const res = await designApi.get<WorkOrderCoverage>(`/work-orders/${id}/coverage`, {
        params: { withDiff: 'true' },
      });
      return res.data;
    },
  });
}

/**
 * Server-generated CNC bundle from the WO pinned snapshot; appends a
 * `cnc_bundle` artifact (requires `production` role + `CNC_EXPORT_FORMATS`).
 */
/** Re-pin WO to the design's current head revision (`POST /work-orders/:id/resync`). */
export function useResyncWorkOrder(id: string | null) {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: async (body?: { expectedLiveRevision?: number; disposition?: 'keep-issued' | 'accept-live' }) => {
      if (!id) throw new Error('Missing work order id');
      const res = await designApi.post<WorkOrder>(`/work-orders/${id}/resync`, body ?? {});
      return res.data;
    },
    onSuccess: () => {
      void qc.invalidateQueries({ queryKey: ['work-order', id] });
      void qc.invalidateQueries({ queryKey: ['work-orders'] });
      void qc.invalidateQueries({ queryKey: ['work-order-coverage', id] });
    },
  });
}

export function useAttachCncBundleWorkOrder(id: string | null) {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: async (body?: { formats?: string[] }) => {
      if (!id) throw new Error('Missing work order id');
      const res = await designApi.post(`/work-orders/${id}/cnc-bundle`, body ?? {});
      return res.data as WorkOrder;
    },
    onSuccess: () => {
      void qc.invalidateQueries({ queryKey: ['work-order', id] });
      void qc.invalidateQueries({ queryKey: ['work-orders'] });
    },
  });
}

export function useAttachEdgebandBundleWorkOrder(id: string | null) {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: async () => {
      if (!id) throw new Error('Missing work order id');
      const res = await designApi.post(`/work-orders/${id}/edgeband-bundle`, {});
      return res.data as WorkOrder;
    },
    onSuccess: () => {
      void qc.invalidateQueries({ queryKey: ['work-order', id] });
      void qc.invalidateQueries({ queryKey: ['work-orders'] });
    },
  });
}

export function useMarkPanelCut(id: string | null) {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: async (panelKey: string) => {
      if (!id) throw new Error('Missing work order id');
      const res = await designApi.post<{
        panelKey: string;
        alreadyCut: boolean;
        cutPanelKeys: string[];
      }>(`/work-orders/${id}/panels/mark-cut`, { panelKey });
      return res.data;
    },
    onSuccess: () => {
      void qc.invalidateQueries({ queryKey: ['work-order-coverage', id] });
    },
  });
}

export function useMarkPanelStage(id: string | null) {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: async (body: { panelKey: string; kind: 'panel.cut' | 'panel.drill' | 'panel.qc' | 'panel.pack' }) => {
      if (!id) throw new Error('Missing work order id');
      const res = await designApi.post<{
        panelKey: string;
        kind: string;
        already: boolean;
        keys: string[];
      }>(`/work-orders/${id}/panels/mark-stage`, body);
      return res.data;
    },
    onSuccess: () => {
      void qc.invalidateQueries({ queryKey: ['work-order-coverage', id] });
    },
  });
}

export function useTransitionWorkOrder(id: string) {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: async (state: WorkOrderState) => {
      const res = await designApi.patch<WorkOrder>(
        `/work-orders/${id}/transition`,
        { state }
      );
      return res.data;
    },
    onSuccess: () => {
      void qc.invalidateQueries({ queryKey: ['work-order', id] });
      void qc.invalidateQueries({ queryKey: ['work-orders'] });
      void qc.invalidateQueries({ queryKey: ['work-order-coverage', id] });
    },
  });
}

