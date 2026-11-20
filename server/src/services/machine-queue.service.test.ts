import { describe, expect, it } from 'vitest';
import {
  cutlistHasEdgeband,
  enqueueMachineQueueItems,
  parseQueuePayload,
  STATION_KINDS,
} from './machine-queue.service.js';

describe('machine-queue.service', () => {
  it('STATION_KINDS includes shop-floor stations', () => {
    expect(STATION_KINDS).toContain('beam-saw');
    expect(STATION_KINDS).toContain('edgeband');
    expect(STATION_KINDS).toContain('drilling');
    expect(STATION_KINDS).toContain('qc');
    expect(STATION_KINDS).toContain('packing');
  });

  it('cutlistHasEdgeband detects banded edges', () => {
    expect(cutlistHasEdgeband([{ f: 'pvc-2mm', b: '', l: '', r: '' }])).toBe(true);
    expect(cutlistHasEdgeband([{ f: 'none', b: '0', l: '-', r: '' }])).toBe(false);
  });

  it('parseQueuePayload returns object for valid JSON', () => {
    expect(parseQueuePayload('{"factoryJobId":"fj_1"}').factoryJobId).toBe('fj_1');
    expect(parseQueuePayload('not-json')).toEqual({});
  });

  it('enqueueMachineQueueItems is exported for release hook', () => {
    expect(typeof enqueueMachineQueueItems).toBe('function');
  });
});
