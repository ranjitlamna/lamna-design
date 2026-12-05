import { expect, it } from 'vitest';
import type { Space } from '@lamna/types';
import { clippedDaylightWindows } from './renderWindowFit';

it('reports only the visible window spans lost beyond either wall endpoint', () => {
  const wall = {id:'w', start:{x:1000,y:6500}, end:{x:1000,y:0}, height:2950, thickness:120};
  const window = {id:'cut',wallId:'w',position:4475,width:3650,height:2370,sillHeight:110};
  const room: Space = {id:'room',name:'Bedroom',modules:[],walls:[wall,{...wall,id:'other',hidden:true}],
    drawingWindowNumbers:{cut:9},windows:[window,{...window,id:'left',position:-100},
      {...window,id:'outside',position:6800},{...window,id:'fits',position:2850},
      {...window,id:'hidden',hidden:true},{...window,id:'hidden-wall',wallId:'other'}]};
  expect(clippedDaylightWindows(room)).toEqual([
    {id:'cut',tag:'Window 9',width:2025,specified:3650},
    {id:'left',tag:'Window 2',width:3550,specified:3650},
    {id:'outside',tag:'Window 3',width:0,specified:3650},
  ]);
});
