"""The native rectangular emitter must follow the saved plan heading, not the camera."""
import math
from pathlib import Path
import runpy

import bpy
from mathutils import Vector

r = runpy.run_path(str(Path(__file__).resolve().parents[3] / 'scripts/blender-render.py'))
for kind, angle in [('strip', 0), ('strip', 90), ('cove', -35)]:
    r['reset_scene']()
    fixture = dict(kind=kind, size=1.35, power=2., x=900, z=1200, y=300, rotationDeg=angle)
    r['build_scene']({'rooms': [{'lights': [fixture]}]}, use_ies=False)
    light, = [o for o in bpy.context.scene.objects if o.type == 'LIGHT']
    assert light.data.shape == 'RECTANGLE'
    assert math.isclose(light.data.size, 1.35, rel_tol=1e-6)
    assert math.isclose(light.data.size_y, .04, rel_tol=1e-6)
    assert light.data.energy == 2.
    axis = light.rotation_euler.to_matrix() @ Vector((1, 0, 0))
    plan = math.radians(angle)
    assert (axis - Vector((math.cos(plan), -math.sin(plan), 0))).length < 1e-5
print('PASS: plain strip/cove orientation, dimensions and output')
