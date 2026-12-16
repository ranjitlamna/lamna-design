"""Check direct Cycles illumination through the catalogue balustrade glass."""
from math import cos, radians, sin, sqrt
from pathlib import Path
from runpy import run_path
from tempfile import TemporaryDirectory

import bpy
from mathutils import Vector
import numpy as np

repo = Path(__file__).resolve().parents[3]
worker = run_path(str(repo / 'server/scripts/blender-render.py'))
worker['reset_scene']()
scene = bpy.context.scene
scene.render.engine = 'CYCLES'
scene.cycles.device = 'CPU'
scene.cycles.samples = 64
scene.cycles.use_adaptive_sampling = False
scene.cycles.use_denoising = False
scene.cycles.diffuse_bounces = 0
scene.cycles.glossy_bounces = 0
scene.cycles.caustics_reflective = False
scene.cycles.caustics_refractive = False
scene.render.resolution_x = 240
scene.render.resolution_y = 90
scene.render.resolution_percentage = 100
scene.render.image_settings.file_format = 'OPEN_EXR'
scene.render.image_settings.color_depth = '32'
scene.world = bpy.data.worlds.new('Dark coupon world')
scene.world.use_nodes = True
scene.world.node_tree.nodes.get('Background').inputs['Strength'].default_value = 0

asset = repo / 'web/public/furniture/studio-courtyard-balustrade.glb'
assert worker['import_supplier']({'id': 'balustrade-test', 'supplier': {
    'file': str(asset),
    'catalogId': 'built-in:decor:studio-courtyard-balustrade',
    'url': '/furniture/studio-courtyard-balustrade.glb',
    'variant': 'Matte charcoal powder coat',
    'size': [2385, 85, 1072],
    'center': [0, 0, 0],
    'yaw': 0,
}})
glass = bpy.data.materials['Clear glass']
principled = glass.node_tree.nodes.get('Principled BSDF')
ior = principled.inputs['IOR'].default_value
tint = tuple(principled.inputs['Base Color'].default_value[:3])
for obj in list(scene.objects):
    bpy.data.objects.remove(obj, do_unlink=True)

bpy.ops.object.camera_add(location=(0, 0, 6))
scene.camera = bpy.context.object
scene.camera.data.type = 'ORTHO'
scene.camera.data.ortho_scale = 4.8

matte = bpy.data.materials.new('Matte receiver and opaque control')
matte.use_nodes = True
tree = matte.node_tree
diffuse = tree.nodes.new('ShaderNodeBsdfDiffuse')
diffuse.inputs['Color'].default_value = (.6, .6, .6, 1)
tree.links.new(diffuse.outputs[0], tree.nodes.get('Material Output').inputs['Surface'])
bpy.ops.mesh.primitive_plane_add(size=20)
bpy.context.object.data.materials.append(matte)
for x, material in ((0, glass), (1.6, matte)):
    bpy.ops.mesh.primitive_cube_add(size=1, location=(x, 0, .5))
    pane = bpy.context.object
    pane.dimensions = (1.14, 2.4, .01)
    pane.visible_camera = False
    pane.data.materials.append(material)
bpy.ops.object.light_add(type='SUN')
sun = bpy.context.object
sun.data.energy = 1
sun.data.angle = 0

with TemporaryDirectory() as folder:
    for angle in (0, 42):
        cosine = cos(radians(angle))
        direction = Vector((0, sin(radians(angle)), cosine))
        sun.rotation_euler = (-direction).to_track_quat('-Z', 'Y').to_euler()
        scene.render.filepath = str(Path(folder) / f'{angle}.exr')
        bpy.ops.render.render(write_still=True)
        image = bpy.data.images.load(scene.render.filepath, check_existing=False)
        pixels = np.empty(len(image.pixels), dtype=np.float32)
        image.pixels.foreach_get(pixels)
        frame = pixels.reshape(90, 240, image.channels)[..., :3]
        bpy.data.images.remove(image)
        reference, through_glass, through_frame = [
            frame[36:54, x-8:x+8].mean(axis=(0, 1)) for x in (40, 120, 200)
        ]
        assert np.all(reference > .02)
        inside_cosine = sqrt(1 - (1 - cosine**2) / ior**2)
        interface = worker['dielectric_interface_reflectance'](cosine, ior)
        expected = [sum(worker['pane_transmittance'](r, c ** (1 / inside_cosine)) for r in interface) / 2
                    for c in tint]
        assert np.allclose(through_glass / reference, expected, atol=.02), (angle, through_glass / reference)
        assert np.max(through_frame / reference) < .005
