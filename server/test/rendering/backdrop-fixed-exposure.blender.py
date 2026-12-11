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

for exposure in (-1, 3):
    camera_strength, _ = worker['configure_world']({'lighting': {
        'timeOfDay': 'noon', 'hdri': 'courtyard.hdr', 'hdriStrength': .4,
        'backdropHdri': 'park.hdr', 'backdropExposure': -.5,
        'exposure': exposure, 'independentBackdropExposure': True, 'backdropReflections': True,
    }})
    nodes = bpy.context.scene.world.node_tree.nodes
    reflection = next(node for node in nodes if node.label == 'Exterior backdrop in reflections')
    assert math.isclose(camera_strength.default_value, 2 ** (-.5 - exposure), rel_tol=1e-6)
    assert math.isclose(reflection.inputs['Strength'].default_value, 2 ** -.5, rel_tol=1e-6)
    world_output = next(node for node in nodes if node.type == 'OUTPUT_WORLD')
    camera_mix = world_output.inputs['Surface'].links[0].from_node
    reflection_mix = camera_mix.inputs[1].links[0].from_node
    assert reflection_mix.inputs[2].links[0].from_node == reflection
    assert reflection_mix.inputs[1].links[0].from_node.inputs['Strength'].default_value == +        nodes.get('Background').inputs['Strength'].default_value
print('Verified the reflection branch uses scene radiance with a fixed camera plate.')

for plate_ev, reflected_ev in ((2.5, 0), (-2, 0), (2.5, -1.5)):
    camera_strength, _ = worker['configure_world']({'lighting': {
        'timeOfDay': 'noon', 'hdri': 'courtyard.hdr', 'hdriStrength': .4,
        'backdropHdri': 'park.hdr', 'backdropExposure': plate_ev,
        'exposure': 3, 'independentBackdropExposure': True, 'backdropReflections': True,
        'backdropReflectionExposure': reflected_ev,
    }})
    nodes = bpy.context.scene.world.node_tree.nodes
    reflection = next(node for node in nodes if node.label == 'Exterior backdrop in reflections')
    assert math.isclose(camera_strength.default_value, 2 ** (plate_ev - 3), rel_tol=1e-6)
    assert math.isclose(reflection.inputs['Strength'].default_value, 2 ** reflected_ev, rel_tol=1e-6)
print('Verified independent camera and reflected backdrop exposures, including an explicit zero EV.')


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
    measured, compensation = worker['pre_meter_backdrop_exposure'](scene, str(Path(folder) / 'unused.png'), False)
    assert compensation == 0
    assert math.isclose(measured, 2, abs_tol=.02), measured
    assert not list(Path(folder).iterdir())
assert scene.view_settings.exposure == 2
assert scene.render.resolution_percentage == 100 and scene.render.use_compositing
assert (scene.cycles.samples, scene.cycles.use_adaptive_sampling) == (12, True)
assert (scene.render.image_settings.file_format, scene.render.image_settings.color_mode, scene.render.image_settings.color_depth) == ('PNG', 'RGBA', '8')
print('Verified pre-metered exposure, temporary file cleanup and preserved final settings.')

compensate = worker['backdrop_highlight_compensation']
def backdrop(u, _v):
    return u >= .5

pixels = [value for _ in range(16) for value in ([50.] * 24 + [.35] * 24)]
assert compensate(pixels, 16, 16, 3, backdrop, 1) == 0
assert math.isclose(compensate(pixels, 16, 16, 3, backdrop, 4), -2)
assert compensate(pixels, 16, 16, 3, backdrop, 10) == -4
assert compensate(pixels, 16, 16, 3, lambda u, v: False, 10) == 0

lighting = {
    'timeOfDay': 'noon', 'hdri': 'park.hdr', 'backdropHdri': 'park.hdr',
    'protectBackdropHighlights': True, 'backdropHighlightMode': 'rolloff',
}
strength, shoulder = worker['configure_world']({'rooms': [], 'lighting': lighting})
assert strength is not None and shoulder is not None
_, fixed_shoulder = worker['configure_world']({'rooms': [], 'lighting': {
    **lighting, 'independentBackdropExposure': True,
}})
assert fixed_shoulder is not None

nodes = scene.world.node_tree.nodes
links = scene.world.node_tree.links
nodes.clear()
output = nodes.new('ShaderNodeOutputWorld')
plate = nodes.new('ShaderNodeBackground')
color = nodes.new('ShaderNodeRGB')
protected, settings = worker['backdrop_shoulder'](nodes, links, color.outputs[0])
worker['calibrate_backdrop_shoulder'](settings, 1, -2)
links.new(protected, plate.inputs['Color'])
links.new(plate.outputs[0], output.inputs['Surface'])
scene.view_settings.exposure = 0
scene.view_settings.use_white_balance = False
scene.render.resolution_x = scene.render.resolution_y = 16
scene.render.image_settings.file_format = 'OPEN_EXR'
scene.render.use_compositing = False
scene.cycles.samples = 1

with tempfile.TemporaryDirectory() as folder:
    def sample(rgb, observed):
        color.outputs[0].default_value = (*rgb, 1)
        links.new(observed, plate.inputs['Color'])
        path = str(Path(folder) / 'linear.exr')
        worker['render_native_frame'](scene, raw_output=path)
        image = bpy.data.images.load(path, check_existing=False)
        try:
            return tuple(image.pixels[:3])
        finally:
            bpy.data.images.remove(image)

    source = color.outputs[0]
    low = (.15, .35, .52)
    for actual, expected in zip(sample(low, protected), sample(low, source)):
        assert math.isclose(actual, expected, abs_tol=.002), (actual, expected)
    for actual, expected in zip(sample((5.6, 5.6, 5.6), protected), sample((1.4, 1.4, 1.4), source)):
        assert math.isclose(actual, expected, abs_tol=.004), (actual, expected)
    bright = (8., 4., 2.)
    attenuation = [a / b for a, b in zip(sample(bright, protected), sample(bright, source))]
    assert all(0 < value < 1 for value in attenuation), attenuation
    assert max(attenuation) - min(attenuation) < .002, attenuation
print('Verified that backdrop highlight compression preserves shadow values and highlight RGB ratios.')
