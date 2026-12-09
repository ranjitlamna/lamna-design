"""Native regression for contact between a hanging throw's fringe and the room floor."""
import os
from pathlib import Path

import bpy

worker = Path(__file__).resolve().parents[2] / 'scripts' / 'blender-render.py'
source = Path(os.environ.get('LAMNA_TEST_RENDERER', worker))
renderer = {'__name__': 'renderer', '__file__': str(worker)}
exec(compile(source.read_bytes(), str(source), 'exec'), renderer)

def fringe(lift):
    renderer['reset_scene']()
    # The foot of the hanging sheet is 4 mm above the floor. The head
    # remains suspended and acts as an unaffected control.
    verts = [(-.04, 0, .080), (.04, 0, .080), (-.04, .008, .004), (.04, .008, .004)]
    verts += [(x, y-.002, z) for x,y,z in verts]
    mesh = bpy.data.meshes.new('Hanging fabric')
    mesh.from_pydata(verts, [], [(0,1,3,2), (4,6,7,5)])
    cloth = bpy.data.objects.new('Hanging fabric', mesh)
    cloth.location.z = lift
    bpy.context.collection.objects.link(cloth)
    renderer['add_linen_edges'](cloth, {'columns': 2, 'rows': 2}, 'throw', '#50463c')
    fringe, = cloth.children
    return fringe.data.bevel_depth, [[point.co.xyz.copy() for point in spline.points] for spline in fringe.data.splines]

radius, suspended = fringe(.1)
_, touching = fringe(0)
assert len(touching) == len(suspended) == 20
assert min(point.z for strand in touching for point in strand) >= radius-1e-8
assert max(point.z for strand in touching[10:] for point in strand) <= .004 + 1e-8
assert touching[:10] == suspended[:10]
assert touching[10:] != suspended[10:]
for flat, hanging in zip(touching, suspended):
    assert (flat[0]-hanging[0]).length < 1e-8
    for p0,p1,q0,q1 in zip(flat,flat[1:],hanging,hanging[1:]):
        assert abs((p0-p1).length-(q0-q1).length) < 1e-7
print('Fringe preserves yarn length and clears the floor; suspended control matches.')
