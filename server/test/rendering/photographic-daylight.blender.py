"""Run with Blender in background mode using --python-exit-code 1 --python FILE."""

import importlib.util
import math
import os
from array import array
from pathlib import Path
from tempfile import TemporaryDirectory

import bpy
import numpy as np
from mathutils import Vector


script = Path(__file__).resolve().parents[2] / 'scripts' / 'blender-render.py'
spec = importlib.util.spec_from_file_location('lamna_render', script)
renderer = importlib.util.module_from_spec(spec)
spec.loader.exec_module(renderer)

# Rectangular fixtures carry CCT through the exporter. Their chromaticity
# should match Blender's temperature curve without changing photometric output.
temperature_probe = bpy.data.lights.new('Rectangular CCT regression', 'AREA')
temperature_reference = bpy.data.lights.new('Enabled native CCT reference', 'AREA')
temperature_reference.use_temperature = True
weights = Vector((.2126, .7152, .0722))
for kelvin in (2650, 6599, 6600, 6601, 6800):
    renderer.set_fixture_output(temperature_probe, '#ffffff', 5, True, kelvin=kelvin)
    temperature_reference.temperature = kelvin
    native = Vector(temperature_reference.temperature_color)
    actual = Vector(temperature_probe.color)
    assert not temperature_probe.use_temperature, 'Do not apply temperature twice'
    assert (actual / actual.dot(weights) - native / native.dot(weights)).length < 1e-6
    assert math.isclose(temperature_probe.energy * actual.dot(weights), 5, rel_tol=1e-6)
bpy.data.lights.remove(temperature_reference)
bpy.data.lights.remove(temperature_probe)

# Match the same Night sky panorama at different resolutions without replacing
# the lighting image. Deployment overrides keep their normal precedence.
environment_override = os.environ.pop('HDRI_DIR', None)
try:
    assert tuple(renderer.load_environment_image('night.hdr').size) == (1024, 512)
    assert tuple(renderer.load_environment_image('night.hdr', backdrop=True).size) == (4096, 2048)
finally:
    if environment_override is not None:
        os.environ['HDRI_DIR'] = environment_override

mid_gray = [.05, .05, .05] * 40 + [12, 12, 12] * 8
assert renderer.meter_exposure(mid_gray, 8, 6, 3) == round(math.log2(.34 / .05), 2)
assert renderer.meter_exposure(mid_gray, 8, 6, 3, .25) == round(math.log2(.34 / .05) + .25, 2)
assert renderer.meter_exposure([0] * (8 * 6 * 3), 8, 6, 3) is None

daylight_sample = (.00093832225268, .07971262754404, 0, 1, 100)
manual_sky, manual_fixtures = renderer.daylight_balance_levels(*daylight_sample)
assisted_sky, assisted_fixtures = renderer.daylight_balance_levels(*daylight_sample, exposure_compensation=0)
assert manual_fixtures == 78 and assisted_fixtures == 19
assert assisted_sky == manual_sky
assert renderer.daylight_balance_levels(.02, .08, 0, 20, 100) == (20, 100)
assert renderer.daylight_balance_levels(.02, .08, 0, 20, 100, exposure_compensation=0) == (20, 21)
underlit_sample = (.00001, .0007, 0, 1, 100)
assert renderer.daylight_balance_levels(*underlit_sample, exposure_compensation=0) == \
       renderer.daylight_balance_levels(*underlit_sample)
assert renderer.daylight_balance_levels(0, .08, 0, 1, 100, exposure_compensation=0) == (1, 100)
low_sky, low_fixtures = renderer.daylight_balance_levels(.02, .08, 0, 1, 100, fixture_share=.25)
high_sky, high_fixtures = renderer.daylight_balance_levels(.02, .08, 0, 1, 100, fixture_share=.65)
assert low_fixtures == 32 and math.isclose(low_sky, 3.72)
assert high_fixtures == 82 and math.isclose(high_sky, 1.72)
assert renderer.daylight_balance_levels(.02, .08, 0, 1, 100, fixture_share=.25,
                                        preserve_sky=True) == (1, 9)
assert renderer.daylight_balance_levels(.02, .08, 0, 1, 100, exposure_compensation=3, fixture_share=.25,
                                        preserve_sky=True)[0] == 1
neutral_surface = np.full((60, 90, 3), .55)
warm_light = np.broadcast_to([.5, .3, .12], neutral_surface.shape)
whitepoint = renderer.incident_whitepoint(warm_light, neutral_surface)
assert whitepoint[0] > 1 > whitepoint[2]
assert math.isclose(whitepoint @ np.array([.2126, .7152, .0722]), 1)
assert np.allclose(renderer.incident_whitepoint(warm_light, neutral_surface, .375), (whitepoint + 1) / 2)
assert np.allclose(renderer.incident_whitepoint(warm_light, neutral_surface, 0), 1)
assert renderer.incident_whitepoint(warm_light, np.zeros_like(neutral_surface)) is None
assert renderer.incident_whitepoint(warm_light, np.broadcast_to([.7, .1, .1], neutral_surface.shape)) is None

night = array('f', [.05, .06, .07, .5, 4., 2., 1., .75])
dark = night[:4]
assert renderer.compress_still_highlights(night, 4, exposure=1)
assert night[:4] == dark and night[7] == .75
assert math.isclose(night[4] / night[5], 2.)
assert math.isclose(night[5] / night[6], 2.)
recovered_luma = 2 * (.2126 * night[4] + .7152 * night[5] + .0722 * night[6])
assert .8 < recovered_luma < 2.4
assert not renderer.compress_still_highlights(array('f', [.1, .1, .1]), 3, exposure=1)

daylight = array('f', [.12, .18, .3, .5, 4., 3., 2., .75, 6., 2., .3, 1.])
midtone = daylight[:4]
practical = daylight[8:]
assert renderer.compress_still_highlights(daylight, 4, exposure=1, daylight=True)
assert daylight[:4] == midtone and daylight[7] == .75
assert math.isclose(daylight[4] / daylight[5], 4. / 3., rel_tol=1e-7)
assert math.isclose(daylight[4] / daylight[6], 2.)
assert .72 < 2 * daylight[4] < 1.2
assert daylight[8:] == practical

strength_sample = array('f', [.12, .18, .3, .5, 4., 3., 2., .75, 6., 2., .3, 1.])
off, weak, standard, strong = [array('f', strength_sample) for _ in range(4)]
assert not renderer.compress_still_highlights(off, 4, exposure=1, daylight=True, daylight_strength=0)
assert off == strength_sample
for sample, strength in [(weak, 25), (standard, 50), (strong, 100)]:
    assert renderer.compress_still_highlights(sample, 4, exposure=1, daylight=True, daylight_strength=strength)
    assert sample[:4] == strength_sample[:4] and sample[8:] == strength_sample[8:]
    assert sample[7] == strength_sample[7]
    assert math.isclose(sample[4] / sample[5], 4 / 3, rel_tol=1e-7)
assert standard == daylight
assert strong[4] < standard[4] < weak[4] < strength_sample[4]

highlight_ramp = array('f', [.25, .25, .25, 1., 1.10, 1.10, 1.10, 1., 1.67, 1.67, 1.67, 1.])
ordinary, wider, wider_off = [array('f', highlight_ramp) for _ in range(3)]
assert renderer.compress_still_highlights(ordinary, 4, 0, daylight=True, daylight_strength=100)
assert renderer.compress_still_highlights(wider, 4, 0, daylight=True, daylight_strength=100,
                                          daylight_wide_shoulder=True)
assert not renderer.compress_still_highlights(wider_off, 4, 0, daylight=True, daylight_strength=0,
                                              daylight_wide_shoulder=True)
assert wider_off == highlight_ramp and ordinary[:4] == wider[:4] == highlight_ramp[:4]
assert wider[8] - wider[4] > ordinary[8] - ordinary[4]
assert abs(wider[4] - ordinary[4]) < .07

os.environ.pop('BLENDER_USE_CYCLES', None)
for kind, landscape, square in [('still_hd', (1280, 720), 960), ('still_fhd', (1920, 1080), 1440),
                                ('still_4k', (3840, 2160), 2880)]:
    for frame, expected in [('landscape', landscape), ('portrait', landscape[::-1]), ('square', (square, square))]:
        renderer.configure_render(kind, '//unused.png', still_format=frame)
        settings = bpy.context.scene.render
        assert (settings.resolution_x, settings.resolution_y) == expected
        assert expected[0] * expected[1] == landscape[0] * landscape[1]
renderer.configure_render('panorama_360', '//unused.png', pano_res='6k', still_format='portrait')
assert (bpy.context.scene.render.resolution_x, bpy.context.scene.render.resolution_y) == (6144, 3072)
os.environ['BLENDER_USE_CYCLES'] = '1'
renderer.configure_render('still_hd', '//unused.png', cycles_detail=True)
cycles = bpy.context.scene.cycles
assert cycles.samples == 256 and not cycles.use_adaptive_sampling
assert cycles.filter_width == 1.0
assert (cycles.max_bounces, cycles.diffuse_bounces, cycles.glossy_bounces, cycles.transparent_max_bounces) == (16, 8, 8, 16)
renderer.configure_render('panorama_360', '//unused.png', cycles_detail=True)
assert cycles.samples == 96 and cycles.use_adaptive_sampling
assert cycles.filter_width == 1.5
os.environ.pop('BLENDER_USE_CYCLES')
renderer.configure_render('still_hd', '//unused.png')
eevee = bpy.context.scene.eevee
assert abs(eevee.light_threshold - .0001) < 1e-7
assert eevee.use_raytracing and eevee.use_overscan and eevee.fast_gi_method == 'GLOBAL_ILLUMINATION'
assert eevee.taa_render_samples >= 128
renderer.configure_render('still_4k', '//unused.png')
assert eevee.fast_gi_resolution == eevee.ray_tracing_options.resolution_scale == '4'
renderer.configure_render('still_hd', '//unused.png', eevee_indirect=False)
assert not eevee.use_raytracing and not eevee.use_overscan
renderer.configure_render('still_hd', '//unused.png', sheer_curtains=True)
assert eevee.taa_render_samples >= 128
if bpy.app.version >= (5, 1, 0):
    compositor = bpy.context.scene.compositing_node_group
    mix = next(node for node in compositor.nodes if node.bl_idname == 'ShaderNodeMix')
    assert mix.inputs[0].links[0].from_socket.name == renderer.SHEER_FABRIC_PASS
    assert mix.inputs[6].links[0].from_node.bl_idname == 'CompositorNodeRLayers'
    assert mix.inputs[7].links[0].from_node.bl_idname == 'CompositorNodeDenoise'
    renderer.configure_highlight_glow(bpy.context.scene, 0)
    output = next(node for node in compositor.nodes if node.type == 'GROUP_OUTPUT')
    assert output.inputs['Image'].links[0].from_node == mix
    renderer.configure_highlight_glow(bpy.context.scene, 25)
    glare = output.inputs['Image'].links[0].from_node
    assert glare.inputs['Type'].default_value == 'Fog Glow'
    assert math.isclose(glare.inputs['Strength'].default_value, .1625, abs_tol=1e-6)
    assert glare.inputs['Image'].links[0].from_node == mix

mirror = {
    'id': 'mirror-regression',
    'supplier': {
        'file': str(script.parents[2] / 'web' / 'public' / 'furniture' / 'oval-vanity-mirror.glb'),
        'catalogId': 'built-in:decor:art-vanity-mirror',
        'size': [750, 40, 1000], 'center': [2000, 3000, 1000], 'yaw': math.pi / 2,
    },
}
for kind, indirect in (('still_hd', False), ('still_hd', True), ('still_4k', True)):
    renderer.reset_scene()
    renderer.configure_render(kind, '//unused.png', eevee_indirect=indirect)
    assert renderer.import_supplier(mirror)
    probes = [obj for obj in bpy.context.scene.objects if obj.type == 'LIGHT_PROBE']
    assert len(probes) == int(indirect)
    if indirect:
        probe = probes[0]
        assert probe.data.type == 'PLANE'
        assert (probe.rotation_euler.to_quaternion() @ Vector((0, 0, 1)) - Vector((1, 0, 0))).length < 1e-5
        assert (probe.location - Vector((2.026, -3, 1.5))).length < .006
        assert .36 < probe.scale.x < .38 and .49 < probe.scale.y < .5
        trace = bpy.context.scene.eevee.ray_tracing_options
        assert trace.resolution_scale == ('2' if kind == 'still_4k' else '1')
        assert trace.denoise_temporal and not trace.denoise_spatial and not trace.denoise_bilateral

renderer.reset_scene()
view = bpy.context.scene.view_settings
renderer.apply_render_white_balance(view, {}, True)
assert view.use_white_balance and view.white_balance_temperature == 4100
bpy.ops.object.light_add(type='SPOT')
warm = bpy.context.object
renderer.set_fixture_output(warm.data, '#ffb16e', 4, True)
renderer.apply_render_white_balance(view, {}, True)
warm_temperature = view.white_balance_temperature
assert 3100 < warm_temperature < 3800
bpy.ops.object.light_add(type='POINT')
accent = bpy.context.object
renderer.set_fixture_output(accent.data, '#3300ff', 100, False)
renderer.apply_render_white_balance(view, {}, True)
assert view.white_balance_temperature == warm_temperature
bpy.ops.object.light_add(type='AREA')
cool = bpy.context.object
renderer.set_fixture_output(cool.data, '#fff9f3', 12, True)
renderer.apply_render_white_balance(view, {}, True)
assert view.white_balance_temperature > warm_temperature + 800
cool.hide_render = True
renderer.apply_render_white_balance(view, {}, True)
assert view.white_balance_temperature == warm_temperature
renderer.apply_render_white_balance(view, {'whiteBalanceKelvin': 4500, 'whiteBalanceTint': -8}, True)
assert view.white_balance_temperature == 4500 and view.white_balance_tint == -8
renderer.apply_render_white_balance(view, {}, False)
assert not view.use_white_balance

