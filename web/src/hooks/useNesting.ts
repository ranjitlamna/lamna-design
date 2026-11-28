import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import type { CutlistRow } from '@lamna/types';
import {
  nestPanels,
  expandCutlistQtyForFactory,
  nestPanelsGuillotine,
  nestPanelsTrueShape,
  TRUESHAPE_ALGORITHM_ID,
  type BoardSpec,
  type NestingResult,
  type GuillotineMachine,
  type GuillotineNestingResult,
} from '@lamna/parametric';
import { designApi } from '../lib/api';

export type NestingMachine = 'cnc-router' | GuillotineMachine;

interface NestArgs {
  rows: CutlistRow[];
  boards: BoardSpec[];
  /** Use server (default true). Falls back to local engine on transport failures. */
  useServer?: boolean;
  /** cnc-router = MAXRECTS-BSSF; beam-saw / panel-saw = maxrects-guillotine@1 */
  machine?: NestingMachine;
  /** trueshape-simple@1 enables rotation-optimized true-shape nesting (CNC). */
  algorithm?: string;
}

export interface NestingRunResult extends NestingResult {
  /**
   * 'server' — computed by the LamnaPlus optimizer service (factory source of
   * truth). 'local' — in-browser fallback when Plus is unreachable; same shared
   * engine, but the run isn't recorded factory-side.
   */
  source: 'server' | 'local';
  /** Human-readable reason when the run fell back to the local engine. */
  fallbackReason?: string;
  algorithm?: string;
  machine?: NestingMachine;
  /** Present when machine is beam-saw or panel-saw. */
  cuts?: GuillotineNestingResult['boards'][number]['cuts'];
  trueAreaMm2?: number;
}

export function runLocalNest(
  designRows: CutlistRow[],
  boards: BoardSpec[],
  machine: NestingMachine,
  algorithm?: string
): NestingRunResult {
  const rows = expandCutlistQtyForFactory(designRows);
  if (algorithm === TRUESHAPE_ALGORITHM_ID) {
    const res = nestPanelsTrueShape(rows, boards);
    return { ...res, source: 'local', machine: 'cnc-router', algorithm };
  }
  if (machine === 'beam-saw' || machine === 'panel-saw') {
    const res = nestPanelsGuillotine(rows, boards, { machine });
    return { ...res, source: 'local', machine };
  }
  return { ...nestPanels(rows, boards), source: 'local', machine: 'cnc-router' };
}

/**
 * Run panel nesting. Server execution is preferred so the same numbers can drive
 * factory floor work-orders, but a local fallback keeps designers productive
 * if the API is briefly unavailable.
 */
export function useNesting() {
  return useMutation({
    mutationFn: async ({
      rows,
      boards,
      useServer = true,
      machine = 'cnc-router',
      algorithm,
    }: NestArgs): Promise<NestingRunResult> => {
      let fallbackReason: string | undefined;
      if (useServer) {
        try {
          const url =
            algorithm != null
              ? `/nesting?algorithm=${encodeURIComponent(algorithm)}`
              : '/nesting';
          const res = await designApi.post<NestingRunResult>(url, { rows, boards, machine, algorithm });
          return { ...res.data, source: 'server', machine, algorithm: res.data.algorithm ?? algorithm };
        } catch (err) {
          const status = (err as { response?: { status?: number } })?.response?.status;
          if (status === 401 || status === 403) {
            fallbackReason =
              'Factory optimizer refused the request (not entitled / link misconfigured) — used local engine instead.';
          } else if (status && status >= 400 && status < 500) {
            throw err;
          } else {
            fallbackReason = 'No usable layout from the nesting service. Showing a local nesting preview.';
          }
        }
      }
      return { ...runLocalNest(rows, boards, machine, algorithm), fallbackReason };
    },
  });
}

export { TRUESHAPE_ALGORITHM_ID };

export type StationKind = 'beam-saw' | 'panel-saw' | 'cnc' | 'edgeband' | 'drilling' | 'qc' | 'packing';

export interface StationQueueItem {
  id: string;
  version: number;
  priority: number;
  stationKind: string;
  status: string;
  payload: {
    layoutRunId?: number;
    factoryJobId?: string;
    designName?: string;
    designId?: string;
    algorithm?: string;
  };
  workOrder: {
    id: string;
    factoryJobId: string | null;
    state: string;
    design: { id: string; name: string };
  };
  createdAt: string;
}

export function useStationQueue(kind: StationKind) {
  return useQuery({
    queryKey: ['station-queue', kind],
    queryFn: async () => {
      const res = await designApi.get<{ items: StationQueueItem[] }>(
        `/stations/${encodeURIComponent(kind)}/queue`
      );
      return res.data.items;
    },
    refetchInterval: 15_000,
  });
}

export function useClaimStationJob(kind: StationKind) {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: async ({ id, version }: { id: string; version: number }) => {
      const res = await designApi.post(`/stations/${encodeURIComponent(kind)}/queue/${id}/claim`, null, {
        headers: { 'If-Match': String(version) },
      });
      return res.data;
    },
    onSuccess: () => qc.invalidateQueries({ queryKey: ['station-queue', kind] }),
  });
}

export function useCompleteStationJob(kind: StationKind) {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: async ({ id, version }: { id: string; version: number }) => {
      const res = await designApi.post(`/stations/${encodeURIComponent(kind)}/queue/${id}/complete`, null, {
        headers: { 'If-Match': String(version) },
      });
      return res.data;
    },
    onSuccess: () => qc.invalidateQueries({ queryKey: ['station-queue', kind] }),
  });
}
