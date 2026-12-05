// Generate saved Lamna designs and native scene exports for the interior render benchmark.
// Run from the repository root with node --import tsx and pass an output directory.
import { mkdir, writeFile } from 'node:fs/promises';
import path from 'node:path';
import { DEFAULT_LAYERS, DesignStateSchema, type Module, type Space, type SweepSolid } from '@lamna/types';
import { projectStateToScene } from '../src/services/blender-renderer.js';

const output = path.resolve(process.argv[2] ?? 'uploads/interior-render-suite');
const photographic = process.argv.includes('--photographic-v1');
const finish = ['Natural Oak', '#596c59', '#ddd7c9', '#796353', '#313b4d', '#a27757'];
const point = (x: number, y: number) => ({ x, y });
const rectangle = (x: number, y: number, w: number, d: number) =>
  [point(x, y), point(x+w, y), point(x+w, y+d), point(x, y+d)];

function cabinet(id: string, x: number, y: number, width: number, height: number, depth: number, material: string, overrides: Partial<Module> = {}): Module {
  return { id, x, y, width, height, depth, material, type:'base', thick:18, shelves:1, drawers:0, ...overrides };
}
function prop(id: string, slug: string, x: number, y: number, z=0, scale=1, orientation=0) {
  return { id, catalogItemId:'built-in:decor:'+slug, position:point(x,y), z, scale, orientation };
}

interface Fixture {
  slug: string;
  title: string;
  family: 'kitchen'|'tv'|'puja'|'wardrobe'|'study'|'crockery';
  index: number;
  holdout?: boolean;
}
const fixtures: Fixture[] = [];
function add(family: Fixture['family'], names: string[], holdout = -1) {
  names.forEach((title,index)=>fixtures.push({slug:`${family}-${index+1}`,title,family,index,holdout:index===holdout}));
}
add('kitchen',['Window-side galley','Sage L kitchen','Oak and quartz island','Walnut U kitchen','Blue parallel kitchen'],4);
add('tv',['Floating oak media wall','Blue tower media wall','Low walnut console'],2);
add('puja',['Rectilinear jali shrine','Diamond jali shrine']);
add('wardrobe',['Oak hinged wardrobe','Sage inset wardrobe','Ivory shaker wardrobe','Walnut wardrobe with display niche','Blue wardrobe and vanity','Two-tone wardrobe with loft'],5);
add('study',['Wall-to-wall study','Window desk with shelves','Two-person study'],2);
add('crockery',['Glass display and drawers','Open service hutch','Wide dining sideboard'],2);

function horizontalSolid(id: string, x: number, endX: number, y: number, z: number, depth: number, height: number, materialId: string): SweepSolid {
  return { id, profileId: 'custom', customProfile: [
    {u:-depth/2,v:-height/2}, {u:depth/2,v:-height/2}, {u:depth/2,v:height/2}, {u:-depth/2,v:height/2},
  ], path:[point(x,y),point(endX,y)], elevation:z, materialId };
}

function screen(diamond: boolean): SweepSolid[] {
  const rails: SweepSolid[]=[];
  const bar=(x1:number,z1:number,x2:number,z2:number, width=16)=>{
    rails.push({id:`jali-web-${rails.length}`,profileId:'custom',
      customProfile:[{u:-10,v:-width/2},{u:10,v:-width/2},{u:10,v:width/2},{u:-10,v:width/2}],
      path:[point(x1,444),point(x2,444.01)],pathElevations:[z1,z2],materialId:diamond?'#d5b78c':'#e6ceab'});
  };
  const x=1620,z=1180,size=720,grid=120;
  for(const dx of [0,size])bar(x+dx,z,x+dx,z+size,26);
  for(const dz of [0,size])bar(x,z+dz,x+size,z+dz,26);
  if(diamond){
    for(let offset=-size+grid;offset<size;offset+=grid){
      const start=Math.max(0,-offset),end=Math.min(size,size-offset);
      bar(x+start,z+start+offset,x+end,z+end+offset);
      bar(x+start,z+size-start-offset,x+end,z+size-end-offset);
    }
  }else{
    for(let i=1;i<6;i++){bar(x+i*grid,z,x+i*grid,z+size,22);bar(x,z+i*grid,x+size,z+i*grid,22);}
  }
  return rails;
}