for azimuth, horizontal in [(0, (0, 1)), (90, (-1, 0)), (180, (0, -1)), (270, (1, 0))]:
    for elevation in (0, 35, 80):
        renderer.add_sun({'azimuthDeg': azimuth, 'elevationDeg': elevation})
        light = bpy.context.active_object
        el = math.radians(elevation)
        expected = Vector((horizontal[0] * math.cos(el), horizontal[1] * math.cos(el), -math.sin(el)))
        actual = light.rotation_euler.to_quaternion() @ Vector((0, 0, -1))
        assert (expected - actual).length < 1e-5, (azimuth, elevation, actual)

pane = {'kind': 'window', 'x': 1000, 'z': 0, 'y': 1500, 'width': 1200, 'depth': 6, 'height': 1000}
clear = renderer.window_glazing('clear')
original_engine = bpy.context.scene.render.engine
bpy.context.scene.render.engine = 'CYCLES'
cabinet_glass = renderer.cabinet_glazing()
assert renderer.cabinet_glazing() == cabinet_glass
glass_nodes = cabinet_glass.node_tree.nodes
glass_mix = glass_nodes.get('Material Output').inputs['Surface'].links[0].from_node
assert glass_mix.inputs[0].links[0].from_socket.name == 'Is Shadow Ray'
glass_optics = glass_mix.inputs[1].links[0].from_node
assert glass_optics.inputs['Transmission Weight'].default_value == 1
assert math.isclose(glass_optics.inputs['IOR'].default_value, 1.5)
glass_shadow = glass_mix.inputs[2].links[0].from_node
assert glass_shadow.type == 'BSDF_TRANSPARENT'
shadow_tint = glass_shadow.inputs['Color'].links[0].from_node
shadow_curve = shadow_tint.color_ramp
assert math.isclose(shadow_curve.evaluate(1)[0] ** 2, 12 / 13, abs_tol=1e-6)
assert math.isclose(shadow_curve.evaluate(.5)[0] ** 2, .84812841, abs_tol=1e-6)
assert math.isclose(shadow_curve.evaluate(math.cos(math.radians(80)))[0] ** 2, .45847280, abs_tol=.005)
assert shadow_curve.evaluate(0)[0] == 0
for pane_material, normal_socket in [(cabinet_glass, 'True Normal'), (renderer.cabinet_glazing(parallel=False), 'Normal')]:
    angle_node, = [node for node in pane_material.node_tree.nodes
                   if node.type == 'VECT_MATH' and node.operation == 'DOT_PRODUCT']
    assert angle_node.inputs[0].links[0].from_socket.name == normal_socket
bpy.data.materials.remove(cabinet_glass)
bpy.context.scene.render.engine = original_engine
panel = renderer.add_box('Finish comparison', (.6, .018, .72), (0, 0, .36), rotation_z=math.pi / 3,
                         color='#f5f5f4', roughness=.14, clearcoat=1,
                         inner_face={'name': 'White laminate', 'index': 5, 'color': '#f5f5f4', 'roughness': .76})
outer = panel.data.materials[0].node_tree.nodes.get('Principled BSDF')
inner = panel.data.materials[1].node_tree.nodes.get('Principled BSDF')
assert outer.inputs['Coat Weight'].default_value == 1 and inner.inputs['Coat Weight'].default_value == 0
assert abs(outer.inputs['Roughness'].default_value - .14) < 1e-6
assert abs(inner.inputs['Roughness'].default_value - .76) < 1e-6
assert sum(face.material_index == 1 for face in panel.data.polygons) == 1
counter = {'id': 'quartz-regression', 'topZ': 880, 'thickness': 40, 'color': '#f5f5f4',
           'edgeProfile': 'eased', 'material': 'quartz-white',
           'polygon': [{'x': x, 'y': y} for x, y in [(0, 0), (1500, 0), (1500, 620), (0, 620)]],
           'cutouts': [[{'x': x, 'y': y} for x, y in [(420, 120), (880, 120), (880, 480), (420, 480)]]]}
slab = renderer.add_worktop(counter)
finish = slab.data.materials[0].node_tree.nodes.get('Principled BSDF')
assert all(finish.inputs[key].is_linked for key in ('Base Color', 'Roughness', 'Normal'))
evaluated_slab = slab.evaluated_get(bpy.context.evaluated_depsgraph_get())
assert len(evaluated_slab.data.vertices) > len(slab.data.vertices)
assert math.isclose(max(v.co.z for v in evaluated_slab.data.vertices) + slab.location.z, .88, abs_tol=1e-6)
assert math.isclose(min(v.co.z for v in evaluated_slab.data.vertices) + slab.location.z, .84, abs_tol=1e-6)
assert evaluated_slab.ray_cast((.2, -.25, 1), (0, 0, -1))[0]
assert not evaluated_slab.ray_cast((.6, -.25, 1), (0, 0, -1))[0]
square_slab = renderer.add_worktop({**counter, 'id': 'quartz-square-regression', 'edgeProfile': 'square'})
assert not square_slab.modifiers
# Cap triangulation must not skew a constant-width eased section towards a corner.
outline_only = renderer.add_worktop({**counter, 'id': 'quartz-eased-no-cutout', 'cutouts': []})
bpy.context.view_layer.update()
outline_eval = outline_only.evaluated_get(bpy.context.evaluated_depsgraph_get())
for inset in (.00025, .00075, .00125, .0014):
    depths = []
    for x, y in ((.75, -inset), (.75, -.62 + inset), (inset, -.31), (1.5 - inset, -.31)):
        hit, location, _, _ = outline_eval.ray_cast((x, y, 1), (0, 0, -1))
        assert hit
        depths.append(.02 - location.z)
    assert min(depths) > .000015 and max(depths) - min(depths) < .00001, depths
for x, y in ((.75, -.0016), (.0016, -.31)):
    hit, location, _, _ = outline_eval.ray_cast((x, y, 1), (0, 0, -1))
    assert hit and math.isclose(location.z, .02, abs_tol=1e-6)
for material in ('quartz-white', 'White Marble'):
    for target in (.14, .55):
        custom = renderer.add_worktop({**counter, 'id': 'finish-study', 'material': material,
                                      'renderRoughness': target})
        shader = custom.data.materials[0].node_tree.nodes['Principled BSDF']
        polish = shader.inputs['Roughness'].links[0].from_node
        assert polish.inputs['To Min'].default_value < target < polish.inputs['To Max'].default_value
        assert math.isclose(shader.inputs['Roughness'].default_value, target, abs_tol=1e-6)
swatch = str(script.parents[2] / 'web' / 'public' / 'laminates' / 'fine-touch' / 'SF-701.jpg')
laminates = renderer.catalogue_laminate_mappings([{
    'width': 600, 'depth': 18, 'height': 2100, 'laminateMasterId': 701, 'albedo': swatch,
}])
pixels = bpy.data.images.load(swatch, check_existing=True).size
span, bounds, recent_crops = laminates[swatch]
assert bounds == (0., 0., 1., 1.)
assert math.isclose(span[0] / span[1], pixels[0] / pixels[1])
for face_size in [(.6,.75), (4.,3.)]:
    extent, offset = renderer.laminate_photo_crop(laminates[swatch], face_size, (0,-1,0), 'unused', True, [.25,.75])
    for i, frac in enumerate([.25,.75]):
        assert math.isclose(offset[i], frac * max(0, 1-face_size[i]/span[i]))
    assert not recent_crops  # Stable cuts do not consume a previous panel's state.
    region = {'positions': [0,0,0, .1,0,0, 0,.1,0], 'index': [0,1,2], 'uv': [.15,.15,.85,.15,.15,.85]}
    host = {'geometry': region, 'photoAnchor': [.25,.75], 'laminateMasterId': 701, 'cabinetFront': True,
            'width': face_size[0]*1000, 'height': face_size[1]*1000, 'albedo': swatch}
    for custom in (False, True):
        overlay = renderer.add_custom_body('Catalogue raised region', {**host, 'sample': {'outer': {'widthMm': 600}} if custom else {}},
                                           (0,0,0), laminates)
        for loop in overlay.data.loops:
            actual = overlay.data.uv_layers.active.data[loop.index].uv
            for axis in (0,1):
                raw = region['uv'][2*loop.vertex_index + axis]
                expected = raw if custom else raw*extent[axis]+offset[axis]
                assert math.isclose(actual[axis], expected, abs_tol=1e-6)
# Matching a remote cabinet's inner finish must not rescale an existing shutter.
for dims in [(300, 750), (700, 2250), (3200, 2500)]:
    remote = {'width': dims[0], 'height': dims[1], 'depth': 620, 'innerFace': {'id': 701, 'albedo': swatch}}
    original = {'width': 600, 'height': 750, 'depth': 18, 'laminateMasterId': 701, 'albedo': swatch}
    assert renderer.catalogue_laminate_mappings([original, remote])[swatch][:2] == (span, bounds)

import numpy as np
image = bpy.data.images.new('Framed swatch regression', width=192, height=128)
photo = np.ones((128, 192, 4), dtype=np.float32)
photo[:, :, :3] = .09
photo[9:-9, 9:-9, :3] = .76
image.pixels.foreach_set(photo.ravel())
crop = renderer.catalogue_swatch_photo_bounds(image)
assert crop[0] > 9 / 192 and crop[1] > 9 / 128 and crop[2] < 1 - 9 / 192 and crop[3] < 1 - 9 / 128
photo[:, :9, :3] = .76
image.pixels.foreach_set(photo.ravel())
assert renderer.catalogue_swatch_photo_bounds(image) == (0., 0., 1., 1.)
photo[:, :, :3] = .42
photo[:, :3, :3] = photo[:, -2:, :3] = photo[0, :, :3] = 1
photo[-1, :, :3] = .82  # One antialiased edge on an otherwise white catalogue frame.
image.pixels.foreach_set(photo.ravel())
thin_crop = renderer.catalogue_swatch_photo_bounds(image)
assert thin_crop[0] > 3/192 and thin_crop[2] < 1-2/192 and 0 < thin_crop[1] < thin_crop[3] < 1

def face_uvs(obj):
    face = next(p for p in obj.data.polygons if p.normal.y < -.99)
    uv_data = obj.data.uv_layers.active.data
    return [tuple(uv_data[i].uv) for i in face.loop_indices]

def mapped_panel(size, location):
    return renderer.add_box('UV regression panel', size, location, albedo=swatch,
                            laminate_mappings=laminates, laminate_master_id=701,
                            inner_face={'name': 'Unmapped reverse', 'index': 5, 'color': '#ffffff'})

small = mapped_panel((.3, .018, .7), (1, 1, .35))
neighbor = mapped_panel((.3, .018, .7), (2.4, 1, .35))
tall = mapped_panel((.6, .018, 2.1), (1.7, 1, 1.05))
assert any(max(first) <= min(second) or max(second) <= min(first)
           for first, second in zip(zip(*face_uvs(small)), zip(*face_uvs(neighbor))))
recent_crops.clear()
assert face_uvs(small) == face_uvs(mapped_panel((.3, .018, .7), (1, 1, .35)))
assert face_uvs(neighbor) == face_uvs(mapped_panel((.3, .018, .7), (2.4, 1, .35)))
for mapped, point_size in ((small, (.3, .7)), (tall, (.6, 2.1))):
    for values, mapped_span, metres in zip(zip(*face_uvs(mapped)), span, point_size):
        assert 0 <= min(values) < max(values) <= 1
        assert abs((max(values) - min(values)) * mapped_span - metres) < 1e-5
physical = {'widthMm': 300, 'heightMm': 200, 'rotationDeg': 90, 'offsetXmm': 60, 'offsetYmm': -30}
panel = renderer.add_box('Rotated sample', (.6, .018, .8), (0, 0, 0), albedo=swatch, laminate_master_id=701,
    inner_face={'name':'Inside', 'index':5, 'color':'#ffffff'}, panel_samples={'outer': physical},
    laminate_mappings={swatch: (span, crop, {})})
u, v = zip(*face_uvs(panel))
assert math.isclose(max(u)-min(u), 800/300, abs_tol=1e-6)
assert math.isclose(max(v)-min(v), 600/200, abs_tol=1e-6)
assert math.isclose((max(u)+min(u))/2, .6, abs_tol=1e-6)
assert math.isclose((max(v)+min(v))/2, .8, abs_tol=1e-6)
image_node = next(node for node in panel.data.materials[0].node_tree.nodes if node.type == 'TEX_IMAGE')
remap = image_node.inputs['Vector'].links[0].from_node
assert remap.operation == 'MULTIPLY_ADD' and remap.inputs[0].links[0].from_node.operation == 'FRACTION'
oversize = renderer.add_box('Oversize unmeasured panel', (4., .018, 3.), (0, 0, 0),
    albedo=swatch, laminate_master_id=701, laminate_mappings={swatch: (span, crop, {})})
for values, pitch, metres in zip(zip(*face_uvs(oversize)), span, (4., 3.)):
    assert math.isclose((max(values)-min(values))*pitch, metres, abs_tol=1e-5)
