import { expect, it } from 'vitest';
import { cutIntervals } from './sectionCut';

const box = [{ x: 10, y: 10 }, { x: 30, y: 10 }, { x: 30, y: 50 }, { x: 10, y: 50 }];
it('measures a finite vertical section from its own origin', () => {
  expect(cutIntervals({x:20,y:5}, {x:20,y:35}, box)).toEqual([[5,30]]);
  expect(cutIntervals({x:40,y:5}, {x:40,y:35}, box)).toEqual([]);
});
