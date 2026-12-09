"""Sample each fabric image in the coordinate system passed to it."""
from pathlib import Path
import math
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

folded = bpy.data.meshes.new('Folded fabric sample')
vertices = [(x + .15 * (r == 1 and c == 2), y, .3 * (c == 1) + .2 * (r == 1))
            for r, y in enumerate((0, .36, .72))
            for c, x in enumerate((0, .5, 1))]
vertices += [(x, y, z - .01) for x, y, z in vertices]
folded.from_pydata(vertices, [], [(0, 1, 4, 3), (12, 13, 10, 9), (0, 9, 10, 1)])
folded.update()
worker['map_linen_uvs'](folded, vertices, 3, 3, 1000, False, 720)
fabric = folded.uv_layers['Fabric']
weave = folded.uv_layers[worker['LINEN_WEAVE_UV']]
top, underside, hem = folded.polygons
uv = {folded.loops[i].vertex_index: weave.uv[i].vector for i in top.loop_indices}
assert math.isclose(uv[1].x - uv[0].x, math.dist(vertices[0], vertices[1]), abs_tol=1e-6)
assert math.isclose((uv[3].y - uv[0].y) * .72, math.dist(vertices[0], vertices[3]), abs_tol=1e-6)
assert math.isclose(uv[1].x, uv[4].x, abs_tol=1e-6)
for i in underside.loop_indices:
    assert weave.uv[i].vector == uv[folded.loops[i].vertex_index - 9]
assert tuple(fabric.uv[top.loop_indices[0]].vector) == (0, 0)
assert math.isclose(abs(weave.uv[hem.loop_indices[0]].vector.x - weave.uv[hem.loop_indices[-1]].vector.x),
                    math.dist(vertices[0], vertices[1]), abs_tol=1e-6)
print('Verified folded fabric follows surface distance and preserves end details.')
