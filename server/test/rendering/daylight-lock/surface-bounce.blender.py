"""Render a linear EXR from a frozen native export, optionally absorbing one shell surface.

Run with Blender -b --python-exit-code 1 -P THIS_FILE -- --scene INPUT --output OUTPUT.exr
--kind still_hd. LAMNA_ABSORB selects none (default), floor, walls or ceiling;
BLENDER_USE_CYCLES selects the production engine. Use a distinct output for each run.
The input stays read-only. Comparisons include multi-bounce paths, so do not add them.
"""
import os
from pathlib import Path
import re
import runpy
import sys

import bpy


def family(name):
    if name.startswith(('Floor', 'Room floor')):
        return 'floor'
    if re.match(r'^Wall\d', name):
        return 'walls'
    if name.startswith('Room ceiling'):
        return 'ceiling'
    return None


surface = os.environ.get('LAMNA_ABSORB', 'none')
if surface not in ('none', 'walls', 'floor', 'ceiling'):
    raise ValueError('Unknown comparison surface: ' + surface)
output = Path(sys.argv[sys.argv.index('--output') + 1])
if output.suffix.lower() != '.exr' or output.exists():
    raise ValueError('Choose a new .exr output file')
renderer = runpy.run_path(str(Path(__file__).resolve().parents[3] / 'scripts/blender-render.py'))
native = renderer['main'].__globals__
original_build = native['build_scene']
original_configure = native['configure_render']


def build(scene_data, *args, **kwargs):
    if (scene_data.get('lighting') or {}).get('autoExposure'):
        raise ValueError('Surface comparisons require manual exposure')
    built = original_build(scene_data, *args, **kwargs)
    if surface == 'none':
        return built
    selected = [o for o in bpy.context.scene.objects if o.type == 'MESH' and family(o.name) == surface]
    if not selected:
        raise ValueError('No matching base shell surfaces: ' + surface)
    mat = bpy.data.materials.new('Diagnostic absorber')
    mat.use_nodes = True
    tree = mat.node_tree
    tree.nodes.clear()
    diffuse = tree.nodes.new('ShaderNodeBsdfDiffuse')
    diffuse.inputs['Color'].default_value = (0, 0, 0, 1)
    tree.links.new(diffuse.outputs[0], tree.nodes.new('ShaderNodeOutputMaterial').inputs['Surface'])
    for obj in selected:
        for slot in obj.material_slots:
            slot.material = mat
    print('Absorbing shell:', [o.name for o in selected])
    return built


def configure(*args, **kwargs):
    original_configure(*args, **kwargs)
    scene = bpy.context.scene
    scene.render.resolution_percentage = 50
    scene.render.image_settings.file_format = 'OPEN_EXR'
    scene.render.image_settings.color_depth = '32'
    scene.render.image_settings.color_mode = 'RGB'
    if scene.render.engine == 'CYCLES':
        scene.cycles.samples = int(os.environ.get('LAMNA_PROBE_SAMPLES', 48))
        scene.cycles.seed = 17


native.update(build_scene=build, configure_render=configure)
native['main']()
