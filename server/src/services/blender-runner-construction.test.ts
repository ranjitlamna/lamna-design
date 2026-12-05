import { describe, expect, it } from 'vitest';
import { projectStateToScene } from './blender-renderer.js';

function compile(catalogAccessoryRefs?: unknown, orientation = 0) {
  const module = { id: 'drawers', type: 'base', x: 150, y: 230, width: 800, depth: 580,
    height: 720, thick: 18, drawers: 2, shelves: 0, orientation, catalogAccessoryRefs };
  return projectStateToScene(JSON.stringify({ rooms: [{ id: 'room', walls: [], modules: [module] }] })).rooms[0]!;
}

describe('catalogue drawer runners in the native scene', () => {
  it.each([
    { ref: { catalogItemId: 'built-in:blum-560H4500B', hardwareSku: '560H4500B', role: 'runner' }, length: 440, yaw: 0 },
    { ref: { catalogItemId: 'lp:hardware:40:50', hardwareSku: '433.03.754', role: 'slide', hardwareVariant: {
      typeId: 40, sizeId: 50, name: 'Matrix', sizeLabel: '450 mm', brand: 'Hafele', sheets: [] } }, length: 450, yaw: 270 },
  ])('builds the drawer boards as well as the rails for $ref.hardwareSku', ({ ref, length, yaw }) => {
    const room = compile([ref], yaw);
    const sides = room.modules.filter(b => b.width <= 18 && b.depth === length);
    expect(sides).toHaveLength(4);
    expect(sides.every(b => b.rotation === yaw)).toBe(true);
    expect(room.fittings?.map(r => r.sku)).toEqual(Array(4).fill(ref.hardwareSku));
  });

  it('retains the normal drawers when the hardware record is rejected', () => {
    expect(compile([{ role: 'runner', hardwareSku: '560H4500B' }])).toEqual(compile());
  });
});
