import { describe, expect, it } from 'vitest';
import { includesSavedChanges, projectSavedFloors } from './saveReconciliation';
import type { DesignState } from '@lamna/types';

describe('reconciling a saved collaboration snapshot', () => {
  it('compares floor contents independently of the open floor while protecting a newer room edit', () => {
    const room = { id: 'k', name: 'Kitchen', modules: [], walls: [] };
    const upper = { ...room, id: 'b', name: 'Bedroom' };
    const groundView: DesignState = { designName: 'Home', activeFloorId: 'ground', rooms: [room], floors: [
      { id: 'ground', name: 'Ground', height: 2700, elevation: 0, rooms: [] },
      { id: 'first', name: 'First', height: 2700, elevation: 3000, rooms: [upper] },
    ] };
    const bedroomView = projectSavedFloors(groundView, 'first');
    expect(bedroomView.rooms).toEqual([upper]);
    expect(bedroomView.floors?.[0]?.rooms).toEqual([room]);
    const peerEdit = projectSavedFloors({ ...bedroomView, rooms: [{ ...upper, name: 'Office' }] }, 'ground');
    expect(includesSavedChanges(projectSavedFloors(groundView), peerEdit, projectSavedFloors(bedroomView, 'ground'))).toBe(false);
  });
  const first = { id: 'first', width: 450 }, pantry = { id: 'pantry', width: 600 };
  const initial = { rooms: [{ id: 'kitchen', modules: [first, pantry] }], sheets: ['A'] };
  const deleted = { ...initial, rooms: [{ id: 'kitchen', modules: [pantry] }] };
  it('allows a cabinet removal already on the server to be saved with its revised sheets', () => {
    expect(includesSavedChanges(initial, deleted, { ...deleted, sheets: ['B'] })).toBe(true);
  });
  it('refuses a stale save that would reinstate a deleted unit or undo another width or order change', () => {
    expect(includesSavedChanges(initial, deleted, { ...initial, sheets: ['B'] })).toBe(false);
    const changed = { ...initial, rooms: [{ id: 'kitchen', modules: [first, { ...pantry, width: 800 }] }] };
    expect(includesSavedChanges(initial, changed, { ...initial, sheets: ['B'] })).toBe(false);
    const reordered = { ...initial, rooms: [{ id: 'kitchen', modules: [pantry, first] }] };
    expect(includesSavedChanges(initial, reordered, initial)).toBe(false);
  });
});
