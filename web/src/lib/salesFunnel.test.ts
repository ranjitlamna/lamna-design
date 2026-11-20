import { describe, expect, it } from 'vitest';
import type { DesignState } from '@lamna/types';
import {
  SALES_FIRST_ESTIMATE_QUOTE_PARAMS,
  SALES_FUNNEL_STEPS,
  SALES_OPTION_STYLE_PROMPTS,
  salesFunnelHasPdf,
  salesFunnelImportedRoom,
  salesFunnelProgress,
} from './salesFunnel';

const empty: DesignState = { designName: 'Empty', rooms: [] };

const withPdf: DesignState = {
  designName: 'Traced',
  rooms: [
    {
      id: 'r1',
      name: 'Kitchen',
      walls: [],
      modules: [],
      background: {
        id: 'bg1',
        src: '/uploads/plan.png',
        x: 0,
        y: 0,
        widthMm: 4000,
        heightMm: 3000,
        opacity: 0.5,
        locked: false,
      },
    },
  ],
};

describe('salesFunnel (C5 leftover + E10)', () => {
  it('exposes four guided steps in dealer order', () => {
    expect(SALES_FUNNEL_STEPS).toEqual(['import-pdf', 'first-estimate', 'priced-options', 'signed-proposal']);
    expect(SALES_OPTION_STYLE_PROMPTS).toHaveLength(3);
    expect(SALES_FIRST_ESTIMATE_QUOTE_PARAMS.currency).toBe('INR');
  });

  it('detects PDF / tracing background as import complete', () => {
    expect(salesFunnelHasPdf(empty)).toBe(false);
    expect(salesFunnelHasPdf(withPdf)).toBe(true);
    expect(salesFunnelImportedRoom(withPdf)?.id).toBe('r1');
  });

  it('stays on import until a tracing background exists', () => {
    const p = salesFunnelProgress({
      hasPdfBackground: false,
      hasEstimate: false,
      optionRenderCount: 0,
      packIssued: false,
      shareUrl: undefined,
    });
    expect(p.step).toBe('import-pdf');
    expect(p.complete).toBe(false);
  });

  it('advances to first-estimate after import', () => {
    const p = salesFunnelProgress({
      hasPdfBackground: true,
      hasEstimate: false,
      optionRenderCount: 0,
      packIssued: false,
      shareUrl: undefined,
    });
    expect(p.step).toBe('first-estimate');
  });

  it('advances to priced options after estimate', () => {
    const p = salesFunnelProgress({
      hasPdfBackground: true,
      hasEstimate: true,
      optionRenderCount: 0,
      packIssued: false,
      shareUrl: undefined,
    });
    expect(p.step).toBe('priced-options');
  });

  it('advances to signed proposal after three option renders', () => {
    const p = salesFunnelProgress({
      hasPdfBackground: true,
      hasEstimate: true,
      optionRenderCount: 3,
      packIssued: false,
      shareUrl: undefined,
    });
    expect(p.step).toBe('signed-proposal');
    expect(p.complete).toBe(false);
  });

  it('is complete when pack issued and share link exists', () => {
    const p = salesFunnelProgress({
      hasPdfBackground: true,
      hasEstimate: true,
      optionRenderCount: 3,
      packIssued: true,
      shareUrl: 'https://app.example/share/d1?t=abc',
    });
    expect(p.complete).toBe(true);
    expect(p.step).toBe('signed-proposal');
  });
});
