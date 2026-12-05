import earcut from 'earcut';

type Point = { x: number; y: number };
type V3 = [number, number, number];
export interface WorktopProfileMesh {
  vertices: V3[]; faces: V3[]; loopNormals: V3[]; loopPlanUV: [number, number][];
}

/** Decorative section, not a cutter specification. Plan and depth from top in mm. */
export function ogeeWorktopMesh(polygon: Point[], holes: Point[][], thickness: number): WorktopProfileMesh | undefined {
  const rings = [polygon, ...holes].map((ring, h) => {
    const distinct = ring.filter((a, i) => {
      const b = ring[(i + ring.length - 1) % ring.length]!;
      return a.x !== b.x || a.y !== b.y;
    });
    // A straight subdivision is not a corner. Keeping it can leave a T-junction
    // when earcut omits it from the cap but the side still references it.
    const p = distinct.filter((v, i) => {
      const a = distinct[(i + distinct.length - 1) % distinct.length]!;
      const b = distinct[(i + 1) % distinct.length]!;
      const ax = v.x-a.x, ay = v.y-a.y, bx = b.x-v.x, by = b.y-v.y;
      return Math.abs(ax*by-ay*bx) > 1e-10 || ax*bx+ay*by <= 0;
    });
    const area = p.reduce((a, v, i) => {
      const w = p[(i + 1) % p.length]!;
      return a + v.x * w.y - v.y * w.x;
    }, 0);
    return (area > 0) === (h === 0) ? p : p.reverse();
  });
  if (!(thickness > 0) || rings.some(r => r.length < 3)) return;
  const outer = rings[0]!;
  const inward = outer.map((a, i) => {
    const b = outer[(i + 1) % outer.length]!, len = Math.hypot(b.x-a.x,b.y-a.y);
    return { x: (a.y-b.y)/len, y: (b.x-a.x)/len };
  });
  const mitres = inward.map((a, i) => {
    const b = inward[(i + outer.length-1) % outer.length]!, k = 1 + a.x*b.x + a.y*b.y;
    return { x:(a.x+b.x)/k, y:(a.y+b.y)/k };
  });
  // Limit the offset before narrow returns, acute corners or through-cuts can collide.
  let gap = Infinity;
  const allPoints = rings.flat();
  for (const ring of rings) for (const [i,a] of ring.entries()) {
    const b = ring[(i+1)%ring.length]!, dx = b.x-a.x, dy = b.y-a.y, len = Math.hypot(dx,dy);
    if (ring === outer) gap = Math.min(gap,len);
    for (const p of (ring === outer ? allPoints : outer)) {
      if (p === a || p === b) continue;
      const t = Math.min(1,Math.max(0,((p.x-a.x)*dx+(p.y-a.y)*dy)/(len*len)));
      gap = Math.min(gap,Math.hypot(p.x-a.x-t*dx,p.y-a.y-t*dy));
    }
  }
  const width = Math.min(12, thickness*.35, gap*.24/Math.max(...mitres.map(a=>Math.hypot(a.x,a.y))));
  if (!(width > 1e-5)) return;
  const height = Math.min(22,thickness*.8);
  const vertices: V3[] = [], faces: V3[] = [], loopNormals: V3[] = [];
  const loopPlanUV: WorktopProfileMesh['loopPlanUV'] = [];
  const plan = (i: number): [number,number] => [vertices[i]![0], vertices[i]![1]];
  const tri = (a:number,b:number,c:number,n:V3,m:V3=n,l:V3=n,uv=[plan(a),plan(b),plan(c)]) => {
    faces.push([a,b,c]);loopNormals.push(n,m,l);loopPlanUV.push(...uv);
  };
  const steps = 16;
  function rim(t:number,d:number) {
    const inset = width*(1-t*t*(3-2*t));
    return outer.map((p,i) => vertices.push([p.x+mitres[i]!.x*inset,p.y+mitres[i]!.y*inset,d])-1);
  }
  const top = rim(0,0); let prev=top, distance=0, inset=width, depth=0;
  for(let k=1;k<=steps+1;k++){
    const t=Math.min(1,k/steps), next=rim(t,k>steps?thickness:t*height);
    const nextInset=width*(1-t*t*(3-2*t)), nextDepth=vertices[next[0]!]![2];
    const nextDistance=distance+Math.hypot(nextInset-inset,nextDepth-depth);
    for(let i=0;i<outer.length;i++){
      const j=(i+1)%outer.length;
      const normal=(u:number):V3=>{
        const dz=-6*width*u*(1-u)/height,h=Math.hypot(1,dz);
        return [-inward[i]!.x/h,-inward[i]!.y/h,dz/h];
      };
      const n=normal((k-1)/steps),m=normal(t);
      // Unroll each run from its top lip. The mitre separates adjacent runs.
      const uv = (id:number, s:number): [number,number] => {
        const [x,y]=plan(top[id]!);
        return [x-inward[i]!.x*s,y-inward[i]!.y*s];
      };
      const a=uv(i,distance),b=uv(j,distance),c=uv(j,nextDistance),d=uv(i,nextDistance);
      tri(prev[i]!,prev[j]!,next[j]!,n,n,m,[a,b,c]);tri(prev[i]!,next[j]!,next[i]!,n,m,m,[a,c,d]);
    }
    prev=next;distance=nextDistance;inset=nextInset;depth=nextDepth;
  }
  const caps = [[...top],[...prev]], starts:number[]=[];
  for(const ring of rings.slice(1)){
    starts.push(caps[0]!.length);
    const a=ring.map(p=>vertices.push([p.x,p.y,0])-1), b=ring.map(p=>vertices.push([p.x,p.y,thickness])-1);
    caps[0]!.push(...a);caps[1]!.push(...b);
    for(let i=0;i<ring.length;i++){
      const j=(i+1)%ring.length,dx=ring[j]!.x-ring[i]!.x,dy=ring[j]!.y-ring[i]!.y,len=Math.hypot(dx,dy),n:V3=[dy/len,-dx/len,0];
      const u=plan(a[i]!),v=plan(a[j]!);
      const lower=(p:[number,number]):[number,number]=>[p[0]+n[0]*thickness,p[1]+n[1]*thickness];
      tri(a[i]!,a[j]!,b[j]!,n,n,n,[u,v,lower(v)]);tri(a[i]!,b[j]!,b[i]!,n,n,n,[u,lower(v),lower(u)]);
    }
  }
  for(const [side,cap] of caps.entries()){
    const idx=earcut(cap.flatMap(i=>vertices[i]!.slice(0,2)),starts);
    for(let i=0;i<idx.length;i+=3){
      const a=cap[idx[i]!]!,b=cap[idx[i+1]!]!,c=cap[idx[i+2]!]!;
      tri(a,side?b:c,side?c:b,[0,0,side?1:-1]);
    }
  }
  return {vertices,faces,loopNormals,loopPlanUV};
}
