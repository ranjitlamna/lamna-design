"""Sample each fabric image in the coordinate system passed to it."""
from pathlib import Path
import runpy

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

print('Verified flat cloth UV projection and object-space box projection.')
