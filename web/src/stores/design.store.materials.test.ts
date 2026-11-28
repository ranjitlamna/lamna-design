import { moduleToCutlist } from '@lamna/parametric';
import type { Module } from '@lamna/types';
import { expect, it } from 'vitest';
import { useDesignStore } from './design.store';

it('carries a named board through finish changes and honours later stock selections', () => {
  const cabinet: Module = {
    id: 'sink', type: 'base', x: 0, y: 0, width: 600, height: 720, depth: 580,
    thick: 18, shelves: 1, drawers: 0, material: 'BWR plywood 18', faceFinish: { left: 'Moss Green' },
  };
  const { setState, updateModule } = useDesignStore.getState();
  setState({ designName: 'Finish change', rooms: [{ id: 'kitchen', name: 'Kitchen', walls: [], modules: [cabinet] }] }, { resetHistory: true });
  const saved = () => useDesignStore.getState().state.rooms[0]!.modules[0]!;
  const rightPanel = () => moduleToCutlist(saved()).find(row => row.panel === 'Right Panel');

  updateModule('kitchen', 'sink', { material: 'Oak Veneer' });
  expect(rightPanel()).toMatchObject({ material: 'Oak Veneer / BWR', stockCore: 'BWR' });
  expect(moduleToCutlist(saved()).find(row => row.panel === 'Left Panel')?.material).toBe('Moss Green / BWR');
  updateModule('kitchen', 'sink', { material: 'MDF' });
  expect(saved().stockCore).toBeUndefined();
  updateModule('kitchen', 'sink', { material: 'White Laminate' });
  expect(rightPanel()?.material).toBe('White Laminate / MDF');
  updateModule('kitchen', 'sink', { material: 'Oak Veneer', stockCore: 'HDHMR' });
  expect(rightPanel()?.material).toBe('Oak Veneer / HDHMR');
  updateModule('kitchen', 'sink', { material: 'Other finish', stockCore: undefined });
  expect(rightPanel()?.stockCore).toBeUndefined();
});
