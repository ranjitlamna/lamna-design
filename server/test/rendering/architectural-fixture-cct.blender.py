"""Check that visible architectural apertures and the emitters share calibrated chromaticity."""
from math import isclose, pi
from pathlib import Path
import runpy
import bpy
from mathutils import Vector

worker = runpy.run_path(str(Path(__file__).resolve().parents[2] / 'scripts/blender-render.py'))
bpy.ops.wm.read_factory_settings(use_empty=True)
bpy.context.scene.render.engine = 'CYCLES'
weights = Vector((.2126, .7152, .0722))
reference = bpy.data.lights.new('CCT reference', 'POINT')
reference.use_temperature = True

for kelvin in (2650, 4150, 6800):
    reference.temperature = kelvin
    expected = Vector(reference.temperature_color)
    expected /= max(expected)
    base = dict(x=100, y=2400, z=100, power=2, color='#ffddaa', kelvin=kelvin,
                normalizeLuminousOutput=True)
    housing = dict(width=1200, depth=18, height=9, area=True, angle=0,
                   points=[dict(x=0, y=0)], style='under-cabinet-strip')
    worker['add_architectural_light']({**base, 'housing': housing}, {}, 0)
    panel = next(obj for obj in bpy.context.scene.objects if obj.name.startswith('LED diffuser'))
    material = panel.data.materials[0]
    emit = next(node for node in material.node_tree.nodes if node.type == 'EMISSION')
    rgb = Vector(emit.inputs['Color'].default_value[:3])
    area = 1.2 * .96 * .018 * .82
    assert (rgb - expected).length < 1e-6
    assert isclose(emit.inputs['Strength'].default_value * rgb.dot(weights) * pi * area, 2, rel_tol=1e-6)

    spot = dict(width=78, depth=78, height=20, area=False, angle=0,
                points=[dict(x=0, y=0)], style='cob-downlight')
    worker['add_architectural_light']({**base, 'housing': spot}, {}, 0)
    emitter = next(obj for obj in bpy.context.scene.objects if obj.name.startswith('cob-downlight emitter'))
    optic = next(obj for obj in bpy.context.scene.objects if obj.name.startswith('LED optic'))
    color = Vector(emitter.data.color)
    lens = optic.data.materials[0].node_tree.nodes.get('Principled BSDF')
    assert (color - expected).length < 1e-6
    assert (Vector(lens.inputs['Emission Color'].default_value[:3]) - color).length < 1e-6
    assert isclose(emitter.data.energy * color.dot(weights), 2, rel_tol=1e-6)

    for obj in list(bpy.context.scene.objects):
        bpy.data.objects.remove(obj, do_unlink=True)

# A strip along plan Y must pitch across its narrow section without tipping
# the 1.2 m long casing down into the room.
slope = 2 ** -.5
center_z = -(18 + 9) * slope / 2
tilt = -pi / 4
diagonal = dict(housing, angle=pi / 2, tiltedCasing=dict(centerZ=center_z, tilt=tilt),
                profileFace=dict(center=dict(x=-9 * slope / 2, y=0, z=center_z - 9 * slope / 2),
                                 normal=dict(x=-slope, y=0, z=-slope), breadth=18, tilt=tilt))
worker['add_architectural_light']({**base, 'housing': diagonal}, {}, 0)
bpy.context.view_layer.update()
casing = next(obj for obj in bpy.context.scene.objects if obj.name.endswith('housing'))
panel = next(obj for obj in bpy.context.scene.objects if obj.name.startswith('LED diffuser'))
corners = [casing.matrix_world @ Vector(corner) for corner in casing.bound_box]
assert isclose(max(corner.z for corner in corners), base['y'] / 1000, abs_tol=1e-6)
assert max(corner.z for corner in corners) - min(corner.z for corner in corners) < .020
direction = panel.rotation_euler.to_quaternion() @ Vector((0, 0, -1))
assert direction.dot(Vector((-slope, 0, -slope))) > .999999
assert isclose((panel.location - casing.location).dot(direction), .009 / 2 + .0021, abs_tol=1e-6)
