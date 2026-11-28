import { expect, it } from 'vitest';
import type { FloorTiling } from '@lamna/types';
import { floorTileSetout, tileJointOrigin } from './floorTileSetout.js';

const area: FloorTiling = {
  id: 'entry', polygon: [{ x:0,y:0 },{ x:1200,y:0 },{ x:1200,y:900 },{ x:0,y:900 }],
  tileWidth:595, tileHeight:295, grout:5, color:'#bbbbbb', origin:{ x:100,y:150 }, pattern:'running-bond',
};

it('preserves all joint endpoints when a designer rotates the entire layout', () => {
  const turn = (p: {x:number;y:number}) => ({ x: -p.y, y:p.x });
  const a = floorTileSetout(area);
  const b = floorTileSetout({ ...area, origin:turn(area.origin!), polygon:area.polygon.map(turn), rotation:90 });
  expect(b.lines.length).toEqual(a.lines.length);
  a.lines.forEach((line,i) => line.forEach((p,j) => {
    expect(b.lines[i]![j]!.x).toBeCloseTo(-p.y,6);
    expect(b.lines[i]![j]!.y).toBeCloseTo(p.x,6);
  }));
});

it('retains the historical grid datum for an older rectangle and flags specialist layouts for detailing', () => {
  expect(tileJointOrigin({ ...area,origin:undefined })).toEqual({ x:-150,y:-300 });
  expect(floorTileSetout({ ...area,pattern:'hexagon' })).toMatchObject({ lines:[],detail:'Pattern set-out required' });
});
