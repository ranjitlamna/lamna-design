"""A fixed softbox ratio must not change when the designer switches quality tiers."""
import math
import os
from pathlib import Path
import runpy
import tempfile

import bpy
from mathutils import Vector


renderer = runpy.run_path(str(Path(__file__).resolve().parents[2] / 'scripts' / 'blender-render.py'))
os.environ['BLENDER_USE_CYCLES'] = '1'
fields = ('samples', 'use_adaptive_sampling', 'filter_width', 'max_bounces', 'diffuse_bounces',
          'glossy_bounces', 'transparent_max_bounces')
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
        renderer['meter_softbox'](scene, fixture, 25, output)
        assert [getattr(scene.cycles, field) for field in fields] == defaults
        assert not math.isclose(fixture.data.energy, 20, abs_tol=.01), 'Meter fell back to manual output'
        results.append(fixture.data.energy)
assert max(results) - min(results) < 1e-5, results
print('Passed: Proof, Standard and High Detail meter the same softbox watts and restore render settings.')
