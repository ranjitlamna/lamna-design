import { expect, it } from 'vitest';
import { temporalStore, useDesignStore } from './design.store';
import type { Module } from '@lamna/types';
import { panelsOf, panelFinishKey } from '@lamna/parametric';

it('fills only unscaled faces of the exact catalogue item in one reversible design edit', () => {
  const oak = { id: 150, name: 'Fine Touch 701 SF' };
  const sample = { widthMm: 500, heightMm: 800, rotationDeg: 90, offsetXmm: 27, offsetYmm: 41 };
  const unit: Module = { id:'u',type:'base',x:0,y:0,width:900,height:720,depth:580,thick:18,
    material:'BWR Ply',shelves:1,drawers:0,hingedShutterCount:2,
    panelMaterials:{'shutter-1':{outer:oak},'shutter-2':{outer:{...oak,id:151}}} };
  const state={designName:'Sample transfer',rooms:[
    {id:'a',name:'Kitchen',walls:[],modules:[{...unit,panelSamples:{'shutter-1':{outer:sample}}}]},
    {id:'b',name:'Wardrobe',walls:[],modules:[{...unit,id:'wardrobe',height:2200}]},
  ]};
  const store=useDesignStore.getState;
  store().setWorkflowLocked(false);
  store().setState(state,{resetHistory:true});
  store().setWorkflowLocked(true);
  expect(store().fillLaminateSampleSizes(150,'outer',sample)).toBe(0);
  store().setWorkflowLocked(false);
  expect(store().fillLaminateSampleSizes(150,'outer',sample)).toBe(1);
  const [kitchen,bedroom]=store().state.rooms;
  expect(kitchen!.modules[0]!.panelSamples?.['shutter-1']?.outer).toEqual(sample);
  const dest=bedroom!.modules[0]!.panelSamples;
  expect(Object.keys(dest!)).toEqual(['shutter-1']);
  const cut=dest!['shutter-1']!.outer!;
  expect(cut).toMatchObject({widthMm:500,heightMm:800,rotationDeg:0,offsetYmm:0});
  expect(Math.abs(cut.offsetXmm)).toBeGreaterThan(0);
  expect(Math.abs(cut.offsetXmm)).toBeLessThan(30);
  expect(store().fillLaminateSampleSizes(150,'outer',sample)).toBe(0);
  temporalStore.getState().undo();
  expect(store().state.rooms[1]!.modules[0]!.panelSamples).toBeUndefined();
});

it('sizes only unscaled cabinet fronts using the matching local finish', () => {
  const finish = 'QA measured local finish';
  const base: Module = { id: 'base', type: 'base', material: finish, width: 600, height: 720, depth: 580,
    thick: 18, drawers: 0, shelves: 0, x: 0, y: 0 };
  const door = panelsOf(base).find(part => part.role === 'shutter')!;
  const key = panelFinishKey(door);
  const sample = { widthMm: 1000, heightMm: 1000, rotationDeg: 0, offsetXmm: 0, offsetYmm: 0 };
  const preserved = { ...sample, widthMm: 400, offsetYmm: 30 };
  const fixtures = [base, { ...base, id: 'other', material: 'Other finish' },
    { ...base, id: 'authored', panelSamples: { [key]: { outer: preserved } } },
    { ...base, id: 'catalogue', panelMaterials: { [key]: { outer: { id: 99, name: finish } } } }];
  const store = useDesignStore.getState;
  store().setWorkflowLocked(false);
  store().setState({ designName: 'QA', rooms: [{ id: 'r', name: 'Kitchen', walls: [], modules: fixtures }] }, { resetHistory: true });
  expect(store().fillLaminateSampleSizes(finish, 'outer', { ...sample, heightMm: 0 })).toBe(0);
  expect(store().fillLaminateSampleSizes(finish, 'outer', sample)).toBe(1);
  const [changed, unrelated, manual, catalogue] = store().state.rooms[0]!.modules;
  expect(Object.keys(changed!.panelSamples!)).toEqual([key]);
  expect(changed!.panelSamples![key]!.outer).toMatchObject({ widthMm: 1000, heightMm: 1000 });
  expect(unrelated!.panelSamples).toBeUndefined();
  expect(manual!.panelSamples![key]!.outer).toEqual(preserved);
  expect(catalogue!.panelSamples).toBeUndefined();
  expect(store().fillLaminateSampleSizes(finish, 'outer', sample)).toBe(0);
  temporalStore.getState().undo();
  expect(store().state.rooms[0]!.modules[0]!.panelSamples).toBeUndefined();
});

it('sizes the selected local record across rooms without touching a same-name finish', () => {
  const name = 'Shared oak finish';
  const base: Module = { id: 'base', type: 'base', material: name, width: 600, height: 720, depth: 580,
    thick: 18, drawers: 0, shelves: 0, x: 0, y: 0, localMaterialId: 'local-a' };
  const key = panelFinishKey(panelsOf(base).find(part => part.role === 'shutter')!);
  const sample = { widthMm: 600, heightMm: 1200, rotationDeg: 0, offsetXmm: 0, offsetYmm: 0 };
  const manual = { ...sample, widthMm: 450 };
  const store = useDesignStore.getState;
  store().setWorkflowLocked(false);
  store().setState({ designName: 'Independent rooms', rooms: [
    { id: 'day', name: 'Day kitchen', walls: [], modules: [base] },
    { id: 'evening', name: 'Evening kitchen', walls: [], modules: [
      { ...base, id: 'other', localMaterialId: 'local-b' },
      { ...base, id: 'manual', panelSamples: { [key]: { outer: manual } } },
    ] },
  ] }, { resetHistory: true });
  expect(store().fillLaminateSampleSizes(name, 'outer', sample)).toBe(0);
  expect(store().fillLaminateSampleSizes({ kind: 'local', id: 'local-a' }, 'outer', sample)).toBe(1);
  const [day, evening] = store().state.rooms;
  expect(day!.modules[0]!.panelSamples?.[key]?.outer).toMatchObject({ widthMm: 600, heightMm: 1200 });
  expect(evening!.modules[0]!.panelSamples).toBeUndefined();
  expect(evening!.modules[1]!.panelSamples?.[key]?.outer).toEqual(manual);
  temporalStore.getState().undo();
  expect(store().state.rooms[0]!.modules[0]!.panelSamples).toBeUndefined();
});
