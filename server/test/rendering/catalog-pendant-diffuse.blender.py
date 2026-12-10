"""A visible catalog globe must not add a second diffuse light in Cycles."""
from pathlib import Path
import runpy
from tempfile import TemporaryDirectory

import bpy
from mathutils import Vector

root = Path(__file__).resolve().parents[3]
worker = runpy.run_path(str(root / 'server/scripts/blender-render.py'))
bpy.ops.wm.read_factory_settings(use_empty=True)
scene = bpy.context.scene
scene.render.engine = 'CYCLES'
scene.cycles.device = 'CPU'
scene.cycles.samples = 128
scene.cycles.use_adaptive_sampling = False
scene.cycles.use_denoising = False
scene.render.resolution_x = scene.render.resolution_y = 48
scene.render.image_settings.file_format = 'OPEN_EXR'
scene.render.image_settings.color_depth = '32'
scene.world = bpy.data.worlds.new('Unlit world')
scene.world.use_nodes = True
scene.world.node_tree.nodes['Background'].inputs['Strength'].default_value = 0

item = {
    'id': 'opal',
    'supplier': {
        'catalogId': 'built-in:decor:studio-frosted-dome-pendant',
        'file': str(root / 'web/public/furniture/studio-frosted-dome-pendant.glb'),
        'url': '/furniture/studio-frosted-dome-pendant.glb',
        'size': [285.12, 285.12, 628.32],
        'center': [0, 0, 2020],
        'yaw': 0,
    },
    'lampOptics': {
        'material': 'modern_ceiling_globe', 'color': '#ffbe87',
        'radiusMm': 18.7951104, 'lumens': 360, 'centers': [[0, 2151.1618, 0]],
    },
}
assert worker['import_supplier'](item, 1)
source = next(obj for obj in scene.objects if obj.type == 'LIGHT')
receiver = source.location - Vector((0, 0, 1))
bpy.ops.mesh.primitive_plane_add(size=4, location=receiver)
plane = bpy.context.object
mat = bpy.data.materials.new('Diffuse receiver')
mat.use_nodes = True
nodes = mat.node_tree.nodes
out = nodes.get('Material Output')
diffuse = nodes.new('ShaderNodeBsdfDiffuse')
diffuse.inputs['Color'].default_value = (.5, .5, .5, 1)
mat.node_tree.links.new(diffuse.outputs[0], out.inputs['Surface'])
plane.data.materials.append(mat)
bpy.ops.object.camera_add(location=receiver + Vector((0, 0, .5)))
camera = bpy.context.object
camera.rotation_euler = (0, 0, 0)
camera.data.type = 'ORTHO'
camera.data.ortho_scale = .6
scene.camera = camera


def render_mean(path):
    scene.render.filepath = str(path)
    bpy.ops.render.render(write_still=True)
    image = bpy.data.images.load(str(path))
    pixels = list(image.pixels)
    bpy.data.images.remove(image)
    return sum(pixels[0::4]) / (len(pixels) / 4)


with TemporaryDirectory() as folder:
    source.hide_render = True
    mesh_only = render_mean(Path(folder) / 'mesh-only.exr')
    source.hide_render = False
    combined = render_mean(Path(folder) / 'combined.exr')

assert combined > .001, combined
assert mesh_only < combined * 1e-6, (mesh_only, combined)
print(f'Catalog pendant: diffuse mean {combined:.6f}, globe-only residual {mesh_only:.6f}.')
