"""Check how the visible night plate and lighting environment respond to room EV."""
import math
from pathlib import Path
import runpy
import tempfile

import bpy

worker = runpy.run_path(str(Path(__file__).resolve().parents[2] / 'scripts/blender-render.py'))
bpy.context.scene.render.engine = 'CYCLES'


def strengths(exposure, **mode):
    worker['configure_world']({'rooms': [], 'lighting': {
        'timeOfDay': 'night', 'hdri': 'night.hdr', 'hdriStrength': .03,
        'backdropHdri': 'night.hdr', 'backdropExposure': -.5,
        'exposure': exposure, **mode,
    }})
    nodes = bpy.context.scene.world.node_tree.nodes
    output = next(node for node in nodes if node.type == 'OUTPUT_WORLD')
    mix = output.inputs['Surface'].links[0].from_node
    sky, plate = (mix.inputs[i].links[0].from_node.inputs['Strength'].default_value for i in (1, 2))
    assert math.isclose(sky, .03, abs_tol=1e-6)
    assert bpy.context.scene.view_settings.exposure == exposure
    return plate


assert math.isclose(strengths(3), 2 ** -.5, abs_tol=1e-6)
assert math.isclose(strengths(3, independentBackdropExposure=True), 2 ** -3.5, abs_tol=1e-6)
assert math.isclose(strengths(-1, independentBackdropExposure=True), 2 ** .5, abs_tol=1e-6)
assert math.isclose(strengths(3, independentBackdropExposure=True, autoExposure=True), 2 ** -.5, abs_tol=1e-6)
print('Verified fixed, relative and auto room exposure paths without changing world illumination.')

# A uniform .34 scene should preserve the user's +2 EV offset. The temporary
# meter must also leave the final image size, samples and colour output intact.
scene = bpy.context.scene
bpy.ops.object.select_all(action='SELECT')
bpy.ops.object.delete()
bpy.ops.object.camera_add()
scene.camera = bpy.context.object
nodes = scene.world.node_tree.nodes
nodes.clear()
output = nodes.new('ShaderNodeOutputWorld')
fill = nodes.new('ShaderNodeBackground')
fill.inputs['Color'].default_value = (.34, .34, .34, 1)
scene.world.node_tree.links.new(fill.outputs[0], output.inputs['Surface'])
scene.render.resolution_x, scene.render.resolution_y = 1280, 720
scene.render.resolution_percentage = 100
scene.render.image_settings.file_format, scene.render.image_settings.color_mode = 'PNG', 'RGBA'
scene.render.image_settings.color_depth = '8'
scene.render.use_compositing = True
scene.cycles.samples, scene.cycles.use_adaptive_sampling = 12, True
scene.view_settings.exposure = 2
with tempfile.TemporaryDirectory() as folder:
    measured = worker['pre_meter_backdrop_exposure'](scene, str(Path(folder) / 'unused.png'), False)
    assert math.isclose(measured, 2, abs_tol=.02), measured
    assert not list(Path(folder).iterdir())
assert scene.view_settings.exposure == 2
assert scene.render.resolution_percentage == 100 and scene.render.use_compositing
assert (scene.cycles.samples, scene.cycles.use_adaptive_sampling) == (12, True)
assert (scene.render.image_settings.file_format, scene.render.image_settings.color_mode, scene.render.image_settings.color_depth) == ('PNG', 'RGBA', '8')
print('Verified pre-metered exposure, temporary file cleanup and preserved final settings.')
