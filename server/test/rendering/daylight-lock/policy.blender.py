"""Native graph-level regression for opt-in, defaults, and unchanged explicit worlds."""
from pathlib import Path
import runpy
import bpy

renderer=runpy.run_path(str(Path(__file__).resolve().parents[3]/'scripts/blender-render.py'))
world=bpy.context.scene.world
def check(lighting,expected,*,x=1,glazing='clear',engine='CYCLES'):
    bpy.context.scene.render.engine=engine
    renderer['configure_world'](dict(lighting=lighting,camera={'pos':[x,1,1]},
        rooms=[dict(height=2400,trim=[dict(kind='window',glazing=glazing)],
                    floorOutline=[dict(x=a,y=b) for a,b in [(0,0),(2000,0),(2000,2000),(0,2000)]])]))
    graph=world.node_tree
    textures=[n for n in graph.nodes if n.type=='TEX_ENVIRONMENT']
    assert len(textures)==expected,(lighting,len(textures),expected)
    return [n for n in graph.nodes if n.type=='BACKGROUND']

for engine in ['CYCLES','BLENDER_EEVEE' if bpy.app.version>=(5,0,0) else 'BLENDER_EEVEE_NEXT']:
    sky,plate=check({'hdriStrength':1.5},1,engine=engine)
    assert not sky.inputs['Color'].is_linked and sky.inputs['Strength'].default_value==1.5
    assert plate.inputs['Color'].is_linked and abs(plate.inputs['Strength'].default_value-12)<1e-4
for opts in [{'timeOfDay':'night'},{'timeOfDay':'dusk'},{'hdriStrength':0},{'hdri':''}]:
    check(opts,0)
check({},0,x=4)
check({},0,glazing='frosted')
assert len(check({'hdri':'courtyard.hdr'},1))==1
sky,plate=check({'backdropHdri':'park.hdr','backdropExposure':-1},1)
assert plate.inputs['Strength'].default_value==.5
print('PASS: diffuse world preserved; automatic plate, explicit HDRI, explicit backdrop and exclusion cases')
