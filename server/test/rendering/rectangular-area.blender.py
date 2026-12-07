"""Check direct CPU Cycles transport from the production rectangular fixture."""
import json
from pathlib import Path
import runpy
import statistics
import tempfile

import bpy
from mathutils import Vector


worker = runpy.run_path(str(Path(__file__).resolve().parents[2] / 'scripts/blender-render.py'))
worker['reset_scene']()
scene = bpy.context.scene
scene.render.engine = 'CYCLES'
scene.cycles.device = 'CPU'
scene.cycles.samples = 2048
scene.cycles.seed = 17
scene.cycles.use_adaptive_sampling = False
scene.cycles.use_denoising = False
scene.cycles.max_bounces = 1
scene.world.use_nodes = True
scene.world.node_tree.nodes['Background'].inputs['Strength'].default_value = 0
scene.render.resolution_x = scene.render.resolution_y = 9
scene.render.resolution_percentage = 100
scene.render.image_settings.file_format = 'OPEN_EXR'
scene.render.image_settings.color_depth = '32'

bpy.ops.mesh.primitive_plane_add(size=.2)
receiver = bpy.context.object
material = bpy.data.materials.new('White Lambertian receiver')
material.use_nodes = True
graph = material.node_tree
diffuse = graph.nodes.new('ShaderNodeBsdfDiffuse')
diffuse.inputs['Color'].default_value = (1, 1, 1, 1)
graph.links.new(diffuse.outputs[0], graph.nodes.get('Material Output').inputs['Surface'])
receiver.data.materials.append(material)
camera_data = bpy.data.cameras.new('Meter camera')
camera_data.type = 'ORTHO'
camera_data.ortho_scale = .015
camera = bpy.data.objects.new('Meter camera', camera_data)
scene.collection.objects.link(camera)
scene.camera = camera

up = ((1, 0, 0), (0, 1, 0), (0, 0, 1))
rolled = ((0, 1, 0), (-1, 0, 0), (0, 0, 1))
side = ((0, 1, 0), (0, 0, 1), (1, 0, 0))


def witness(directory, name, dimensions, frame, target, face, output=1, on=True):
    u, v, normal = frame
    fixture = {'x': 0, 'y': 0, 'z': 0, 'power': 3, 'color': '#ffffff', 'on': on,
               'rectangularEmitter': {'widthMm': dimensions[0], 'heightMm': dimensions[1],
                                      'normal': normal, 'widthAxis': u, 'heightAxis': v}}
    worker['add_rectangular_area_light'](fixture, output)
    lamps = [obj for obj in scene.objects if obj.type == 'LIGHT']
    assert len(lamps) == int(on and output > 0)
    if lamps:
        assert lamps[0].data.normalize and abs(lamps[0].data.energy - 3 * output) < 1e-7
    receiver.location = Vector(target)
    direction = Vector(face)
    receiver.rotation_euler = direction.to_track_quat('Z', 'Y').to_euler()
    camera.location = receiver.location + .3 * direction
    camera.rotation_euler = (-direction).to_track_quat('-Z', 'Y').to_euler()
    output_path = str(directory / f'{name}.exr')
    scene.render.filepath = output_path
    bpy.ops.render.render(write_still=True)
    image = bpy.data.images.load(output_path, check_existing=False)
    assert tuple(image.size) == (9, 9) and image.has_data
    value = statistics.mean(list(image.pixels)[::image.channels])
    bpy.data.images.remove(image)
    for lamp in lamps:
        bpy.data.objects.remove(lamp, do_unlink=True)
    return value


with tempfile.TemporaryDirectory(prefix='lamna-area-light-') as directory:
    dest = Path(directory)
    small, wide = (300, 300), (4500, 930.09)
    front = (0, 0, -1)
    compact = witness(dest, 'compact', small, up, (0, 0, 2), front)
    broad = witness(dest, 'broad', wide, up, (0, 0, 2), front)
    far = witness(dest, 'broad-far', wide, up, (0, 0, 20), front)
    offset = witness(dest, 'offset', wide, up, (1.75, -.3, 2), front)
    turned = witness(dest, 'turned', wide, rolled, (1.75, -.3, 2), front)
    sideways = witness(dest, 'sideways', wide, side, (2, 0, 0), (-1, 0, 0))
    rear = witness(dest, 'rear', wide, up, (0, 0, -2), (0, 0, 1))
    dim = witness(dest, 'dim', wide, up, (0, 0, 2), front, output=.25)
    off = witness(dest, 'off', wide, up, (0, 0, 2), front, on=False)

ratios = {'wideAt2m': broad / compact, 'wideAt20m': far / compact,
          'rolledOffAxis': turned / offset, 'sideFacing': sideways / broad, 'dim': dim / broad,
          'rear': rear / compact, 'off': off / compact}
print('AREA_LIGHT_RATIOS', json.dumps(ratios), flush=True)
# Numerical integral of a one-sided Lambertian rectangle at equal total output.
assert abs(ratios['wideAt2m'] - .583061) < .006
assert abs(ratios['wideAt20m'] - .00998734) < .00015
assert abs(ratios['rolledOffAxis'] - .5541) < .006
assert abs(ratios['sideFacing'] - 1) < .01
assert abs(ratios['dim'] - .25) < .003
assert max(ratios['rear'], ratios['off']) < .00001
