"""The stock scan rotates without changing its scale or moving the panels."""
from pathlib import Path
import runpy

root = Path(__file__).resolve().parents[3]
worker = runpy.run_path(str(root / 'server/scripts/blender-render.py'))
worker['reset_scene']()

for turn in (0, .72):
    common = dict(rotation_z=turn, finish='Natural Oak', cabinet_front=True)
    horizontal = worker['add_box']('horizontal', (.7, .018, 2.2), (1.4, 2.8, 1.2), **common)
    vertical = worker['add_box']('vertical', (.7, .018, 2.2), (1.4, 2.8, 1.2),
                                 vertical_oak_grain=True, **common)
    assert horizontal.data.materials[0] == vertical.data.materials[0]
    for original, rotated in zip(horizontal.data.uv_layers.active.data, vertical.data.uv_layers.active.data):
        u, v = original.uv
        x, y = rotated.uv
        assert abs(x - v) < 1e-6 and abs(y + u) < 1e-6

print('Passed: the bundled oak grain rotates by a quarter turn at its original scale.')

for turn in (0, .72):
    options = dict(rotation_z=turn, cabinet_front=True)
    size = (.7, .018, 2.2)
    location = (1.4, 2.8, 1.2)
    standard = worker['add_box']('standard oak', size, location, finish='Natural Oak', **options)
    long_grain = worker['add_box']('long grain oak', size, location, finish='Long Grain Oak Veneer', **options)
    images = {node.image.name for node in long_grain.data.materials[0].node_tree.nodes if node.type == 'TEX_IMAGE'}
    assert images == {'oak-color.jpg', 'oak-normal.jpg', 'oak-roughness.jpg'}, images
    for original, remapped in zip(standard.data.uv_layers.active.data, long_grain.data.uv_layers.active.data):
        u, v = original.uv
        x, y = remapped.uv
        assert abs(x - v / 1.8) < 1e-6 and abs(y + u / 1.8) < 1e-6

print('Passed: long grain oak binds all three bundled maps at the 1.8 m scan span.')
