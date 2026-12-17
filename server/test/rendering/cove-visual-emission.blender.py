"""The exposed cove's visual surface must not double-light diffuse paths."""
from math import pi, tan
from mathutils import Vector
from pathlib import Path
from runpy import run_path
from tempfile import TemporaryDirectory

import bpy
import numpy as np

worker = run_path(str(Path(__file__).resolve().parents[2] / 'scripts/blender-render.py'))
bpy.ops.wm.read_factory_settings(use_empty=True)
scene = bpy.context.scene
scene.render.engine = 'CYCLES'
scene.cycles.device = 'CPU'
scene.cycles.samples = 256
scene.cycles.use_adaptive_sampling = False
scene.cycles.use_denoising = False
scene.cycles.diffuse_bounces = 2
scene.cycles.glossy_bounces = 2
scene.render.resolution_x = 48
scene.render.resolution_y = 48
scene.render.resolution_percentage = 100
scene.render.image_settings.file_format = 'OPEN_EXR'
scene.render.image_settings.color_depth = '32'
scene.world = bpy.data.worlds.new('Dark coupon world')
scene.world.use_nodes = True
scene.world.node_tree.nodes.get('Background').inputs['Strength'].default_value = 0

bpy.ops.object.camera_add(location=(0, 0, 3))
scene.camera = bpy.context.object
scene.camera.data.type = 'ORTHO'
scene.camera.data.ortho_scale = .55


def plane(name, location, extent, vertical=False, shader_type=None):
    rotation = (0, pi/2, 0) if vertical else (0, 0, 0)
    bpy.ops.mesh.primitive_plane_add(size=2, location=location, rotation=rotation)
    obj = bpy.context.object
    obj.name = name
    obj.scale = (*extent, 1)
    if shader_type:
        material = bpy.data.materials.new(name)
        material.use_nodes = True
        tree = material.node_tree
        node = tree.nodes.new(shader_type)
        node.inputs['Color'].default_value = (1, 1, 1, 1)
        if shader_type == 'ShaderNodeBsdfGlossy':
            node.inputs['Roughness'].default_value = 0
        tree.links.new(node.outputs[0], tree.nodes.get('Material Output').inputs['Surface'])
        obj.data.materials.append(material)
    return obj


edge = dict(x=0, y=0, angle=0, length=2000)
lamp = dict(id='cove-test', power=1, color='#ffffff', beamDeg=120, normalizeLuminousOutput=True)
cove = worker['add_cove_aperture'](edge, 0, .02, '#ffffff', lamp, 1)
for obj in list(scene.objects):
    if obj.type == 'LIGHT':
        bpy.data.objects.remove(obj, do_unlink=True)
emission = cove.node_tree.nodes.get('Principled BSDF').inputs['Emission Strength']
emission.links[0].from_node.inputs[1].default_value = 1

emitter = plane('Visual diffuser', (0, 0, -.1), (.8, .48))
emitter.data.materials.append(cove)
sheet = plane('Diffuse transmission sheet', (0, 0, .15), (.55, .45),
              shader_type='ShaderNodeBsdfTranslucent')


def mean_radiance(path):
    scene.render.filepath = str(path)
    bpy.ops.render.render(write_still=True)
    image = bpy.data.images.load(str(path), check_existing=False)
    samples = np.empty(len(image.pixels), dtype=np.float32)
    image.pixels.foreach_get(samples)
    patch = samples.reshape(48, 48, image.channels)[10:38, 10:38, :3]
    mean = float(patch.mean())
    bpy.data.images.remove(image)
    return mean


with TemporaryDirectory() as folder_name:
    folder = Path(folder_name)
    transmitted = mean_radiance(folder / 'diffuse-transmission.exr')
    sheet.hide_render = True
    clear = plane('Clear transmission sheet', (0, 0, .15), (.55, .45),
                  shader_type='ShaderNodeBsdfTransparent')
    through_clear = mean_radiance(folder / 'clear-transmission.exr')
    clear.hide_render = True
    direct = mean_radiance(folder / 'direct-view.exr')
    camera_position = scene.camera.location.copy()
    camera_rotation = scene.camera.rotation_euler.copy()
    scene.camera.location = (.9, 0, .15)
    view_target = Vector((0, 0, -.1))
    scene.camera.rotation_euler = (view_target - scene.camera.location).to_track_quat('-Z', 'Y').to_euler()
    grazing = mean_radiance(folder / 'outside-spread.exr')
    scene.camera.location = camera_position
    scene.camera.rotation_euler = camera_rotation
    emitter.hide_render = True
    plane('Matte receiver', (0, 0, 0), (.48, .48), shader_type='ShaderNodeBsdfDiffuse')
    plane('Mirror', (1, 0, .68), (.66, .65), vertical=True, shader_type='ShaderNodeBsdfGlossy')
    reflected_emitter = plane('Reflected diffuser', (.18, 0, 1.19), (.48, .6), vertical=True)
    reflected_emitter.data.materials.append(cove)
    reflected_emitter.visible_camera = False
    reflected_emitter.visible_diffuse = False
    returned = mean_radiance(folder / 'reflection-after-diffuse.exr')

    for obj in scene.objects:
        if obj.type == 'MESH':
            obj.hide_render = True
    plane('Specular receiver', (0, 0, 0), (.5, .5), shader_type='ShaderNodeBsdfGlossy')
    optical_diffuser = plane('Angular diffuser', (.6, 0, 1), (.48, .48))
    optical_diffuser.rotation_euler = (pi, 0, 0)
    optical_diffuser.data.materials.append(cove)
    optical_diffuser.visible_camera = False
    scene.camera.location = (-.96, 0, 1.6)
    scene.camera.rotation_euler = (-scene.camera.location).to_track_quat('-Z', 'Y').to_euler()
    specular = mean_radiance(folder / 'angular-mirror.exr')

half_spread = pi / 3
on_axis_gain = tan(half_spread) / (tan(half_spread) - half_spread)
assert abs(direct - on_axis_gain) < .01, direct
assert grazing < 1e-5, grazing
assert abs(through_clear - direct) < .01, through_clear
assert transmitted < 1e-5, transmitted
assert returned < 1e-5, returned
mirror_gain = (tan(half_spread) - .6) / (tan(half_spread) - half_spread)
assert abs(specular - mirror_gain) < .01, specular
