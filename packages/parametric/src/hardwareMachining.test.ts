import { describe, expect, it } from 'vitest';
import type { CutlistRow, Module } from '@lamna/types';
import { parseMachiningOps } from '@lamna/cutlist-engine';
import { moduleToCutlist } from './engine.js';
import {
  applyHardwareMachiningToModuleRows,
  hingeCountForHeightMm,
} from './hardwareMachining.js';

const shutterRow = (over: Partial<CutlistRow> = {}): CutlistRow => ({
  panel: 'Shutter',
  copies: 1,
  thick: 18,
  width: 450,
  length: 2100,
  material: 'White Laminate',
  f: '',
  b: '',
  l: '',
  r: '',
  info: '',
  ...over,
});

describe('hingeCountForHeightMm', () => {
  it('matches factory hinge table', () => {
    expect(hingeCountForHeightMm(180)).toBe(0);
    expect(hingeCountForHeightMm(720)).toBe(2);
    expect(hingeCountForHeightMm(900)).toBe(2);
    expect(hingeCountForHeightMm(1200)).toBe(3);
    expect(hingeCountForHeightMm(2100)).toBe(4);
    expect(hingeCountForHeightMm(2400)).toBe(5);
  });
});

describe('applyHardwareMachiningToModuleRows', () => {
  it('writes hinge cups + handle bore on shutter (panel-local mm)', () => {
    const [row] = applyHardwareMachiningToModuleRows([shutterRow()], {
      id: 'm1',
      type: 'wall',
      x: 0,
      y: 0,
      width: 450,
      height: 2100,
      depth: 330,
      thick: 18,
      shelves: 0,
      drawers: 0,
      material: 'White Laminate',
    });
    const ops = parseMachiningOps(row?.info);
    expect(ops.bores.filter((b) => b.diameter === 35)).toHaveLength(4);
    expect(ops.bores.some((b) => b.diameter === 5 && b.x > 400)).toBe(true);
  });

  it('writes system32 on carcass sides, handle only on drawer fronts', () => {
    const rows = applyHardwareMachiningToModuleRows(
      [
        shutterRow({ panel: 'Left Panel', width: 580, length: 720 }),
        shutterRow({ panel: 'Drawer Front 1', width: 564, length: 150 }),
      ],
      {
        id: 'm1',
        type: 'base',
        x: 0,
        y: 0,
        width: 600,
        height: 720,
        depth: 580,
        thick: 18,
        shelves: 0,
        drawers: 1,
        material: 'White Laminate',
      }
    );
    const side = parseMachiningOps(rows[0]?.info);
    expect(side.system32.length).toBeGreaterThanOrEqual(1);
    const front = parseMachiningOps(rows[1]?.info);
    expect(front.bores.some((b) => b.diameter === 5)).toBe(true);
    expect(front.bores.every((b) => b.diameter !== 35)).toBe(true);
  });

  it('keeps existing shutter-face dados and does not duplicate bores', () => {
    const first = applyHardwareMachiningToModuleRows(
      [shutterRow({ info: 'dado F x1=0 y1=20 x2=450 y2=20 z=6' })],
      {
        id: 'm1',
        type: 'wall',
        x: 0,
        y: 0,
        width: 450,
        height: 2100,
        depth: 330,
        thick: 18,
        shelves: 0,
        drawers: 0,
        material: 'White Laminate',
      }
    );
    const again = applyHardwareMachiningToModuleRows(first, {
      id: 'm1',
      type: 'wall',
      x: 0,
      y: 0,
      width: 450,
      height: 2100,
      depth: 330,
      thick: 18,
      shelves: 0,
      drawers: 0,
      material: 'White Laminate',
    });
    const ops = parseMachiningOps(again[0]?.info);
    expect(ops.dados).toHaveLength(1);
    expect(ops.bores.filter((b) => b.diameter === 35)).toHaveLength(4);
  });
});

describe('moduleToCutlist hardware DSL', () => {
  it('stamps factory holes onto a base unit', () => {
    const mod: Module = {
      id: 'm1',
      type: 'base',
      x: 0,
      y: 0,
      width: 600,
      height: 720,
      depth: 580,
      thick: 18,
      shelves: 1,
      drawers: 2,
      material: 'White Laminate',
    };
    const rows = moduleToCutlist(mod);
    const left = rows.find((r) => r.panel === 'Left Panel');
    expect(parseMachiningOps(left?.info).system32.length).toBeGreaterThanOrEqual(1);
    const drawerSide = rows.find((r) => r.panel === 'Drawer 1 Left Side');
    expect(parseMachiningOps(drawerSide?.info).system32).toHaveLength(0);
  });
});
