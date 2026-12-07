"""Check that rated panes face outside on either wall winding."""
from pathlib import Path
import runpy

import bpy
from mathutils import Vector

native = runpy.run_path(str(Path(__file__).resolve().parents[2] / 'scripts/blender-render.py'))
rated = native['RATED_CLEAR_T70']
outline = [{'x': x, 'y': y} for x, y in ((0, 0), (4000, 0), (4000, 4000), (0, 4000))]


def pane(x, z, rotation, glazing=rated):
    return {'kind': 'window', 'glazing': glazing, 'x': x-500, 'z': z-3, 'y': 1500,
            'width': 1000, 'depth': 6, 'height': 1000, 'rotation': rotation}


def normal(obj):
    return (obj.rotation_euler.to_matrix() @ obj.data.polygons[0].normal).normalized()


room = {'width': 4000, 'depth': 4000, 'height': 2700, 'floorOutline': outline,
        'trim': [pane(2000, 0, 0), pane(2000, 0, 180), pane(4000, 2000, 90),
                 pane(4000, 2000, -90), pane(2000, 0, 0, 'clear')]}
native['build_scene']({'rooms': [room]})
for index, expected in enumerate(((0, 1, 0), (0, 1, 0), (1, 0, 0), (1, 0, 0), (0, -1, 0))):
    obj = bpy.data.objects[f'Window-{index}']
    assert (normal(obj) - Vector(expected)).length < 1e-5, (index, tuple(normal(obj)))
    assert len(obj.data.vertices) == 4
    material = obj.data.materials[0]
    assert (material == native['window_glazing'](rated)) == (index < 4)

for boundary, invalid_pane in ((None, pane(2000, 0, 0)),
                               (outline, pane(2000, 2000, 0)),
                               (outline, pane(3980, 2000, 0))):
    try:
        native['rated_pane_needs_flip'](invalid_pane, boundary, 2.7)
    except ValueError as error:
        assert 'exterior boundary of a closed room' in str(error)
    else:
        raise AssertionError('A rated pane with an ambiguous exterior side was accepted')

table = native['T70_VISIBLE_ANGLES']
assert len(table) == 10
assert all(0 <= t <= 1 and 0 <= t+f <= 1 and 0 <= t+b <= 1 for _, t, f, b in table)
