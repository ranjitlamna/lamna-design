import { beforeEach, describe, expect, it } from 'vitest';
import type { DesignState, Sheet } from '@lamna/types';
import {
  applySignOffOrgTemplate,
  brandingToSignOffTemplate,
  issueSignOffPackIdentity,
  planSignOffPack,
  maybeResampleSignOffOnOpen,
  rebuildSignOffSheets,
  resetSignOffResampleSticky,
} from './publishSignOffPack';

const state: DesignState = {
  designName: 'Sign-off kitchen',
  rooms: [
    {
      id: 'r1',
      name: 'Kitchen',
      walls: [{ id: 'w1', start: { x: 0, y: 0 }, end: { x: 4000, y: 0 }, thickness: 100, height: 2700 }],
      modules: [
        {
          id: 'm1',
          type: 'base',
          x: 200,
          y: 50,
          width: 600,
          height: 720,
          depth: 580,
          thick: 18,
          shelves: 0,
          drawers: 0,
          material: 'White Laminate',
        },
      ],
    },
  ],
};

function sheetWithGeom(id: string, linked: number): Sheet {
  return {
    id,
    name: 'Plan',
    paper: 'A3',
    orientation: 'landscape',
    titleBlock: { projectName: 'Old', sheetNumber: 'A-01', clientName: 'Temp' },
    linkedModelRevision: linked,
    viewports: [
      {
        id: `${id}-vp`,
        kind: 'plan',
        position: { x: 10, y: 10 },
        width: 200,
        height: 120,
        scale: 50,
      },
    ],
  };
}

describe('planSignOffPack (C1)', () => {
  it('stamps every sheet with the same linkedModelRevision', () => {
    const { sheets, revision } = planSignOffPack(state, 12, []);
    expect(sheets.length).toBeGreaterThan(0);
    expect(sheets.every((s) => s.linkedModelRevision === 12)).toBe(true);
    expect(revision).toBe(12);
  });

  it('reports stale count when existing sheets lag the live revision', () => {
    const first = planSignOffPack(state, 3, []);
    const next = planSignOffPack(state, 4, first.sheets);
    expect(next.staleCount).toBe(first.sheets.length);
  });

  it('stamps every issued page with the same issueId', () => {
    const { sheets, issueId } = planSignOffPack(state, 12, []);
    expect(issueId).toBeTruthy();
    expect(sheets.every((s) => s.issueId === issueId)).toBe(true);
  });
});

describe('applySignOffOrgTemplate (C1 leftover)', () => {
  it('patches title-block brand fields without touching viewports', () => {
    const before = [sheetWithGeom('s1', 7), sheetWithGeom('s2', 7)];
    const vpSnap = JSON.stringify(before.map((s) => s.viewports));
    const next = applySignOffOrgTemplate(before, {
      coverTitle: 'Acme Interiors',
      footer: 'Valid 30 days',
      brandName: 'Acme Interiors',
      orgLogoUrl: 'https://cdn.example.com/logo.png',
      clientName: 'Patel',
      drawnBy: 'Studio',
    });
    expect(JSON.stringify(next.map((s) => s.viewports))).toBe(vpSnap);
    expect(next.every((s) => s.linkedModelRevision === 7)).toBe(true);
    expect(next[0]!.titleBlock?.projectName).toBe('Acme Interiors');
    expect(next[0]!.titleBlock?.clientName).toBe('Patel');
    expect(next[0]!.titleBlock?.drawnBy).toBe('Studio');
    expect(next[0]!.titleBlock?.orgLogoUrl).toBe('https://cdn.example.com/logo.png');
    expect(next[0]!.titleBlock?.notes).toBe('Valid 30 days');
    expect(next.find((s) => s.sheetKind === 'cover' || s.name.toLowerCase().includes('cover')) ?? next[0])
      .toBeTruthy();
  });

  it('maps org branding into a sign-off template', () => {
    const t = brandingToSignOffTemplate({
      displayName: 'Lamna Studio',
      tagline: 'Made in Bengaluru',
      logoUrl: 'https://cdn.example.com/mark.png',
    });
    expect(t.brandName).toBe('Lamna Studio');
    expect(t.coverTitle).toBe('Lamna Studio');
    expect(t.footer).toBe('Made in Bengaluru');
    expect(t.orgLogoUrl).toBe('https://cdn.example.com/mark.png');
  });
});

describe('issueSignOffPackIdentity (C1 leftover)', () => {
  it('assigns one issueId and revision to every page', () => {
    const sheets = [sheetWithGeom('a', 1), sheetWithGeom('b', 2)];
    const { sheets: issued, issueId } = issueSignOffPackIdentity(sheets, 9, 'iss-fixed');
    expect(issueId).toBe('iss-fixed');
    expect(issued.every((s) => s.issueId === 'iss-fixed')).toBe(true);
    expect(issued.every((s) => s.linkedModelRevision === 9)).toBe(true);
    expect(issued.every((s) => s.titleBlock?.revisionStamp === 'r9')).toBe(true);
  });
});

describe('maybeResampleSignOffOnOpen (E5)', () => {
  beforeEach(() => {
    resetSignOffResampleSticky();
  });

  it('re-samples unissued stale sheets and reports updated-from-model', () => {
    const draft = rebuildSignOffSheets(state, 3).map((s) => {
      const { issueId: _drop, ...rest } = s;
      return { ...rest, linkedModelRevision: 3 };
    });
    const next = maybeResampleSignOffOnOpen(state, 4, draft);
    expect(next.resampled).toBe(true);
    expect(next.banner).toBe('updated-from-model');
    expect(next.sheets.every((s) => s.linkedModelRevision === 4)).toBe(true);
    expect(next.sheets.every((s) => !s.issueId)).toBe(true);
    const remount = maybeResampleSignOffOnOpen(state, 4, next.sheets);
    expect(remount.resampled).toBe(false);
    expect(remount.banner).toBe('updated-from-model');
  });

  it('leaves issued packs frozen when the model moves', () => {
    const { sheets } = planSignOffPack(state, 3, []);
    const next = maybeResampleSignOffOnOpen(state, 9, sheets);
    expect(next.resampled).toBe(false);
    expect(next.banner).toBe('issued-frozen');
    expect(next.sheets[0]!.issueId).toBe(sheets[0]!.issueId);
    expect(next.sheets[0]!.linkedModelRevision).toBe(3);
  });
});
