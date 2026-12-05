"""Run inside Blender; check explicit recessed optics and legacy omnidirectional bulbs."""
import math
import runpy
from pathlib import Path

import bpy
from mathutils import Vector

renderer = runpy.run_path(str(Path(__file__).resolve().parents[2] / 'scripts/blender-render.py'))


def build(kind, beam=None):
    existing = set(bpy.data.objects)
    light = dict(kind=kind, power=3.2, x=1000, z=1500, y=2300,
                 normalizeBeamFlux=True, aim=dict(x=-320, y=-1780, z=-782))
    if beam is not None:
        light['beamDeg'] = beam
    renderer['build_scene']({'rooms': [{'lights': [light]}]})
    [obj] = [obj for obj in set(bpy.data.objects) - existing if obj.type == 'LIGHT']
    return obj


assert build('recessed').data.type == 'POINT'
assert build('pendant', 45).data.type == 'POINT'
flux = []
for width in (24, 85):
    spot = build('recessed', width)
    assert spot.data.type == 'SPOT'
    assert math.isclose(spot.data.spot_size, math.radians(width), rel_tol=1e-5)
    direction = spot.rotation_euler.to_quaternion() @ Vector((0, 0, -1))
    assert direction.dot(Vector((-320, 782, -1780)).normalized()) > .99999
    flux.append(spot.data.energy * (1 - math.cos(spot.data.spot_size / 2)) * (1 - spot.data.spot_blend / 2))
assert math.isclose(*flux, rel_tol=1e-5)
print('PASS: recessed angle and aim, conserved cone output, unchanged bulb fallback')

def grid_room(z=2700, on=True, camera_height=1.4, dropped=False):
    fixture = {
        'id': 'recessed-grid-test', 'kind': 'recessed', 'x': 1500, 'z': 1500,
        'y': z, 'power': 3.6, 'beamDeg': 38, 'color': '#ffb16e',
        'normalizeBeamFlux': True, 'on': on,
    }
    outline = [{'x': x, 'y': y} for x, y in ((0, 0), (3000, 0), (3000, 3000), (0, 3000))]
    room = {'width': 3000, 'depth': 3000, 'height': 2700, 'floorOutline': outline, 'lights': [fixture]}
    if dropped:
        room['ceiling'] = {'polygon': outline, 'height': z, 'color': '#ffffff', 'cove': [],
                           'fixtures': [{'x': 1500, 'y': 1500, 'fixtureId': fixture['id']}]}
    renderer['reset_scene']()
    bpy.context.scene.render.engine = 'CYCLES'
    renderer['build_scene']({'rooms': [room], 'camera': {'pos': [1, 1, camera_height]}})
    lamps = [obj for obj in bpy.context.scene.objects if obj.type == 'LIGHT']
    optics = [obj for obj in bpy.context.scene.objects if obj.name.startswith('Recessed grid ')]
    return lamps, optics


lamp, optics = grid_room()
assert len(lamp) == 1 and len(optics) == 2
assert all(not o.visible_diffuse and not o.visible_shadow for o in optics)
assert abs(lamp[0].location.z - 2.68) < 1e-5
lit_power = lamp[0].data.energy
lens = next(o for o in optics if 'Diffuser' in o.name)
lit = lens.data.materials[0].node_tree.nodes['Principled BSDF'].inputs['Emission Strength'].default_value
assert lit > 0
lamp, optics = grid_room(on=False)
assert not lamp and len(optics) == 2
lens = next(o for o in optics if 'Diffuser' in o.name)
assert lens.data.materials[0].node_tree.nodes['Principled BSDF'].inputs['Emission Strength'].default_value == 0
lamp, optics = grid_room(camera_height=3)
assert len(lamp) == 1 and not optics and lamp[0].data.energy == lit_power
lamp, optics = grid_room(z=2500, on=False, dropped=True)
assert not lamp and not optics
fitted = bpy.data.objects['Downlight diffuser']
assert fitted.data.materials[0].node_tree.nodes['Principled BSDF'].inputs['Emission Strength'].default_value == 0
print('PASS: recessed optics retain on/off state, same analytic output, and no duplicate false-ceiling lens')
