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

mirror_url = '/furniture/oval-vanity-mirror.glb'
mirror = {'url': mirror_url, 'catalogId': 'built-in:decor:art-vanity-mirror',
          'file': str(root / 'web/public' / mirror_url.lstrip('/')),
          'size': [800, 40, 980], 'center': [0, 0, 1000], 'yaw': 0}
for label, supplier in [('Stock', mirror), ('Other', {**mirror, 'catalogId': 'custom:mirror'})]:
    original = set(bpy.data.materials)
    assert worker['import_supplier']({'id': label, 'supplier': supplier})
    imported = {m.name.partition('.')[0]: m for m in set(bpy.data.materials) - original}
    rim = output_shader(imported['Satin brass frame'])
    if label == 'Stock':
        check_conductor(rim, .33, *brass)
    else:
        assert rim.type == 'BSDF_PRINCIPLED'
    assert output_shader(imported['Silver mirror']).type == 'BSDF_PRINCIPLED'

previous_objects = set(bpy.data.objects)
assert worker['import_supplier']({'id': 'Silvered', 'supplier': {**mirror, 'mirrorConstruction': 'back-silvered'}})
meshes = [obj for obj in set(bpy.data.objects) - previous_objects if obj.type == 'MESH']
glass = worker['vanity_mirror_glass'](meshes)
assert glass and len(glass.data.materials) == 2
assert {face.material_index for face in glass.data.polygons} == {0, 1}
assert output_shader(glass.data.materials[1]).type == 'BSDF_PRINCIPLED'
frame_mesh = next(obj for obj in meshes if obj.name.startswith('Rolled brass perimeter'))
check_conductor(output_shader(frame_mesh.data.materials[0]), .33, *brass)
