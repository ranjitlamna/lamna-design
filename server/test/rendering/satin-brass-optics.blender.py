"""Keep stock conductor finishes calibrated without recoloring imported seals."""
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


def check_conductor(shader, roughness, ior, extinction):
    assert shader.type == 'BSDF_METALLIC'
    assert shader.fresnel_type == 'PHYSICAL_CONDUCTOR'
    if not shader.inputs['Roughness'].is_linked:
        assert abs(shader.inputs['Roughness'].default_value - roughness) < 1e-6
    for name, expected in [('IOR', ior), ('Extinction', extinction)]:
        actual = tuple(shader.inputs[name].default_value)
        assert all(abs(a - b) < 1e-6 for a, b in zip(actual, expected)), actual


frame = worker['make_pbr_material']('Frame', '#d9b77a', .32, 1, finish='satin-brass')
brass = ((.438, .522, 1.124), (4.122, 2.664, 1.810))
stainless = ((2.406, 2.020, 1.652), (4.184, 3.640, 3.068))
chromium = ((3.246, 3.114, 2.286), (3.288, 3.336, 3.116))
check_conductor(output_shader(frame), .32, *brass)
plate = worker['make_pbr_material']('Brushed panel', '#aeb3b5', .25, 1, finish='brushed-steel')
bsdf = output_shader(plate)
check_conductor(bsdf, .25, *stainless)
assert bsdf.inputs['Roughness'].is_linked
assert bsdf.inputs['Tangent'].is_linked
assert bsdf.inputs['Anisotropy'].is_linked
assert bsdf.inputs['Rotation'].default_value == .25
bowl = worker['make_pbr_material']('Bowl', '#bcc1c1', .22, 1, finish='circular-brushed-stainless')
bsdf = output_shader(bowl)
check_conductor(bsdf, .22, *stainless)
assert bsdf.inputs['Tangent'].is_linked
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
        check_conductor(selected, .23, *brass)
    else:
        check_conductor(selected, .095, *chromium)
