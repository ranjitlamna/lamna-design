"""A fixed softbox ratio must not change when the designer switches quality tiers."""
import math
import os
from pathlib import Path
import runpy
import tempfile

import bpy
import numpy as np
from mathutils import Vector


renderer = runpy.run_path(str(Path(__file__).resolve().parents[2] / 'scripts' / 'blender-render.py'))
os.environ['BLENDER_USE_CYCLES'] = '1'
fields = ('samples', 'use_adaptive_sampling', 'filter_width', 'max_bounces', 'diffuse_bounces',
          'glossy_bounces', 'transparent_max_bounces', 'sample_clamp_indirect')
results = []
with tempfile.TemporaryDirectory() as folder:
    for proof, detail in ((True, False), (False, False), (False, True)):
        renderer['reset_scene']()
        scene = bpy.context.scene
        for field in fields:
            setattr(scene.cycles, field, scene.cycles.bl_rna.properties[field].default)
        output = str(Path(folder) / 'unused.png')
        renderer['configure_render']('still_hd', output, cycles_detail=detail, cycles_proof=proof)
        scene.world.use_nodes = True
        background = scene.world.node_tree.nodes.get('Background')
        background.inputs['Color'].default_value = (.4, .5, .65, 1)
        background.inputs['Strength'].default_value = .1
        renderer['add_box']('Matte target', (4, 4, .1), (0, 0, -.05), color='#808080', roughness=.8)
        bpy.ops.object.camera_add(location=(0, -3, 2.2))
        scene.camera = bpy.context.object
        scene.camera.rotation_euler = (-scene.camera.location).to_track_quat('-Z', 'Y').to_euler()
        bpy.ops.object.light_add(type='AREA', location=(-1.2, -.6, 2.4))
        fixture = bpy.context.object
        fixture.rotation_euler = (Vector((.4, .25, 0)) - fixture.location).to_track_quat('-Z', 'Y').to_euler()
        fixture.data.energy = 20
        fixture.data.size = 1.3
        defaults = [getattr(scene.cycles, field) for field in fields]
        renderer['meter_softbox'](scene, fixture, 25, output, interior_mask=renderer['daylight_meter_mask'](scene))
        assert [getattr(scene.cycles, field) for field in fields] == defaults
        assert not math.isclose(fixture.data.energy, 20, abs_tol=.01), 'Meter fell back to manual output'
        results.append(fixture.data.energy)
assert max(results) - min(results) < 1e-5, results
print('Passed: Proof, Standard and High Detail meter the same softbox watts and restore render settings.')

interior = np.zeros((24, 32), dtype=bool)
interior[:, 12:20] = True
ambient = np.ones((24, 32, 3), dtype=np.float32)
ambient[~interior] = 3
illuminated = ambient.copy()
illuminated[interior] += .25
meter = renderer['softbox_power_scale']
assert meter(ambient, illuminated, 25) is None
assert math.isclose(meter(ambient, illuminated, 25, interior=interior), 1, abs_tol=1e-6)
assert meter(ambient, illuminated, 25, (.85, .5), interior) is None

ambient[9:15, 14:18] = .1
illuminated[9:15, 14:18] = .35
floor = renderer['softbox_shadow_power_scale']
assert math.isclose(floor(ambient, illuminated, 50, (.5, .5), interior), 1.6, abs_tol=1e-5)
print('Passed: bright exterior pixels cannot bias the ambient ratio or the room shadow target.')

with tempfile.TemporaryDirectory() as folder:
    output = str(Path(folder) / 'unused.png')
    renderer['reset_scene']()
    renderer['configure_render']('still_hd', output, cycles_proof=True)
    scene = bpy.context.scene
    bpy.ops.object.camera_add(location=(0, -4, 1.5))
    scene.camera = bpy.context.object
    scene.camera.rotation_euler = Vector((0, 1, 0)).to_track_quat('-Z', 'Y').to_euler()
    renderer['add_box']('Interior sample', (1.3, .12, 2), (-.65, 0, 1.5), color='#a8998b', roughness=.85)
    bpy.ops.object.light_add(type='AREA', location=(-.7, -2, 2.2))
    light = bpy.context.object
    light.rotation_euler = (Vector((-.65, 0, 1.5)) - light.location).to_track_quat('-Z', 'Y').to_euler()
    light.data.size = 1.2
    powers = []
    for backdrop_ev in (-4, 3):
        renderer['configure_world']({'lighting': {
            'timeOfDay': 'noon', 'hdriStrength': .15, 'sun': {'strength': 0},
            'backdropHdri': 'park.hdr', 'backdropExposure': backdrop_ev,
        }})
        light.data.energy = 20
        renderer['meter_softbox'](scene, light, 25, output, interior_mask=renderer['daylight_meter_mask'](scene))
        powers.append(light.data.energy)
    assert all(0 < power < 19 for power in powers), powers
    assert math.isclose(*powers, rel_tol=.01), powers
print('Passed: a seven-stop backdrop change preserves metered softbox output in a live Cycles render.')

with tempfile.TemporaryDirectory() as folder:
    output = str(Path(folder) / 'unused.png')
    light.name = 'Presentation softbox'
    bpy.ops.object.light_add(type='AREA', location=(-1, -1.4, 2.25))
    fixture = bpy.context.object
    fixture.name = 'Room fixture'
    fixture.rotation_euler = (Vector((-.65, 0, 1.5)) - fixture.location).to_track_quat('-Z', 'Y').to_euler()
    fixture.data.energy = 30
    fixture.data.size = 1
    settings = {'hdriStrength': .15, 'daylightFixtureSharePercent': 25}
    light.data.energy = 0
    no_fill = renderer['meter_daylight_balance'](scene, settings, output)
    assert no_fill is not None and no_fill[1] < 100, no_fill
    light.data.energy = 80
    metered_fill = renderer['meter_daylight_balance'](scene, {
        **settings, 'softbox': {'ambientPercent': 25},
    }, output)
    assert metered_fill is not None and metered_fill[1] == no_fill[1], (no_fill, metered_fill)
    assert math.isclose(metered_fill[0], no_fill[0], rel_tol=.01)
    assert light.data.energy == 80
    fixed_fill = renderer['meter_daylight_balance'](scene, {
        **settings, 'softbox': {'fixedPowerW': 80},
    }, output)
    assert fixed_fill is not None and fixed_fill[1] > metered_fill[1], (fixed_fill, metered_fill)
print('Passed: fixture balance ignores provisional fill and still accounts for a fixed-power softbox.')
