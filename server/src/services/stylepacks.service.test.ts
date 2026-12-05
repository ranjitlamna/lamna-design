import { describe, expect, it, vi } from 'vitest';
import { DesignStateSchema, type DesignState } from '@lamna/types';
import { applyStylepack } from './stylepacks.service.js';
import { projectStateToScene } from './blender-renderer.js';

const mocks = vi.hoisted(() => ({ getDetail: vi.fn(), update: vi.fn() }));
vi.mock('./design.service.js', () => mocks);
vi.mock('../db.js', () => ({ prisma: { orgStylepack: { findUnique: async () => null } } }));

describe('stylepack furnishing', () => {
  it('saves catalogue props, exports their meshes, and skips duplicates on reapply', async () => {
    const corners = [{ x: 0, y: 0 }, { x: 4200, y: 0 }, { x: 4200, y: 3500 }, { x: 0, y: 3500 }];
    let saved: DesignState = {
      designName: 'Stylepack test',
      rooms: [{
        id: 'room', name: 'Living', modules: [],
        walls: corners.map((start, i) => ({ id: 'wall-' + i, start, end: corners[(i + 1) % 4]!, height: 2700, thickness: 120 })),
        worktops: [{
          id: 'counter', topZ: 900, thickness: 30, material: 'Quartz', edgeProfile: 'square', overhang: 0,
          polygon: [{ x: 400, y: 150 }, { x: 1200, y: 150 }, { x: 1200, y: 700 }, { x: 400, y: 700 }],
          cutouts: [[{ x: 770, y: 380 }, { x: 830, y: 380 }, { x: 830, y: 470 }, { x: 770, y: 470 }]],
        }],
      }],
    };
    mocks.getDetail.mockImplementation(async () => ({ state: saved, currentRevision: 2 }));
    mocks.update.mockImplementation(async (_org, _actor, _id, input) => {
      saved = DesignStateSchema.parse(input.state);
      return { currentRevision: 3 };
    });

    const applied = await applyStylepack('org', 'designer', 'design', 'scandi-light');
    const props = saved.rooms[0]!.decor!;
    expect(applied.result.placedDecor).toBe(3);
    expect(props.map(prop => prop.catalogModel?.name)).toEqual(['Fiddle-leaf fig', 'White ceramic vase', 'Wool rug']);
    expect(props.map(prop => prop.catalogModel?.defaultWidth)).toEqual([350, 180, 1800]);
    expect(props.map(prop => prop.z)).toEqual([0, 900, 0]);
    expect(Math.abs(props[1]!.position.x - 800)).toBeGreaterThan(115);
    const room = projectStateToScene(JSON.stringify(saved)).rooms[0]!;
    expect(room.furniture?.map(item => item.id)).toEqual(props.map(prop => prop.id));
    expect(room.furniture?.every(item => item.parts.length > 0)).toBe(true);
    const reapplied = await applyStylepack('org', 'designer', 'design', 'scandi-light');
    expect(reapplied.result.placedDecor).toBe(0);
    expect(saved.rooms[0]!.decor).toEqual(props);

    await applyStylepack('org', 'designer', 'design', 'urban-walnut');
    const frame = saved.rooms[0]!.decor!.find(prop => prop.catalogModel?.name === 'Framed art');
    expect(frame).toBeDefined();
    const night = projectStateToScene(JSON.stringify(saved)).rooms[0]!;
    const geometry = night.furniture?.find(item => item.id === frame?.id)?.parts;
    expect(geometry?.[0]?.center[1]).toBe(1500);
  });
});
