/** Rebuild original Lamna beds and sofas with node --import tsx scripts/build-residential-furniture.mjs. */
import fs from 'node:fs';
import { join } from 'node:path';
import * as T from 'three';
import { RoundedBoxGeometry } from 'three/addons/geometries/RoundedBoxGeometry.js';
import { GLTFExporter } from 'three/addons/exporters/GLTFExporter.js';
import { mergeGeometries, mergeVertices } from 'three/addons/utils/BufferGeometryUtils.js';
import { PNG } from 'pngjs';
import { relaxedBedAssetSlug, residentialCollections, residentialFiberSheenWhiteShare, roundedSofaAssetSlug } from '../packages/parametric/src/residentialFurniture.ts';
import { bedLinenMesh } from '../packages/parametric/src/bedLinen.ts';

const output = process.env.LAMNA_RESIDENTIAL_FURNITURE_OUTPUT ?? 'web/public/furniture';
const textileScan = PNG.sync.read(fs.readFileSync('server/scripts/surfaces/weave-tone.png'));
const swatch = new PNG({width:128,height:128});
for (let y=0; y<128; y++) for (let x=0; x<128; x++) {
  const src = 4*(Math.floor(y*textileScan.height/128)*textileScan.width+Math.floor(x*textileScan.width/128));
  const i = 4*(y*128+x);
  swatch.data.fill(184+Math.round(textileScan.data[src]*.27), i, i+3);
  swatch.data[i+3] = 255;
}
const clothTexture = PNG.sync.write(swatch);
const relief = new PNG({width:swatch.width,height:swatch.height});
const yarnHeight = (x,y) => {
  const u = (x+swatch.width)%swatch.width;
  const v = (y+swatch.height)%swatch.height;
  return swatch.data[4*(v*swatch.width+u)]/255;
};
for (let y=0; y<relief.height; y++) for (let x=0; x<relief.width; x++) {
  // Use only local gradients so the scan's broad colour variation stays in albedo.
  const dx = 1.8*(yarnHeight(x-1,y)-yarnHeight(x+1,y));
  const dy = 1.8*(yarnHeight(x,y-1)-yarnHeight(x,y+1));
  const length = Math.hypot(dx,dy,1);
  const i = 4*(y*relief.width+x);
  relief.data[i] = Math.round(127.5*(1+dx/length));
  relief.data[i+1] = Math.round(127.5*(1+dy/length));
  relief.data[i+2] = Math.round(127.5*(1+1/length));
  relief.data[i+3] = 255;
}
const clothNormalTexture = PNG.sync.write(relief);
const isCloth = (name) => /linen|weave|quilt|cotton/i.test(name);
const hasFiberSheen = (name) => isCloth(name) && name !== 'Woven cane';
globalThis.FileReader = class {
  readAsArrayBuffer(blob) {
    blob.arrayBuffer().then(result => { this.result=result; this.onloadend?.(); });
  }
};

