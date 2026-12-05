"""Probe only explicit procedural panes in the opted-in EEVEE path."""
import math
import os
from pathlib import Path
import runpy

import bpy
from mathutils import Vector

worker = runpy.run_path(str(Path(__file__).resolve().parents[2] / 'scripts' / 'blender-render.py'))
pane = dict(shape='box', center=[4000, 1500, 900], size=[600, 1500, 30], yaw=math.pi / 2,
    color='#f2f2f2', roughness=.008, metalness=1, planarMirror=True, mesh={
        'positions': [-.5, -.5, .4, .5, -.5, .4, .5, .5, .4, -.5, .5, .4],
        'indices': [0, 1, 2, 0, 2, 3],
    })
ordinary = dict(pane, center=[700, 1500, 500], planarMirror=False)
scene_data = {'rooms': [{'furniture': [{'id': 'room-mirror', 'parts': [ordinary, pane]}]}]}


def trace_options(scene):
    options = scene.eevee.ray_tracing_options
    return (options.resolution_scale, options.denoise_temporal, options.denoise_bilateral,
            options.denoise_spatial, options.screen_trace_quality, options.screen_trace_thickness)


for use_cycles, indirect in ((False, True), (False, False), (True, True)):
    worker['reset_scene']()
    if use_cycles:
        os.environ['BLENDER_USE_CYCLES'] = '1'
    else:
        os.environ.pop('BLENDER_USE_CYCLES', None)
    worker['configure_render']('still_hd', '//unused.png', eevee_indirect=indirect)
    scene = bpy.context.scene
    settings = trace_options(scene)
    worker['build_scene'](scene_data)
    assert trace_options(scene) == settings
    probes = [obj for obj in scene.objects if obj.type == 'LIGHT_PROBE']
    assert len(probes) == int(indirect and not use_cycles)
    surface = scene.objects['Furniture-room-mirror-1']
    shader = surface.data.materials[0].node_tree.nodes['Principled BSDF']
    assert math.isclose(shader.inputs['Roughness'].default_value, .008, abs_tol=1e-6)
    if probes:
        probe = probes[0]
        assert probe.name == surface.name + '-reflection' and probe.data.type == 'PLANE'
        assert (probe.location - Vector((4.018, -.9, 1.5))).length < 1e-5
        normal = probe.rotation_euler.to_quaternion() @ Vector((0, 0, 1))
        assert (normal - Vector((1, 0, 0))).length < 1e-5
        assert (probe.scale - Vector((.30, .75, 1))).length < 1e-5

print('Passed: procedural plane follows the pane without overriding scene settings or affecting Cycles.')
