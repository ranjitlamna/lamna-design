"""Sample each fabric image in the coordinate system passed to it."""
from pathlib import Path
import runpy
import bpy

worker = runpy.run_path(str(Path(__file__).resolve().parents[2] / 'scripts' / 'blender-render.py'))

for finish, projection, coordinates in (
    ('throw-weave', 'FLAT', 'UV'),
    ('cushion-weave', 'FLAT', 'UV'),
    ('duvet-weave', 'FLAT', 'UV'),
    ('pillow-weave', 'FLAT', 'UV'),
    ('woven', 'BOX', 'Object'),
):
    material = worker['make_pbr_material'](finish, '#839889', .87, finish=finish, plan_repeat=(1000, 720))
    nodes = material.node_tree.nodes
    image = next(node for node in nodes if node.type == 'TEX_IMAGE' and node.image.name == 'weave-tone.png')
    mapping, = image.inputs['Vector'].links
    source, = mapping.from_node.inputs[0].links
    assert image.projection == projection, (finish, image.projection)
    assert source.from_socket.name == coordinates, (finish, source.from_socket.name)
    if finish != 'woven':
        assert source.from_node.uv_map == worker['LINEN_WEAVE_UV']

mesh = bpy.data.meshes.new('Sewn fabric sample')
vertices = [
    (0, 0, .01), (1, 0, .01), (0, .72, .01), (1, .72, .01),
    (0, 0, 0), (1, 0, 0), (0, .72, 0), (1, .72, 0),
]
mesh.from_pydata(vertices, [], [(0, 1, 3, 2), (0, 4, 5, 1), (1, 5, 7, 3)])
mesh.update()
worker['map_linen_uvs'](mesh, vertices, 2, 2, 1000, False, 720)
fabric = mesh.uv_layers['Fabric']
weave = mesh.uv_layers[worker['LINEN_WEAVE_UV']]
top, foot, side = mesh.polygons
assert all(fabric.uv[i].vector == weave.uv[i].vector for i in top.loop_indices)
for hem, length in ((foot, 1), (side, .72)):
    uvs = [weave.uv[i].vector for i in hem.loop_indices]
    assert abs(max(v.x for v in uvs) - min(v.x for v in uvs) - length) < 1e-6
    assert abs(max(v.y for v in uvs) - min(v.y for v in uvs) - .01/.72) < 1e-6

print('Verified flat cloth UV projection and object-space box projection.')