const timber = ['#8c6246','#91693f','#634735','#a88361'];
const cloth = ['#ba9a79','#7d8f82','#a8826b','#9a9d90','#c4b8a4','#847d88','#baa787','#8294a0'];
let group, materials;
const geometry = new Map();
function material(name, color, roughness=.78, metalness=0) {
  const finish = {name,color,roughness,metalness};
  const m = hasFiberSheen(name)
    ? new T.MeshPhysicalMaterial({
      ...finish,
      // glTF carries the strength in its sheen colour factor.
      sheen: 1,
      sheenColor: new T.Color(color).lerp(new T.Color('#ffffff'), residentialFiberSheenWhiteShare),
      sheenRoughness: .68,
    })
    : new T.MeshStandardMaterial(finish);
  materials.set(name,m);
  return m;
}
function put(geo, mat, x, y, z, rx=0, ry=0, rz=0) {
  const mesh = new T.Mesh(geo,mat);
  mesh.position.set(x,y,z);
  mesh.rotation.set(rx,ry,rz);
  group.add(mesh);
  return mesh;
}
function box(x,y,z,w,h,d,mat,r=.014,rx=0,ry=0,rz=0) {
  const radius = Math.min(r,w*.48,h*.48,d*.48);
  const key = [w,h,d,radius].join(',');
  if (!geometry.has(key)) geometry.set(key,new RoundedBoxGeometry(w,h,d,2,radius));
  return put(geometry.get(key),mat,x,y,z,rx,ry,rz);
}
function beam(a,b,r,mat,top=r) {
  const start = new T.Vector3(...a), end = new T.Vector3(...b), dir=end.clone().sub(start);
  const center = start.addScaledVector(dir,.5);
  const key = ['rod',r,top,dir.length()].join(',');
  if (!geometry.has(key)) geometry.set(key,new T.CylinderGeometry(top,r,dir.length(),12));
  const object = put(geometry.get(key),mat,...center.toArray());
  object.quaternion.setFromUnitVectors(new T.Vector3(0,1,0),dir.normalize());
}
function upholsteredRoll(x, y, start, end, radius, mat) {
  const half = (end - start) / 2;
  const turn = Math.min(radius * .42, half / 3);
  const crown = .006;
  const profile = [new T.Vector2(0, -half), new T.Vector2(radius - turn, -half)];
  // A padded edge turns into the front face instead of meeting it at a hard rim.
  for (let step = 1; step <= 6; step++) {
    const angle = step * Math.PI / 12;
    const r = radius - turn + turn * Math.sin(angle);
    profile.push(new T.Vector2(r, -half + turn * (1 - Math.cos(angle))));
  }
  for (let step = 6; step >= 0; step--) {
    const angle = step * Math.PI / 12;
    const r = radius - turn + turn * Math.sin(angle);
    profile.push(new T.Vector2(r, half - crown - turn * (1 - Math.cos(angle))));
  }
  for (let step = 5; step >= 0; step--) {
    const t = step / 6;
    profile.push(new T.Vector2((radius - turn) * t, half - crown * t * t * (3 - 2 * t)));
  }
  const roll = new T.LatheGeometry(profile, 32);
  roll.rotateX(Math.PI / 2);
  put(roll, mat, x, y, (start + end) / 2);
}
function tube(points,r,mat) {
  const curve = new T.CatmullRomCurve3(points.map(p=>new T.Vector3(...p)));
  return put(new T.TubeGeometry(curve,Math.max(12,points.length*3),r,8,false),mat,0,0,0);
}
function panel(x,y,z,w,h,d,mat,contour) {
  const shape = new T.Shape();
  shape.moveTo(-w/2,0);
  shape.lineTo(w/2,0);
  for (let i=0;i<=48;i++) {
    const u=1-2*i/48;
    shape.lineTo(u*w/2,h*contour(u));
  }
  shape.closePath();
  const g = new T.ExtrudeGeometry(shape,{depth:d,bevelThickness:.009,bevelSize:.009,bevelSegments:3,steps:1});
  put(g,mat,x,y,z-d/2);
}
function linen(kind,x,y,z,w,h,d,mat,rot=0,tilt=0) {
  if (!geometry.has(kind)) {
    const src=bedLinenMesh(kind), geo=new T.BufferGeometry();
    geo.setAttribute('position',new T.Float32BufferAttribute(src.positions,3));
    geo.setIndex(src.indices);
    geo.computeVertexNormals();
    geometry.set(kind,geo);
  }
  const mesh=put(geometry.get(kind),mat,x,y,z,tilt,rot);
  mesh.scale.set(w,h,d);
}
const interval = (count,half) => Array.from({length:count},(_,i)=>count===1?0:-half+2*half*i/(count-1));
function bed(style,w,d,h,m,relaxedDuvet) {
  const shelf = style==='shelf';
  const frame = shelf ? w*.67 : w;
  const deck=style==='tatami'?.21:style==='floating'?.32:style==='trundle'?.4:.31;
  const headZ = -d*.5 + (style==='bookcase'?.17:.065);
  const end = d*.5;
  const broad = style==='tatami'?.81:.95;
  const mattressWidth=frame*broad;
  const mattressDepth=end-headZ-(style==='bookcase'?.18:.09);
  const centerZ=end-mattressDepth/2-.035;
  const matt=style==='tatami'?.14:.205;
  const surface=deck+matt;
  const soft=['arch','double-arch','scallop','wing','horizontal','channel','tufted','wrap','quilted'].includes(style);
  const up=soft?m.fabric:m.wood;
  // Inset rail and footing leave a real shadow gap below the outer frame.
  box(0,deck*.34,0,frame*(style==='floating'?.58:.83),deck*.68,d*.84,m.dark,.02);
  box(0,deck*.8,0,frame,deck*.4,d,up,soft?.045:.016);
  box(0,deck+matt/2,centerZ,mattressWidth,matt,mattressDepth,m.white,.055);
  linen('duvet',0,surface+.028,centerZ+mattressDepth*.16,mattressWidth*1.065,.145,mattressDepth*.755,m.cover);
  if (relaxedDuvet) {
    const neat = group.children.at(-1);
    const neatBounds = new T.Box3().setFromObject(neat, true);
    group.remove(neat);
    linen('relaxed-duvet',0,surface+.028,centerZ+mattressDepth*.16,mattressWidth*1.065,.25,mattressDepth*.755,m.cover);
    const relaxed = group.children.at(-1);
    const relaxedBounds = new T.Box3().setFromObject(relaxed, true);
    // Preserve the footprint used to fit the frame, mattress and bedding accessories.
    for (const axis of ['x', 'z']) {
      const fit = (neatBounds.max[axis] - neatBounds.min[axis]) / (relaxedBounds.max[axis] - relaxedBounds.min[axis]);
      relaxed.scale[axis] *= fit;
      relaxed.position[axis] = neatBounds.min[axis] + (relaxed.position[axis] - relaxedBounds.min[axis]) * fit;
    }
  }
  linen('quilt',0,surface+.099,centerZ+mattressDepth*.265,mattressWidth*1.074,.068,mattressDepth*.18,m.accent,.006);
  const pillows=mattressWidth>1.2?2:1;
  for (const x of interval(pillows,mattressWidth*.235))
    linen('pillow',x,surface+.102,centerZ-mattressDepth*.345,mattressWidth*(pillows===2?.46:.78),.19,mattressDepth*.245,m.white,x*.07,-.16);
  const y0=.26, hh=h-y0, board=(f,mat=up,depth=.09)=>panel(0,y0,headZ,frame-.024,hh,depth,mat,f);
  const arch=u=>.58+.42*Math.sqrt(Math.max(0,1-u*u));
  switch(style){
    case 'arch': board(arch);break;
    case 'double-arch': board(u=>.61+.39*Math.sqrt(Math.max(0,1-(2*Math.abs(u)-1)**2)));break;
    case 'scallop':
      for(const x of interval(7,frame*3/7)) panel(x,y0,headZ,frame/7-.012,hh*(1-.15*Math.abs(x/frame)),.115,up,arch);
      break;
    case 'wing':
    case 'wrap':
      board(style==='wing'?u=>.95+.05*(1-u*u):arch);
      for (const s of [-1,1]) {
        box(s*(frame/2-.065),h*.53,headZ+.175,.14,h*.84,.46,up,.065,0,style==='wrap'?s*.24:0);
        if(style==='wrap') box(s*(frame/2-.1),deck+.05,0,.18,deck+.11,d*.88,up,.085);
      }
      break;
    case 'horizontal':
      for(let i=0;i<5;i++) box(0,y0+(i+.5)*hh/5,headZ,frame,hh/5-.008,.14,up,.063);
      break;
    case 'channel':
    case 'quilted': {
      const rows=style==='channel'?1:3, cols=style==='channel'?11:5;
      for(let j=0;j<rows;j++) for(const x of interval(cols,frame*(1-1/cols)/2))
        box(x,y0+(j+.5)*hh/rows,headZ,frame/cols-.008,hh/rows-.008,.145,up,.046);
      break;
    }
    case 'tufted':
      board(u=>.92+.08*(1-u*u));
      for(let j=0;j<4;j++) for (const x of interval(7-j%2,frame*(j%2?.38:.43))) {
        const y=surface+.07+(h-surface-.18)*j/3;
        beam([x,y,headZ+.043],[x,y,headZ+.054],.013,m.trim);
        for(const s of [-1,1]) tube([[x-.052,y+s*.054,headZ+.055],[x,y,headZ+.048],[x+.052,y-s*.054,headZ+.055]],.0018,m.trim);
      }
      break;
    case 'spindle':
    case 'daybed': {
      const top=style==='daybed'?h*.96:h;
      for(const x of interval(19,frame*.46)) beam([x,deck,headZ],[x,top-.02,headZ],.012,m.wood,.009);
      box(0,top-.024,headZ,frame,.048,.064,m.wood,.022);
      if(style==='daybed') for(const s of [-1,1]){
        for(const z of interval(8,d*.43))beam([s*frame*.48,deck,z],[s*frame*.48,h*.8,z],.011,m.wood);
        box(s*frame*.48,h*.8,0,.05,.044,d,m.wood);
      }
      break;
    }
    case 'poster':
    case 'canopy':
    case 'house': {
      board(()=>style==='house'?.37:.4);
      const eave=style==='house'?h-.4:h;
      for (const x of [-frame*.48,frame*.48]) for (const z of [headZ,end-.055]) {
        beam([x,0,z],[x,eave,z],.036,m.wood,.028);
        if(style==='poster') for(let k=0;k<3;k++)beam([x,eave-.10+k*.034,z],[x,eave-.068+k*.034,z],k===1?.044:.030,m.trim);
      }
      if(style!=='poster'){
        for(const s of [-1,1])box(s*frame*.48,eave-.024,0,.049,.05,d,m.wood);
        for(const z of [headZ,end-.055]){
          box(0,eave-.025,z,frame,.05,.046,m.wood);
          if(style==='house')for(const s of [-1,1])beam([s*frame*.48,eave,z],[0,h,z],.025,m.wood);
        }
        if(style==='house')box(0,h-.022,0,.045,.045,d,m.wood);
      }
      break;
    }
    case 'drawer':
    case 'trundle':
      board(style==='trundle'?arch:()=>1);
      for(const s of [-1,1])for(const z of interval(style==='drawer'?3:1,d*.32)){
        const length=style==='drawer'?d*.30:d*.92;
        box(s*(frame/2-.022),deck*.49,z,.035,deck*.8,length,m.wood);
        box(s*(frame/2+.002),deck*.63,z,.019,.023,.126,m.trim,.008);
      }
      break;
    case 'bookcase':
      box(0,h*.5,headZ-.125,frame,h,.046,m.wood);
      for(const y of [surface,h*.73,h-.025])box(0,y,headZ,frame,.045,.32,m.wood);
      for(const x of interval(5,frame*.49))box(x,(surface+h)/2,headZ,.035,h-surface,.32,m.wood);
      break;
    case 'cane':
      for(let j=0;j<22;j++)box(0,surface+(h-surface)*j/22,headZ,frame*.94,.009,.012,m.cane,.003);
      for(const x of interval(43,frame*.46))box(x,(surface+h)/2,headZ+.008,.009,h-surface,.016,m.cane,.004);
      for(const x of [-frame*.48,frame*.48])box(x,h/2,headZ,.06,h,.064,m.wood);
      box(0,h-.033,headZ,frame,.065,.064,m.wood);break;
    case 'tatami': board(()=>1,m.wood,.055);break;
    case 'floating': board(u=>.98-.12*Math.abs(u));break;
    case 'sleigh':
      for(const [z,sign,height] of [[headZ,-1,h],[end-.065,1,surface+.14]]){
        const points=Array.from({length:11},(_,i)=>[deck+(height-deck)*i/10,z+sign*(.09*(i/10)**2-.026*Math.sin(i*Math.PI/10))]);
        for(let i=0;i<10;i++){
          const [y1,z1]=points[i],[y2,z2]=points[i+1];
          box(0,(y1+y2)/2,(z1+z2)/2,frame,Math.hypot(y2-y1,z2-z1)+.009,.067,m.wood,.009,Math.atan2(z2-z1,y2-y1));
        }
        beam([-frame/2,height,points[10][1]],[frame/2,height,points[10][1]],.043,m.wood);
      }break;
    case 'iron':
      for(const [z,height] of [[headZ,h],[end-.045,surface+.2]]){
        const crown=x=>height-.19*Math.pow(x/(frame*.48),2);
        tube(interval(19,frame*.48).map(x=>[x,crown(x),z]),.021,m.metal);
        for(const x of interval(13,frame*.48)) beam([x,deck,z],[x,crown(x),z],.009,m.metal);
      }break;
    case 'chevron':
      board(()=>1,m.dark,.055);
      for(const s of [-1,1]) for(let j=0;j<9;j++) {
        const y=surface+.02+(h-surface-.17)*j/8;
        beam([s*frame*.475,y+.12,headZ+.056],[0,y,headZ+.056],.022,m.wood);
      }break;
    case 'shelf':
      box(0,h*.5,headZ,w,h,.07,m.wood);
      for(const s of [-1,1])box(s*(frame/2+(w-frame)/4),surface,headZ+.15,(w-frame)*.39,.09,.35,m.wood);break;
  }
}
function weltedCloudSeat(x, y, z, width, height, depth, mat, index) {
  const cornerSegments = 14;
  const halfWidth = width / 2;
  const halfDepth = depth / 2;
  const halfHeight = height / 2;
  const edgeRadius = .078;
  // Match each horizontal cross-section of the original round cushion shell.
  // The narrow welt follows the upper boxing instead of widening the seat beside its neighbours.
  const levels = [-.50, -.48, -.44, -.38, -.31, -.22, -.12, 0, .12, .19, .216, .236, .254,
    .273, .293, .317, .35, .385, .421, .453, .476, .492, .4998];
  const outline = [];
  for (let quarter = 0; quarter < 4; quarter++) {
    const horizontalSign = quarter < 2 ? 1 : -1;
    const depthSign = quarter === 0 || quarter === 3 ? -1 : 1;
    for (let step = 0; step <= cornerSegments; step++) {
      const angle = (quarter - 1 + step / cornerSegments) * Math.PI / 2;
      outline.push([horizontalSign, depthSign, angle]);
    }
  }
  const positions = [];
  for (const level of levels) {
    const elevation = level * height;
    const distance = Math.max(0, Math.abs(elevation) - (halfHeight - edgeRadius));
    const sectionRadius = Math.sqrt(Math.max(.00000004, edgeRadius ** 2 - distance ** 2));
    const welt = .0018 * Math.exp(-(((level - .250) / .016) ** 2))
      - .0011 * Math.exp(-(((level - .282) / .015) ** 2));
    const radius = Math.min(edgeRadius, sectionRadius + welt);
    for (const [signX, signZ, angle] of outline) {
      const u = signX * (halfWidth - edgeRadius) + radius * Math.cos(angle);
      const v = signZ * (halfDepth - edgeRadius) + radius * Math.sin(angle);
      positions.push(u, elevation, v);
    }
  }
  for (const fraction of [.87, .60, .29]) {
    for (const [signX, signZ, angle] of outline) {
      const u = fraction * (signX * (halfWidth - edgeRadius) + .001 * Math.cos(angle));
      const v = fraction * (signZ * (halfDepth - edgeRadius) + .001 * Math.sin(angle));
      const settling = .004 * (1 - fraction ** 2);
      const fold = .00055 * (1 - fraction)
        * Math.cos(2 * Math.PI * u / width + index * .7)
        * Math.cos(Math.PI * v / depth);
      positions.push(u, halfHeight - settling + fold, v);
    }
  }
  const indices = [];
  const ringSize = outline.length;
  const ringCount = positions.length / (3 * ringSize);
  for (let ring = 0; ring < ringCount - 1; ring++) {
    for (let i = 0; i < ringSize; i++) {
      const a = ring * ringSize + i;
      const b = ring * ringSize + (i + 1) % ringSize;
      indices.push(a, a + ringSize, b, b, a + ringSize, b + ringSize);
    }
  }
  const bottom = positions.length / 3;
  positions.push(0, -halfHeight, 0);
  const top = positions.length / 3;
  positions.push(0, halfHeight - .004, 0);
  const upperStart = (ringCount - 1) * ringSize;
  for (let i = 0; i < ringSize; i++) {
    const next = (i + 1) % ringSize;
    indices.push(bottom, i, next, top, upperStart + next, upperStart + i);
  }
  const seat = new T.BufferGeometry();
  seat.setAttribute('position', new T.Float32BufferAttribute(positions, 3));
  seat.setIndex(indices);
  seat.computeVertexNormals();
  put(seat, mat, x, y, z);
}
function sofa(style,w,d,h,m,roundedArms) {
  const extended=['chaise','corner','pit'].includes(style);
  const arm=['slipper','bolster','rail','openframe'].includes(style)?.055:(style==='cloud'?.21:.14);
  const seats=w<1.8?2:3, span=(w-2*arm)/seats;
  const seatTop=style==='pit'?.345:style==='cloud'?.405:.445;
  const leg=['camel','rail','openframe','slipper','recamier'].includes(style)?.165:.073;
  const run=extended?.92:d, rear=-d/2+.07;
  const highBack=['chester','rail','camel','loveseat','recamier','tuxedo'].includes(style);
  if (style==='crescent') {
    // Bend whole continuous upholstered rails in plan, keeping the inside and outside arcs concentric.
    const band=(width,depth,z,y,thickness,mat,radius)=>{
      const shape=new T.Shape();
      const depthAt=x=>.28*(2*x/w)**2;
      const pts=interval(35,width/2);
      pts.forEach((x,i)=>shape[i?'lineTo':'moveTo'](x,-(z+depthAt(x)-depth/2)));
      for(const x of pts.reverse())shape.lineTo(x,-(z+depthAt(x)+depth/2));
      shape.closePath();
      const geo=new T.ExtrudeGeometry(shape,{depth:thickness,bevelEnabled:true,bevelSize:radius,bevelThickness:radius,bevelSegments:5});
      put(geo,mat,0,y,0,-Math.PI/2);
    };
    band(w*.91,d*.69,-.085,.07,.23,m.fabric,.034);
    band(w*.89,d*.64,-.045,.308,.105,m.fabric,.057);
    band(w*.91,.14,-d*.36,.34,h-.41,m.fabric,.065);
    for(const side of [-1,1])for(const z of [-.21,.34])
      beam([side*w*.38,.005,z],[side*w*.38,.115,z],.027,m.wood);
    return;
  }
  function backHeight(u){
    if(style==='camel')return h-.16*Math.sin(u*Math.PI*1.2)**2;
    if(style==='recamier')return h-.39*(u+1)/2;
    if(style==='loveseat')return h-.16*Math.abs(u);
    return h;
  }
  for(let i=0;i<seats;i++){
    const x=(i+.5-seats/2)*span;
    const long=extended && (i===0 || style==='pit'&&i===seats-1);
    const depth=long?d:run,z=rear+depth*.49;
    for(const dx of [-span*.4,span*.4])for(const dz of [-depth*.36,depth*.36])
      beam([x+dx*.98,0,z+dz],[x+dx,leg+.035,z+dz],.021,m.wood,.038);
    box(x,(leg+seatTop-.14)/2,z,span+.013,seatTop-.14-leg,depth-.09,m.fabric,.045);
    if (style === 'cloud') {
      weltedCloudSeat(x, seatTop - .082, z + .037, span - .006, .164, depth - .12, m.fabric, i);
    } else if (style !== 'track' && style !== 'bolster')
      box(x,seatTop-.082,z+.037,span-.006,.164,depth-.12,m.fabric,style==='cloud'?.078:.055);
    if(!highBack){
      box(x,(h+seatTop)/2-.055,rear+.045,span+.012,h-seatTop+.095,.17,m.fabric,.082,-.12);
      if(style==='cloud'||style==='lawson'||style==='openframe'||style==='slipper'){
        linen('cushion',x,seatTop+(h-seatTop)*.44,rear+.184,span*.96,h-seatTop+.045,.203,m.fabric,0,-.14);
      }else if(style==='track'){
        box(x,(h+seatTop)/2,rear+.144,span-.018,h-seatTop,.158,m.fabric,.062,-.14);
      }
    }
  }
  if(style==='track'||style==='bolster')box(0,seatTop-.082,rear+run*.53,w-2*arm-.01,.164,run-.15,m.fabric,.074);
  if(style==='chester'||style==='camel'||style==='recamier'||style==='loveseat'){
    const left=style==='recamier'?.23:0;
    panel(0,seatTop-.11,rear,w-.05,1,.14,m.fabric,u=>backHeight(u)-seatTop+.11);
    if(style==='chester')for(let j=0;j<3;j++)for(const x of interval(16-j%2,w*(.44-.02*(j%2)))){
      const y=seatTop+.058+j*.093,z=rear+.08;
      beam([x,y,z-.007],[x,y,z+.008],.012,m.trim);
      for(const s of [-1,1])tube([[x-.043,y+s*.041,z],[x,y,z-.003],[x+.043,y-s*.041,z]],.0019,m.trim);
    }
    if(style==='loveseat')for(const x of interval(11,w*.435))
      box(x,seatTop+(backHeight(x/(w/2))-seatTop)/2,rear+.076,w*.09,backHeight(x/(w/2))-seatTop,.088,m.fabric,.04,0,0,-x*.18);
    if(style==='recamier')linen('cushion',-w*.36,seatTop+.21,rear+.22,.39,.43,.16,m.accent,left,-.18);
  }else if(style==='rail'||style==='openframe'){
    for(const x of interval(20,w*.455))beam([x,seatTop-.12,rear],[x,h-.045,rear-.055],.012,m.wood);
    box(0,h-.036,rear-.055,w,.07,.065,m.wood,.027);
  }else if(style==='tuxedo'){
    for(const x of interval(22,w*.475))box(x,(h+seatTop)/2,rear,w/22+.002,h-seatTop+.04,.165,m.fabric,.05);
  }
  if(style==='bolster'){
    for(const s of [-1,1]){
      beam([s*(w/2-.117),seatTop+.099,rear+.045],[s*(w/2-.117),seatTop+.099,rear+run-.10],.105,m.accent);
      box(s*(w/2-.06),seatTop*.68,rear+run*.47,.075,seatTop*.47,run-.06,m.wood);
    }
  }else if(style!=='slipper'){
    for(const s of [-1,1]){
      const long=(style==='corner'&&s===-1)||(style==='pit');
      const depth=long?d:run;
      const height=style==='tuxedo'||style==='chester'?h:style==='recamier'?(s<0?h*.91:seatTop+.04):seatTop+.18;
      if(style==='rail'||style==='openframe'){
        for(const k of [.1,.87])beam([s*(w/2-.032),leg,rear+depth*k],[s*(w/2-.032),height,rear+depth*k],.023,m.wood);
        box(s*(w/2-.042),height,rear+depth*.48,.084,.055,depth*.9,m.wood,.024);
      }else{
        const thick=style==='cloud'?.225:arm*1.42;
        const x=s*(w/2-thick/2);
        box(x,(leg+height)/2,rear+depth*.49,thick,height-leg,depth-.035,m.fabric,Math.min(.095,thick/2-.001));
        if(style==='chester'||style==='camel'){
          const start=rear+.005, end=rear+depth-.014;
          if(roundedArms) upholsteredRoll(x,height-.02,start,end,.109,m.fabric);
          else beam([x,height-.02,start],[x,height-.02,end],.109,m.fabric);
        }
      }
    }
  }
  if(style==='lawson'||style==='cloud'){
    for(const s of [-1,1])linen('cushion',s*w*.35,seatTop+.14,rear+.31,.34,.32,.15,m.accent,s*.23,-.19);
  }
}

