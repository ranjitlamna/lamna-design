"""Check native clear and tinted cabinet panes against optical transmission."""
import runpy
import tempfile
from pathlib import Path

import bpy
import numpy as np

native = runpy.run_path(str(Path(__file__).resolve().parents[2] / 'scripts/blender-render.py'))
weight = native['parallel_pane_shadow_weight']
reflectance = native['dielectric_interface_reflectance']
assert weight(0, 1.5) == 0
for cosine in (.1, .5, 1):
    expected = sum((1-r) / (1+r) for r in reflectance(cosine, 1.5)) / 2
    assert np.isclose(weight(cosine, 1.5)**2, expected)
    assert weight(cosine, 1.5, .5) <= weight(cosine, 1.5)
# For 50% one-way bulk transmission, count reflected trips through the glass.
assert np.isclose(weight(1, 1.5, .5)**2, (.96**2 * .5) / (1 - (.04 * .5)**2))
bpy.ops.wm.read_factory_settings(use_empty=True)
scene = bpy.context.scene
scene.render.engine = 'CYCLES'
clear_pane = native['cabinet_glazing']()
shadow_curve = next(node.color_ramp for node in clear_pane.node_tree.nodes
                    if node.label == 'Clear glass direct transmission per face')
for cosine in (.0025, .025, .05, .5, 1):
    measured = shadow_curve.evaluate(cosine)[0] ** 2
    assert abs(measured - weight(cosine, 1.5) ** 2) < .004, (cosine, measured)
for tint_hex in ('#ecdec7', '#dbdee2'):
    tint = native['hex_to_rgba'](tint_hex)[:3]
    for thickness in (5, 10):
        pane = native['cabinet_glazing'](tint=tint_hex, thickness_mm=thickness)
        curve = next(node.color_ramp for node in pane.node_tree.nodes
                     if node.label == 'Tinted glass direct transmission per face')
        assert len(curve.elements) == 32
        for cosine in (.004, .009, .0175, .0275, .039, .07, .5, 1):
            refracted = np.sqrt(1 - (1 - cosine**2) / 1.5**2)
            expected = [weight(cosine, 1.5, channel ** (thickness / (5 * refracted)))**2 for channel in tint]
            measured = np.asarray(curve.evaluate(cosine)[:3])**2
            assert np.allclose(measured, expected, atol=.002), (tint_hex, thickness, cosine, measured, expected)
scene.cycles.samples = 96
scene.cycles.max_bounces = 12
scene.render.resolution_x = 192
scene.render.resolution_y = 48
scene.render.resolution_percentage = 100
scene.render.image_settings.file_format = 'OPEN_EXR'
scene.render.image_settings.color_mode = 'RGB'
scene.render.image_settings.color_depth = '32'

bpy.ops.object.camera_add(location=(0, 0, 4))
scene.camera = bpy.context.object
scene.camera.data.type = 'ORTHO'
scene.camera.data.ortho_scale = 4

bpy.ops.mesh.primitive_plane_add(size=8, location=(0, 0, -1))
target = bpy.data.materials.new('White test target')
target.use_nodes = True
emission = target.node_tree.nodes.new('ShaderNodeEmission')
target.node_tree.links.new(emission.outputs[0], target.node_tree.nodes.get('Material Output').inputs['Surface'])
bpy.context.object.data.materials.append(target)

glass = native['cabinet_glazing']
clear = glass()
clear_surface = clear.node_tree.nodes.get('Principled BSDF')
polished = glass(roughness=.005)
assert polished != clear
assert glass(roughness=.005) == polished
assert np.isclose(polished.node_tree.nodes.get('Principled BSDF').inputs['Roughness'].default_value, .005)
assert np.isclose(clear_surface.inputs['Roughness'].default_value, .055)
clear_color = np.array(clear_surface.inputs['Base Color'].default_value[:3])
assert not clear.node_tree.nodes.get('Material Output').inputs['Volume'].is_linked
coated = glass(coating='anti-reflective')
coated_surface = coated.node_tree.nodes.get('Principled BSDF')
assert coated != clear
assert coated_surface.inputs['IOR'].default_value == clear_surface.inputs['IOR'].default_value
assert np.isclose(coated_surface.inputs['Thin Film Thickness'].default_value, native['CABINET_AR_FILM_NM'])
assert glass(parallel=False, coating='anti-reflective') == glass(parallel=False)
low_reflection = glass(coating='low-reflection')
low_surface = low_reflection.node_tree.nodes.get('Principled BSDF')
assert low_reflection not in (clear, coated)
assert low_surface.inputs['IOR'].default_value == clear_surface.inputs['IOR'].default_value
assert np.isclose(low_surface.inputs['Thin Film IOR'].default_value, 1.38)
assert np.isclose(low_surface.inputs['Thin Film Thickness'].default_value, 550 / (4 * 1.38))
assert glass(parallel=False, coating='low-reflection') == glass(parallel=False)
assert glass(etched=True, coating='low-reflection') == glass(etched=True)
reflective = glass(coating='reflective')
reflective_surface = reflective.node_tree.nodes.get('Principled BSDF')
assert reflective not in (clear, coated, low_reflection)
assert reflective_surface.inputs['IOR'].default_value == clear_surface.inputs['IOR'].default_value
assert np.isclose(reflective_surface.inputs['Thin Film IOR'].default_value, 1.68)
assert np.isclose(reflective_surface.inputs['Thin Film Thickness'].default_value, 550 / (4 * 1.68))
assert glass(parallel=False, coating='reflective') == glass(parallel=False)
assert glass(etched=True, coating='reflective') == glass(etched=True)

