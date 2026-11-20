import { beforeEach, describe, expect, it } from 'vitest';
import { extendSegment } from '@lamna/parametric';
import { useDesignStore } from './design.store';

describe('design.store draft mutations (D3)', () => {
  beforeEach(() => {
    useDesignStore.getState().setState(
      {
        designName: 'draft-tools',
        rooms: [
          {
            id: 'r1',
            name: 'Room',
            walls: [{ id: 'w1', start: { x: 0, y: 0 }, end: { x: 4000, y: 0 }, thickness: 100, height: 2700 }],
            modules: [],
            drafts: [{ kind: 'line', id: 'ln1', start: { x: 0, y: 100 }, end: { x: 1000, y: 100 } }],
          },
        ],
      },
      { resetHistory: true }
    );
  });

  it('addDraft commits a draft-arc', () => {
    useDesignStore.getState().addDraft('r1', {
      kind: 'arc',
      id: 'arc1',
      center: { x: 500, y: 500 },
      radius: 200,
      startAngle: 0,
      endAngle: 90,
    });
    const drafts = useDesignStore.getState().state.rooms[0]!.drafts ?? [];
    expect(drafts.some((d) => d.kind === 'arc' && d.id === 'arc1')).toBe(true);
  });

  it('addLeader commits a leader note', () => {
    useDesignStore.getState().addLeader('r1', {
      id: 'ld1',
      anchor: { x: 100, y: 100 },
      textPos: { x: 400, y: 400 },
      text: 'Note',
    });
    expect(useDesignStore.getState().state.rooms[0]!.leaders?.[0]?.text).toBe('Note');
  });

  it('addAreaTag commits an area tag', () => {
    useDesignStore.getState().addAreaTag('r1', {
      id: 'at1',
      position: { x: 200, y: 200 },
      name: 'Kitchen',
    });
    expect(useDesignStore.getState().state.rooms[0]!.areaTags?.[0]?.name).toBe('Kitchen');
  });

  it('extendSegment rewrite persists on a draft line', () => {
    const target = { start: { x: 0, y: 100 }, end: { x: 1000, y: 100 } };
    const boundary = { start: { x: 2000, y: 0 }, end: { x: 2000, y: 400 } };
    const next = extendSegment(target, boundary, { x: 1000, y: 100 });
    useDesignStore.getState().updateDraft('r1', 'ln1', { start: next.start, end: next.end });
    const line = useDesignStore.getState().state.rooms[0]!.drafts?.find((d) => d.id === 'ln1');
    expect(line?.kind).toBe('line');
    if (line?.kind === 'line') expect(line.end.x).toBeCloseTo(2000, 0);
  });
});
