import type { DesignState, Space, Wall } from '@lamna/types';
import { newId } from '../lib/ids';

function defaultWalls(): Wall[] {
  return [
    { id: newId('w'), start: { x: 0, y: 0 }, end: { x: 4000, y: 0 }, height: 2700, thickness: 150 },
    { id: newId('w'), start: { x: 4000, y: 0 }, end: { x: 4000, y: 3000 }, height: 2700, thickness: 150 },
    { id: newId('w'), start: { x: 4000, y: 3000 }, end: { x: 0, y: 3000 }, height: 2700, thickness: 150 },
    { id: newId('w'), start: { x: 0, y: 3000 }, end: { x: 0, y: 0 }, height: 2700, thickness: 150 },
  ];
}

export function getDefaultSpace(name = 'Kitchen'): Space {
  return { id: newId('room'), name, walls: defaultWalls(), modules: [] };
}

export function getEmptySpace(name = 'New Room'): Space {
  return { id: newId('room'), name, walls: [], modules: [] };
}

export function getDefaultDesign(): DesignState {
  return { designName: 'Untitled', rooms: [getDefaultSpace()] };
}
