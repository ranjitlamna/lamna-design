"""Check the physical HDR window preview, including orientation, colour and energy."""
from pathlib import Path
import math
import runpy

import bpy
import numpy as np
from mathutils import Vector

renderer = runpy.run_path(str(Path(__file__).resolve().parents[3] / 'scripts/blender-render.py'))
profile = renderer['window_sky_profile']
sample = renderer['window_sky_rgb']
image = bpy.data.images.new('Window direction chart', 128, 32, float_buffer=True)
values = np.ones((32, 128, 4), dtype=np.float32)
values[:, :64, :3] = (2., .4, .1)  # Positive texture-space Y.
values[:, 64:, :3] = (.1, .2, 1.)
image.pixels.foreach_set(values.ravel())
chart = profile(image)
inward = Vector((0, -1, 0))
assert np.allclose(sample(chart, inward, 0), (2., .4, .1))
assert np.allclose(sample(chart, inward, 180), (.1, .2, 1.))
assert np.allclose(sample(chart, -inward, 180), sample(chart, inward, 360))
assert np.allclose(sample(chart, Vector((1, 0, 0)), 90), (2., .4, .1))
values[:, :, :3] = (.15, .25, .35)
image.pixels.foreach_set(values.ravel())
assert np.allclose(sample(profile(image), inward, 37), (.15, .25, .35))

fill = renderer['add_presentation_fill']
room = {'trim': [dict(kind='window', width=1200, height=1000, x=0, z=0, depth=6, y=1200)]}
def emitter(engine, physical, strength, rotation):
    renderer['reset_scene']()
    test_image = bpy.data.images.new('Uniform test sky', 128, 32, float_buffer=True)
    test_image.pixels.foreach_set(values.ravel())
    fill.__globals__['load_environment_image'] = lambda _: test_image
    bpy.context.scene.render.engine = engine
    lighting = dict(physicalWindowLight=physical, hdri='chart.exr', hdriStrength=strength,
                    environmentRotationDeg=rotation)
    scene = dict(rooms=[room], lighting=lighting, camera=dict(pos=[1, 1, 1], target=[.6, 0, 1]))
    assert fill(scene, 3, 3, 2.4, 0, engine != 'CYCLES')
    lamps = [o for o in bpy.context.scene.objects if o.type == 'LIGHT']
    return [(o.name, o.data.energy, tuple(o.data.color)) for o in lamps]

eevee = 'BLENDER_EEVEE' if bpy.app.version >= (5, 0, 0) else 'BLENDER_EEVEE_NEXT'
a = emitter(eevee, True, 1, 0)[0]
b = emitter(eevee, True, 2, 90)[0]
assert math.isclose(a[1], 1.2 * 10 * .35 / .64, rel_tol=1e-5)
assert math.isclose(b[1], 2*a[1], rel_tol=1e-5)
assert np.allclose(a[2], (.15/.35, .25/.35, 1))
room['trim'][0]['width'] *= 2
assert math.isclose(emitter(eevee, True, 1, 0)[0][1], 2*a[1], rel_tol=1e-5)
room['trim'][0]['width'] //= 2
assert math.isclose(emitter(eevee, False, 1, 0)[0][1], 24)
assert all(energy == 0 for _, energy, _ in emitter('CYCLES', True, 1, 0))
print('PASS: HDR hemisphere, rotation, chromaticity, intensity, legacy and Cycles isolation')