tex = next(n for n in oversize.data.materials[0].node_tree.nodes if n.type == 'TEX_IMAGE')
clip = tex.inputs['Vector'].links[0].from_node
assert clip.operation == 'MULTIPLY_ADD' and tex.extension == 'MIRROR'
assert tuple(round(x,5) for x in clip.inputs[2].default_value[:2]) == tuple(round(x,5) for x in crop[:2])
fold = clip.inputs[0].links[0].from_node
assert all(fold.inputs[axis].links[0].from_node.operation == 'PINGPONG' for axis in ('X', 'Y'))
inside = next(f for f in panel.data.polygons if f.material_index == 1)
assert {round(panel.data.uv_layers.active.data[i].uv.x, 5) for i in inside.loop_indices} == {0, 1}
previous_scene = bpy.context.scene
scene = bpy.data.scenes.new('Frosted sun transfer test')
bpy.context.window.scene = scene
scene.render.engine = 'CYCLES'
frosted = renderer.window_glazing('frosted')
assert clear != frosted and renderer.window_glazing('frosted') == frosted
roughness = lambda mat: mat.node_tree.nodes.get('Principled BSDF').inputs['Roughness'].default_value
assert roughness(clear) < .05 and roughness(frosted) > .4
clear_shadow = clear.node_tree.get_output_node('EEVEE').inputs['Surface'].links[0].from_node
shadow_paths = clear_shadow.inputs[0].links[0].from_node
assert [inp.links[0].from_socket.name for inp in shadow_paths.inputs[:2]] == ['Is Shadow Ray', 'Is Diffuse Ray']
assert clear_shadow.inputs[2].links[0].from_node.type == 'BSDF_TRANSPARENT'
clear_eevee = clear_shadow.inputs[1].links[0].from_node
fresnel = clear_eevee.inputs[0].links[0].from_node
assert fresnel.operation == 'MULTIPLY_ADD' and math.isclose(fresnel.inputs[2].default_value, .077, abs_tol=1e-6)
assert clear_eevee.inputs[1].links[0].from_node.type == 'BSDF_TRANSPARENT'
assert clear_eevee.inputs[2].links[0].from_node.type == 'BSDF_GLOSSY'
assert clear.node_tree.get_output_node('CYCLES').target == 'ALL'
assert frosted.node_tree.get_output_node('EEVEE').target == 'ALL'

# The native shader uses the same angular response for optical transport
# and direct-light visibility. The EEVEE material above retains its probe path.
clear.name = 'Clear window glazing preview test'
native_clear = renderer.window_glazing('clear')
visibility = native_clear.node_tree.get_output_node('CYCLES').inputs['Surface'].links[0].from_node
assert visibility.inputs[0].links[0].from_socket.name == 'Is Shadow Ray'
optics = visibility.inputs[1].links[0].from_node
shadow = visibility.inputs[2].links[0].from_node
assert shadow.name == 'Window shadow transmission'
direct_fraction = shadow.inputs['Color'].links[0].from_node
assert direct_fraction.operation == 'SUBTRACT' and direct_fraction.inputs[0].default_value == 1
reflectance = optics.inputs[0].links[0].from_socket
assert direct_fraction.inputs[1].links[0].from_socket == reflectance
assert tuple(optics.inputs[2].links[0].from_node.inputs['Color'].default_value) == (1, 1, 1, 1)
ramp = reflectance.node.inputs['Color'].links[0].from_node.color_ramp
assert math.isclose(ramp.evaluate(1)[0], 1 / 13, abs_tol=1e-6)
assert math.isclose(ramp.evaluate(.5)[0], .15187159, abs_tol=1e-6)
assert math.isclose(ramp.evaluate(0)[0], 1, abs_tol=1e-6)
bpy.data.materials.remove(native_clear)

for finish, interface_reflectance in (
    ('anti-reflective', renderer.CABINET_AR_INTERFACE_REFLECTANCE),
    ('low-reflection', renderer.CABINET_LOW_REFLECTION_INTERFACE_REFLECTANCE),
):
    coated = renderer.window_glazing(finish)
    visibility = coated.node_tree.get_output_node('CYCLES').inputs['Surface'].links[0].from_node
    assert visibility.inputs[0].links[0].from_socket.name == 'Is Shadow Ray'
    optics = visibility.inputs[1].links[0].from_node
    assert optics.type == 'ADD_SHADER'
    direct = visibility.inputs[2].links[0].from_node
    assert direct.type == 'BSDF_TRANSPARENT'
    assert optics.inputs[0].links[0].from_node == direct
    fraction = direct.inputs['Color'].links[0].from_socket
    reflection = optics.inputs[1].links[0].from_node
    assert reflection.type == 'BSDF_GLOSSY'
    reflectance = reflection.inputs['Color'].links[0].from_node
    assert reflectance.operation == 'SUBTRACT'
    assert reflectance.inputs[1].links[0].from_socket == fraction
    ramp = fraction.node.color_ramp
    for incidence in (0, .5, 1):
        wanted = [renderer.pane_transmittance(channel, 1) for channel in interface_reflectance[round(20 * incidence)]]
        for actual, expected in zip(ramp.evaluate(incidence)[:3], wanted):
            assert math.isclose(actual, expected, abs_tol=1e-6)
    bpy.data.materials.remove(coated)
clear.name = 'Clear window glazing'

# Keep the ordinary glazing shader when there is no Sun. With sunlight,
# add one inward area source and keep clear glazing outside the transfer.
diffuser_room = {'trim': [
    {'kind': 'window', 'glazing': 'frosted', 'width': 1000, 'height': 1200,
     'depth': 6, 'x': 19000, 'z': 20000, 'y': 1400, 'rotation': 0},
    {'kind': 'window', 'glazing': 'clear', 'width': 1000, 'height': 1200,
     'depth': 6, 'x': 22000, 'z': 20000, 'y': 1400, 'rotation': 0},
]}
diffuser_camera = {'pos': (19.5, 18, 1.6)}
direct = frosted.node_tree.nodes['Frosted shadow transmission'].inputs['Color']
angular_transmission = direct.links[0].from_socket
for incidence in (.5, 1.):
    surface_transmission = angular_transmission.node.color_ramp.evaluate(incidence)[0]
    assert math.isclose(surface_transmission ** 2,
                        renderer.frosted_window_transmittance(incidence, renderer.FROSTED_WINDOW_DIRECT_T),
                        abs_tol=1e-6)
renderer.add_frosted_sun_transfer(diffuser_room, diffuser_camera, 3)
assert direct.links[0].from_socket == angular_transmission
renderer.add_sun({'azimuthDeg': 0, 'elevationDeg': 30, 'strength': 5, 'color': '#ffffff'})
sun = bpy.context.object
renderer.add_frosted_sun_transfer(diffuser_room, diffuser_camera, 3)
light = bpy.data.objects['Frosted window transmitted sun']
sun_incidence = math.cos(math.pi / 6)
sun_transmission = renderer.frosted_window_transmittance(sun_incidence, renderer.FROSTED_WINDOW_DIRECT_T)
transmitted_sun_power = 5 * 1.2 * sun_incidence * sun_transmission
assert math.isclose(light.data.energy, transmitted_sun_power, rel_tol=1e-5)
assert light.location.y > -20 and direct.is_linked
assert direct.links[0].from_node.inputs[1].links[0].from_socket == angular_transmission
assert not any(o.name.startswith('Frosted window transmitted sun.') for o in scene.objects)
bpy.data.objects.remove(light, do_unlink=True)
frosted.node_tree.links.new(angular_transmission, direct)
# A vertical obstruction shades exactly half of the 1 m aperture. Three
# samples across the pane can only report one or two thirds here.
bpy.ops.mesh.primitive_cube_add(size=1, location=(19.25, -20.8, 1.9))
partial_obstruction = bpy.context.object
partial_obstruction.dimensions = (.5, .6, 3)
bpy.context.view_layer.update()
renderer.add_frosted_sun_transfer(diffuser_room, diffuser_camera, 3)
light = bpy.data.objects['Frosted window transmitted sun']
assert math.isclose(light.data.energy, transmitted_sun_power * .5, rel_tol=1e-5)
bpy.data.objects.remove(light, do_unlink=True)
bpy.data.objects.remove(partial_obstruction, do_unlink=True)
frosted.node_tree.links.new(angular_transmission, direct)
bpy.ops.mesh.primitive_cube_add(size=2, location=(19.5, -21.5, 2))
obstruction = bpy.context.object
renderer.add_frosted_sun_transfer(diffuser_room, diffuser_camera, 3)
assert not any(o.name.startswith('Frosted window transmitted sun') for o in scene.objects)
bpy.data.objects.remove(obstruction, do_unlink=True)
bpy.data.objects.remove(sun, do_unlink=True)
frosted.node_tree.links.new(angular_transmission, direct)
hdr_lighting = {'hdri': 'park.hdr', 'physicalWindowLight': True, 'timeOfDay': 'noon', 'hdriStrength': 1}
hdr = renderer.load_environment_image(hdr_lighting['hdri'])
beam = renderer.compact_sky_beam(hdr, 0)
assert beam is not None
direction, _, flux, _ = beam
rotated, _, rotated_flux, _ = renderer.compact_sky_beam(hdr, 90)
assert (rotated - Vector((-direction.y, direction.x, direction.z))).length < 1e-6
assert list(flux) == list(rotated_flux)
assert direction.y < 0
renderer.add_frosted_sky_transfer([diffuser_room], diffuser_camera, {**hdr_lighting, 'timeOfDay': 'night'})
assert direct.links[0].from_socket == angular_transmission
renderer.add_sun({'azimuthDeg': 0, 'elevationDeg': 30, 'strength': 5, 'color': '#ffffff'})
renderer.add_frosted_sun_transfer(diffuser_room, diffuser_camera, 3)
sun_mask = direct.links[0].from_socket
renderer.add_frosted_sky_transfer([diffuser_room], diffuser_camera, hdr_lighting)
hdr_emitters = [obj for obj in scene.objects if obj.name.startswith('Window sky frosted beam')]
assert len(hdr_emitters) == 1 and direct.is_linked
assert direct.links[0].from_node.inputs[1].links[0].from_socket == sun_mask
assert bpy.data.objects['Frosted window transmitted sun'].data.energy > 0
emitter = hdr_emitters[0]
sky_incidence = -direction.y
sky_transmission = renderer.frosted_window_transmittance(sky_incidence, renderer.FROSTED_WINDOW_DIRECT_T)
assert math.isclose(emitter.data.energy, max(flux) * sky_incidence * 1.2 * sky_transmission, rel_tol=1e-5)
assert not emitter.visible_camera and not emitter.visible_transmission
uniform = bpy.data.images.new('Uniform sky control', width=512, height=256, alpha=True, float_buffer=True)
uniform.pixels.foreach_set([1.] * (512 * 256 * 4))
assert renderer.compact_sky_beam(uniform, 0) is None
bpy.context.window.scene = previous_scene
bpy.data.scenes.remove(scene)
assert clear.surface_render_method == 'BLENDED' and not clear.use_transparency_overlap
pane_mesh = renderer.add_clear_window('Clear pane test', 1.2, 1, (2, 3, 1.8), math.pi / 3)
assert len(pane_mesh.data.polygons) == 1 and len(pane_mesh.data.vertices) == 4
assert all(vertex.co.y == 0 for vertex in pane_mesh.data.vertices)
assert (pane_mesh.location - Vector((2, -3, 1.8))).length < 1e-6
assert abs(pane_mesh.rotation_euler.z + math.pi / 3) < 1e-6
coated_pane = renderer.add_clear_window('Coated pane test', 1.2, 1, (2, 3, 1.8), math.pi / 3, 'anti-reflective')
coated = coated_pane.data.materials[0]
assert coated != clear
coated_light_mix = coated.node_tree.get_output_node('ALL').inputs['Surface'].links[0].from_node
coated_reflection = coated_light_mix.inputs[1].links[0].from_node.inputs[0].links[0].from_node
assert math.isclose(coated_reflection.inputs[2].default_value, .009, abs_tol=1e-6)
assert math.isclose(coated_reflection.inputs[1].default_value + coated_reflection.inputs[2].default_value, 1, abs_tol=1e-6)
light_path = next(node for node in frosted.node_tree.nodes if node.type == 'LIGHT_PATH')
assert light_path.outputs['Is Diffuse Ray'].is_linked and light_path.outputs['Is Shadow Ray'].is_linked

for time, openings, expected_count in [('noon', [pane], 1), ('night', [pane], 0), ('noon', [], 0)]:
    renderer.reset_scene()
    data = {'rooms': [{'trim': openings}], 'lighting': {'timeOfDay': time},
            'camera': {'pos': [1.8, 2.5, 1.4], 'target': [1.3, 1.8, 1]}}
    assert renderer.add_presentation_fill(data, 4, 4, 2.8, 0) == bool(expected_count)
    lights = [obj for obj in bpy.data.objects if obj.name.startswith('Window sky bounce')]
    assert len(lights) == expected_count
    for light in lights:
        assert light.data.shape == 'RECTANGLE' and abs(light.data.size - 1.128) < .001
        assert (light.rotation_euler.to_quaternion() @ Vector((0, 0, -1))).y < -.999
        # Seeing the emitter through the glass turns the outdoor view into a white rectangle.
        assert not light.visible_camera and not light.visible_transmission and not light.visible_glossy

renderer.reset_scene()
daylight_room = {'rooms': [{'trim': [pane]}], 'lighting': {'timeOfDay': 'noon'},
                 'camera': {'pos': [1.8, 2.5, 1.4], 'target': [1.3, 1.8, 1]}}
renderer.add_presentation_fill(daylight_room, 4, 4, 2.8, .1)
automatic = bpy.data.objects['Presentation softbox']
origin, power = automatic.location.copy(), automatic.data.energy
window_power = bpy.data.objects['Window sky bounce'].data.energy
assert automatic.data.shape == 'DISK' and not automatic.visible_glossy
assert math.isclose(automatic.data.spread, math.pi, rel_tol=1e-6)
renderer.reset_scene()
box = dict(widthMm=900, heightMm=1600, sideMm=-600, forwardMm=200, riseMm=150,
           aimSideMm=300, aimForwardMm=-200, aimRiseMm=400, kelvin=3200, reflections=True, spreadDeg=50, meterAtAim=True)
