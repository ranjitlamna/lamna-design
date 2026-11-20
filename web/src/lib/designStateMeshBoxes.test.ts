import { describe, expect, it } from 'vitest';
import type { DesignState } from '@lamna/types';
import { designStateMeshBoxes } from './designStateMeshBoxes';

describe('TASK-USDZ non-bake mesh boxes', () => {
  it('emits panel boxes from a base unit', () => {
    const state: DesignState = {
      designName: 'glb',
      rooms: [
        {
          id: 'r1',
          name: 'R',
          walls: [],
          modules: [
            {
              id: 'm1',
              type: 'base',
              x: 0,
              y: 0,
              width: 600,
              height: 720,
              depth: 580,
              thick: 18,
              shelves: 0,
              drawers: 0,
              material: 'mdf-18',
            },
          ],
        },
      ],
    };
    const boxes = designStateMeshBoxes(state);
    expect(boxes.length).toBeGreaterThan(0);
    expect(boxes[0]?.moduleId).toBe('m1');
  });
});