def direct_green(material, ramp_label, incidence=1):
    ramp = next(node.color_ramp for node in material.node_tree.nodes if node.label == ramp_label)
    return ramp.evaluate(incidence)[1] ** 2

clear_green = direct_green(clear, 'Clear glass direct transmission per face')
coated_green = direct_green(coated, 'Coated glass direct transmission per face')
low_green = direct_green(low_reflection, 'Coated glass direct transmission per face')
assert clear_green < low_green < coated_green
assert np.isclose(low_green, .966, atol=.003)
reflective_green = direct_green(reflective, 'Coated glass direct transmission per face')
assert reflective_green < clear_green
assert np.isclose(reflective_green, .839, atol=.003)

# Held-out optical measurements use a clear 5 mm pane with separate unit rear radiance.
for material, incidence, transmission in (
    (coated, .0175, .06192),
    (low_reflection, .03, .09312),
    (reflective, .0425, .11436),
    (low_reflection, .2, .53373),
):
    assert np.isclose(direct_green(material, 'Coated glass direct transmission per face', incidence),
                      transmission, atol=.002)
slabs = []
for x, thickness in ((-1.35, .005), (-.45, .005), (.45, .010), (1.35, .015)):
    bpy.ops.mesh.primitive_cube_add(size=1, location=(x, 0, 0))
    slab = bpy.context.object
    slab.dimensions = (.78, .8, thickness)
    bpy.ops.object.transform_apply(location=False, rotation=False, scale=True)
    slab.data.materials.append(clear)
    slabs.append(slab)

with tempfile.TemporaryDirectory() as folder:
    for color in ('#ecdec7', '#dbdee2'):
        for slab in slabs[1:]:
            slab.data.materials[0] = glass(tint=color)
        scene.render.filepath = str(Path(folder) / (color[1:] + '.exr'))
        bpy.ops.render.render(write_still=True)
        image = bpy.data.images.load(scene.render.filepath, check_existing=False)
        pixels = np.empty(len(image.pixels), dtype=np.float32)
        image.pixels.foreach_get(pixels)
        frame = pixels.reshape(48, 192, -1)
        bpy.data.images.remove(image)
        samples = [np.mean(frame[17:31, x - 6:x + 6, :3], axis=(0, 1)) for x in (31, 74, 117, 161)]
        uncovered = np.mean(frame[17:31, 2:8, :3], axis=(0, 1))
        # Both interfaces reflect four percent at normal incidence. Include
        # repeated reflections inside the clear slab in the transmission.
        expected_clear = (1 - .04) / (1 + .04)
        assert np.allclose(samples[0] / uncovered, expected_clear, atol=.025)
        transmission = np.array(native['hex_to_rgba'](color)[:3])
        for length, sample in enumerate(samples[1:], start=1):
            measured = sample / samples[0]
            expected = transmission ** length / clear_color
            assert np.allclose(measured, expected, atol=.03), (color, length, measured, expected)

    slabs[0].data.materials[0] = coated
    slabs[1].data.materials[0] = glass(tint='#dbdee2', coating='anti-reflective')
    slabs[2].data.materials[0] = reflective
    scene.render.filepath = str(Path(folder) / 'coated.exr')
    bpy.ops.render.render(write_still=True)
    image = bpy.data.images.load(scene.render.filepath, check_existing=False)
    pixels = np.empty(len(image.pixels), dtype=np.float32)
    image.pixels.foreach_get(pixels)
    frame = pixels.reshape(48, 192, -1)
    bpy.data.images.remove(image)
    unoccluded = np.mean(frame[17:31, 2:8, :3], axis=(0, 1))
    bare, smoke = [np.mean(frame[17:31, x - 6:x + 6, :3], axis=(0, 1)) for x in (31, 74)]
    assert np.allclose(bare / unoccluded, (0.983, 0.990, 0.992), atol=.02)
    assert np.allclose(smoke / bare, native['hex_to_rgba']('#dbdee2')[:3], atol=.025)
    reflective_sample = np.mean(frame[17:31, 111:123, :3], axis=(0, 1))
    assert np.allclose(reflective_sample / unoccluded, (.847, .839, .839), atol=.025)

native['build_scene']({'rooms': [{'modules': [
    {'x': 100, 'z': 100, 'y': 800, 'width': 500, 'depth': 5, 'height': 1200,
     'cabinetGlass': True, 'cabinetGlassCoating': 'anti-reflective', 'cabinetGlassTint': '#dbdee2'},
]}]})
assert bpy.data.objects['Mod0'].data.materials[0] == glass(tint='#dbdee2', coating='anti-reflective')
