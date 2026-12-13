"""Recognize homogeneous tinted glass alongside clear dielectric caustic casters."""
from pathlib import Path
import runpy

import bpy

repo = Path(__file__).resolve().parents[3]
worker = runpy.run_path(str(repo / 'server/scripts/blender-render.py'))
asset = repo / 'web/public/furniture/studio-clear-glass-coffee-table-warm-smoke.glb'
worker['reset_scene']()
bpy.context.scene.render.engine = 'CYCLES'
bpy.ops.import_scene.gltf(filepath=str(asset))
pane = bpy.data.objects['Rounded structural glass']
frame = bpy.data.objects['Splayed frame leg']
nodes = pane.data.materials[0].node_tree.nodes
links = pane.data.materials[0].node_tree.links
output = next(node for node in nodes if node.type == 'OUTPUT_MATERIAL' and node.is_active_output)
volume = output.inputs['Volume'].links[0].from_node
assert volume.type == 'VOLUME_ABSORPTION'
assert worker['is_refractive_shadow_caster'](pane)
assert not worker['is_refractive_shadow_caster'](frame)

variable = nodes.new('ShaderNodeValue')
links.new(variable.outputs[0], volume.inputs['Density'])
assert not worker['is_refractive_shadow_caster'](pane)
nodes.remove(variable)
scattering = nodes.new('ShaderNodeVolumeScatter')
links.new(scattering.outputs[0], output.inputs['Volume'])
assert not worker['is_refractive_shadow_caster'](pane)
nodes.remove(scattering)
assert worker['is_refractive_shadow_caster'](pane)
print('Uniform absorbing and clear glass qualify. Opaque frames and unsupported volumes are excluded.')
