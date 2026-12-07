"""Exercise softbox reflection strength inside Blender without rendering frames."""
from pathlib import Path
import runpy

import bpy


native = runpy.run_path(str(Path(__file__).resolve().parents[2] / 'scripts/blender-render.py'))
apply_strength = native['apply_softbox_reflection_strength']


def softbox():
    bpy.ops.object.light_add(type='AREA', location=(2, -1, .5))
    lamp = bpy.context.object
    lamp.data.energy = 2
    lamp.data.shape = 'RECTANGLE'
    lamp.data.size = .55
    lamp.data.size_y = .18
    lamp.visible_glossy = True
    lamp.visible_camera = False
    return lamp


legacy = softbox()
count = len(bpy.context.scene.objects)
apply_strength(legacy, {'reflections': True}, True)
assert len(bpy.context.scene.objects) == count and legacy.data.energy == 2 and legacy.visible_glossy

apply_strength(legacy, {'reflections': True, 'reflectionPercent': 35}, True)
diffuse = bpy.context.scene.objects['Presentation softbox diffuse portion']
assert legacy.visible_glossy and not diffuse.visible_glossy and not diffuse.visible_camera
assert abs(legacy.data.energy - .7) < 1e-6 and abs(diffuse.data.energy - 1.3) < 1e-6
assert diffuse.data.shape == legacy.data.shape and diffuse.location == legacy.location
assert diffuse.data.size == legacy.data.size and diffuse.data.size_y == legacy.data.size_y

zero = softbox()
count = len(bpy.context.scene.objects)
apply_strength(zero, {'reflections': True, 'reflectionPercent': 0}, True)
assert len(bpy.context.scene.objects) == count and zero.data.energy == 2 and not zero.visible_glossy

eevee = softbox()
count = len(bpy.context.scene.objects)
apply_strength(eevee, {'reflections': True, 'reflectionPercent': 35}, False)
assert len(bpy.context.scene.objects) == count and eevee.data.energy == 2
assert abs(eevee.data.specular_factor - .35) < 1e-6
