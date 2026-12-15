"""Check authored glTF attenuation through the native supplier importer."""

from math import exp, isclose
from pathlib import Path
import runpy

import bpy


repo = Path(__file__).resolve().parents[3]
renderer = runpy.run_path(str(repo / 'server/scripts/blender-render.py'))
renderer['reset_scene']()
bpy.context.scene.render.engine = 'CYCLES'


def import_table(identifier, filename):
    assert renderer['import_supplier']({
        'id': identifier,
        'supplier': {
            'file': str(repo / 'web/public/furniture' / filename),
            'url': '/furniture/' + filename,
            'size': (1180, 640, 445),
            'center': (0, 0, 0),
            'yaw': 0,
        },
    })
    group = bpy.data.objects['Supplier-' + identifier]
    materials = {slot.material for mesh in group.children_recursive if mesh.type == 'MESH'
                 for slot in mesh.material_slots if slot.material and slot.material.use_nodes}
    return [link.from_node for material in materials
            for output in material.node_tree.nodes if output.type == 'OUTPUT_MATERIAL'
            for link in output.inputs['Volume'].links]


smoke = 'studio-clear-glass-coffee-table-warm-smoke.glb'
for identifier in ('smoke-first', 'smoke-repeat'):
    absorber, = import_table(identifier, smoke)
    assert absorber.type == 'VOLUME_ABSORPTION'
    color = absorber.inputs['Color'].default_value
    density = absorber.inputs['Density'].default_value
    for channel, expected in zip(color[:3], (.72, .59, .44)):
        transmission = exp(-(1 - channel) * density * .012)
        assert isclose(transmission, expected, abs_tol=1e-6), (transmission, expected)

assert not import_table('clear-control', 'studio-clear-glass-coffee-table.glb')
print('Native glTF smoke transmission and clear control passed', flush=True)
