import type { DesignState, Space, Wall } from '@lamna/types';
import { newId } from '../lib/ids';

/** Blank-design plan promised by NewDesignDialog. Height and thickness stay the previous defaults. */
export const BLANK_ROOM_WIDTH_MM = 5000;
export const BLANK_ROOM_DEPTH_MM = 4000;
export const BLANK_ROOM_HEIGHT_MM = 2700;
export const BLANK_ROOM_THICKNESS_MM = 150;
export const BLANK_ROOM_NAME = 'Room';

export function blankRoomPlanLabel(): string {
  return `${BLANK_ROOM_WIDTH_MM / 1000}m × ${BLANK_ROOM_DEPTH_MM / 1000}m`;
}

function rectangularWalls(width: number, depth: number, x: number, y: number): Wall[] {
  const height = BLANK_ROOM_HEIGHT_MM;
  const thickness = BLANK_ROOM_THICKNESS_MM;
  return [
    { id: newId('w'), start: { x, y }, end: { x: x + width, y }, height, thickness },
    { id: newId('w'), start: { x: x + width, y }, end: { x: x + width, y: y + depth }, height, thickness },
    { id: newId('w'), start: { x: x + width, y: y + depth }, end: { x, y: y + depth }, height, thickness },
    { id: newId('w'), start: { x, y: y + depth }, end: { x, y }, height, thickness },
  ];
}

export function getDefaultSpace(name = BLANK_ROOM_NAME, width = BLANK_ROOM_WIDTH_MM, depth = BLANK_ROOM_DEPTH_MM, x = 0, y = 0): Space {
  return { id: newId('room'), name, walls: rectangularWalls(width, depth, x, y), modules: [] };
}

export function getEmptySpace(name = 'New Room'): Space {
  return { id: newId('room'), name, walls: [], modules: [] };
}

export function getDefaultDesign(): DesignState {
  return { designName: 'Untitled', rooms: [getDefaultSpace()] };
}
