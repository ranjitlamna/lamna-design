import { act, renderHook } from '@testing-library/react';
import type { Module } from '@lamna/types';
import { expect, it } from 'vitest';
import { useDesignStore } from '../stores/design.store';
import { useCutlistRuleHealth } from './useCutlistRuleHealth';

it('updates an already open production preview after editing only the rear joint', () => {
  const wardrobe: Module = { id: 'unit', type: 'base', x: 60, y: 60, width: 2400, height: 2400,
    depth: 600, thick: 18, shelves: 6, drawers: 4, material: 'MDF', catalogItemId: 'built-in:cab:ws-3t' };
  const store = useDesignStore.getState();
  store.setState({ ...store.state, rooms: [{ id: 'room', name: 'Bedroom', walls: [], modules: [wardrobe] }] },
    { resetHistory: true });
  const { result } = renderHook(useCutlistRuleHealth);
  expect(result.current.rows.find(r => r.panel === 'Back Panel')?.width).toBe(2364);
  act(() => store.updateModule('room', 'unit', { backJoint: { fromLeftMm: 1180 } }));
  expect(result.current.rows.find(r => r.panel === 'Back Panel')).toBeUndefined();
  expect(result.current.rows.find(r => r.panel === 'Back Panel A')?.width).toBe(1162);
  act(() => store.updateModule('room', 'unit', { backJoint: { fromLeftMm: 1200 } }));
  expect(result.current.rows.find(r => r.panel === 'Back Panel A')?.width).toBe(1182);
});
