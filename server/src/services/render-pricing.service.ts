import { env } from '../config/env.js';
import type { StillRenderKind } from './render-kinds.js';

export const RENDER_ENGINE_MULTIPLIER: Record<'eevee' | 'cycles-cpu' | 'cycles-gpu', number> = {
  eevee: 1,
  'cycles-cpu': 2,
  'cycles-gpu': 1.5,
};

export type RenderEngine = keyof typeof RENDER_ENGINE_MULTIPLIER;

/** A queued or finished job already paid. Only a failed job may be charged again. */
export function retryChargesAgain(status: string): boolean {
  return status === 'failed';
}

export function retryReplacementKey(failedJobId: string): string {
  return `retry:${failedJobId}`;
}

/** A live replacement already paid. A second click or a lost response must not debit again. */
export function retryAlreadyReplaced(
  prior: { status: string; retryOf?: string } | undefined,
  failedJobId: string,
): boolean {
  if (!prior || prior.retryOf !== failedJobId) return false;
  return prior.status === 'queued' || prior.status === 'running' || prior.status === 'done';
}

export function computeRenderCreditCost(params: {
  kind: StillRenderKind | 'panorama_360';
  engine: RenderEngine;
  panoResolution?: '4k' | '6k' | '8k';
}): number {
  const mult = RENDER_ENGINE_MULTIPLIER[params.engine];
  if (params.kind === 'still_hd') {
    return Math.ceil(env.RENDER_CREDIT_HD * (params.engine === 'eevee' ? 1 : mult));
  }
  if (params.kind === 'still_fhd') {
    return Math.ceil(env.RENDER_CREDIT_FHD * (params.engine === 'eevee' ? 1 : mult));
  }
  if (params.kind === 'still_4k') {
    return Math.ceil(env.RENDER_CREDIT_4K * (params.engine === 'eevee' ? 1 : mult));
  }
  const tier = params.panoResolution ?? '4k';
  const base =
    tier === '8k' ? env.RENDER_CREDIT_PANO_8K : tier === '6k' ? env.RENDER_CREDIT_PANO_6K : env.RENDER_CREDIT_PANO_4K;
  return Math.ceil(base * mult);
}

/** Matrix for `GET /render/credits` so the web UI can preview cost without duplicating rules. */
export function renderCreditsPricingMatrix(): {
  still: Record<RenderEngine, number>;
  pano: Record<'4k' | '6k' | '8k', Record<RenderEngine, number>>;
  aiViewport: number;
  stillHd: number;
  stillFhd: number;
  stillHdByEngine: Record<RenderEngine, number>;
  stillFhdByEngine: Record<RenderEngine, number>;
} {
  const engines: RenderEngine[] = ['eevee', 'cycles-cpu', 'cycles-gpu'];
  const stillByEngine = (kind: StillRenderKind) => Object.fromEntries(
    engines.map((engine) => [engine, computeRenderCreditCost({ kind, engine })])
  ) as Record<RenderEngine, number>;
  const pano = {} as Record<'4k' | '6k' | '8k', Record<RenderEngine, number>>;
  for (const panoResolution of ['4k', '6k', '8k'] as const) {
    pano[panoResolution] = Object.fromEntries(
      engines.map((engine) => [
        engine,
        computeRenderCreditCost({ kind: 'panorama_360', engine, panoResolution }),
      ])
    ) as Record<RenderEngine, number>;
  }
  return {
    still: stillByEngine('still_4k'),
    pano,
    aiViewport: env.RENDER_CREDIT_AI_VIEWPORT,
    stillHd: env.RENDER_CREDIT_HD,
    stillFhd: env.RENDER_CREDIT_FHD,
    stillHdByEngine: stillByEngine('still_hd'),
    stillFhdByEngine: stillByEngine('still_fhd'),
  };
}

export function utcMonthStart(now = new Date()): Date {
  const d = new Date(now);
  d.setUTCDate(1);
  d.setUTCHours(0, 0, 0, 0);
  return d;
}

export function freeCreditsPerUser(): number {
  return env.RENDER_FREE_CREDITS_PER_USER;
}

export function remainingFreeCredits(spentThisMonth: number, allowance = freeCreditsPerUser()): number {
  return Math.max(0, allowance - Math.max(0, spentThisMonth));
}

/**
 * Purchased credits to put back when a job fails.
 * A missing `purchasedDebit` refunds nothing. Refunding `creditCost` minted purchased credits
 * for jobs the free grant had paid for, and for old rows that never stored the split.
 */
export function refundablePurchasedDebit(payload: unknown): number {
  if (payload && typeof payload === 'object' && 'purchasedDebit' in payload) {
    const n = (payload as { purchasedDebit?: unknown }).purchasedDebit;
    if (typeof n === 'number' && Number.isFinite(n)) return Math.max(0, Math.floor(n));
  }
  return 0;
}

/** Split a job cost across the user's monthly free grant vs org purchased pool. */
export function splitRenderCharge(
  cost: number,
  spentThisMonth: number,
  allowance = freeCreditsPerUser()
): { fromFree: number; fromPurchased: number; remainingFreeAfter: number } {
  const freeLeft = remainingFreeCredits(spentThisMonth, allowance);
  const fromFree = Math.min(cost, freeLeft);
  const fromPurchased = Math.max(0, cost - fromFree);
  return { fromFree, fromPurchased, remainingFreeAfter: freeLeft - fromFree };
}
