import { describe, expect, it } from 'vitest';
import { applyKwPrefs } from './kwPrefs.js';
import { buildHardwareSchedule } from './schedules.js';
import type { Module, Space } from '@lamna/types';

describe('applyKwPrefs hinge SKU', () => {
  it('writes hinge catalogAccessoryRefs for hardware schedule', () => {
    const mod: Module = {
      id: 'm1',
      type: 'base',
      x: 0,
      y: 0,
      width: 600,
      height: 720,
      depth: 580,
      thick: 18,
      shelves: 0,
      drawers: 0,
      material: 'mdf-18',
    };
    const { module } = applyKwPrefs(mod, {
      category: 'kitchen',
      hingeSku: 'BLUM-110',
      shutterStyle: 'shaker',
    });
    expect(module.catalogAccessoryRefs?.some((r) => r.role === 'hinge' && r.catalogItemId === 'BLUM-110')).toBe(true);

    const room: Space = {
      id: 'r1',
      name: 'Kitchen',
      walls: [],
      modules: [module],
    };
    const sched = buildHardwareSchedule([room]);
    expect(sched.some((r) => r.sku === 'BLUM-110' && r.role === 'hinge')).toBe(true);
  });
});
