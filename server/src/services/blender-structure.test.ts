import { expect, it } from 'vitest';
import { roomCameraEyeClear } from '@lamna/parametric';
import { projectStateToScene } from './blender-renderer.js';

const wall = { id:'wall', start:{x:0,y:0}, end:{x:5400,y:0}, height:3200, thickness:120 };
const column = { id:'col', x:680, y:930, width:260, depth:380, height:3200 };
const beam = { id:'beam', start:{x:400,y:200}, end:{x:3400,y:4200}, width:210, height:450 };

it('exports visible structure at saved positions and mounts the beam to the actual room top', () => {
  const r = projectStateToScene(JSON.stringify({rooms:[{ id:'test', walls:[wall],
    columns:[column,{...column,id:'hidden',hidden:true},{...column,id:'invalid',depth:0}],
    beams:[beam,{...beam,id:'hidden-beam',hidden:true},{...beam,id:'degenerate',end:beam.start}],
  }]})).rooms[0]!;
  expect(r.structures).toHaveLength(2);
  expect(r.structures?.[0]).toMatchObject({ id:'col', kind:'column', x:810,y:1600,z:1120,width:260,height:3200,depth:380 });
  expect(r.structures?.[1]).toMatchObject({ id:'beam', kind:'beam', x:1900,y:2975,z:2200,width:5000,height:450,depth:210 });
  expect(r.structures?.[1]?.rotation).toBeCloseTo(53.130102);
  expect(roomCameraEyeClear([.81,1.12,1.55],r)).toBe(false);
  expect(roomCameraEyeClear([1.9,2.2,1.55],r)).toBe(true);
  expect(roomCameraEyeClear([1.9,2.2,2.98],r)).toBe(false);
});

it('does not change the native schema of rooms with no visible structure', () => {
  const r = projectStateToScene(JSON.stringify({rooms:[{id:'test', walls:[wall],columns:[{...column,hidden:true}]}]})).rooms[0]!;
  expect(r).not.toHaveProperty('structures');
});

it('applies room paint to visible structure and leaves the saved geometry intact', () => {
  const room = { id: 'test', walls: [wall], beams: [beam], columns: [column] };
  const compile = (structurePaintColor?: string) =>
    projectStateToScene(JSON.stringify({ rooms: [{ ...room, structurePaintColor }] })).rooms[0]!.structures;
  const base = compile();
  expect(base).toHaveLength(2);
  expect(compile('#f8f6f2')).toEqual(base?.map(box => ({ ...box, paintColor: '#f8f6f2' })));
  expect(compile('invalid paint')).toEqual(base);
});
