"""Keep stock Satin brass calibrated without recoloring imported seals or chrome."""
from pathlib import Path
import runpy

import bpy

root = Path(__file__).resolve().parents[3]
worker = runpy.run_path(str(root / 'server/scripts/blender-render.py'))
bpy.ops.wm.read_factory_settings(use_empty=True)
bpy.context.scene.render.engine = 'CYCLES'
worker['material_cache'].clear()


def output_shader(material):
    return material.node_tree.nodes.get('Material Output').inputs['Surface'].links[0].from_node


def check_brass(shader, roughness):
    assert shader.type == 'BSDF_METALLIC'
    assert shader.fresnel_type == 'PHYSICAL_CONDUCTOR'
    assert abs(shader.inputs['Roughness'].default_value - roughness) < 1e-6
    for name, expected in [('IOR', (.438, .522, 1.124)), ('Extinction', (4.122, 2.664, 1.810))]:
        actual = tuple(shader.inputs[name].default_value)
        assert all(abs(a - b) < 1e-6 for a, b in zip(actual, expected)), actual


frame = worker['make_pbr_material']('Frame', '#d9b77a', .32, 1, finish='satin-brass')
check_brass(output_shader(frame), .32)
mixer_url = '/furniture/studio-arched-mixer.glb'
mixer = {'url': mixer_url, 'catalogId': 'built-in:decor:studio-arched-mixer',
         'file': str(root / 'web/public' / mixer_url.lstrip('/')),
         'size': [84, 251, 409], 'center': [0, 0, 900], 'yaw': 0}
for finish in ('Satin brass', 'Polished chrome'):
    original = set(bpy.data.materials)
    assert worker['import_supplier']({'id': finish, 'supplier': {**mixer, 'variant': finish}})
    imported = {m.name.partition('.')[0]: m for m in set(bpy.data.materials) - original}
    assert output_shader(imported['Graphite seal']).type == 'BSDF_PRINCIPLED'
    selected = output_shader(imported[finish])
    if finish == 'Satin brass':
        check_brass(selected, .23)
    else:
        assert selected.type == 'BSDF_PRINCIPLED'
        assert abs(selected.inputs['Roughness'].default_value - .095) < 1e-6
