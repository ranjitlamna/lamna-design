import { env } from '../config/env.js';

export const RENDER_ENGINE_MULTIPLIER: Record<'eevee' | 'cycles-cpu' | 'cycles-gpu', number> = {
  eevee: 1,
  'cycles-cpu': 2,
  'cycles-gpu': 1.5,
};

export type RenderEngine = keyof typeof RENDER_ENGINE_MULTIPLIER;

export function computeRenderCreditCost(params: {
  kind: 'still_4k' | 'panorama_360';
  engine: RenderEngine;
  panoResolution?: '4k' | '6k' | '8k';
}): number {
  const mult = RENDER_ENGINE_MULTIPLIER[params.engine];
  if (params.kind === 'still_4k') {
    if (params.engine === 'eevee') return env.RENDER_CREDIT_FHD;
    return Math.ceil(env.RENDER_CREDIT_4K * mult);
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
} {
  const engines: RenderEngine[] = ['eevee', 'cycles-cpu', 'cycles-gpu'];
  const still = Object.fromEntries(
    engines.map((engine) => [engine, computeRenderCreditCost({ kind: 'still_4k', engine })])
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
  return { still, pano };
}