function build(f: Fixture) {
  const {family,index:i}=f;
  const wide=family==='kitchen'?5100:family==='wardrobe'?4600:4000;
  const deep=family==='kitchen'?4300:3650;
  const boundary=rectangle(0,0,wide,deep);
  const room: Space = {
    id:f.slug,name:f.title,category:family==='kitchen'?'kitchen':family==='wardrobe'?'bedroom':family==='study'?'office':family==='crockery'?'dining':'living',
    windows: [{id:'window',wallId:'east',position:950,width:1420,height:1430,sillHeight:780}],
    walls:boundary.map((start,j)=>({id:['north','east','south','west'][j]!,start,end:boundary[(j+1)%4]!,height:2800,thickness:120})),
    modules:[], moduleStyles:[], decor:[],
    lights:[{id:'soft-ceiling',x:wide*.54,y:deep*.54,z:2780,kind:'recessed',style:'cob-downlight',kelvin:i%2?3000:3800,lumens:550,beamDeg:70}],
    floorTilings:[{id:'floor',polygon:boundary,pattern:i%2?'grid':'running-bond',tileWidth:i%2?750:1260,tileHeight:i%2?750:180,
      grout:i%2?2:1.4,color:i%2?'#b4aca1':'#896c54',finish:i%2?'matte':'satin',...(i%2===0&&{surfaceMaterial:'natural-oak'})}],
  };
  const push=(...modules: Module[])=>room.modules.push(...modules);
  const place=(...items: ReturnType<typeof prop>[])=>room.decor!.push(...items);
  const style=(moduleId:string,doorStyle:'open'|'glass'|'shaker')=>room.moduleStyles!.push({moduleId,doorStyle});
  const c=finish[i]!;
  let focusHeight=1.25;
  const top=(id:string,x:number,y:number,w:number,d:number,z:number,material='White Marble')=>{
    (room.worktops ??=[]).push({id,polygon:rectangle(x,y,w,d),topZ:z,thickness:30,overhang:0,edgeProfile:'eased',material});
  };

  if(family==='kitchen'){
    for(let j=0;j<5;j++)push(cabinet(`base-${j}`,680+j*700,125,700,760,580,c,{drawers:j===0||j===3?3:0}));
    for(let j=0;j<3;j++)push(cabinet(`upper-${j}`,680+j*700,125,700,620,350,i%2?'White Laminate':c,{type:'wall',mountBottomMm:1550}));
    top('main-counter',680,115,3500,630,900);
    if(i===1||i===3){
      for(let j=0;j<3;j++)push(cabinet(`return-${j}`,115,840+j*640,640,760,580,c,{orientation:270}));
      top('left-return',110,835,620,1920,900);
    }
    if(i===2||i===4){
      for(let j=0;j<3;j++)push(cabinet(`island-${j}`,1650+j*650,i===2?2150:2600,650,760,700,i===2?'White Laminate':c,{orientation:180}));
      top('island-worktop',1600,i===2?2115:2565,2050,795,900);
      if(i===2)place(prop('stool','studio-saddle-counter-stool',2270,3200,0,1,180));
    }
    if(i===3){
       for(let j=0;j<2;j++)push(cabinet(`right-${j}`,4970,1400+j*680,680,760,580,c,{orientation:90}));
       top('right-return',4350,1380,620,1420,900);
    }
    place(prop('tea','studio-tea-set-01',1230,490,900,.58),prop('plant','studio-potted-plant-02',4300,840,0,.65));
  } else if(family==='tv'){
    push(cabinet('console',830,120,2340,i===2?395:335,440,c,{drawers:3,...(i===0&&{type:'wall',mountBottomMm:350})}));
    room.sweepSolids=[horizontalSolid('screen',1425,2585,150,1345,42,670,'#181a1d')];
    if(i===1){push(cabinet('tower',3100,125,540,2070,420,'#293747',{type:'open',shelves:5}));style('tower','open');}
    place(prop('plant','studio-potted-plant-01',590,560,0,.62),prop('chair','studio-modern-arm-chair-01',3090,2300,0,.8,145));
  } else if(family==='puja'){
    push(cabinet('altar',1220,110,1540,790,580,i?'#6f4d37':'Natural Oak',{drawers:2}));
    top('altar-stone',1210,105,1560,610,930,i?'White Marble':'Natural Oak');
    room.sweepSolids=[
      ...screen(i===1),
      horizontalSolid('jali-left-jamb',1554,1610,444,1425,56,990,'#9c7752'),
      horizontalSolid('jali-right-jamb',2350,2406,444,1425,56,990,'#9c7752'),
      horizontalSolid('jali-head',1554,2406,444,1928,56,42,'#9c7752'),
    ];
    place(prop('thali','studio-puja-thali',1920,540,930),prop('bell','studio-puja-bell',2210,540,930));
    room.lights!.push({id:'altar-light',kind:'recessed',style:'cob-downlight',x:2000,y:940,z:2760,kelvin:2800,lumens:540,beamDeg:32});
  } else if(family==='wardrobe'){
    for(let j=0;j<(i===4?3:4);j++){
      const id=`robe-${j}`;
      push(cabinet(id,510+j*760,120,760,i===5?1910:2300,i===1?565:640,i===5&&j%2?'White Laminate':c,
        {shutterMounting:i===1?'inset':'full-overlay',shelves:3,drawers:i===3&&j===1?2:0,...(i===3&&j===2&&{type:'open'})}));
      if(i===2) style(id,'shaker');
      if(i===5) push(cabinet(`loft-${j}`,510+j*760,120,760,390,640,j%2?c:'White Laminate',{type:'wall',mountBottomMm:2010}));
    }
    if(i===4){
      push(cabinet('vanity',3050,130,880,720,380,'White Laminate',{drawers:2}));
      place(prop('vase','studio-ceramic-vase-01',3480,335,820,.65));
    }
    place(prop('chair','studio-modern-arm-chair-01',3850,1670,0,.8,155));
    focusHeight=1.42;
  } else if(family==='study'){
    push(cabinet('pedestal',910,125,440,655,560,c,{drawers:3}),cabinet('end',2700,125,365,655,560,c,{drawers:2}));
    top('desk',900,115,2175,600,760,i===1?'White Laminate':'Natural Oak');
    if(i!==1){
      push(cabinet('books',i===2?3050:930,125,i===2?330:1050,i===2?1890:700,270,c,{type:i===2?'open':'wall',mountBottomMm:i===2?undefined:1450,shelves:4}));style('books','open');
    }
    place(prop('seat','studio-wire-shell-chair',i===2?1570:2010,1130,0,1,180),prop('notebook','studio-binder-notebook',1810,410,760,.62));
    if(i===2)place(prop('seat-2','studio-wire-shell-chair',2420,1130,0,1,180));
  } else {
    push(cabinet('lower-left',920,120,1080,730,480,c,{drawers:2}),cabinet('lower-right',2000,120,1080,730,480,c));
    top('buffet',905,110,2190,525,865,'White Marble');
    if(i<2){
      for(let j=0;j<2;j++){const id=`display-${j}`;push(cabinet(id,920+j*1080,120,1080,i===0?1120:780,320,c,{type:'wall',mountBottomMm:i===0?905:1180,shelves:3}));style(id,i===0?'glass':'open');}
    }
    place(prop('bowls','studio-wooden-bowl-01',1700,440,865),prop('vase','studio-ceramic-vase-02',2580,420,865),prop('plant','studio-potted-plant-02',3280,835,0,.7));
  }
  const night=(family==='puja'&&i===1)||(family==='tv'&&i===1)||(family==='crockery'&&i===1);
  const state={designName:f.title,layers:DEFAULT_LAYERS,rooms:[room],
    camera:{pos:[wide/1000*(i%2?.24:.73),deep/1000-.36,1.55],target:[wide/2000,.43,focusHeight],fovDeg:family==='kitchen'?61:53,keepVerticals:true},
    lighting:{timeOfDay:night?'night':'noon',physicalWindowLight:!night,autoExposure:true,exposure:0,tone:'balanced',...(night&&{hdri:'night.hdr',nightHighlightRolloff:true})}};
  room.renderSetup = {
    engine: 'cycles-cpu',
    sunSource: 'project',
    lighting: { ...state.lighting, timeOfDay: night ? 'night' : 'noon', tone: 'balanced' },
  };
  const editorPosition = ([x, y, z]: number[]) => [x, z, y];
  const validated=DesignStateSchema.parse({
    ...state,
    cameraBookmarks: [{
      id: 'benchmark-view', name: 'Benchmark view', roomId: room.id,
      position: editorPosition(state.camera.pos), target: editorPosition(state.camera.target),
      viewMode: 'perspective', fov: state.camera.fovDeg,
    }],
  });
  const lighting = { ...state.lighting, ...(photographic && { interiorProfile: 'photographic-v1' as const }) };
  if (photographic && validated.rooms[0]?.renderSetup) {
    validated.rooms[0].renderSetup.lighting.interiorProfile = 'photographic-v1';
  }
  const scene=projectStateToScene(JSON.stringify({...validated,camera:state.camera,lighting}), undefined, photographic);
  for(const item of scene.rooms[0]?.furniture??[]){
    if(item.supplier)item.supplier.file=path.resolve(import.meta.dirname,'../../web/public/furniture',path.basename(item.supplier.url));
  }
  if(!scene.rooms[0]?.walls?.length||!scene.rooms[0]?.modules?.length)throw Error('Incomplete room export '+f.slug);
  if(family==='puja' && (scene.rooms[0].sweeps?.length??0)!==room.sweepSolids?.length)throw Error('Missing perforated screen geometry '+f.slug);
  return {state:{...validated,camera:state.camera,lighting},scene};
}

async function main(){
  for(const f of fixtures){
    const dir=path.join(output,f.slug);
    const {state,scene}=build(f);
    await mkdir(dir,{recursive:true});
    await writeFile(path.join(dir,'design-state.json'),JSON.stringify(state,null,2));
    await writeFile(path.join(dir,'scene.json'),JSON.stringify(scene));
  }
  await writeFile(path.join(output,'suite.json'),JSON.stringify(fixtures,null,2));
}
void main();
