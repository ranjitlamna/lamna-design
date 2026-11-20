import { describe, expect, it } from 'vitest';
import {
  WORK_ORDER_STATES,
  WORK_ORDER_TRANSITIONS,
  canTransition,
  nextStateAfterAllScanned,
  scanTypeToMesKind,
} from './workOrderStates.js';

describe('WORK_ORDER_STATES', () => {
  it('inserts drilling, qc, dispatch between edging and shipped', () => {
    expect(WORK_ORDER_STATES).toEqual([
      'draft',
      'cutting',
      'edging',
      'drilling',
      'assembly',
      'qc',
      'dispatch',
      'shipped',
    ]);
  });

  it('allows forward path cutting → … → shipped and rollbacks', () => {
    expect(canTransition('draft', 'cutting')).toBe(true);
    expect(canTransition('cutting', 'edging')).toBe(true);
    expect(canTransition('edging', 'drilling')).toBe(true);
    expect(canTransition('drilling', 'assembly')).toBe(true);
    expect(canTransition('assembly', 'qc')).toBe(true);
    expect(canTransition('qc', 'dispatch')).toBe(true);
    expect(canTransition('dispatch', 'shipped')).toBe(true);
    expect(canTransition('assembly', 'shipped')).toBe(false);
    expect(canTransition('shipped', 'dispatch')).toBe(false);
    expect(canTransition('edging', 'cutting')).toBe(true);
    expect(WORK_ORDER_TRANSITIONS.shipped).toEqual([]);
  });
});

describe('scanTypeToMesKind', () => {
  it('maps Plus scanType onto MES panel kinds', () => {
    expect(scanTypeToMesKind('production')).toBe('panel.cut');
    expect(scanTypeToMesKind(undefined)).toBe('panel.cut');
    expect(scanTypeToMesKind('drilling')).toBe('panel.drill');
    expect(scanTypeToMesKind('qc')).toBe('panel.qc');
    expect(scanTypeToMesKind('packing')).toBe('panel.pack');
    expect(scanTypeToMesKind('onsite')).toBeNull();
  });
});

describe('nextStateAfterAllScanned', () => {
  it('advances WO only for the matching station', () => {
    expect(nextStateAfterAllScanned('cutting', 'panel.cut')).toBe('edging');
    expect(nextStateAfterAllScanned('drilling', 'panel.drill')).toBe('assembly');
    expect(nextStateAfterAllScanned('qc', 'panel.qc')).toBe('dispatch');
    expect(nextStateAfterAllScanned('dispatch', 'panel.pack')).toBeNull();
    expect(nextStateAfterAllScanned('cutting', 'panel.drill')).toBeNull();
  });
});
