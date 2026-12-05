"""Verify native solids, nosing direction, visible rail types and stringers."""
import math
from pathlib import Path
import runpy

import bpy
from mathutils import Vector

w = runpy.run_path(str(Path(__file__).resolve().parents[2] / 'scripts' / 'blender-render.py'))
w['reset_scene']()


def pt(x,y):
    return dict(x=x,y=y)


polys = [[pt(x,0),pt(x+280,0),pt(x+280,900),pt(x,900)] for x in (1000,1280,1560)]
treads = [dict(polygon=p,topZ=175*(i+1),front=[p[0],p[3],p[1]]) for i,p in enumerate(polys)]
left = [dict(p=t['front'][0],z=t['topZ']) for t in treads]
right = [dict(p=t['front'][1],z=t['topZ']) for t in treads]
stair = dict(id='example',riserHeight=175,treads=treads,railPath=dict(left=left,right=right),
             stringerStyle='closed',railing=dict(style='horizontal-cable',height=910,sides='both'))
w['add_staircase'](stair)
bpy.context.view_layer.update()
one=bpy.data.objects['Stair-example-Tread-0']
hit, at, *_ = one.evaluated_get(bpy.context.evaluated_depsgraph_get()).ray_cast(Vector((1.2,-.4,1)),Vector((0,0,-1)))
assert hit and math.isclose(at.z,.175,abs_tol=1e-6)
nose=bpy.data.objects['Stair-example-Tread-0-Nose']
assert nose.location.x < 1 and math.isclose(nose.location.y,-.45,abs_tol=1e-6)
assert bpy.data.objects['Stair-example-Rail-left'].data.splines[0].points[0].co.y == 0
assert math.isclose(bpy.data.objects['Stair-example-Rail-right'].data.splines[0].points[0].co.y,-.9,abs_tol=1e-6)
assert sum(o.name.startswith('Stair-example-Rail-') and '-Cable' in o.name for o in bpy.data.objects) == 6
assert bpy.data.objects.get('Stair-example-Stringer-right')

glass={**stair,'id':'glass','railing':{'style':'glass-panel','sides':'right'},'stringerStyle':'mono','monoStringerDropMm':258}
w['add_staircase'](glass)
infill=bpy.data.objects['Stair-glass-Rail-right-Glass']
assert len(infill.data.polygons)==2 and infill.data.materials[0].name=='Clear window glazing'
beam = bpy.data.objects['Stair-glass-Mono'].data
assert not bpy.data.objects.get('Stair-glass-Rail-left')
for i, p in enumerate(beam.splines[0].points):
    if i:
        assert p.co.z + beam.bevel_depth <= treads[i-1]['topZ']/1000 + 1e-6
print('Passed: native tread and nosing, both cable runs, and one-sided glazing and stringer.')
