"""Structural solids must exist at their exported positions and obstruct rays."""
from pathlib import Path
import runpy

import bpy
from mathutils import Vector

w=runpy.run_path(str(Path(__file__).resolve().parents[2]/'scripts/blender-render.py'))
w['reset_scene']()
structures=[
    dict(id='post',kind='column',x=810,y=1600,z=1120,width=260,height=3200,depth=380,rotation=0),
    dict(id='diagonal',kind='beam',x=1900,y=2975,z=2200,width=5000,height=450,depth=210,rotation=53.130102),
]
w['build_scene'](dict(rooms=[dict(width=5400,depth=5000,height=3200,structures=structures)]))
deps=bpy.context.evaluated_depsgraph_get()

def check(origin,direction,name,height):
    hit,p,_,_,obj,_=bpy.context.scene.ray_cast(deps,Vector(origin),Vector(direction))
    assert hit and obj.name==name and obj.visible_shadow,(obj.name if hit else None,name)
    assert abs(p.z-height)<1e-5

check((.81,-1.12,4),(0,0,-1),'Structure-column-post',3.2)
check((1.9,-2.2,2.4),(0,0,1),'Structure-beam-diagonal',2.75)
check((3.1,-3.8,2.4),(0,0,1),'Structure-beam-diagonal',2.75)
print('Native structural post and diagonal beam block rays at their saved dimensions.')
