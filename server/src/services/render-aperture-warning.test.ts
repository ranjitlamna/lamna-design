import {expect,it,vi} from 'vitest';
import {projectStateToScene} from './blender-renderer.js';
import {logger} from '../logger.js';

it('reports clipped glazing but leaves valid window placements alone',()=>{
  const log=vi.spyOn(logger,'warn').mockImplementation(()=>{});
  try {
    const wall={id:'n',start:{x:0,y:0},end:{x:6500,y:0},height:2950,thickness:120};
    for(const [position,clearWidth] of [[2650,3600],[4475,1975]] as const){
      const win={id:'view',wallId:'n',position,width:3650,height:2370,sillHeight:110};
      const result=projectStateToScene(JSON.stringify({rooms:[{id:'r',walls:[wall],windows:[win]}]}));
      expect(result.rooms[0]?.trim?.find(t=>t.kind==='window')?.width).toBeCloseTo(clearWidth);
    }
    expect(log).toHaveBeenCalledTimes(1);
    expect(log).toHaveBeenCalledWith(expect.objectContaining({requestedMm:3650,availableMm:2025}),expect.any(String));
  } finally {log.mockRestore();}
});
