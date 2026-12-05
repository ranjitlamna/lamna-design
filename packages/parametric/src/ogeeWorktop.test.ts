import { expect, it } from 'vitest';
import { ogeeWorktopMesh } from './ogeeWorktop.js';

const points = (pairs: number[][]) => pairs.map(([x,y]) => ({x:x!,y:y!}));
const rect = points([[0,0],[1200,0],[1200,600],[0,600]]);

it('joins the top lip and every curved band without splitting or stretching the stone scan', () => {
  const m=ogeeWorktopMesh(rect,[],40)!;
  const v=(i: number, loop: number) => m.loopPlanUV[3*i+loop]!;
  const top=m.vertices[m.faces[0]![0]]!;
  expect(v(0,0)).toEqual(top.slice(0,2));
  for(let k=0;k<17;k++){
    const face=k*8, a=v(face,1), b=v(face,2);
    const p=m.vertices[m.faces[face]![1]]!,q=m.vertices[m.faces[face]![2]]!;
    expect(Math.abs(a[1]-b[1])).toBeCloseTo(Math.hypot(q[1]-p[1],q[2]-p[2]),10);
    if(k<16) expect(b).toEqual(v(face+8,1));
  }
  for (const [i, f] of m.faces.entries()) {
    if (f.every(j => m.vertices[j]![2] === 0))
      f.forEach((j,k)=>expect(v(i,k)).toEqual(m.vertices[j]!.slice(0,2)));
  }
});

it('has an inflection, a straight apron, and the original finished dimensions', () => {
  const m = ogeeWorktopMesh(rect, [], 40)!;
  const corner=m.vertices.filter(([x,y])=>x===y && x<20);
  const run=(i:number)=>corner[i]![0]-corner[i+1]![0];
  expect(corner[0]).toEqual([12,12,0]);
  expect(corner.at(-1)).toEqual([0,0,40]);
  expect(run(0)).toBeLessThan(run(7));
  expect(run(7)).toBeGreaterThan(run(15));
  expect(corner.at(-2)).toEqual([0,0,22]);
  expect(m.loopNormals).toHaveLength(3*m.faces.length);
  for (const n of m.loopNormals) expect(Math.hypot(...n)).toBeCloseTo(1,10);
});

it('keeps holes square, protects a thin web, and closes concave stock for either winding', () => {
  const notch=points([[0,0],[675,0],[1200,0],[1200,600],[500,600],[500,400],[0,400]]);
  const sink=points([[300,6],[500,6],[500,180],[300,180]]);
  for(const outer of [notch,[...notch].reverse()]){
    const m=ogeeWorktopMesh(outer,[sink],30)!;
    for(const p of sink) expect(m.vertices.filter(([x,y])=>x===p.x&&y===p.y).map(v=>v[2]).sort((a,b)=>a-b)).toEqual([0,30]);
    const upper=m.vertices.filter(([x,y,d])=>x<10&&y<10&&d===0);
    expect(upper).toHaveLength(1);
    expect(upper[0]![1]).toBeGreaterThan(0);
    expect(upper[0]![1]).toBeLessThan(6);
    const edges=new Map<string,number>();
    for(const f of m.faces) for(let j=0;j<3;j++){
      const a=f[j]!,b=f[(j+1)%3]!, key=[Math.min(a,b),Math.max(a,b)].join(',');
      edges.set(key,(edges.get(key)??0)+(a<b?1:-1));
    }
    expect([...edges.values()].every(v=>v===0)).toBe(true);
  }
});
