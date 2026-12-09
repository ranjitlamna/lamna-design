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
