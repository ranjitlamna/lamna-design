"""Measure the relative transmittance of sheer and linen pores in Cycles shadow rays."""
from math import cos, radians, sin
from pathlib import Path
from tempfile import TemporaryDirectory
import runpy

import bpy
from mathutils import Vector

native = runpy.run_path(str(Path(__file__).resolve().parents[2] / 'scripts/blender-render.py'))
bpy.ops.wm.read_factory_settings(use_empty=True)
scene = bpy.context.scene
scene.world = bpy.data.worlds.new('Unlit environment')
scene.world.use_nodes = True
scene.world.node_tree.nodes.get('Background').inputs['Strength'].default_value = 0
scene.render.engine = 'CYCLES'
scene.cycles.samples = 96
scene.cycles.max_bounces = 1
scene.cycles.use_denoising = False
scene.render.resolution_x = scene.render.resolution_y = 48
scene.render.resolution_percentage = 100
scene.render.image_settings.file_format = 'OPEN_EXR'

bpy.ops.object.camera_add(location=(0, 0, 3))
scene.camera = bpy.context.object
scene.camera.rotation_euler = (0, 0, 0)
scene.camera.data.type = 'ORTHO'
scene.camera.data.ortho_scale = .3
bpy.ops.mesh.primitive_plane_add(size=4)
bpy.ops.mesh.primitive_plane_add(size=10, location=(0, 0, .2))
cloth = bpy.context.object
cloth.visible_camera = False

# Isolate direct pore transmission from the diffuse component of the yarn.
material = bpy.data.materials.new('Sheer pore test')
material.use_nodes = True
cloth.data.materials.append(material)
nodes, links = material.node_tree.nodes, material.node_tree.links
clear = nodes.new('ShaderNodeBsdfTransparent')
absorbing = nodes.new('ShaderNodeBsdfDiffuse')
absorbing.inputs['Color'].default_value = (0, 0, 0, 1)
blend = nodes.new('ShaderNodeMixShader')
links.new(absorbing.outputs[0], blend.inputs[1])
links.new(clear.outputs[0], blend.inputs[2])
links.new(blend.outputs[0], nodes.get('Material Output').inputs['Surface'])

bpy.ops.object.light_add(type='SUN')
sun = bpy.context.object
sun.data.energy = 3
sun.data.angle = 0

with TemporaryDirectory() as folder:
    open_area = nodes.new('ShaderNodeValue')
    pore = native['fabric_pore_visibility'](nodes, links, open_area.outputs[0])
    links.new(pore, blend.inputs[0])
    for area, samples in ((.28, ((0, 1), (60, .40765), (80, 0))),
                          (.09, ((0, 1), (60, .06455))),
                          (.055, ((0, 1), (45, .252), (60, 0)))):
        open_area.outputs[0].default_value = area
        for degrees, expected in samples:
            angle = radians(degrees)
            direction = Vector((sin(angle), 0, cos(angle)))
            sun.rotation_euler = (-direction).to_track_quat('-Z', 'Y').to_euler()
            measurements = []
            for covered in (False, True):
                cloth.hide_render = not covered
                scene.render.filepath = str(Path(folder) / f'{degrees}-{covered}.exr')
                bpy.ops.render.render(write_still=True)
                image = bpy.data.images.load(scene.render.filepath)
                measurements.append(sum(image.pixels[:][0::4]))
                bpy.data.images.remove(image)
            ratio = measurements[1] / measurements[0]
            assert abs(ratio - expected) < .02, (degrees, ratio, expected)

print('Sheer and linen pores follow the expected shadow response.')
