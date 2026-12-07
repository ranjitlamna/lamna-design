"""Check that native round furniture grain follows physical distances."""
from pathlib import Path
import math
import runpy

import bpy
from mathutils import Vector

native = runpy.run_path(str(Path(__file__).resolve().parents[2] / 'scripts/blender-render.py'))


def part(shape, finish, size, yaw, x):
    return {'shape': shape, 'finish': finish, 'size': size, 'yaw': yaw,
            'center': [x, 727.5, 850], 'color': '#996b40', 'roughness': .44}


tops = [
    part('cylinder', 'wood', [1100, 45, 1100], 0, 1800),
    part('cylinder', 'wood', [1500, 45, 1500], math.radians(37), 3400),
    part('cylinder', 'wood', [1500, 45, 900], math.radians(-23), 5100),
    part('box', 'wood', [1100, 45, 1100], 0, 6600),
    part('cylinder', 'ceramic', [450, 45, 450], 0, 7600),
]
room = {'width': 8000, 'depth': 1800, 'height': 2700,
        'furniture': [{'id': str(i), 'parts': [top]} for i, top in enumerate(tops)]}
native['build_scene']({'rooms': [room]})
bpy.context.view_layer.update()

for i, top in enumerate(tops[:3]):
    obj = bpy.data.objects[f'Furniture-{i}-0']
    nodes = obj.data.materials[0].node_tree.nodes
    mapping = next(node for node in nodes if node.type == 'VECT_MATH' and node.operation == 'MULTIPLY')
    assert mapping.inputs[0].links[0].from_socket.name == 'Object'
    assert tuple(mapping.inputs[1].default_value) == (2, 30, 30)
    assert math.isclose(obj.rotation_euler.z, top['yaw'], abs_tol=1e-6)
    assert (obj.location - Vector((top['center'][0] / 1000, -.85, .7275))).length < 1e-6
    axes = obj.rotation_euler.to_matrix()
    inverse = obj.matrix_world.inverted()
    for length in ((.1, 0, 0), (0, .1, 0)):
        local = inverse @ (obj.location + axes @ Vector(length))
        assert (local - Vector(length)).length < 1e-6, (top['size'], tuple(local))
    assert abs(max((obj.matrix_world @ v.co).z for v in obj.data.vertices) - .75) < 1e-6
    for vertex in obj.data.vertices:
        x, y, _ = axes.inverted() @ (obj.matrix_world @ vertex.co - obj.location)
        assert math.isclose(math.hypot(2000 * x / top['size'][0], 2000 * y / top['size'][2]), 1,
                            abs_tol=2e-6)

box = bpy.data.objects['Furniture-3-0']
assert any(node.type == 'TEX_IMAGE' and 'teak-veneer' in node.image.name
           for node in box.data.materials[0].node_tree.nodes)
other = bpy.data.objects['Furniture-4-0']
assert (other.scale - Vector((.45, .45, .045))).length < 1e-6
