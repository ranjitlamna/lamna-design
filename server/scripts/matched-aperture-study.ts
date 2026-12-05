import {readFile,mkdir,writeFile} from 'node:fs/promises';
import path from 'node:path';
import {DesignStateSchema} from '@lamna/types';
import {projectStateToScene} from '../src/services/blender-renderer.js';

const uploads=path.resolve(import.meta.dirname,'../uploads');
const out=path.join(uploads,'matched-aperture-01');
for(const room of ['vray-kitchen-benchmark','vray-benchmark']){
  if(process.argv[2] && process.argv[2]!==room) continue;
  const source=JSON.parse(await readFile(path.join(uploads,room,'design-state.json'),'utf8'));
  source.designName??='Living-room aperture study';
  // Legacy files used "tall" as a type. Height is independent of the base type today.
  for(const module of source.rooms[0].modules) if(module.type==='tall') module.type='base';
  const kitchen=room==='vray-kitchen-benchmark';
  for(const mode of ['before','camera','matched']){
    const secondPass=!kitchen && process.argv.includes('--reframe');
    if(secondPass && mode==='before') continue;
    const state=structuredClone(source);
    if(mode!=='before') state.camera=kitchen
      ? {pos:[4.95,4.68,1.45],target:[2.64,.55,1.40],fovDeg:59,keepVerticals:true}
      : secondPass ? {pos:[1.63,4.65,1.16],target:[1.63,0,.96],fovDeg:46,keepVerticals:true}
      : {pos:[1.63,4.50,1.42],target:[1.63,0,1.44],fovDeg:40,keepVerticals:true};
    if(mode==='matched'){
      const win=state.rooms[0].windows[0];
      if(kitchen) state.rooms[0].windows=[0,1,2].map(i=>({...win,id:'terrace-'+i,
        position:2650+1218*i,width:1210,height:2370,sillHeight:110}));
      // The reference is front-on; its side light is outside the photographed frame.
      // Widen symmetrically for a response test, not a claimed surveyed dimension.
      else Object.assign(win,{position:1425,width:3100});
    }
    DesignStateSchema.parse(state);
    const scene=projectStateToScene(JSON.stringify(state));
    for(const f of scene.rooms[0]?.furniture??[]) if(f.supplier)
      f.supplier.file=path.resolve(import.meta.dirname,'../../web/public/furniture',path.basename(f.supplier.url));
    const dir=path.join(out,room,mode+(secondPass?'-v2':''));
    await mkdir(dir,{recursive:true});
    await writeFile(path.join(dir,'design-state.json'),JSON.stringify(state,null,2),{flag:'wx'});
    await writeFile(path.join(dir,'scene.json'),JSON.stringify(scene),{flag:'wx'});
  }
}