const supportRows = [];
const gridWidth=23,gridDepth=19;
function surfaces(meshes, bounds) {
  const size=bounds.getSize(new T.Vector3()), grid=new Uint8Array(gridWidth*gridDepth);
  for(const mesh of meshes){
    const attr=mesh.geometry.getAttribute('position'), idx=mesh.geometry.index;
    const v=Array.from({length:attr.count},(_,i)=>{
      const p=new T.Vector3().fromBufferAttribute(attr,i);
      return [(p.x-bounds.min.x)/size.x*(gridWidth-1),(p.z-bounds.min.z)/size.z*(gridDepth-1),(p.y-bounds.min.y)/size.y];
    });
    for(let i=0;i<(idx?.count??attr.count);i+=3){
      const [a,b,c]=[0,1,2].map(j=>v[idx?idx.getX(i+j):i+j]);
      const det=(b[1]-c[1])*(a[0]-c[0])+(c[0]-b[0])*(a[1]-c[1]);
      if(Math.abs(det)<1e-8)continue;
      for(let z=Math.max(0,Math.ceil(Math.min(a[1],b[1],c[1])));z<=Math.min(gridDepth-1,Math.floor(Math.max(a[1],b[1],c[1])));z++){
        for(let x=Math.max(0,Math.ceil(Math.min(a[0],b[0],c[0])));x<=Math.min(gridWidth-1,Math.floor(Math.max(a[0],b[0],c[0])));x++){
          const u=((b[1]-c[1])*(x-c[0])+(c[0]-b[0])*(z-c[1]))/det;
          const t=((c[1]-a[1])*(x-c[0])+(a[0]-c[0])*(z-c[1]))/det;
          if(u<0||t<0||u+t>1)continue;
          const value=Math.max(1,Math.round(255*(u*a[2]+t*b[2]+(1-u-t)*c[2])));
          grid[z*gridWidth+x]=Math.max(grid[z*gridWidth+x],value);
        }
      }
    }
  }
  return Buffer.from(grid).toString('base64');
}
function compactModel(origin, dims) {
  origin.updateMatrixWorld();
  const bounds=new T.Box3().setFromObject(origin,true), size=bounds.getSize(new T.Vector3()), center=bounds.getCenter(new T.Vector3());
  const fitted=new T.Matrix4().makeScale(dims[0]/size.x,dims[1]/size.y,dims[2]/size.z)
    .multiply(new T.Matrix4().makeTranslation(-center.x,-bounds.min.y,-center.z));
  const buckets=new Map();
  const chartForNormal = (normal, i) => Math.abs(normal.getY(i))>.63 ? 1 : Math.abs(normal.getX(i))>.63 ? 0 : 2;
  for(const mesh of origin.children){
    const geo=mesh.geometry.index?mesh.geometry.toNonIndexed():mesh.geometry.clone();
    geo.applyMatrix4(mesh.matrixWorld).applyMatrix4(fitted);
    geo.clearGroups();
    const pos=geo.attributes.position,nor=geo.attributes.normal,uv=[];
    const clothMaterial = isCloth(mesh.material.name);
    const a = new T.Vector3(), b = new T.Vector3(), c = new T.Vector3(), face = new T.Vector3();
    let faceAxis = 1;
    for(let i=0;i<pos.count;i++){
      const x=pos.getX(i),y=pos.getY(i),z=pos.getZ(i);
      if (clothMaterial && i % 3 === 0) {
        faceAxis=chartForNormal(nor,i);
        if (chartForNormal(nor,i+1)!==faceAxis || chartForNormal(nor,i+2)!==faceAxis) {
          a.fromBufferAttribute(pos, i);
          b.fromBufferAttribute(pos, i+1).sub(a);
          c.fromBufferAttribute(pos, i+2).sub(a);
          face.crossVectors(b,c);
          const ax=Math.abs(face.x), ay=Math.abs(face.y), az=Math.abs(face.z);
          faceAxis=ay>=ax && ay>=az ? 1 : ax>=az ? 0 : 2;
        }
      }
      // Keep all three corners on one projection. Interpolating between
      // unrelated axes inside a triangle stretches the weave across folds.
      const axis=clothMaterial ? faceAxis : chartForNormal(nor,i);
      if(axis===1)uv.push(2*x,2*z);
      else if(axis===0)uv.push(2*z,2*y);
      else uv.push(2*x,2*y);
    }
    geo.setAttribute('uv',new T.Float32BufferAttribute(uv,2));
    if(!buckets.has(mesh.material))buckets.set(mesh.material,[]);
    buckets.get(mesh.material).push(geo);
  }
  const result=new T.Group();
  for(const [mat,geos] of buckets) {
    const geo=mergeVertices(mergeGeometries(geos),.00005);
    result.add(new T.Mesh(geo,mat));
    for(const g of geos)g.dispose();
  }
  return result;
}
function withClothTextures(buffer) {
  const b=Buffer.from(buffer), jsonLength=b.readUInt32LE(12);
  const doc=JSON.parse(b.toString('utf8',20,20+jsonLength));
  const bin=b.subarray(28+jsonLength);
  const imageOffset=bin.length;
  doc.bufferViews.push({buffer:0,byteOffset:imageOffset,byteLength:clothTexture.length});
  const colorView=doc.bufferViews.length-1;
  const padded=(n)=>Math.ceil(n/4)*4;
  const normalOffset=padded(imageOffset+clothTexture.length);
  doc.bufferViews.push({buffer:0,byteOffset:normalOffset,byteLength:clothNormalTexture.length});
  doc.images=[colorView,doc.bufferViews.length-1].map(bufferView=>({bufferView,mimeType:'image/png'}));
  doc.samplers=[{wrapS:10497,wrapT:10497,minFilter:9987,magFilter:9729}];
  doc.textures=[{sampler:0,source:0},{sampler:0,source:1}];
  doc.extensionsUsed=[...new Set([...(doc.extensionsUsed??[]),'KHR_texture_transform'])];
  for(const mat of doc.materials)if(isCloth(mat.name)){
    // Both maps derive from the same swatch, so keep each yarn's colour and relief aligned.
    const extensions={KHR_texture_transform:{scale:[4,4]}};
    mat.pbrMetallicRoughness.baseColorTexture={index:0,extensions};
    mat.normalTexture={index:1,scale:.7,extensions};
  }
  doc.buffers[0].byteLength=normalOffset+clothNormalTexture.length;
  const body=Buffer.from(JSON.stringify(doc));
  const j=padded(body.length), n=padded(doc.buffers[0].byteLength);
  const out=Buffer.alloc(28+j+n);
  out.write('glTF');out.writeUInt32LE(2,4);out.writeUInt32LE(out.length,8);
  out.writeUInt32LE(j,12);out.write('JSON',16);out.fill(32,20,20+j);body.copy(out,20);
  out.writeUInt32LE(n,20+j);out.writeUInt32LE(0x004e4942,24+j);bin.copy(out,28+j);clothTexture.copy(out,28+j+imageOffset);
  clothNormalTexture.copy(out,28+j+normalOffset);
  return out;
}
async function buildModel(collection, model, i, { roundedArms = false, relaxedDuvet = false } = {}) {
    const [slug,name,width,depth,height]=model;
    const assetSlug=roundedArms ? roundedSofaAssetSlug(slug) : relaxedDuvet ? relaxedBedAssetSlug(slug) : slug;
    const style=slug.split('-').slice(2).join('-');
    group=new T.Group(); materials=new Map();
    const m={wood:material('Oiled timber',timber[i%timber.length],.57),fabric:material('Upholstery weave',cloth[i%cloth.length],.89),
      dark:material('Recessed base','#504940',.67),white:material('Cotton pillowcase','#e8e0d1',.84),
      cover:material('Washed linen',cloth[(i+4)%cloth.length],.92),accent:material('Quilted linen',cloth[(i+2)%cloth.length],.86),
      trim:material('Upholstery piping','#8b7860',.7),cane:material('Woven cane','#c19a68',.69),metal:material('Blackened steel','#4c4c45',.41,.67)};
    if (collection.kind === 'bed') bed(style,width/1000,depth/1000,height/1000,m,relaxedDuvet);
    else sofa(style,width/1000,depth/1000,height/1000,m,roundedArms);
    const fitted=compactModel(group,[width/1000,height/1000,depth/1000]);
    fitted.name=name;
    const bounds=new T.Box3().setFromObject(fitted,true);
    const surface=surfaces(fitted.children,bounds);
    supportRows.push([assetSlug,surface]);
    const data=await new GLTFExporter().parseAsync(fitted,{binary:true,onlyVisible:true});
    const glb=withClothTextures(data);
    fs.writeFileSync(join(output,assetSlug+'.glb'),glb);
    console.log(assetSlug,glb.length);
    for(const child of fitted.children)child.geometry.dispose();
    for(const geo of geometry.values())geo.dispose();
    geometry.clear();
    for(const mat of materials.values())mat.dispose();
}
for(const collection of residentialCollections){
  for(const [i,model] of collection.models.entries()){
    await buildModel(collection,model,i);
    if(roundedSofaAssetSlug(model[0])) await buildModel(collection,model,i,{ roundedArms: true });
    if(relaxedBedAssetSlug(model[0])) await buildModel(collection,model,i,{ relaxedDuvet: true });
  }
}
const header='// Generated from the bundled meshes by scripts/build-residential-furniture.mjs.\n';
const surfaceOutput=process.env.LAMNA_RESIDENTIAL_SURFACES_OUTPUT ??
  (!process.env.LAMNA_RESIDENTIAL_FURNITURE_OUTPUT ? 'packages/parametric/src/residentialSurfaces.ts' : undefined);
if (surfaceOutput) fs.writeFileSync(surfaceOutput,header+
  'export const gridWidth = '+gridWidth+', gridDepth = '+gridDepth+';\nexport const residentialSurfaces = new Map([\n'+
  supportRows.map(row=>'  '+JSON.stringify(row)+',').join('\n')+'\n]);\n');