studio = {**daylight_room, 'lighting': {'softbox': box}}
renderer.add_presentation_fill(studio, 4, 4, 2.8, .1)
soft = bpy.data.objects['Presentation softbox']
target = Vector(renderer.blender_point(studio['camera']['target']))
forward = (target - Vector(renderer.blender_point(studio['camera']['pos']))).xy.normalized().to_3d()
right = Vector((forward.y, -forward.x, 0))
assert (soft.location - origin - (-.6*right + .2*forward + Vector((0,0,.15)))).length < 1e-6
aim = (target + .3*right - .2*forward + Vector((0,0,.4)) - soft.location).normalized()
assert aim.dot(soft.rotation_euler.to_quaternion() @ Vector((0,0,-1))) > .9999
assert ((Vector(soft['meter_target']) - soft.location).normalized() - aim).length < 1e-5
assert soft.data.shape == 'RECTANGLE' and math.isclose(soft.data.size, .9, abs_tol=1e-6)
assert math.isclose(soft.data.spread, math.radians(50), rel_tol=1e-6)
assert math.isclose(soft.data.size_y, 1.6, abs_tol=1e-6) and soft.data.energy == power
assert soft.visible_glossy and not soft.visible_camera and soft.data.use_temperature and soft.data.temperature == 3200
# A picked panel stays the light target when the photographer changes camera.
box['roomTarget'] = dict(x=600, y=1550, z=2300)
box['roomPosition'] = dict(x=1450, y=950, z=2380)
box['rollDeg'] = 90
for pos in ([1.8, 2.5, 1.4], [3.8, 3, 1.7]):
    renderer.reset_scene()
    renderer.add_presentation_fill({**studio, 'camera': {**studio['camera'], 'pos': pos}}, 4, 4, 2.8, .1)
    lamp = bpy.data.objects['Presentation softbox']
    point = Vector((.6, -1.55, 2.3))
    upright = (point - lamp.location).to_track_quat('-Z', 'Y')
    assert (upright @ Vector((0, 1, 0))).dot(lamp.rotation_euler.to_quaternion() @ Vector((1, 0, 0))) > .9999
    assert (lamp.location - Vector((1.45, -.95, 2.38))).length < 1e-5
    assert (Vector(lamp['meter_target']) - point).length < 1e-5
    assert (point - lamp.location).normalized().dot(lamp.rotation_euler.to_quaternion() @ Vector((0,0,-1))) > .9999
import numpy as np
ambient = np.full((16, 16, 3), .1, dtype=np.float32)
illuminated = ambient * 3
# Bright glazing and an isolated reflection should not set the fill level.
ambient[:, :4] = illuminated[:, :4] = 20
illuminated[7, 7] = 200
assert math.isclose(renderer.softbox_power_scale(ambient, illuminated, 12), .06, rel_tol=1e-5)
assert renderer.softbox_power_scale(ambient, ambient, 12) is None
assert renderer.softbox_power_scale(ambient * 0, illuminated, 12) is None
patch = ambient.copy()
patch[1:7, 9:15] *= 1.5
assert renderer.softbox_power_scale(ambient, patch, 12) is None
assert math.isclose(renderer.softbox_power_scale(ambient, patch, 12, (.75, .25)), .24, rel_tol=1e-5)
assert renderer.softbox_power_scale(ambient, patch, 12, (.75, .75)) is None
assert renderer.softbox_power_scale(ambient, patch, 12, (1.1, .25)) is None
shadow = np.full((100, 100, 3), .04, dtype=np.float32)
shadow[45:56, 45:56] = .004
filled = shadow.copy()
filled[45:56, 45:56] += .004
floor_scale = renderer.softbox_shadow_power_scale
assert math.isclose(floor_scale(shadow, filled, 35, (.5, .5)), 2.5, rel_tol=1e-5)
assert floor_scale(shadow, filled, 75, (.5, .5)) == 4
assert floor_scale(shadow, filled, 35, (.75, .75)) is None
assert floor_scale(shadow, shadow, 35, (.5, .5)) is None
assert floor_scale(shadow, filled, 35, None) is None
renderer.reset_scene()
renderer.add_presentation_fill(daylight_room, 4, 4, 2.8, 0)
assert math.isclose(bpy.data.objects['Window sky bounce'].data.energy, window_power, abs_tol=1e-5)
renderer.reset_scene()
renderer.configure_world(daylight_room, interior_eevee_daylight=True)
sky_nodes = bpy.context.scene.world.node_tree.nodes
world_shader = sky_nodes.get('World Output').inputs['Surface'].links[0].from_node
assert world_shader.inputs[0].links[0].from_socket.name == 'Is Camera Ray'
assert world_shader.inputs[1].links[0].from_node.inputs['Strength'].default_value == 0
assert world_shader.inputs[2].links[0].from_node.inputs['Strength'].default_value == 1
assert renderer.add_presentation_fill(daylight_room, 4, 4, 2.8, False, interior_eevee_daylight=True)
window_source = bpy.data.objects['Window sky bounce']
assert abs(window_source.location.y - (-pane['depth'] / 2000 - .018)) < 1e-6

renderer.reset_scene()
bpy.context.scene.render.engine = 'CYCLES'
physical_day = {**daylight_room, 'lighting': {'timeOfDay': 'noon', 'physicalWindowLight': True}}
assert renderer.add_presentation_fill(physical_day, 4, 4, 2.8, 0)
sample = bpy.context.scene.objects['Window sky portal']
assert sample.data.energy == 0 and sample.data.cycles.is_portal
assert not sample.visible_camera and not sample.visible_transmission
renderer.reset_scene()
renderer.add_default_lighting_if_empty({**physical_day, 'rooms': [{}]}, 4, 4, 2.8)
assert not any(obj.type == 'LIGHT' for obj in bpy.context.scene.objects)

# A camera in either leg of the L can be indoors on opposite sides of the
# window's extended wall line. Only the room next to the opening determines its face.
outline = [{'x': x, 'y': y} for x, y in [
    (0, 0), (6000, 0), (6000, 3000), (3000, 3000), (3000, 6000), (0, 6000),
]]
return_window = {**pane, 'x': 3900, 'z': 2997, 'rotation': 180}
for eye, ring, offset_mm in [
    ([4.7, 1.4, 1.4], outline, 0),
    ([1.8, 4.7, 1.4], outline[::-1], 0),
    ([1.8, 4.7, 1.4], outline, -50),
]:
    renderer.reset_scene()
    window = {**return_window, 'z': return_window['z'] + offset_mm}
    data = {'rooms': [{'trim': [window], 'floorOutline': ring}],
            'lighting': {'timeOfDay': 'noon'},
            'camera': {'pos': eye, 'target': [4.5, 2.6, 1.4]}}
    assert renderer.add_presentation_fill(data, 6, 6, 2.8, 0)
    light = bpy.data.objects['Window sky bounce']
    assert (light.rotation_euler.to_quaternion() @ Vector((0, 0, -1))).y > .999, eye
    assert abs(light.location.y + 3.018 + offset_mm / 1000) < .001, eye

os.environ.pop('HDRI_DIR', None)
renderer.configure_world({'lighting': {'hdri': 'park.hdr'}})
environment = next(n for n in bpy.context.scene.world.node_tree.nodes if n.type == 'TEX_ENVIRONMENT')
assert environment.image.size[:] == (4096, 2048)

for engine in ('BLENDER_EEVEE', 'CYCLES'):
    renderer.reset_scene()
    bpy.context.scene.render.engine = engine
    renderer.configure_world({'lighting': {'backdropHdri': 'park.hdr', 'backdropExposure': -2,
                                           'backdropRotationDeg': 90, 'hdriStrength': .75}})
    tree = bpy.context.scene.world.node_tree
    mix = tree.nodes.get('World Output').inputs['Surface'].links[0].from_node
    indoor = mix.inputs[1].links[0].from_node
    exterior = mix.inputs[2].links[0].from_node
    assert indoor.inputs['Strength'].default_value == .75
    assert not indoor.inputs['Color'].is_linked
    assert exterior.inputs['Strength'].default_value == .25
    panorama = exterior.inputs['Color'].links[0].from_node
    assert panorama.image.size[:] == (4096, 2048)
    rotate = panorama.inputs['Vector'].links[0].from_node
    assert rotate.rotation_type == 'Z_AXIS'
    assert math.isclose(rotate.inputs['Angle'].default_value, -math.pi / 2, abs_tol=1e-6)
    assert any(node.type == 'MATH' and node.operation == 'COMPARE' for node in tree.nodes) == (engine == 'CYCLES')
    renderer.configure_world({'lighting': {'backdropHdri': 'park.hdr', 'backdropReflections': True}})
    tree = bpy.context.scene.world.node_tree
    ray = next(n for n in tree.nodes if n.type == 'LIGHT_PATH')
    assert ray.outputs['Glossy Depth'].is_linked == (engine == 'CYCLES')
    assert ray.outputs['Diffuse Depth'].is_linked == (engine == 'CYCLES')

# Direct world sampling cannot evaluate an independent reflection image per closure.
linked = {**physical_day['lighting'], 'hdri': 'park.hdr', 'backdropHdri': 'park.hdr',
          'backdropReflections': True, 'hdriStrength': 1, 'backdropExposure': 2,
          'backdropReflectionExposure': 0, 'sun': {'strength': 0}}
for override in ({'backdropReflectionExposure': 1}, {'backdropRotationDeg': 30},
                 {'backdropElevationDeg': 1}, {'backdropColorPercent': 80},
                 {'backdropHdri': 'courtyard.hdr'}, {}):
    renderer.reset_scene()
    renderer.configure_world({'lighting': {**linked, **override}})
    scene = bpy.context.scene
    assert scene.world.cycles.sampling_method == ('NONE' if override else 'AUTOMATIC')
    assert renderer.add_presentation_fill(physical_day, 4, 4, 2.8, 0)
    portals = [obj for obj in scene.objects if obj.type == 'LIGHT' and obj.data.cycles.is_portal]
    assert len(portals) == (0 if override else 1)
    renderer.configure_world({'lighting': linked})
    assert scene.world.cycles.sampling_method == 'AUTOMATIC'


renderer.configure_world({'lighting': {'hdri':'park.hdr', 'backdropHdri':'park.hdr',
    'environmentRotationDeg': 30, 'backdropRotationDeg': -40}})
world_nodes = bpy.context.scene.world.node_tree.nodes
mix = world_nodes.get('World Output').inputs['Surface'].links[0].from_node
for branch, degrees in ((1, 30), (2, -40)):
    texture = mix.inputs[branch].links[0].from_node.inputs['Color'].links[0].from_node
    angle = texture.inputs['Vector'].links[0].from_node.inputs['Angle'].default_value
    assert math.isclose(angle, -math.radians(degrees % 360), abs_tol=1e-6)

standard_sky = bpy.data.images.new('Regression city panorama', 32, 16)
high_detail_sky = bpy.data.images.new('Regression high-detail city panorama', 64, 32)
filtered_sky = bpy.data.images.new('Regression city panorama without compact source', 32, 16)
load_environment_image = renderer.load_environment_image
diffuse_sky_image = renderer.diffuse_sky_image
try:
    renderer.load_environment_image = lambda name, **_: {
        'city-night.hdr': standard_sky,
        'city-night-8k.exr': high_detail_sky,
    }.get(name)
    renderer.diffuse_sky_image = lambda _: filtered_sky
    for strip_sun in (False, True):
        renderer.configure_world({'lighting': {
            'hdri': 'city-night.hdr', 'backdropHdri': 'city-night.hdr', 'highDetailBackdrop': True,
            'backdropReflections': True, 'removeSkySun': strip_sun,
        }})
        tree = bpy.context.scene.world.node_tree
        mix = tree.nodes.get('World Output').inputs['Surface'].links[0].from_node
        reflection_mix = mix.inputs[1].links[0].from_node

        def background_image(background):
            return background.inputs['Color'].links[0].from_node.image

        assert background_image(mix.inputs[2].links[0].from_node) == high_detail_sky
        assert background_image(reflection_mix.inputs[1].links[0].from_node) == (
            filtered_sky if strip_sun else standard_sky)
        assert background_image(reflection_mix.inputs[2].links[0].from_node) == (
            filtered_sky if strip_sun else high_detail_sky)
finally:
    renderer.load_environment_image = load_environment_image
    renderer.diffuse_sky_image = diffuse_sky_image
    for test_image in (standard_sky, high_detail_sky, filtered_sky):
        bpy.data.images.remove(test_image)

garden = bpy.data.images.new('Regression standard garden panorama', 32, 16)
garden_high = bpy.data.images.new('Regression high-detail garden panorama', 64, 32)
filtered_garden = bpy.data.images.new('Regression garden without compact source', 32, 16)
try:
    renderer.diffuse_sky_image = lambda _: filtered_garden
    for backdrop, asset in (
            ('courtyard.hdr', 'residential-garden-8k.exr'),
            ('suburban-garden.hdr', 'suburban-garden-8k.hdr')):
        renderer.load_environment_image = lambda name, **_: {
            backdrop: garden, asset: garden_high,
        }.get(name)
        for strip_sun, allow_high_detail in ((False, True), (True, True), (False, False)):
            renderer.configure_world({'lighting': {
                'hdri': backdrop, 'backdropHdri': backdrop, 'highDetailBackdrop': True,
                'backdropReflections': True, 'removeSkySun': strip_sun,
                'backdropExposure': 2, 'backdropReflectionExposure': 0,
            }}, allow_high_detail_backdrop=allow_high_detail)
            tree = bpy.context.scene.world.node_tree
            mix = tree.nodes.get('World Output').inputs['Surface'].links[0].from_node
            reflection_mix = mix.inputs[1].links[0].from_node
            assert background_image(mix.inputs[2].links[0].from_node) == (
                garden_high if allow_high_detail else garden)
            for branch in (1, 2):
                assert background_image(reflection_mix.inputs[branch].links[0].from_node) == (
                    filtered_garden if strip_sun else garden)
