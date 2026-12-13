"""Verify emitter area, visible shape, and calibrated dimming through the native builder."""
import math
from pathlib import Path
import runpy
from tempfile import TemporaryDirectory

import bpy
from mathutils import Vector

repo = Path(__file__).resolve().parents[3]
worker = runpy.run_path(str(repo / 'server/scripts/blender-render.py'))
color = '#ffb475'

def build(output, size, enabled=True, diffuse=True):
    bpy.ops.wm.read_factory_settings(use_empty=True)
    worker['build_scene'].__globals__['material_cache'].clear()
    scene = bpy.context.scene
    scene.render.engine = 'CYCLES'
    part = {'shape': 'sphere', 'center': [1200, 1800, 1000], 'size': size, 'yaw': 0,
            'color': color, 'roughness': .4}
    if enabled:
        part['emission'] = 1
        part['lightBulb'] = {'lumens': 300, 'radiusMm': min(size) / 2}
        if diffuse:
            part['lightBulb']['opalDiffuser'] = True
    room = {'walls': [], 'windows': [], 'modules': [], 'lights': [], 'floor': {},
            'furniture': [{'id': 'test-ellipsoid', 'parts': [part]}]}
    worker['build_scene']({'rooms': [room], 'lighting': {'fixtureOutputPercent': output}})
    obj = next(obj for obj in scene.objects if obj.name.startswith('Furniture-test-ellipsoid') and obj.type == 'MESH')
    return scene, obj

def assert_surface(output, size):
    scene, diffuser = build(output, size)
    assert not any(obj.type == 'LIGHT' for obj in scene.objects)
    assert diffuser.visible_camera and diffuser.visible_glossy and diffuser.visible_transmission
    assert diffuser.visible_shadow and diffuser.visible_diffuse
    material = diffuser.data.materials[0]
    assert material.cycles.emission_sampling == 'FRONT'
    bsdf = material.node_tree.nodes['Principled BSDF']
    flux = bsdf.inputs['Emission Strength'].default_value
    bpy.context.view_layer.update()
    area = worker['emitting_mesh_area'](diffuser.data, diffuser.matrix_world.to_3x3())
    rgb = bsdf.inputs['Emission Color'].default_value[:3]
    luminance = sum(c * w for c, w in zip(rgb, (.2126, .7152, .0722)))
    assert math.isclose(flux * math.pi * area * luminance, output / 100, rel_tol=2e-6)
    assert math.isclose(diffuser['lamna_white_balance_weight'], output / 100)
    return flux, area

full, area = assert_surface(100, [142.5, 219.6, 85.68])
dimmed, _ = assert_surface(40, [142.5, 219.6, 85.68])
larger, larger_area = assert_surface(100, [285, 439.2, 171.36])
assert math.isclose(dimmed / full, .4, rel_tol=2e-6)
assert math.isclose(larger / full, .25, rel_tol=2e-6)
assert math.isclose(larger_area / area, 4, rel_tol=2e-6)
for output, enabled, diffuse, lights in [(0, True, True, 0), (100, False, True, 0), (100, True, False, 1)]:
    scene, obj = build(output, [142.5, 219.6, 85.68], enabled, diffuse)
    assert sum(light.type == 'LIGHT' for light in scene.objects) == lights
    if not lights:
        assert obj.data.materials[0].node_tree.nodes['Principled BSDF'].inputs['Emission Strength'].default_value == 0
print('Verified single emitter, shape visibility, resize and dimmer flux, off state and analytic control')



def meter(aperture, receiver, diffuse, folder):
    scene, diffuser = build(100, aperture, diffuse=diffuse)
    bpy.context.view_layer.update()
    for obj in scene.objects:
        if obj.name == 'Floor':
            obj.hide_render = True
    scene.render.resolution_x = scene.render.resolution_y = 24
    scene.render.resolution_percentage = 100
    scene.cycles.samples = 96
    scene.cycles.use_adaptive_sampling = False
    scene.cycles.use_denoising = False
    scene.world = bpy.data.worlds.new('Dark measuring chamber')
    scene.world.use_nodes = True
    scene.world.node_tree.nodes['Background'].inputs['Strength'].default_value = 0
    center = diffuser.matrix_world.translation
    local = Vector(receiver)
    bpy.ops.mesh.primitive_plane_add(size=.12, location=center + local)
    plane = bpy.context.object
    plane.rotation_euler = (-local).to_track_quat('Z', 'Y').to_euler()
    mat = bpy.data.materials.new('50 percent diffuse receiver')
    mat.use_nodes = True
    nodes, links = mat.node_tree.nodes, mat.node_tree.links
    shader = nodes.new('ShaderNodeBsdfDiffuse')
    shader.inputs['Color'].default_value = (.5, .5, .5, 1)
    links.new(shader.outputs[0], nodes.get('Material Output').inputs['Surface'])
    plane.data.materials.append(mat)
    bpy.ops.object.camera_add(location=center + local * .75)
    camera = bpy.context.object
    camera.rotation_euler = local.to_track_quat('-Z', 'Y').to_euler()
    camera.data.type = 'ORTHO'
    camera.data.ortho_scale = .08
    scene.camera = camera
    scene.render.image_settings.file_format = 'OPEN_EXR'
    scene.render.image_settings.color_depth = '32'
    name = f'{receiver[0]}-{receiver[1]}-{receiver[2]}-{"shape" if diffuse else "point"}.exr'
    scene.render.filepath = str(folder / name)
    bpy.ops.render.render(write_still=True)
    image = bpy.data.images.load(scene.render.filepath)
    pixels = list(image.pixels)
    return sum(pixels[0::4]) / (len(pixels) / 4)

aperture = [142.5, 219.6, 85.68]
measurements = {}
with TemporaryDirectory() as directory:
    for axis, position in [('front', (0, 2, 0)), ('vertical', (0, 0, 2))]:
        shape = meter(aperture, position, True, Path(directory))
        point = meter(aperture, position, False, Path(directory))
        measurements[axis] = {'surface': shape, 'point': point, 'ratio': shape / point}
assert abs(measurements['front']['ratio'] - 1.444) < .09, measurements
assert abs(measurements['vertical']['ratio'] - .563) < .05, measurements
print(measurements)
