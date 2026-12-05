import { mkdir, writeFile } from 'node:fs/promises';
import path from 'node:path';
import { DEFAULT_LAYERS, DesignStateSchema } from '@lamna/types';
import { projectStateToScene } from '../src/services/blender-renderer.js';

// Visual reference: Aleso3D, Realistic Kitchen, CGconnect image 90a4e521.
const point = (x: number, y: number) => ({ x, y });
const rect = (x: number, y: number, w: number, d: number) =>
  [point(x,y), point(x+w,y), point(x+w,y+d), point(x,y+d)];
const roomOutline = rect(0,0,5600,7000);
const white = 'Ivory White', dark = '#292625';
const cabinet = (id: string, type: string, x: number, y: number, width: number, height: number,
  depth: number, material: string, mountBottomMm = 0, drawers = 0) =>
  ({ id, type, x, y, width, height, depth, material, mountBottomMm, drawers, shelves: 1, thick: 18 });
const prop = (id: string, slug: string, x: number, y: number, z = 0, orientation = 0, scale = 1) =>
  ({id, catalogItemId: 'built-in:decor:' + slug, position: point(x,y), z, orientation, scale});
const slab = (id: string, x: number, y: number, w: number, d: number, topZ: number) =>
  ({id, polygon: rect(x,y,w,d), topZ, thickness: 42, material: 'Black Granite', edgeProfile: 'square'});
const room = {
  id: 'neutral', name: 'Two-level island', category: 'kitchen',
  walls: roomOutline.map((start,i) => ({id:'w'+i,start,end:roomOutline[(i+1)%4],height:2850,thickness:120})),
  windows: [{id:'side',wallId:'w3',position:4500,width:1600,height:2050,sillHeight:345}],
  modules: [
    ...[0,1,2,3].flatMap(i => [
      cabinet('base'+i,'base',1050+650*i,90,650,730,580,white),
      cabinet('upper'+i,'wall',1050+650*i,90,650,1220,370,white,1560),
    ]),
    cabinet('oven-base','base',430,90,615,710,580,dark),
    cabinet('oven-upper','wall',430,90,615,900,580,dark,1840),
    cabinet('pantry','base',3660,90,620,2730,580,dark),
    ...[0,1,2].map(i=>cabinet('island'+i,'base',370+i*630,1820,630,730,810,white,0,3)),
    cabinet('left-gable','massing',320,1790,50,900,870,dark),
    cabinet('table-gable','massing',3700,1810,65,755,890,dark),
    ...Array.from({length:51},(_,i)=>cabinet('blind'+i,'wall',75,925,55,30,1610,'#b8c1ce',380+i*39)),
  ],
  worktops: [slab('rear',1020,65,2650,650,900),
    ...[0,1,2].map(i=>({...slab('island-back'+i,372,2670,1888,18,340+i*258),thickness:254,material:'#c9cbd0'})),
    {...slab('tower-side',1040,90,18,618,1840),thickness:1130,material:dark},
    {...slab('island',320,1770,1990,925,900),cutouts:[Array.from({length:48},(_,i)=>point(720+224*Math.cos(i*Math.PI/24),2150+224*Math.sin(i*Math.PI/24)))]},
    slab('extension',2280,1790,1485,910,795)],
  lights: [1700,3000].map((x,i)=>({id:'under'+i,kind:'strip',
    x,y:435,z:1548,lumens:510,kelvin:4700})),
  floorFinishName:'Natural Oak',floorFinishId:'oak',
  floorTilings:[{id:'boards',polygon:roomOutline,tileWidth:1300,tileHeight:160,pattern:'running-bond',grout:1,
    finish:'satin',surfaceMaterial:'natural-oak',color:'#ab927a'}],
  decor:[
    prop('oven','app-oven-built',740,430,830),
    prop('microwave','app-mw-built',740,520,1450),
    prop('fridge','collection-bottom-4-0-0',4760,435,0),
    prop('sink','acc-inset-sink',720,2150,900),prop('tap','studio-arched-mixer',720,1965,900),
    prop('hob','app-hob-4',1690,2150,900),prop('hood','collection-cylinderhood-4-1-0',1690,2150,1960),
    {...prop('pendant','collection-drum-4-0-1',3000,2220,1650,0,1.17),lamp:{on:true,lumens:450,kelvin:3500}},
    ...[2640,3350].map((x,i)=>prop('seat'+i,'studio-wire-shell-chair',x,2820,0,180)),
    prop('coffee','collection-espresso-2-0-0',1420,400,905),
    ...[2640,3350].map((x,i)=>prop('plate'+i,'collection-plate-2-0-0',x,2490,795)),
    prop('stand','collection-stand-2-0-0',3000,2100,795),
    ...[0,1,2,3].map((i)=>prop('fruit'+i,'studio-lemon',2960+i%2*70,2070+Math.floor(i/2)*65,910,30*i)),
    ...[0,1].map(i=>prop('mill'+i,'collection-mill-3-0-'+(1-i),2650+i*730,2070,795)),
    prop('jars','collection-rack-2-0-0',3510,385,905),
    prop('carafe','collection-carafe-2-0-2',3120,390,905),
  ],
};
const state={designName:'Neutral island reference',layers:DEFAULT_LAYERS,rooms:[room],
  camera:{pos:[4.64,6.48,1.16],target:[2.30,1.46,1.07],fovDeg:35.5,keepVerticals:true},
  lighting:{timeOfDay:'noon',hdri:'courtyard.hdr',hdriStrength:4,physicalWindowLight:true,exposure:3.0,
    whiteBalanceKelvin:5250,whiteBalanceTint:3,presentationFill:true,
    softbox:{widthMm:1900,heightMm:2050,sideMm:0,forwardMm:0,riseMm:0,reflections:true,kelvin:7800,
      roomPosition:{x:160,y:3450,z:1560},roomTarget:{x:3050,y:1480,z:960},fixedPowerW:10},
    sun:{azimuthDeg:270,elevationDeg:27,strength:1.3},sunDiameterDeg:5,tone:'balanced'}};

async function main(){
  DesignStateSchema.parse(state);
  const daylightOnly=process.argv.includes('--daylight');
  if(daylightOnly){
    room.lights=[];
    for(const item of room.decor) if('lamp' in item && item.lamp) item.lamp.on=false;
  }
  const output=path.resolve(import.meta.dirname,'../uploads/vray-kitchen-neutral-refined',daylightOnly?'daylight':'.');
  const scene=projectStateToScene(JSON.stringify(state));
  for(const item of scene.rooms[0]?.furniture??[]){
    if(item.supplier) item.supplier.file=path.resolve(import.meta.dirname,'../../web/public/furniture',path.basename(item.supplier.url));
  }
  await mkdir(output,{recursive:true});
  await writeFile(path.join(output,'design-state.json'),JSON.stringify(state,null,2));
  await writeFile(path.join(output,'scene.json'),JSON.stringify(scene));
}
void main();
