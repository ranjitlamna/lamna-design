"""An explicit sheen adjusts the roughness scan, not the albedo or normals."""
from pathlib import Path
import runpy

root = Path(__file__).resolve().parents[3]
worker = runpy.run_path(str(root / 'server/scripts/blender-render.py'))
worker['reset_scene']()
sample = str(root / 'web/public/tile-surfaces/hpl-suede.png')


def shader(roughness_range):
    material = worker['make_pbr_material']('Mapped cabinet', '#eeeeee', cabinet_roughness=sample,
        cabinet_normal=sample, cabinet_roughness_range=roughness_range)
    return next(node for node in material.node_tree.nodes if node.bl_idname == 'ShaderNodeBsdfPrincipled')


baseline = shader(None)
assert baseline.inputs['Roughness'].links[0].from_socket.name == 'Green'
for limits in ([0, .72], [.52, 1]):
    material = shader(limits)
    remap = material.inputs['Roughness'].links[0].from_node
    assert remap.bl_idname == 'ShaderNodeMapRange'
    assert remap.inputs['Value'].links[0].from_socket.name == 'Green'
    assert tuple(round(remap.inputs[key].default_value, 5) for key in ('To Min', 'To Max')) == tuple(limits)
    assert material.inputs['Normal'].links[0].from_node.bl_idname == 'ShaderNodeNormalMap'
    assert not material.inputs['Base Color'].is_linked
print('Passed: satin and matte remap the uploaded roughness, preserving the normal map and base colour.')
