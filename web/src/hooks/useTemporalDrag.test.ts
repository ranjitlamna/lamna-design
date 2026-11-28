import { act, renderHook } from '@testing-library/react';
import { expect, it } from 'vitest';
import { temporalStore, useDesignStore } from '../stores/design.store';
import { useTemporalDrag } from './useTemporalDrag';

it('records one undo step for a multi-move resize and none for a grip click', () => {
  const store = useDesignStore.getState();
  store.setState({ designName: 'Grip trial', rooms: [{
    id: 'room', name: 'Bedroom', walls: [], modules: [{
      id: 'wardrobe', type: 'base', x: 0, y: 0, width: 2400, height: 2400,
      depth: 600, thick: 18, material: 'MDF', shelves: 6, drawers: 4,
    }],
  }] }, { resetHistory: true });
  let depth = 600;
  const { result } = renderHook(() => useTemporalDrag({
    onLive: () => store.updateModule('room', 'wardrobe', { depth }),
    onCommit: () => {},
  }));
  act(() => {
    result.current.onDragStart();
    result.current.onDragEnd();
  });
  expect(temporalStore.getState().pastStates).toHaveLength(0);
  act(() => {
    result.current.onDragStart();
    for (depth of [610, 620, 630, 640]) result.current.onDragMove();
    result.current.onDragEnd();
  });
  expect(temporalStore.getState().pastStates).toHaveLength(1);
  const readDepth = () => useDesignStore.getState().state.rooms[0].modules[0].depth;
  expect(readDepth()).toBe(640);
  act(() => temporalStore.getState().undo());
  expect(readDepth()).toBe(600);
  act(() => temporalStore.getState().redo());
  expect(readDepth()).toBe(640);
});
