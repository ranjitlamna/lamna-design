import { describe, expect, it } from 'vitest';
import { env } from '../config/env.js';
import {
  computeRenderCreditCost,
  refundablePurchasedDebit,
  remainingFreeCredits,
  retryChargesAgain,
  retryAlreadyReplaced,
  retryReplacementKey,
  splitRenderCharge,
} from './render-pricing.service.js';

describe('computeRenderCreditCost (C2)', () => {
  it('HD and FHD follow their env credits; 4K uses the 4K credit on every engine', () => {
    expect(computeRenderCreditCost({ kind: 'still_hd', engine: 'eevee' })).toBe(env.RENDER_CREDIT_HD);
    expect(computeRenderCreditCost({ kind: 'still_fhd', engine: 'eevee' })).toBe(env.RENDER_CREDIT_FHD);
    expect(computeRenderCreditCost({ kind: 'still_4k', engine: 'eevee' })).toBe(env.RENDER_CREDIT_4K);
    expect(computeRenderCreditCost({ kind: 'still_4k', engine: 'cycles-cpu' })).toBe(
      Math.ceil(env.RENDER_CREDIT_4K * 2),
    );
  });
});

describe('refundablePurchasedDebit', () => {
  it('returns the stored purchased split', () => {
    expect(refundablePurchasedDebit({ purchasedDebit: 4 })).toBe(4);
    expect(refundablePurchasedDebit({ purchasedDebit: 0 })).toBe(0);
  });

  it('refunds nothing when purchasedDebit was never stored', () => {
    expect(refundablePurchasedDebit({})).toBe(0);
    expect(refundablePurchasedDebit(null)).toBe(0);
    expect(refundablePurchasedDebit({ purchasedDebit: '4' })).toBe(0);
  });
});

describe('retryChargesAgain', () => {
  it('keeps the original charge unless the job failed', () => {
    expect(retryChargesAgain('queued')).toBe(false);
    expect(retryChargesAgain('running')).toBe(false);
    expect(retryChargesAgain('done')).toBe(false);
    expect(retryChargesAgain('failed')).toBe(true);
  });

  it('charges the first retry and keeps the replacement when the response is lost', () => {
    expect(retryAlreadyReplaced(undefined, 'job-1')).toBe(false);
    const queued = { status: 'queued', retryOf: 'job-1' };
    expect(retryAlreadyReplaced(queued, 'job-1')).toBe(true);
    expect(retryAlreadyReplaced({ status: 'done', retryOf: 'job-1' }, 'job-1')).toBe(true);
    expect(retryAlreadyReplaced({ status: 'failed', retryOf: 'job-1' }, 'job-1')).toBe(false);
    expect(retryAlreadyReplaced(queued, 'job-2')).toBe(false);
    expect(retryReplacementKey('job-1')).toBe('retry:job-1');
  });
});

describe('splitRenderCharge (E9)', () => {
  it('two users with the same org spend see separate free remaining', () => {
    const allow = 200;
    const a = splitRenderCharge(5, 0, allow);
    const b = splitRenderCharge(5, 200, allow);
    expect(a.fromPurchased).toBe(0);
    expect(a.remainingFreeAfter).toBe(195);
    expect(b.fromFree).toBe(0);
    expect(b.fromPurchased).toBe(5);
    expect(remainingFreeCredits(0, allow)).toBe(200);
    expect(remainingFreeCredits(50, allow)).toBe(150);
  });
});
