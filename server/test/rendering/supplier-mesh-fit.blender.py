"""Check that native catalogue meshes match the editor's vertex bounds."""

from pathlib import Path
import runpy

import bpy
from mathutils import Vector


repo = Path(__file__).resolve().parents[3]
renderer = runpy.run_path(str(repo / 'server' / 'scripts' / 'blender-render.py'))
for file, size in (
    ('woven-pillows-linen.glb', (1022, 627, 450)),
    ('studio-wicker-basket-02.glb', (347, 254, 200)),
    ('studio-food-pears-asian-01.glb', (126, 167, 71)),
):
    renderer['reset_scene']()
    assert renderer['import_supplier']({
        'id': 'fit-check',
        'supplier': {
            'file': str(repo / 'web' / 'public' / 'furniture' / file),
            'url': f'/furniture/{file}',
            'size': size,
            'center': (2000, 1800, 400),
            'yaw': .4,
        },
    }), file
    bpy.context.view_layer.update()
    group = bpy.data.objects['Supplier-fit-check']
    inverse = group.matrix_world.inverted()
    actual = []
    for mesh in group.children_recursive:
        if mesh.type == 'MESH':
            to_group = inverse @ mesh.matrix_world
            for vertex in mesh.data.vertices:
                point = to_group @ vertex.co
                actual.append(Vector(tuple(point[i] * group.scale[i] for i in range(3))))
    low = Vector(tuple(min(p[i] for p in actual) for i in range(3)))
    high = Vector(tuple(max(p[i] for p in actual) for i in range(3)))
    assert ((high - low) * 1000 - Vector(size)).length < .1, (file, low, high)
    assert abs(low.z) * 1000 < .1, (file, low)
    assert ((low + high).xy * 1000).length < .1, (file, low, high)
    print('Vertex bounds verified:', file, flush=True)
