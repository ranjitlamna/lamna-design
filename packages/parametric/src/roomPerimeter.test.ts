import { expect, it } from 'vitest';
import type { Wall } from '@lamna/types';
import { closedRoomBoundary } from './layoutConflicts.js';

type XY = [number, number];
const wall = (id: string, [x,y]: XY, [u,v]: XY): Wall =>
  ({ id, start: { x,y }, end: { x:u,y:v }, height: 2700, thickness: 120 });
const perimeter = [
  wall('north',[0,0],[4000,0]), wall('east',[4000,0],[4000,3000]),
  wall('south',[4000,3000],[0,3000]), wall('west',[0,3000],[0,0]),
];
const area = (ring: ReturnType<typeof closedRoomBoundary>) => ring && Math.abs(ring.reduce((sum,[x,y],i) => {
  const [u,v]=ring[(i+1)%ring.length]!;
  return sum+x*v-y*u;
},0))/2;

it('keeps the complete perimeter with attached and freestanding partitions', () => {
  const rooms = [
    [...perimeter, wall('return',[4000,3000],[3300,2400])],
    [wall('screen',[1500,1000],[2700,1000]), ...perimeter],
    [...perimeter, wall('unsplit junction',[4000,1300],[2600,1300])],
  ];
  for (const walls of rooms) expect(area(closedRoomBoundary({walls}))).toBe(12_000_000);
});

it('walks around both sides of a split perimeter without making two rooms', () => {
  const walls=[
    wall('cross',[2300,3000],[2300,0]), perimeter[1]!, perimeter[3]!,
    wall('n1',[0,0],[2300,0]), wall('n2',[4000,0],[2300,0]),
    wall('s1',[0,3000],[2300,3000]), wall('s2',[2300,3000],[4000,3000]),
  ];
  expect(area(closedRoomBoundary({walls}))).toBe(12_000_000);
});

it('does not close open plans or discard an exterior wall group', () => {
  expect(closedRoomBoundary({walls:perimeter.slice(0,3)})).toBeNull();
  expect(closedRoomBoundary({walls:[...perimeter,wall('outside',[4000,3000],[4700,3800])]})).toBeNull();
  const other = perimeter.map(w => ({ ...w,id:'b'+w.id,
    start:{ ...w.start,x:w.start.x+5000 },end:{ ...w.end,x:w.end.x+5000 } }));
  expect(closedRoomBoundary({walls:[...perimeter,...other]})).toBeNull();
});

it('rejects a divider that crosses the open corner of a concave outline', () => {
  const points: XY[] = [[0,0],[4000,0],[4000,1500],[1800,1500],[1800,3200],[0,3200]];
  const walls = points.map((p,i) => wall('outer'+i,p,points[(i+1)%points.length]!));
  expect(area(closedRoomBoundary({walls:[...walls,wall('inside',[1000,2000],[1400,2600])]}))).toBe(9_060_000);
  expect(closedRoomBoundary({walls:[...walls,wall('crosses notch',[3500,1200],[1500,2700])]})).toBeNull();
});

it('retains the bend of a curved exterior when an interior screen exists', () => {
  const walls = [...perimeter];
  walls[0] = { ...walls[0]!, shape:'arc', arc:{bulge:-450} };
  const ordinary = area(closedRoomBoundary({walls}));
  expect(ordinary).not.toBe(12_000_000);
  walls.push(wall('screen',[1500,1000],[2700,1000]));
  expect(area(closedRoomBoundary({walls}))).toBeCloseTo(ordinary!);
});