finally:
    renderer.load_environment_image = load_environment_image
    renderer.diffuse_sky_image = diffuse_sky_image
    for test_image in (garden, garden_high, filtered_garden):
        bpy.data.images.remove(test_image)


for colour in (0, 50, 100):
    renderer.configure_world({'lighting': {'hdri': 'park.hdr', 'backdropHdri': 'night.hdr',
        'skyColorPercent': colour, 'hdriStrength': 2, 'backdropExposure': -2}})
    tree = bpy.context.scene.world.node_tree
    branches = tree.nodes.get('World Output').inputs['Surface'].links[0].from_node
    sky = branches.inputs[1].links[0].from_node
    plate = branches.inputs[2].links[0].from_node
    assert sky.inputs['Strength'].default_value == 2
    assert plate.inputs['Strength'].default_value == .25
    assert plate.inputs['Color'].links[0].from_node.type == 'TEX_ENVIRONMENT'
    color_node = sky.inputs['Color'].links[0].from_node
    if colour < 100:
        assert color_node.type == 'MIX_RGB' and color_node.inputs[0].default_value == colour / 100
        assert color_node.inputs[1].links[0].from_node.type == 'RGBTOBW'
        assert color_node.inputs[2].links[0].from_node.type == 'TEX_ENVIRONMENT'
    else:
        assert color_node.type == 'TEX_ENVIRONMENT'

for lighting, expected in [
    ({'timeOfDay': 'noon'}, 1),
    ({'timeOfDay': 'noon', 'sun': {'azimuthDeg': 180, 'elevationDeg': 28, 'strength': 0}}, 0),
    ({'timeOfDay': 'night'}, 0),
]:
    renderer.reset_scene()
    renderer.configure_world({'lighting': lighting})
    assert sum(obj.type == 'LIGHT' and obj.data.type == 'SUN' for obj in bpy.data.objects) == expected

renderer.reset_scene()
for tone, transform, look in [
    ('soft', 'AgX', 'AgX - Medium Low Contrast'),
    ('balanced', 'AgX', 'None'),
    ('crisp', 'AgX', 'AgX - Medium High Contrast'),
    ('high-contrast', 'AgX', 'AgX - High Contrast'),
    ('pbr-neutral', 'Khronos PBR Neutral', 'None'),
]:
    renderer.configure_world({'lighting': {
        'tone': tone, 'exposure': .6, 'whiteBalanceKelvin': 4300, 'whiteBalanceTint': -18,
    }})
    view = bpy.context.scene.view_settings
    assert view.view_transform == transform and view.look == look
    assert abs(view.exposure - .6) < .001
    assert view.white_balance_temperature == 4300 and view.white_balance_tint == -18

for lighting, expected in [
    ({'timeOfDay': 'night'}, 4100),
    ({'timeOfDay': 'night', 'whiteBalanceKelvin': 3300}, 3300),
    ({'timeOfDay': 'noon', 'whiteBalanceKelvin': 5700}, 5700),
    ({'timeOfDay': 'noon'}, None),
]:
    renderer.configure_world({'lighting': lighting})
    view = bpy.context.scene.view_settings
    assert view.use_white_balance == (expected is not None)
    if expected is not None:
        assert view.white_balance_temperature == expected
        assert view.white_balance_tint == 10

renderer.reset_scene()
geometry = {
    'columns': 2, 'rows': 2,
    'positions': [-.5, .5, 0, .5, .5, 0, -.5, -.5, 0, .5, -.5, 0,
                  -.5, .5, -.014, .5, .5, -.014, -.5, -.5, -.014, .5, -.5, -.014],
    'indices': [0, 2, 1, 1, 2, 3, 4, 5, 6, 5, 7, 6, 0, 1, 5, 0, 5, 4],
}
cloth = {'mesh': geometry, 'center': [1000, 1000, 40], 'size': [650, 2400, 100],
         'yaw': 0, 'color': '#baa079', 'roughness': .9}
gathered = {**geometry, 'positions': geometry['positions'].copy()}
gathered['positions'][6:12] = [-.28, -.5, -.1, .28, -.5, .1]
renderer.build_scene({'rooms': [{'furniture': [{'id': 'test-linen', 'parts': [
    {**cloth, 'mesh': gathered, 'linen': 'curtain'}, {**cloth, 'linen': 'duvet'},
]}]}]})
curtain = bpy.data.objects['Furniture-test-linen-0'].data
assert len(curtain.vertices) == 4 and len(curtain.polygons) == 2
assert {tuple(uv.uv) for uv in curtain.uv_layers['Fabric'].data} == {(0, 0), (0, 1), (1, 0), (1, 1)}
assert curtain.uv_layers.active.name == 'Fabric'
weave = curtain.uv_layers[renderer.CURTAIN_WEAVE_UV]
weave_coords = {loop.vertex_index: weave.data[loop.index].uv.copy() for loop in curtain.loops}
for indices, axis in (((0, 1), 0), ((2, 3), 0), ((0, 2), 1), ((1, 3), 1)):
    a, b = indices
    assert math.isclose(weave_coords[b][axis] - weave_coords[a][axis],
                        (curtain.vertices[b].co - curtain.vertices[a].co).length, abs_tol=1e-6)
# Separate woven surface distances from normalized cloth UVs for turned hems.
distances = curtain.uv_layers[renderer.CURTAIN_HEM_UV]
assert all(tuple(uv.uv) == (0, 0) for uv in distances.data)
header = [(0, 0, .40), (.018, .006, .40), (.27, .014, .40)]
middle = [(0, 0, .18), (.027, .011, .18), (.21, .023, .18)]
foot = [(0, 0, 0), (.032, .012, 0), (.20, .025, 0)]
vertices = [*header, *middle, *foot]
mesh = bpy.data.meshes.new('Gathered hem distance witness')
mesh.from_pydata(vertices, [], [(0, 3, 4, 1), (1, 4, 5, 2), (3, 6, 7, 4), (4, 7, 8, 5)])
renderer.map_linen_uvs(mesh, vertices, 3, 3, 270, True, 400)
hems = mesh.uv_layers[renderer.CURTAIN_HEM_UV]
coords = {loop.vertex_index: hems.data[loop.index].uv.copy() for loop in mesh.loops}
assert math.isclose(coords[1].x, math.hypot(.018, .006), abs_tol=1e-6)
assert math.isclose(coords[7].x, math.hypot(.032, .012), abs_tol=1e-6)
assert math.isclose(coords[4].y, math.dist(middle[1], foot[1]), abs_tol=1e-6)
assert coords[4].x > coords[1].x and coords[1].y == coords[7].y == 0
assert mesh.uv_layers.active.name == 'Fabric'

nodes = curtain.materials[0].node_tree.nodes
hem_uv = next(node for node in nodes if node.type == 'UVMAP' and node.uv_map == renderer.CURTAIN_HEM_UV)
hem_axes = hem_uv.outputs['UV'].links[0].to_node
for axis, width in [('X', .014), ('Y', .058)]:
    edge = hem_axes.outputs[axis].links[0].to_node
    assert math.isclose(edge.inputs['From Min'].default_value, width - .002, abs_tol=1e-6)
    assert math.isclose(edge.inputs['From Max'].default_value, width + .002, abs_tol=1e-6)
for name in ('weave-tone.png', 'weave-roughness.png'):
    scan = next(n for n in nodes if n.type == 'TEX_IMAGE' and n.image.name == name)
    mapping = scan.inputs['Vector'].links[0].from_node
    assert mapping.inputs[0].links[0].from_node.uv_map == renderer.CURTAIN_WEAVE_UV
    assert mapping.inputs['Scale'].default_value == 2
blend = next(node for node in nodes if node.type == 'MIX_SHADER')
assert blend.inputs[0].links[0].from_node.operation == 'MULTIPLY'
assert blend.inputs[2].links[0].from_node.type == 'BSDF_TRANSLUCENT'
assert any(node.type == 'BSDF_TRANSPARENT' for node in nodes)
for fabric, bounds, clear in [('sheer', (.32, .56), True), ('dim-out', (.008, .024), False)]:
    material = renderer.make_pbr_material(fabric, '#baa079', finish='curtain-sheet', curtain_fabric=fabric)
    tree = material.node_tree
    scatter = next(node for node in tree.nodes if node.label == 'Scattering through the yarn')
    attenuation = scatter.inputs[0].links[0].from_node
    level = attenuation.inputs[1].links[0].from_node.inputs
    assert abs(level['To Min'].default_value - bounds[0]) < 1e-6
    assert abs(level['To Max'].default_value - bounds[1]) < 1e-6
    assert any(node.type == 'BSDF_TRANSPARENT' for node in tree.nodes) == clear
    assert tree.nodes.get('Principled BSDF').inputs['Emission Strength'].default_value == 0
    output = tree.get_output_node('EEVEE')
    assert (output.target == 'EEVEE') == clear
    assert any(node.type == 'OUTPUT_AOV' and node.aov_name == renderer.SHEER_FABRIC_PASS
               for node in tree.nodes) == clear
    if clear:
        assert output.inputs['Thickness'].links[0].from_socket.default_value == 0
        fast_porous = output.inputs['Surface'].links[0].from_node
        primary_porous = tree.get_output_node('CYCLES').inputs['Surface'].links[0].from_node
        assert fast_porous.inputs[0].links[0].from_socket == primary_porous.inputs[0].links[0].from_socket
        fast_scatter = fast_porous.inputs[1].links[0].from_node
        fast_level = fast_scatter.inputs[0].links[0].from_node.inputs[1].links[0].from_node.inputs
        assert abs(fast_level['To Min'].default_value - .52) < 1e-6
        assert abs(fast_level['To Max'].default_value - .78) < 1e-6
duvet = bpy.data.objects['Furniture-test-linen-1'].data
assert len(duvet.vertices) == len(geometry['positions']) // 3 and len(duvet.polygons) == len(geometry['indices']) // 3
assert all(node.type != 'BSDF_TRANSLUCENT' for node in duvet.materials[0].node_tree.nodes)

renderer.reset_scene()
fixture = {
    'x': 950, 'y': 2700, 'z': 1200, 'power': 4.8, 'beamDeg': 30,
    'target': {'x': 120, 'y': 1216, 'z': 1850},
    'housing': {'style': 'magnetic-track', 'width': 1200, 'depth': 32, 'height': 28,
                'angle': math.pi / 2, 'area': False, 'points': [{'x': 0, 'y': y} for y in [-384, 0, 384]],
                'optic': {'lensRadiusMm': 17, 'rimRadiusMm': 22, 'recessMm': 3.5}},
}
renderer.add_architectural_light(fixture, {}, 0)
target = Vector(renderer.blender_point((.12, 1.216, 1.85)))
for prefix in ('Magnetic spot head', 'LED optic', 'Spot optic bezel', 'magnetic-track emitter'):
    parts = [obj for obj in bpy.data.objects if obj.name.startswith(prefix)]
    assert len(parts) == 3, (prefix, parts)
    for part in parts:
        axis = part.rotation_euler.to_quaternion() @ Vector((0, 0, -1))
        assert (axis - (target - part.location).normalized()).length < 1e-5, part.name
        if prefix == 'Spot optic bezel':
            assert not part.visible_shadow
            assert abs(min(vertex.co.z for vertex in part.data.vertices) + .0035) < 1e-6
        if prefix == 'magnetic-track emitter':
            assert abs(part.data.shadow_soft_size - .017) < 1e-6
assert abs(sum(obj.data.energy for obj in bpy.data.objects if obj.type == 'LIGHT') - 4.8) < 1e-5

renderer.reset_scene()
mini = {**fixture, 'housing': {'style': 'mini-spot', 'width': 42, 'depth': 42, 'height': 56,
        'angle': 0, 'area': False, 'points': [{'x': 0, 'y': 0}],
        'optic': {'lensRadiusMm': 13.86, 'rimRadiusMm': 19, 'recessMm': 3.5}}}
previous_engine = bpy.context.scene.render.engine
bpy.context.scene.render.engine = 'CYCLES'
renderer.add_architectural_light(mini, {}, 0)
for name in ('Mini spot head', 'LED optic', 'Spot optic bezel', 'mini-spot emitter'):
    part = bpy.data.objects[name]
    axis = part.rotation_euler.to_quaternion() @ Vector((0, 0, -1))
    assert (axis - (target - part.location).normalized()).length < 1e-5, name
mount = bpy.data.objects['mini-spot housing']
head = bpy.data.objects['Mini spot head']
axis = head.rotation_euler.to_quaternion() @ Vector((0, 0, -1))
assert abs(mount.location.z - (2.7 - .0105)) < 1e-6
assert (head.location - axis * .0175 - Vector((.95, -1.2, 2.679))).length < 1e-6
assert abs(bpy.data.objects['mini-spot emitter'].data.energy - mini['power']) < 1e-5
optic = bpy.data.objects['LED optic']
emitter = bpy.data.objects['mini-spot emitter']
assert optic.visible_camera and not optic.visible_glossy and not optic.visible_transmission
assert emitter.visible_glossy and emitter.visible_transmission
bpy.context.scene.render.engine = previous_engine

