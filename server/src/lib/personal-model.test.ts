import { describe, expect, it } from 'vitest';
import type { DesignState } from '@lamna/types';
import { addedPersonalModels, designContainsPersonalModel, personalModelPrefix } from './personal-model.js';

describe('a collaborator opening a placed personal model', () => {
  const url = personalModelPrefix + '64db3e0b-7700-48c6-93fd-b06b72734677.glb';
  const state: DesignState = {designName:'Shared project', rooms:[{id:'living',name:'Living',walls:[],modules:[],
    decor:[{id:'placed',catalogItemId:'console',catalogModel:{decorKind:'art',name:'Credenza',modelUrl:url,
      defaultWidth:1200,defaultDepth:420,defaultHeight:760},position:{x:0,y:0},scale:1,z:0,orientation:0}]}]};

  it('requires both the catalogue identity and the placed file to match', () => {
    expect(designContainsPersonalModel(state, 'console', url)).toBe(true);
    expect(designContainsPersonalModel(state, 'unplaced', url)).toBe(false);
    expect(designContainsPersonalModel(state, 'console', '/uploads/other.glb')).toBe(false);
    expect(designContainsPersonalModel({...state, rooms:[]}, 'console', url)).toBe(false);
    expect(addedPersonalModels(null, state)).toEqual([{id:'console',url}]);
    expect(addedPersonalModels(state, state)).toEqual([]);
  });
});
