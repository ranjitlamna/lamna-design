import { useMutation } from '@tanstack/react-query';
import type { CutlistRow } from '@lamna/types';
import { nestPanels, type BoardSpec, type NestingResult } from '@lamna/parametric';
import { designApi } from '../lib/api';

interface NestArgs {
  rows: CutlistRow[];
  boards: BoardSpec[];
  /** Use server (default true). Falls back to local engine on transport failures. */
  useServer?: boolean;
}

/**
 * Run panel nesting. Server execution is preferred so the same numbers can drive
 * factory floor work-orders, but a local fallback keeps designers productive
 * if the API is briefly unavailable.
 */
export function useNesting() {
  return useMutation({
    mutationFn: async ({ rows, boards, useServer = true }: NestArgs): Promise<NestingResult> => {
      if (useServer) {
        try {
          const res = await designApi.post<NestingResult>('/nesting', { rows, boards });
          return res.data;
        } catch (err) {
          // eslint-disable-next-line @typescript-eslint/no-explicit-any
          const status = (err as any)?.response?.status;
          if (status && status >= 400 && status < 500) throw err;
          // network/5xx: fall through to local
        }
      }
      return nestPanels(rows, boards);
    },
  });
}