for face, normal in [
    ({'center': {'x': 0, 'y': 0, 'z': 0}, 'normal': {'x': 0, 'y': 0, 'z': 1},
      'breadth': 23, 'tilt': math.pi}, Vector((0, 0, 1))),
    ({'center': {'x': -11.5, 'y': 0, 'z': -8.5}, 'normal': {'x': -1, 'y': 0, 'z': 0},
      'breadth': 17, 'tilt': -math.pi / 2}, Vector((-1, 0, 0))),
]:
    renderer.reset_scene()
    previous_engine = bpy.context.scene.render.engine
    bpy.context.scene.render.engine = 'BLENDER_EEVEE'
    housing = {'style': 'led-profile', 'width': 1200, 'depth': 23, 'height': 17,
               'angle': math.pi / 2, 'area': True, 'points': [{'x': 0, 'y': 0}], 'profileFace': face}
    renderer.add_architectural_light({**fixture, 'housing': housing}, {}, 0)
    emitter = bpy.data.objects['led-profile emitter']
    diffuser = bpy.data.objects['LED diffuser']
    for obj in (emitter, diffuser):
        axis = obj.rotation_euler.to_quaternion() @ Vector((0, 0, -1))
        assert (axis - normal).length < 1e-6, (obj.name, tuple(axis), tuple(normal))
    assert (emitter.location - diffuser.location - .004 * normal).length < 1e-6
    assert abs(emitter.data.size_y - face['breadth'] * .00082) < 1e-6
    assert not diffuser.visible_diffuse and not diffuser.visible_shadow
    renderer.reset_scene()
    bpy.context.scene.render.engine = 'CYCLES'
    renderer.add_architectural_light({**fixture, 'housing': housing, 'normalizeLuminousOutput': True}, {}, 0, .5)
    assert not bpy.data.objects.get('led-profile emitter')
    diffuser = bpy.data.objects['LED diffuser']
    bpy.context.view_layer.update()
    assert (diffuser.matrix_world.to_3x3() @ diffuser.data.polygons[0].normal - normal).length < 1e-6
    material = diffuser.data.materials[0]
    assert material.cycles.emission_sampling == 'FRONT'
    assert renderer.has_fixture_emission(diffuser)
    assert diffuser['lamna_white_balance_weight'] == fixture['power'] * .5
    emit = material.node_tree.nodes.get('Emission')
    rgb = emit.inputs['Color'].default_value[:3]
    luminance = sum(channel * weight for channel, weight in zip(rgb, (.2126, .7152, .0722)))
    aperture_area = (housing['width'] * .00096) * (face['breadth'] * .00082)
    assert math.isclose(emit.inputs['Strength'].default_value * math.pi * aperture_area * max(.05, luminance),
                        fixture['power'] * .5, rel_tol=1e-6)
    bpy.context.scene.render.engine = previous_engine


def photometric_power(light):
    return light.energy * sum(a * b for a, b in zip(light.color, (.2126, .7152, .0722)))


for beam in (12, 36, 72):
    renderer.reset_scene()
    for normalize in (True, False):
        renderer.build_scene({'rooms': [{'lights': [{
            'x': 950, 'y': 2600, 'z': 1200, 'power': 3, 'beamDeg': beam, 'kind': 'spot',
            'color': '#ffc48d', 'normalizeBeamFlux': normalize, 'normalizeLuminousOutput': True,
        }]}]})
    rated, explicit = sorted((obj.data for obj in bpy.data.objects if obj.type == 'LIGHT'),
                             key=lambda data: data.energy, reverse=True)
    fraction = (1 - math.cos(rated.spot_size / 2)) * (1 - rated.spot_blend / 2) / 2
    assert abs(photometric_power(rated) * fraction - 3) < 1e-5
    assert abs(photometric_power(explicit) - 3) < 1e-5


renderer.reset_scene()
rated_cob = {
    'x': 1200, 'y': 2900, 'z': 1400, 'power': 2, 'kind': 'recessed', 'beamDeg': 68,
    'normalizeBeamFlux': True, 'normalizeLuminousOutput': True,
    'housing': {'style': 'cob-downlight', 'width': 78, 'depth': 78, 'height': 20,
                'angle': 0, 'area': False, 'points': [{'x': 0, 'y': 0}],
                'optic': {'lensRadiusMm': 25.74, 'rimRadiusMm': 35, 'recessMm': 3.5}},
}
previous_engine = bpy.context.scene.render.engine
bpy.context.scene.render.engine = 'CYCLES'
for x, rated in ((1200, True), (1800, True), (2400, False)):
    renderer.add_architectural_light({**rated_cob, 'x': x, 'normalizeBeamFlux': rated}, {}, x)
emitters = sorted((obj for obj in bpy.data.objects if obj.type == 'LIGHT'), key=lambda obj: obj.location.x)
housings = sorted((obj for obj in bpy.data.objects if obj.name.startswith('cob-downlight housing')),
                  key=lambda obj: obj.location.x)
assert len(emitters) == len(housings) == 3
for emitter, housing in zip(emitters[:2], housings[:2]):
    blockers = emitter.light_linking.blocker_collection
    # Keep the other fixtures in each beam's shadow calculation.
    assert list(blockers.objects) == [housing]
    assert blockers.collection_objects[0].light_linking.link_state == 'EXCLUDE'
    assert housing.visible_shadow
assert emitters[2].light_linking.blocker_collection is None
renderer.reset_scene()
assert not any(col.get('lamna_fixture_shadow_exclusion') for col in bpy.data.collections)
bpy.context.scene.render.engine = previous_engine


ies = ('IESNA:LM-63-2002\nTILT=NONE\n1 -1 1 3 3 1 2 0 0 0\n1 1 10\n'
       '0 45 90\n0 180 360\n40 850 0\n40 20 0\n40 850 0\n')
uniform_profile = [float(v) for v in '1 -1 1 2 1 1 2 0 0 0 1 1 10 0 90 0 100 100'.split()]
assert abs(renderer.ies_profile_flux(uniform_profile) - 200 * math.pi) < 1e-8
for width in (1, 18, 38, 120, 180):
    text = renderer.symmetric_beam_profile(width)
    values = list(map(float, text.split('TILT=NONE')[1].split()))
    count = int(values[3])
    angles = values[13:13+count]
    levels = values[14+count:]
    assert renderer.ies_profile_flux(values) > 0
    assert abs(levels[angles.index(width/2)] / levels[0] - .5) < 1e-6
renderer.reset_scene()
renderer.build_scene({'rooms': [{'lights': [{'kind': 'recessed', 'ies': 'recessed-wide',
    'beamDeg': 38, 'emitterDiameterMm': 80, 'power': 3, 'normalizeBeamFlux': True}]}]})
downlight, = [obj.data for obj in bpy.data.objects if obj.type == 'LIGHT']
assert downlight.type == 'POINT' and abs(downlight.shadow_soft_size - .04) < 1e-6
assert any(node.type == 'TEX_IES' for node in downlight.node_tree.nodes)
profile_fixture = {'x': 950, 'y': 2600, 'z': 1200, 'power': 3, 'beamDeg': 18, 'kind': 'wall-wash',
                   'iesText': ies, 'normalizeBeamFlux': True}
for use_ies, profile in [(True, ies), (False, ies), (True, ies[:-7])]:
    renderer.reset_scene()
    renderer.build_scene({'rooms': [{'lights': [{**profile_fixture, 'iesText': profile}]}]}, use_ies=use_ies)
    source, = [obj.data for obj in bpy.data.objects if obj.type == 'LIGHT']
    attached = use_ies and profile == ies
    assert source.type == ('POINT' if attached else 'SPOT')
    if attached:
        ies_node = next(node for node in source.node_tree.nodes if node.type == 'TEX_IES')
        assert ies_node.ies.as_string().endswith('40 850 0')
    else:
        assert not source.node_tree or all(node.type != 'TEX_IES' for node in source.node_tree.nodes)

renderer.reset_scene()
renderer.build_scene({'rooms': [{'lights': [{**profile_fixture, 'iesRotationDeg': 90,
                                             'aim': {'x': 350, 'y': -900, 'z': 600}}]}]})
emitter, = [obj for obj in bpy.data.objects if obj.type == 'LIGHT']
axis = Vector(renderer.blender_point((350, 600, -900))).normalized()
rotation = emitter.rotation_euler.to_quaternion()
assert (rotation @ Vector((0, 0, -1)) - axis).length < 1e-6
default_up = axis.to_track_quat('-Z', 'Y') @ Vector((0, 1, 0))
assert abs((rotation @ Vector((0, 1, 0))).dot(default_up)) < 1e-6


for color in ('#ffc48d', '#edf3ff'):
    renderer.reset_scene()
    renderer.add_architectural_light({**fixture, 'color': color, 'normalizeLuminousOutput': True}, {}, 0, .35)
    lamps = [o.data for o in bpy.data.objects if o.type == 'LIGHT']
    assert abs(sum(map(photometric_power, lamps)) - 4.8 * .35) < 1e-5

renderer.reset_scene()
targets = [{'x': 120, 'y': 840, 'z': 1300}, None, {'x': 120, 'y': 1560, 'z': 830}]
renderer.add_architectural_light({**fixture, 'headTargets': targets}, {}, 0)
for index, part in enumerate(sorted((obj for obj in bpy.data.objects if obj.name.startswith('magnetic-track emitter')),
                                   key=lambda obj: -obj.location.y)):
    aim = targets[index] or fixture['target']
    point = Vector(renderer.blender_point((aim['x']/1000, aim['y']/1000, aim['z']/1000)))
    axis = part.rotation_euler.to_quaternion() @ Vector((0, 0, -1))
    assert (axis - (point - part.location).normalized()).length < 1e-5, part.name

renderer.reset_scene()
renderer.add_architectural_light({**fixture, 'normalizeBeamFlux': True}, {}, 0)
spots = [obj.data for obj in bpy.data.objects if obj.type == 'LIGHT']
fraction = .5 * (1 - math.cos(math.radians(15))) * (1 - .36 / 2)
assert len(spots) == 3 and abs(sum(spot.energy for spot in spots) * fraction - fixture['power']) < 1e-5

renderer.reset_scene()
renderer.add_architectural_light({**fixture, 'headOutputPercent': [0, 50, 100],
                                'beamEdgeSoftness': 80, 'normalizeBeamFlux': True}, {}, 0)
spots = sorted((obj.data for obj in bpy.data.objects if obj.type == 'LIGHT'), key=lambda s: s.energy)
assert sum(obj.name.startswith('Magnetic spot head') for obj in bpy.data.objects) == 3
assert len(spots) == 2 and all(abs(s.spot_blend - .8) < 1e-6 for s in spots)
fraction = .5 * (1 - math.cos(math.radians(15))) * (1 - .8 / 2)
assert abs(spots[0].energy * fraction - fixture['power'] / 6) < 1e-5
assert abs(spots[1].energy * fraction - fixture['power'] / 3) < 1e-5

shade = renderer.make_pbr_material('Lamp fabric', '#eee3d1', .86, finish='lamp-shade')
cycles_shade = shade.node_tree.get_output_node('CYCLES').inputs['Surface'].links[0].from_node
eevee_shade = shade.node_tree.get_output_node('EEVEE').inputs['Surface'].links[0].from_node
assert abs(cycles_shade.inputs[0].default_value - .38) < 1e-6
assert abs(eevee_shade.inputs[1].links[0].from_node.inputs[0].default_value - .65) < 1e-6
assert cycles_shade.inputs[2].links[0].from_node == eevee_shade.inputs[1].links[0].from_node.inputs[2].links[0].from_node
assert not any(node.type == 'EMISSION' for node in shade.node_tree.nodes)

for powered in (False, True):
    renderer.reset_scene()
    bulb = {'shape': 'sphere', 'center': [1000, 1450, 500], 'size': [58, 58, 58],
            'yaw': 0, 'color': '#ffcea6', 'roughness': .3}
    if powered:
        bulb.update(lightBulb={'lumens': 900, 'radiusMm': 29}, emission=2)
    renderer.build_scene({'rooms': [{'furniture': [{'id': 'floor-lamp', 'parts': [bulb]}]}]})
    glass = bpy.data.objects['Furniture-floor-lamp-0']
    assert tuple(round(v, 3) for v in glass.location) == (1, -.5, 1.45)
    lamps = [obj for obj in bpy.data.objects if obj.type == 'LIGHT']
    assert len(lamps) == int(powered)
    if powered:
        light, = lamps
        assert not glass.visible_shadow and not glass.visible_diffuse
        assert light.data.type == 'POINT' and abs(photometric_power(light.data) - 3) < 1e-5
        assert (light.location - glass.location).length < .00001

for percent in (0, 35, 100):
    renderer.reset_scene()
    payload = {'rooms': [{'lights': [fixture], 'furniture': [{'id': 'floor-lamp', 'parts': [bulb]}]}],
               'lighting': {'timeOfDay': 'noon', 'fixtureOutputPercent': percent}}
    renderer.build_scene(payload)
    assert sum(o.name.startswith('Magnetic spot head') for o in bpy.data.objects) == 3
    assert 'Furniture-floor-lamp-0' in bpy.data.objects
    lamps = [o for o in bpy.data.objects if o.type == 'LIGHT']
    assert len(lamps) == (4 if percent else 0)
    total = sum(photometric_power(o.data) if o.data.type == 'POINT' else o.data.energy for o in lamps)
    assert abs(total - (4.8 + 3) * percent / 100) < 1e-5
    renderer.configure_world(payload)
    sun = next(o for o in bpy.data.objects if o.type == 'LIGHT' and o.data.type == 'SUN')
    assert sun.data.energy > 0

