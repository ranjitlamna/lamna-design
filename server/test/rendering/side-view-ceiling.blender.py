"""Moving an eye-level camera outside must not open the room to skylight."""
from pathlib import Path
import runpy

import bpy
from mathutils import Vector

w = runpy.run_path(str(Path(__file__).resolve().parents[2] / 'scripts' / 'blender-render.py'))
outline = [dict(x=x, y=y) for x, y in ((0, 0), (4000, 0), (4000, 3500), (0, 3500))]
room = dict(id='enclosed', width=4000, depth=3500, height=2700, floorOutline=outline)


def check(eye, has_ceiling, dropped=False):
    w['reset_scene']()
    test_room = room
    if dropped:
        inset = [dict(x=x, y=y) for x, y in ((1500, 1000), (2500, 1000), (2500, 1800), (1500, 1800))]
        test_room = {**room, 'ceiling': dict(height=2500, color='#f5f5f4', polygon=inset, fixtures=[], cove=[])}
    w['build_scene'](dict(rooms=[test_room], camera=dict(pos=eye, target=[2, 2, 1.3])))
    depsgraph = bpy.context.evaluated_depsgraph_get()
    hit, point, _, _, occluder, _ = bpy.context.scene.ray_cast(
        depsgraph, Vector((.8, -1.2, 4)), Vector((0, 0, -1)))
    assert hit
    assert (occluder.name == 'Room ceiling') == has_ceiling, (eye, occluder.name)
    expected = (2.701 if dropped else 2.7) if has_ceiling else 0
    assert abs(point.z - expected) < 1e-5


check([2, 2, 1.6], True)
check([2, -.32, 1.6], True)
check([4.2, 2, 1.6], True, dropped=True)
check([2, 2, 3.6], False)
print('Eye-level exterior views block overhead light; overhead cutaways retain their open top.')
