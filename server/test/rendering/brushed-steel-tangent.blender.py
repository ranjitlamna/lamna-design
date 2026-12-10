"""Check that brushed steel loses direction where the brush axis is normal to the surface."""
import math
from pathlib import Path
import runpy

import bpy
from mathutils import Vector


renderer = runpy.run_path(str(Path(__file__).resolve().parents[2] / 'scripts/blender-render.py'))
bpy.context.scene.render.engine = 'CYCLES'
for yaw in (None, math.pi / 3):
    material = renderer['make_pbr_material']('Test brushed steel', '#b8b8b5', .24, .92,
                                            finish='brushed-steel', brush_yaw=yaw)
    bsdf = material.node_tree.nodes.get('Principled BSDF')
    anisotropy = bsdf.inputs['Anisotropic']
    tangent = bsdf.inputs['Tangent'].links[0].from_node
    strength = anisotropy.links[0].from_node
    projection = strength.inputs[0].links[0].from_node
    assert projection.inputs[0].links[0].from_node == tangent
    assert tangent.operation == 'CROSS_PRODUCT'
    assert projection.operation == 'LENGTH'
    assert strength.operation == 'MULTIPLY'
    assert math.isclose(strength.inputs[1].default_value, .62, abs_tol=1e-6)
    axis = Vector(tangent.inputs[1].default_value)
    cap = Vector((0, 0, 1)) if yaw is None else Vector((math.cos(yaw), -math.sin(yaw), 0))
    face = Vector((1, 0, 0)) if yaw is None else Vector((0, 0, 1))
    bevel = (cap + face).normalized()
    assert (axis - cap).length < 1e-6
    assert cap.cross(axis).length < 1e-6
    assert math.isclose(face.cross(axis).length, 1, abs_tol=1e-6)
    assert math.isclose(bevel.cross(axis).length, 1 / math.sqrt(2), abs_tol=1e-6)