for percent in (0, 40, 100):
    renderer.reset_scene()
    face = {'shape': 'box', 'center': [1020, 1520, 500], 'size': [598, 2, 25], 'yaw': .9,
            'color': '#ffcea6', 'roughness': .55, 'emission': 2,
            'lightBulb': {'lumens': 120, 'downwardArea': True, 'radiusMm': 0}}
    renderer.build_scene({'rooms': [{'furniture': [{'id': 'catalogue-strip', 'parts': [face]}]}],
                          'lighting': {'fixtureOutputOverrides': {'catalogue-strip': percent}}})
    lamps = [obj for obj in bpy.data.objects if obj.type == 'LIGHT']
    assert len(lamps) == int(percent > 0), (percent, [(o.name, o.data.type) for o in lamps])
    if percent:
        source, = lamps
        assert source.data.type == 'AREA' and source.data.shape == 'RECTANGLE'
        assert math.isclose(source.data.size, .598, abs_tol=1e-6)
        assert math.isclose(source.data.size_y, .025, abs_tol=1e-6)
        assert math.isclose(source.location.z, 1.518, abs_tol=1e-6)
        assert math.isclose(source.rotation_euler.z, .9, abs_tol=1e-6)
        assert abs(photometric_power(source.data) - .4 * percent / 100) < 1e-5

for balance in (0, 25, 100):
    renderer.reset_scene()
    renderer.build_scene({'rooms': [{'furniture': [{'id': 'dining', 'parts': [bulb]},
                                                   {'id': 'hall', 'parts': [bulb]}]}],
                          'lighting': {'fixtureOutputPercent': 80, 'fixtureOutputOverrides': {'dining': balance}}})
    for name, fraction in [('dining', .8 * balance / 100), ('hall', .8)]:
        globe = bpy.data.objects['Furniture-' + name + '-0']
        point = bpy.context.scene.objects.get(globe.name + '-bulb')
        bsdf = globe.data.materials[0].node_tree.nodes.get('Principled BSDF')
        assert abs(bsdf.inputs['Emission Strength'].default_value - 2 * fraction) < 1e-5
        assert (point is None) == (fraction == 0)
        if point:
            assert abs(photometric_power(point.data) - 3 * fraction) < 1e-5

renderer.reset_scene()
renderer.build_scene({'rooms': [{'furniture': [{'id': 'test-shade', 'parts': [bulb]}]}]}, use_ies=True)
globe = bpy.data.objects['Furniture-test-shade-0']
shade = globe.data.materials[0]
assert shade.cycles.emission_sampling == 'NONE'
assert shade.node_tree.nodes.get('Principled BSDF').inputs['Emission Strength'].default_value == 2
assert abs(photometric_power(bpy.data.objects[globe.name + '-bulb'].data) - 3) < 1e-5

renderer.reset_scene()
payload = {'rooms': [{'lights': [{**fixture, 'id': 'track', 'headOutputPercent': [100, 50, 0]},
                                 {'id': 'accent', 'kind': 'spot', 'power': 4},
                                 {'id': 'panel', 'kind': 'pendant', 'power': 4}]}],
           'lighting': {'fixtureOutputPercent': 80, 'fixtureOutputOverrides': {'track': 25, 'accent': 0}}}
renderer.build_scene(payload)
head_lights = [o.data.energy for o in bpy.data.objects if o.name.startswith('magnetic-track emitter')]
assert len(head_lights) == 2 and math.isclose(sum(head_lights), .48, abs_tol=1e-5)
other_lights = [o.data.energy for o in bpy.data.objects if o.type == 'LIGHT' and o.data.type == 'POINT']
assert len(other_lights) == 1 and math.isclose(other_lights[0], 3.2, abs_tol=1e-5)

for tile_width, tile_height, gap, pattern in [(600, 600, 3, 'grid'), (900, 300, 2, 'running-bond'), (600, 600, 0, 'grid')]:
    renderer.reset_scene()
    ring = [{'x': x, 'y': y} for x, y in [(-100, -200), (1500, -200), (1500, 1250), (-100, 1250)]]
    renderer.add_floor_tiling({'id': 'sample', 'polygon': ring, 'origin': {'x': 50, 'y': 100},
                               'color': '#cccccc', 'tileWidth': tile_width, 'tileHeight': tile_height,
                               'grout': gap, 'rotation': 17, 'pattern': pattern})
    mesh = bpy.data.objects['Floor tile area-sample'].data
    tree = mesh.materials[0].node_tree
    shader = tree.nodes.get('Principled BSDF')
    assert all(shader.inputs[name].is_linked for name in ('Normal', 'Roughness', 'Base Color'))
    assert sum(node.type == 'BUMP' for node in tree.nodes) == (2 if gap else 1)
    assert any(node.type == 'TEX_WHITE_NOISE' for node in tree.nodes)
    assert any(node.type == 'VECTOR_ROTATE' for node in tree.nodes)
    layers = mesh.uv_layers['Tile pitches'].data
    cosine, sine = math.cos(math.radians(17)), math.sin(math.radians(17))
    for loop in mesh.loops:
        point = ring[loop.vertex_index]
        x, y = point['x'] - 50, point['y'] - 100
        u, v = layers[loop.index].uv
        assert abs(u - (x * cosine + y * sine) / (tile_width + gap)) < 1e-6
        assert abs(v - (-x * sine + y * cosine) / (tile_height + gap)) < 1e-6

renderer.reset_scene()
ceramic = {'tileWidth': 300, 'tileHeight': 450, 'grout': 4, 'color': '#719996'}
for width, height in ((900,140),(140,900)):
    oak = {**ceramic, 'tileWidth':width, 'tileHeight':height, 'surfaceMaterial':'natural-oak', 'woodRepeatMm':1200}
    material = renderer.tile_surface_material(oak)
    nodes = material.node_tree.nodes
    maps = [n for n in nodes if n.type == 'TEX_IMAGE']
    assert {n.image.name for n in maps} == {'oak-color.jpg','oak-normal.jpg','oak-roughness.jpg'}
    assert all(n.inputs['Vector'].links[0].from_node == maps[0].inputs['Vector'].links[0].from_node for n in maps)
    pores = next(n for n in nodes if n.type == 'NORMAL_MAP')
    assert pores.inputs['Color'].is_linked
    assert renderer.tile_surface_material({**oak, 'woodRepeatMm':600}) != material
for finish in ('white', 'grey'):
    tile = {**ceramic, 'surfaceMaterial': finish + '-marble', 'stoneRepeatMm': 1250}
    material = renderer.tile_surface_material(tile)
    maps = [n for n in material.node_tree.nodes if n.type == 'TEX_IMAGE']
    assert {n.image.name for n in maps} == {'marble-' + finish + '-' + kind + '.jpg' for kind in ('color', 'height', 'roughness')}
    uv = maps[0].inputs['Vector'].links[0].from_node
    assert all(n.inputs['Vector'].links[0].from_node == uv for n in maps)
    for axis, pitch in [('X', 304), ('Y', 454)]:
        assert abs(uv.inputs[axis].links[0].from_node.inputs[1].default_value - pitch / 1250) < 1e-6
    assert renderer.tile_surface_material({**tile, 'stoneRepeatMm': 500}) != material

room_tile = {
    **ceramic, 'id': 'room-finish-uv-test', 'surfaceMaterial': 'room-finish',
    'origin': {'x': 100, 'y': 150},
    'polygon': [{'x': x, 'y': y} for x, y in ((100, 150), (1300, 150), (1300, 1050), (100, 1050))],
    'roomFinishRepeat': {'widthMm': 1200, 'heightMm': 900},
}
maps_path = script.parent / 'surfaces'
room_tile = renderer.resolve_floor_tiling(room_tile, {
    'color': '#ccc9c3', 'albedo': str(maps_path / 'marble-grey-color.jpg'),
    'roughnessMap': str(maps_path / 'marble-grey-roughness.jpg'),
    'normalMap': str(maps_path / 'oak-normal.jpg'),
})
renderer.add_floor_tiling(room_tile)
tile_mesh = bpy.data.objects['Floor tile area-room-finish-uv-test'].data
assert tile_mesh.uv_layers.active.name == 'Tile pitches'
assert tile_mesh.uv_layers.active.active_render
photo_uv = tile_mesh.uv_layers['Room finish UV']
for loop in tile_mesh.loops:
    x, y, _ = tile_mesh.vertices[loop.vertex_index].co
    u, v = photo_uv.data[loop.index].uv
    assert math.isclose(u, x / 1.2, abs_tol=1e-6)
    assert math.isclose(v, -y / .9, abs_tol=1e-6)
tile_nodes = tile_mesh.materials[0].node_tree.nodes
room_maps = [node for node in tile_nodes if node.type == 'TEX_IMAGE' and
             Path(node.image.filepath).name in {'marble-grey-color.jpg', 'marble-grey-roughness.jpg', 'oak-normal.jpg'}]
assert len(room_maps) == 3
assert all(node.inputs['Vector'].links[0].from_node.uv_map == photo_uv.name for node in room_maps)
assert next(node for node in tile_nodes if node.type == 'NORMAL_MAP').inputs['Strength'].is_linked
mirrored_tile = {**room_tile, 'roomFinish': {**room_tile['roomFinish'], 'mirrored': True}}
mirrored_material = renderer.tile_surface_material(mirrored_tile)
assert mirrored_material != tile_mesh.materials[0]
mirrored_maps = [node for node in mirrored_material.node_tree.nodes if node.type == 'TEX_IMAGE'
                 and Path(node.image.filepath).name in {'marble-grey-color.jpg', 'marble-grey-roughness.jpg', 'oak-normal.jpg'}]
assert len(mirrored_maps) == 3
assert all(node.extension == 'MIRROR' and node.inputs['Vector'].links[0].from_node.uv_map == photo_uv.name
           for node in mirrored_maps)
mirrored_normal = next(node for node in mirrored_material.node_tree.nodes if node.type == 'NORMAL_MAP')
assert mirrored_normal.uv_map == photo_uv.name
assert mirrored_normal.inputs['Color'].links[0].from_node.type == 'COMBINE_COLOR'
mirrored_axes = next(node for node in mirrored_material.node_tree.nodes if node.type == 'SEPXYZ'
                     and node.inputs[0].links[0].from_node.type == 'UVMAP')
assert mirrored_axes.inputs[0].links[0].from_node.uv_map == photo_uv.name
assert renderer.tile_surface_material(room_tile) == tile_mesh.materials[0]

wall_spec = {'side': 1, 'from': 0, 'to': .8, 'width': 1600, 'bottom': 500, 'top': 2500,
     'u': 120, 'v': 300, 'layer': 0, 'laminate': {'sampleWidthMm': 1220, 'sampleHeightMm': 2440},
     'laminateAlbedo': str(maps_path / 'oak-color.jpg'),
     'laminateRoughnessMap': str(maps_path / 'oak-roughness.jpg'),
     'laminateNormalMap': str(maps_path / 'oak-normal.jpg')}
laminate_wall = renderer.add_wall_finish('Mapped laminate wall', wall_spec, 0, 0, 2, .12, .1)
wall_nodes = laminate_wall.data.materials[0].node_tree.nodes
wall_images = [node for node in wall_nodes if node.type == 'TEX_IMAGE']
assert len(wall_images) == 3
assert all(node.inputs['Vector'].links[0].from_node.uv_map == 'Laminate sample' for node in wall_images)
assert next(node for node in wall_nodes if node.type == 'NORMAL_MAP').uv_map == 'Laminate sample'
assert wall_nodes.get('Principled BSDF').inputs['Roughness'].is_linked

with TemporaryDirectory() as folder:
    swatch_file = str(Path(folder) / 'framed-laminate.png')
    swatch = bpy.data.images.new('Printed catalogue frame', 128, 128)
    pixels = np.ones((128, 128, 4), dtype=np.float32)
    pixels[8:-8, 10:-10, :3] = (.15, .20, .24)
    swatch.pixels.foreach_set(pixels.ravel())
    swatch.filepath_raw = swatch_file
    swatch.file_format = 'PNG'
    swatch.save()
    bpy.data.images.remove(swatch)
    cropped_wall = renderer.add_wall_finish('Framed wall swatch',
        {**wall_spec, 'laminateAlbedo': swatch_file}, 0, 0, 2, .12, .1)
    left, bottom, right, top = renderer.catalogue_photo_repeat_bounds(swatch_file)
    assert 0 < left < right < 1 and 0 < bottom < top < 1
    framed_floor = {'materialId': 'lp-test', 'albedo': swatch_file, 'mirrored': True}
    assert renderer.linked_floor_photo_bounds(framed_floor) == renderer.inset_framed_swatch((left, bottom, right, top))
    assert renderer.linked_floor_photo_bounds({**framed_floor, 'mirrored': False}) == (left, bottom, right, top)
    assert renderer.linked_floor_photo_bounds({**framed_floor, 'materialId': 'local-test'}) is None
    assert renderer.linked_floor_photo_bounds({**framed_floor, 'albedo': str(maps_path / 'oak-color.jpg')}) is None
    maps = [n for n in cropped_wall.data.materials[0].node_tree.nodes if n.type == 'TEX_IMAGE']
    assert len(maps) == 3
    crop_map = maps[0].inputs['Vector'].links[0].from_node
    assert all(node.inputs['Vector'].links[0].from_node == crop_map for node in maps)
    assert crop_map.operation == 'MULTIPLY_ADD'
    assert tuple(crop_map.inputs[1].default_value) == (right-left, top-bottom, 1)
    assert tuple(crop_map.inputs[2].default_value) == (left, bottom, 0)
    wrap = crop_map.inputs[0].links[0].from_node
    assert wrap.operation == 'FRACTION' and wrap.inputs[0].links[0].from_node.uv_map == 'Laminate sample'
    assert [tuple(uv.uv) for uv in cropped_wall.data.uv_layers.active.data] == [
        tuple(uv.uv) for uv in laminate_wall.data.uv_layers.active.data]
    continuous = renderer.add_wall_finish('Continuous wall swatch', {
        **wall_spec, 'laminateAlbedo': swatch_file,
        'laminate': {**wall_spec['laminate'], 'renderRepeat': 'continuous'},
    }, 0, 0, 2, .12, .1)
    continuous_nodes = continuous.data.materials[0].node_tree.nodes
    continuous_maps = [node for node in continuous_nodes if node.type == 'TEX_IMAGE']
    assert len(continuous_maps) == 3 and all(node.extension == 'MIRROR' for node in continuous_maps)
    continuous_map = continuous_maps[0].inputs['Vector'].links[0].from_node
    assert all(node.inputs['Vector'].links[0].from_node == continuous_map for node in continuous_maps)
    assert continuous_map.inputs[2].default_value[0] > left
    assert continuous_map.inputs[2].default_value[1] > bottom
    assert continuous_map.inputs[1].default_value[0] < right - left
    assert continuous_map.inputs[1].default_value[1] < top - bottom
    assert sum(node.type == 'MATH' and node.operation == 'PINGPONG' for node in continuous_nodes) == 2
    assert [tuple(uv.uv) for uv in continuous.data.uv_layers.active.data] == [
        tuple(uv.uv) for uv in cropped_wall.data.uv_layers.active.data]
    automatic_wall = {**wall_spec, 'laminate': {**wall_spec['laminate'], 'renderRepeat': 'automatic'}}
    automatic_framed = renderer.add_wall_finish('Automatic framed wall', {
        **automatic_wall, 'laminateAlbedo': swatch_file,
    }, 0, 0, 2, .12, .1)
    assert automatic_framed.data.materials[0] == continuous.data.materials[0]
    automatic_full_bleed = renderer.add_wall_finish('Automatic full-bleed wall',
        automatic_wall, 0, 0, 2, .12, .1)
    assert automatic_full_bleed.data.materials[0] == laminate_wall.data.materials[0]

