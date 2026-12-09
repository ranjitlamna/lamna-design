"""The saved project sun control changes light energy without changing its aim."""
from pathlib import Path
import runpy

import bpy

root = Path(__file__).resolve().parents[3]
worker = runpy.run_path(str(root / 'server/scripts/blender-render.py'))
source = {'azimuthDeg': 127, 'elevationDeg': 39, 'strength': 2, 'color': '#fff8e4'}

def sun(output=None, time='noon'):
    worker['reset_scene']()
    lighting = {'timeOfDay': time}
    if time != 'night':
        lighting['sun'] = source
    if output is not None:
        lighting['projectSunOutputPercent'] = output
    worker['configure_world']({'lighting': lighting})
    return next((obj for obj in bpy.context.scene.objects
                 if obj.type == 'LIGHT' and obj.data.type == 'SUN'), None)

baseline = sun()
direction = baseline.rotation_euler.copy()
baseline_energy = baseline.data.energy
dimmed = sun(25)
assert dimmed.data.energy == baseline_energy * .25
assert tuple(dimmed.rotation_euler) == tuple(direction)
assert source['strength'] == 2
assert sun(0) is None
assert sun(25, 'night') is None
print('Passed: project sun output changes energy while preserving direction and source state.')
