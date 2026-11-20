import { DEFAULT_LAYERS, type DesignState } from '@lamna/types';

export const WALKTHROUGH_DESIGN_ID = 'e2e-walkthrough-design';

/** Minimal two-room kitchen used by 12 Jun walkthrough retest smokes. */
export const WALKTHROUGH_DESIGN_STATE: DesignState = {
  designName: 'Walkthrough Smoke',
  layers: DEFAULT_LAYERS,
  rooms: [
    {
      id: 'room-kitchen',
      name: 'Kitchen',
      category: 'kitchen',
      walls: [
        { id: 'w1', start: { x: 0, y: 0 }, end: { x: 4000, y: 0 }, height: 2700, thickness: 120 },
        { id: 'w2', start: { x: 4000, y: 0 }, end: { x: 4000, y: 3000 }, height: 2700, thickness: 120 },
        { id: 'w3', start: { x: 4000, y: 3000 }, end: { x: 0, y: 3000 }, height: 2700, thickness: 120 },
        { id: 'w4', start: { x: 0, y: 3000 }, end: { x: 0, y: 0 }, height: 2700, thickness: 120 },
      ],
      modules: [
        {
          id: 'mod-1',
          type: 'base',
          x: 400,
          y: 400,
          width: 600,
          height: 720,
          depth: 580,
          thick: 18,
          shelves: 1,
          drawers: 0,
          material: 'mdf-18',
        },
        {
          id: 'mod-2',
          type: 'base',
          x: 1100,
          y: 400,
          width: 600,
          height: 720,
          depth: 580,
          thick: 18,
          shelves: 1,
          drawers: 0,
          material: 'mdf-18',
        },
      ],
    },
    {
      id: 'room-2',
      name: 'Room 2',
      category: 'other',
      walls: [
        { id: 'w5', start: { x: 4000, y: 0 }, end: { x: 7000, y: 0 }, height: 2700, thickness: 120 },
        { id: 'w6', start: { x: 7000, y: 0 }, end: { x: 7000, y: 3000 }, height: 2700, thickness: 120 },
        { id: 'w7', start: { x: 7000, y: 3000 }, end: { x: 4000, y: 3000 }, height: 2700, thickness: 120 },
      ],
      modules: [],
    },
  ],
};

export function walkthroughDesignPayload() {
  return {
    id: WALKTHROUGH_DESIGN_ID,
    name: 'Walkthrough Smoke',
    // Clone so one spec can attach a tracing image without poisoning later tests.
    state: structuredClone(WALKTHROUGH_DESIGN_STATE),
    currentRevision: 1,
    orgId: 'org-e2e',
    createdAt: new Date().toISOString(),
    updatedAt: new Date().toISOString(),
  };
}
