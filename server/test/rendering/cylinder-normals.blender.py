"""Run inside Blender. Check curved reflections, planar caps and modeling bounds."""
import math
import os
import runpy
from pathlib import Path
import bpy

renderer = runpy.run_path(os.environ.get('LAMNA_TEST_RENDERER') or
                          str(Path(__file__).resolve().parents[2] / 'scripts/blender-render.py'))
for diameter in (20, 500, 1200):
    part = dict(shape='cylinder', size=[diameter, 800, diameter], center=[0, 400, 0],
                yaw=0, color='#bbbbbb', roughness=.18, metalness=.9)
    key = str(diameter)
    renderer['build_scene']({'rooms': [{'furniture': [{'id': key, 'parts': [part]}]}]})
    bpy.context.view_layer.update()
    obj = bpy.data.objects['Furniture-' + key + '-0']
    sides = [p for p in obj.data.polygons if len(p.vertices) == 4]
    caps = [p for p in obj.data.polygons if len(p.vertices) != 4]
    assert len(caps) == 2 and all(not p.use_smooth for p in caps)
    assert all(p.use_smooth for p in sides)
    assert 32 <= len(sides) <= 128
    assert diameter / 2 * (1 - math.cos(math.pi / len(sides))) <= .2
    assert math.isclose(obj.dimensions.z, .8, abs_tol=1e-5)
print('PASS: cylinder side shading, flat caps, silhouette tolerance and height')