near = renderer.add_wall_finish('Tiled jamb side',
    {'side': 1, 'from': .25, 'to': .75, 'width': 1000, 'bottom': 900, 'top': 2100,
     'u': 600, 'v': 900, 'layer': 0, 'tilePattern': ceramic}, 0, 0, 2, .12, 0)
far = renderer.add_wall_finish('Tiled reverse side',
    {'side': -1, 'from': .25, 'to': .75, 'width': 1000, 'bottom': 900, 'top': 2100,
     'u': 600, 'v': 900, 'layer': 0, 'tilePattern': ceramic}, 0, 0, 2, .12, 0)
assert near.data.polygons[0].normal.y < -.99 and far.data.polygons[0].normal.y > .99
assert near.data.materials[0] == far.data.materials[0]
assert min(vertex.co.y for vertex in near.data.vertices) < -.06
uv = near.data.uv_layers[0].data
assert abs(uv[0].uv.x - 600 / 304) < 1e-6 and abs(uv[0].uv.y - 900 / 454) < 1e-6

for width, height in ((.6, .763), (.8, .24)):
    panel = renderer.add_box('Natural oak test', (width, .018, height), (0, 0, 0), finish='Natural Oak')
    oak_maps = {node.image.name for node in panel.data.materials[0].node_tree.nodes if node.type == 'TEX_IMAGE'}
    assert oak_maps == {'oak-color.jpg', 'oak-normal.jpg', 'oak-roughness.jpg'}
    front = next(face for face in panel.data.polygons if face.normal.y > .9)
    samples = [panel.data.uv_layers.active.data[index].uv for index in front.loop_indices]
    for axis, dimension in ((0, min(width, height)), (1, max(width, height))):
        span = max(uv[axis] for uv in samples) - min(uv[axis] for uv in samples)
        assert math.isclose(span, dimension / 1.8, abs_tol=1e-6)

for width, height, yaw in ((.598, 1.15, 0), (.798, .24, math.pi / 2)):
    door = renderer.add_box('Cabinet front test', (width, .018, height), (1, 2, .75),
                            rotation_z=yaw, finish='Natural Oak', cabinet_front=True)
    mat = door.data.materials[0]
    maps = {node.image.name for node in mat.node_tree.nodes if node.type == 'TEX_IMAGE'}
    assert maps == {'oak-front-color.jpg', 'oak-front-normal.jpg', 'oak-front-roughness.jpg'}
    shader = mat.node_tree.nodes.get('Principled BSDF')
    assert shader.inputs['Normal'].links[0].from_node.inputs['Strength'].default_value == 1
    roughness_node = shader.inputs['Roughness'].links[0].from_node
    assert roughness_node.operation == 'ADD' and roughness_node.use_clamp
    assert roughness_node.inputs[0].links[0].from_node.image.name == 'oak-front-roughness.jpg'
    bevel = door.modifiers['Rounded edge']
    assert abs(bevel.width-.002) < 1e-8 and bevel.segments == 5
    front = next(face for face in door.data.polygons if abs(face.normal.z) < .01 and
                 abs(face.area-width*height) < 1e-5)
    for i in front.loop_indices:
        vert = door.data.vertices[door.data.loops[i].vertex_index].co
        uv = door.data.uv_layers.active.data[i].uv
        assert math.isclose(uv.y, vert.z+.75, abs_tol=1e-5)
    us = [door.data.uv_layers.active.data[i].uv.x for i in front.loop_indices]
    assert math.isclose(max(us)-min(us), width, abs_tol=1e-5)

catalog_photo = str(Path(renderer.__file__).parent / 'surfaces' / 'oak-color.jpg')
same_oak = renderer.add_box('Sampled oak shutter', (.6, .018, .72), (0, 0, 1), finish='Natural Oak',
    cabinet_front=True, inner_face={'index': 5, 'name': 'Natural Oak', 'color': '#ad8152'},
    panel_samples={'outer': physical})
for material in same_oak.data.materials:
    assert any(n.type == 'TEX_IMAGE' and n.image.name == 'oak-front-color.jpg' for n in material.node_tree.nodes)
assigned = renderer.add_box('Assigned oak shutter', (.6, .018, .72), (0, 0, 1),
                            finish='Natural Oak', albedo=catalog_photo, laminate_master_id=17,
                            cabinet_front=True, inner_face={'index': 5, 'name': 'White Laminate', 'color': '#ffffff'})
images = {node.image.name for node in assigned.data.materials[0].node_tree.nodes if node.type == 'TEX_IMAGE'}
assert 'oak-color.jpg' in images and 'oak-front-color.jpg' not in images
assert any(face.material_index == 1 for face in assigned.data.polygons)

stone = renderer.make_pbr_material('White slab test', '#ffffff', finish='White Marble')
assert {node.image.name for node in stone.node_tree.nodes if node.type == 'TEX_IMAGE'} == {
    'marble-white-color.jpg', 'marble-white-height.jpg', 'marble-white-roughness.jpg'
}
for finish, scan_mean in [('White Marble', .116), ('Grey Marble', .066), ('Black Marble', .366)]:
    for roughness in (.14, .55):
        sample = renderer.make_pbr_material('Stone roughness check', '#ffffff', roughness=roughness, finish=finish)
        shader = sample.node_tree.nodes.get('Principled BSDF')
        mapping = shader.inputs['Roughness'].links[0].from_node
        lower = mapping.inputs['To Min'].default_value
        upper = mapping.inputs['To Max'].default_value
        assert 0 <= lower < upper <= 1
        assert math.isclose(lower + scan_mean * (upper - lower), roughness, abs_tol=1e-6)
turned = renderer.make_pbr_material('Turned slab', '#ffffff', finish='White Marble', plan_mapping=True,
                                    plan_rotation=90, plan_repeat=(2000, 500), slab_top=.93)
maps = [node for node in turned.node_tree.nodes if node.type == 'TEX_IMAGE']
scale = maps[0].inputs['Vector'].links[0].from_node
assert len(maps) == 3 and all(node.projection == 'FLAT' and node.inputs['Vector'].links[0].from_node == scale for node in maps)
assert scale.operation == 'MULTIPLY' and tuple(scale.inputs[1].default_value) == (.5, 2, 1)
rotate = scale.inputs[0].links[0].from_node
assert math.isclose(rotate.inputs['Angle'].default_value, math.pi/2, abs_tol=1e-6)
unfold = rotate.inputs['Vector'].links[0].from_node
assert unfold.operation == 'ADD' and unfold.inputs[1].links[0].from_node.inputs[0].links[0].from_socket.name == 'True Normal'
panel = renderer.make_pbr_material('Stone panel', '#ffffff', finish='White Marble', panel_uv=True)
assert all(node.projection == 'FLAT' and node.inputs['Vector'].links[0].from_socket.name == 'UV'
           for node in panel.node_tree.nodes if node.type == 'TEX_IMAGE')
wood_overlay = renderer.add_custom_body('Raised oak sample', {
    'cabinetFront': True, 'materialName': 'Natural Oak',
    'sample': {'outer': {'widthMm': 400, 'heightMm': 900, 'rotationDeg': 90, 'offsetXmm': 50, 'offsetYmm': 10}},
    'geometry': {'positions': [0,0,0, .25,0,0, 0,.3,0], 'uv': [.75,.3,.75,.6,.25,.3]},
}, (0,0,0))
coordinates = wood_overlay.data.uv_layers.active.data
assert math.isclose(coordinates[2].uv.x, .25) and math.isclose(coordinates[2].uv.y, .3, abs_tol=1e-6)
assert {n.image.name for n in wood_overlay.data.materials[0].node_tree.nodes if n.type == 'TEX_IMAGE'} == {
    'oak-front-color.jpg', 'oak-front-roughness.jpg', 'oak-front-normal.jpg'}
renderer.reset_scene()
ceiling = {'height': 2825, 'polygon': [{'x': 0, 'y': 0}, {'x': 1200, 'y': 0},
           {'x': 1200, 'y': 2000}, {'x': 0, 'y': 2000}], 'color': '#ffffff', 'fixtures': [], 'cove': []}
renderer.add_false_ceiling(ceiling, soffit_top=2.95)
depsgraph = bpy.context.evaluated_depsgraph_get()
solid = bpy.data.objects['False ceiling'].evaluated_get(depsgraph).data
levels = {round(v.co.z, 3) for v in solid.vertices}
assert levels == {2.825, 2.95} and len(solid.polygons) == 6
photo = str(script.parent / 'surfaces' / 'oak-front-color.jpg')
flat = renderer.make_pbr_material('Smooth print', '#ffffff', albedo_path=photo)
pressed = renderer.make_pbr_material('Pressed print', '#ffffff', albedo_path=photo, surface_relief='hpl-suede')
flat_shader = flat.node_tree.nodes.get('Principled BSDF')
shader = pressed.node_tree.nodes.get('Principled BSDF')
assert pressed != flat and not flat_shader.inputs['Normal'].is_linked
assert shader.inputs['Base Color'].links[0].from_node.image == flat_shader.inputs['Base Color'].links[0].from_node.image
bump = shader.inputs['Normal'].links[0].from_node
assert bump.type == 'BUMP' and math.isclose(bump.inputs['Distance'].default_value, .00005, rel_tol=1e-5)
height = bump.inputs['Height'].links[0]
roughness = shader.inputs['Roughness'].links[0].from_node.inputs['Value'].links[0]
assert height.from_node == roughness.from_node and height.from_socket.name == 'Red' and roughness.from_socket.name == 'Green'
plate = height.from_node.inputs['Color'].links[0].from_node
scale = plate.inputs['Vector'].links[0].from_node
assert plate.image.colorspace_settings.name == 'Non-Color' and plate.projection == 'BOX'
assert scale.inputs[0].links[0].from_socket.name == 'Object' and math.isclose(scale.inputs['Scale'].default_value, 31.25)
# A partial paper margin with one antialias row repeats as a stripe on long fronts.
import numpy as np
probe = bpy.data.images.new('Paper rim', width=160, height=200, float_buffer=True)
swatch_pixels = np.full((200, 160, 4), .35, dtype=np.float32)
swatch_pixels[:, :, 3] = 1
swatch_pixels[-3:, :, :3] = 1
swatch_pixels[-4, :, :3] = .89
swatch_pixels[:, -2:, :3] = 1
probe.pixels.foreach_set(swatch_pixels.ravel())
left, bottom, right, top = renderer.catalogue_swatch_photo_bounds(probe)
assert top <= (200 - 4)/200 and right <= (160 - 2)/160
assert left < .015 and bottom < .015
swatch_pixels[:, :, :3] = .96
probe.pixels.foreach_set(swatch_pixels.ravel())
assert renderer.catalogue_swatch_photo_bounds(probe) == (0., 0., 1., 1.)
stained_table = renderer.add_box('Stained tabletop', (1.8, .9, .045), (0, 0, .75),
                                 color='#857568', finish='stained-teak-veneer')
stain_mat = stained_table.data.materials[0]
surface = stain_mat.node_tree.nodes['Principled BSDF']
reflectance = surface.inputs['Base Color'].links[0].from_node
assert reflectance.operation == 'MINIMUM' and tuple(reflectance.inputs[1].default_value) == (1, 1, 1)
assert reflectance.inputs[0].links[0].from_node.operation == 'SCALE'
assert surface.inputs['Normal'].links[0].from_node.bl_idname == 'ShaderNodeBump'
assert surface.inputs['Roughness'].is_linked
assert any(node.type == 'TEX_IMAGE' and node.image.name.startswith('teak-veneer-diff')
           for node in stain_mat.node_tree.nodes)
uv = stained_table.data.uv_layers.active
top = next(face for face in stained_table.data.polygons if face.normal.z > .99)
u = [uv.data[i].uv.x for i in top.loop_indices]
assert math.isclose(max(u) - min(u), 1.8, rel_tol=1e-5)
enamel = renderer.make_pbr_material('Enamel door', '#ece9df', .26, finish='appliance-enamel').node_tree.nodes['Principled BSDF']
assert enamel.inputs['Metallic'].default_value == 0
assert math.isclose(enamel.inputs['Coat Weight'].default_value, .35, rel_tol=1e-5)
assert math.isclose(enamel.inputs['Coat Roughness'].default_value, .18, rel_tol=1e-5)
print('Photographic daylight and surface checks passed.')
